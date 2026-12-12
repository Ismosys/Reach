#!/usr/bin/env node
// The copy guard. Every message passes through this before it can become a draft.
//
//   node guard.mjs check messages.json [--out passed.json] [--campaign name]
//
// Two design decisions, both learned expensively:
//
//   1. IT FAILS CLOSED. A message that fails is DROPPED, not patched. A guard that only
//      reports gets its defects fixed after the mail has gone out, which is not fixing
//      them at all. A lead you drop costs one lead. A claim a prospect can disprove in one click costs the email, the
//      reply, and the next one.
//   2. IT IS NOT A STYLE CHECKER. Most of these rules exist because a specific real
//      email went out wrong. The compliance ones are law, not taste: US CAN-SPAM
//      requires a working opt-out and a deliverable postal address on commercial mail
//      with no bulk threshold, and it applies on the basis of where the recipient is.
//
// What a message looks like coming in:
//   { to, subject, body, name?, company?, domain?, persona?, cold?,
//     verified: { a_quotable_fact: "Home - Sofa Songs", an_absence_you_checked: true },
//     claims: ["which verified keys this message actually asserts"],
//     requirePhrases: ["text that must survive into the body"] }
//
// `verified` is the contract, and it holds two kinds of entry:
//
//   a STRING  a short quotable fact you read: a page title, a heading, a filename, a
//             count, a release name. If a message has any of these, at least one must
//             appear VERBATIM in the body, because a specific you looked up and then
//             paraphrased away is not doing any work.
//   true      an absence or a boolean you actually checked: no viewport tag, no mailing
//             list, no website. There is nothing to quote, so the proof is that the gate
//             set it.
//
// Either way the guard refuses to let a message assert a key with no value behind it,
// which is the mechanical version of "never invent a fact". And a cold email must assert
// something: an empty `claims` list means a general argument with a name on it, which is
// the worst email in any batch.

import { readFileSync, writeFileSync, realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { loadConfig, validateConfig, loadSuppression, activeCampaign } from './config.mjs'
import { greetingFor } from './greeting.mjs'
import { fingerprint } from './variants.mjs'

/**
 * Phrases no cold email of yours should contain, whoever you are.
 *
 * The em dash and the exclamation mark are here because they are the two most reliable
 * tells that a language model wrote the message. The "no obligation" family is here
 * because it pre-empts an objection the reader had not made yet, which plants it. The
 * hype words are here because they are what a stranger selling something sounds like.
 *
 * Extend per install with profile.copy.banned_phrases. Remove one only deliberately:
 * profile.copy.allow_phrases takes it off this list.
 */
export const BANNED_DEFAULT = [
  '—', '–', '!',
  'no obligation', 'no expectation', 'no strings', 'no pressure', 'no commitment',
  'I hope this finds you well', 'I hope you are doing well', 'hope this email finds you',
  'guarantee', 'guaranteed', 'best in the business', 'world class', 'world-class',
  'cutting edge', 'cutting-edge', 'state of the art', 'game changer', 'game-changing',
  'revolutionary', 'amazing', 'incredible', 'passionate about', 'synergy', 'leverage',
  'circle back', 'touch base', 'reach out', 'just wanted to', 'quick question',
  'to the next level', 'take your business', 'skyrocket', 'blow up', 'go viral',
  'deserves a home', 'as you may know', 'in today\'s', 'in this day and age',
  'I noticed some issues with your website',
  '[Your Name]', '[YOUR NAME]', '[Name]', '[POSTAL ADDRESS]', '[COMPANY]', '[Company]',
  'Lorem ipsum', 'TODO', 'XXX'
]

const SIGN_OFFS = ['Best', 'Thanks', 'Cheers', 'Regards', 'Kind regards', 'Best regards', 'All the best', 'Sincerely', 'Warmly']

/* --------------------------------------------------------------- helpers ---- */

/*
 * A body is a string, but an array of lines is accepted and joined with newlines.
 * `String(array)` joins with commas, so an array body arrived as one comma-run and
 * every newline-sensitive check then failed on a correct message: "no sign-off" about
 * a message signed "Thanks, / Tom Varga". Writing the lines as an array is the natural
 * shape in a JSON file, so it is handled rather than documented.
 */
const norm = (s) => (Array.isArray(s) ? s.join('\n') : String(s || '')).replace(/\r\n/g, '\n').replace(/\r/g, '\n')

/**
 * Strip the things that are the prospect's own words before scanning for our banned
 * phrases. A band called "NO BS! Brass" owns that exclamation mark, and we are not
 * going to refuse to write to them over it, nor silently rename them. Their own name
 * and anything in quotation marks come out; what is left is our writing.
 */
function ourWordsOnly(text, lead, verified = lead.verified || {}) {
  let t = norm(text)
  for (const v of [lead.name, lead.company, lead.act, lead.domain].filter(Boolean)) {
    t = t.split(v).join('\u0000')
  }
  for (const v of Object.values(verified)) {
    if (typeof v === 'string' && v.length > 3) t = t.split(v).join('\u0000')
  }
  return t.replace(/"[^"]*"/g, '"\u0000"').replace(/'[^']{6,}'/g, "'\u0000'")
}

/** The ask: the message with the footer and the sign-off removed. */
function askOf(body, optOut, postal) {
  let t = norm(body)
  for (const marker of [optOut, postal].filter(Boolean)) {
    const i = t.indexOf(marker)
    if (i >= 0) t = t.slice(0, i)
  }
  t = t.replace(new RegExp(`\\n+(?:${SIGN_OFFS.join('|')}),?\\s*\\n[\\s\\S]*$`, 'i'), '')
  return t.trim()
}

/* ----------------------------------------------------------------- check ---- */

/**
 * @returns {{ok: boolean, reasons: string[]}} — empty reasons means sendable.
 * The order is deliberate: compliance and truthfulness before style, because a style
 * failure is embarrassing and a truth failure is terminal.
 */
export function check(msg, lead = {}, cfg = {}) {
  const P = cfg.profile || {}
  const C = P.compliance || {}
  const K = P.copy || {}
  const reasons = []
  const add = (r) => reasons.push(r)

  const subject = String(msg.subject || '')
  const body = norm(msg.body || '')
  const cold = msg.cold !== false   // a reply is not a cold email; default is cold
  const commercial = C.commercial_email !== false

  /* ---- 0. structure */
  if (!subject.trim()) add('no subject line')
  if (!body.trim()) return { ok: false, reasons: ['empty body'] }
  if (subject.length > (K.subject_cap || 78)) add(`subject is ${subject.length} characters: over the ${K.subject_cap || 78} cap, so it will be cut off in the list view`)
  if (/^(re|fwd):/i.test(subject) && cold) add('a cold email with a "Re:" subject pretends to be a reply, which is both a dark pattern and illegal in some jurisdictions')

  /*
   * The checked findings, from the lead or from the message. They belong to the lead,
   * but a drafter composing a message puts them on the message, and when a lead was
   * nested the message's own `verified` was silently discarded — reported as "nothing
   * verified is recorded" about a message carrying three checked facts.
   */
  const verified = { ...(lead.verified || {}), ...(msg.verified || {}) }

  /* ---- 0. the recipient is the one on the lead, and the site is the one researched */
  const leadEmail = String(lead.email || '').trim().toLowerCase()
  const recipient = String(msg.to || '').trim().toLowerCase()
  if (leadEmail && recipient && leadEmail !== recipient) {
    /*
     * Reconstructing an address from the domain you researched is the easiest mistake
     * here, and it is invisible: info@cedarlineroofing.com looks obviously right for a business
     * whose site is cedarlineroofing.com, and the published address was info@cedarlinegc.com. The
     * mail goes nowhere, or worse, to a stranger who now has the pitch.
     */
    add(`the message is addressed to ${recipient} but the lead's published address is ${leadEmail}. Use the address on the record; do not build one from the domain`)
  }
  /*
   * The site the pitch names and the site that was researched must be the same one.
   * Two domains per business is normal — a trading site and a company mailbox — so the
   * check is that nothing is asserted about a domain nobody opened.
   */
  const leadDomain = String(lead.domain || '').replace(/^www\./, '').toLowerCase()
  if (leadDomain) {
    const named = [...new Set([...body.matchAll(/\b((?:[a-z0-9][a-z0-9-]*\.)+[a-z]{2,})\b/gi)].map((m) => m[1].toLowerCase()))]
      .filter((d) => !d.endsWith('.jpg') && !d.endsWith('.png'))
    const mailHost = leadEmail.split('@')[1] || ''
    const known = new Set([leadDomain, mailHost, ...Object.values(verified).map((v) => String(v).toLowerCase())])
    const stranger = named.find((d) => d !== leadDomain && d !== mailHost && ![...known].some((k) => k.includes(d)))
    if (stranger) add(`the message names ${stranger}, which is neither the site on the lead (${leadDomain}) nor the mail domain. A claim may only be made about a page that was actually read`)
  }

  /* ---- 1. unfilled slots: the most visible possible failure */
  if (/\{[\w .]+\}/.test(body) || /\{[\w .]+\}/.test(subject)) add('an unfilled {token} survived into the message')
  const sq = body.match(/\[[A-Za-z][A-Za-z ]{2,30}\]/)
  if (sq) add(`an unfilled placeholder ${sq[0]} survived into the message`)
  const junk = body.match(/\b(None|null|undefined|NaN|nan|\[object Object\])\b/)
  if (junk) add(`a missing value printed into the body as "${junk[1]}"`)
  const ent = body.match(/&[a-z]{2,6};|&#\d{2,5};/)
  if (ent) add(`an undecoded HTML entity (${ent[0]}) came in with quoted text`)

  /* ---- 2. banned phrases, scanned over our own words only */
  const allowed = new Set((K.allow_phrases || []).map((s) => s.toLowerCase()))
  const banned = [...BANNED_DEFAULT, ...(K.banned_phrases || [])].filter((b) => !allowed.has(b.toLowerCase()))
  const ours = ourWordsOnly(`${subject}\n${body}`, lead, verified)
  for (const b of banned) {
    if (ours.toLowerCase().includes(b.toLowerCase())) add(`banned phrase "${b}"`)
  }

  /* ---- 3. price policy */
  if (cold && K.prices_in_cold_email === false) {
    if (/[$£€]\s?\d/.test(body)) add('a price appears in a cold email, which this install forbids')
    else if (/\b\d{2,6}\s*(dollars|usd|pounds|gbp|euros?|eur)\b/i.test(body)) add('a price is written out in words in a cold email')
    else if (/\b(?:per month|a month|monthly|\/mo|per hour|an hour)\b[^.\n]{0,24}\d/i.test(body) || /\d[^.\n]{0,24}\b(?:per month|a month|\/mo)\b/i.test(body)) add('a recurring price appears in a cold email')
  }

  /* ---- 4. compliance. Law, not taste. */
  if (cold && commercial) {
    if (!C.opt_out_line) add('no opt-out line is configured, so no commercial cold email can be drafted (profile.compliance.opt_out_line)')
    else if (!body.includes(C.opt_out_line)) add('the opt-out line is missing from the message')
    if (!C.postal_address) add('no postal address is configured (profile.compliance.postal_address)')
    else if (!body.includes(C.postal_address)) add('the postal address is missing from the message')
  }

  /* ---- 5. the ask */
  const ask = askOf(body, C.opt_out_line, C.postal_address)
  if (K.require_closing_question !== false) {
    if (!ask.endsWith('?')) add('the message does not end on a question. The most common failure is a well written email that never asks for anything, and the closing-question rule applies to the line above the footer, not the last line of the message')
  }
  if (K.require_signoff !== false) {
    if (!new RegExp(`\\n(?:${SIGN_OFFS.join('|')}),?\\s*\\n\\s*\\S`, 'i').test(body)) add('no sign-off: the message does not end with a name')
    const signer = msg.persona || P.operator?.name || ''
    if (signer && !body.includes(signer)) add(`the message is not signed by ${signer}: the signature must be the name on the inbox it goes out from`)
  }

  /* ---- 6. length */
  const words = ask.split(/\s+/).filter(Boolean).length
  const cap = K.word_cap || 240
  if (words > cap) add(`too long for a cold email: ${words} words against a cap of ${cap}`)
  if (cold && words < (K.word_floor || 45)) add(`only ${words} words: too thin to carry a researched specific, which is the one thing that earns a reply`)

  /* ---- 7. truthfulness: nothing asserted that was not verified */

  for (const c of msg.claims || []) {
    const v = verified[c]
    if (v === undefined || v === null || v === '' || v === false) {
      add(`the message asserts "${c}" but there is no verified value for it. Drop the lead or reroute to a finding you did check`)
    }
  }
  if (cold && K.require_verified_specific !== false) {
    const entries = Object.entries(verified).filter(([, v]) => v !== undefined && v !== null && v !== '' && v !== false)
    if (!entries.length) {
      add('nothing verified is recorded for this lead. If you cannot name one specific true thing about them, do not write to them: there is no fallback template')
    }
    if (!(msg.claims || []).length) {
      add('the message asserts nothing from `claims`, so it is a general argument with a name on it. Name the verified finding it is built on, or drop the lead')
    }
    // A quotable specific that got paraphrased away was not worth looking up.
    const quotable = entries
      .filter(([, v]) => typeof v === 'string' && v.trim().length >= 4 && v.trim().length <= 120)
      .map(([k, v]) => [k, v.trim()])
    if (quotable.length && !quotable.some(([, v]) => body.toLowerCase().includes(v.toLowerCase()))) {
      add(`no verified specific survived into the body (have: ${quotable.map(([k]) => k).join(', ')}). Quote one of them, or record it as a boolean if there is nothing to quote`)
    }
    // Their own name or domain always survives: it is what makes the message theirs.
    const ident = lead.domain || msg.domain || lead.company || lead.name || msg.name || ''
    if (ident && !body.toLowerCase().includes(String(ident).toLowerCase())) {
      add(`the prospect's own name or domain ("${ident}") never appears in the body`)
    }
  }

  /* ---- 8. quoting their own page back at them */
  for (const m of body.matchAll(/"([^"]{10,})"/g)) {
    const quoted = m[1]
    const clipAt = lead.quote_clip_length || cfg.targeting?.research?.quote_clip_length
    if (clipAt && quoted.length === Number(clipAt)) {
      add(`a quoted string is exactly ${clipAt} characters, which is the storage cap: it is almost certainly cut off mid-word`)
    }
    if (/[—–]/.test(quoted) || /!$/.test(quoted)) {
      add(`the quoted text "${quoted.slice(0, 40)}..." carries a character we never write. Do not edit somebody's own words: use another verified finding, or drop the lead`)
    }
    if (quoted.split(/\s+/).length >= 4 && /\.$/.test(quoted)) {
      add(`a quoted phrase of four words or more ends in a full stop, so the template's own punctuation renders as ".".`)
    }
  }

  /* ---- 9. greeting */
  /*
   * A bare greeting counts. "Hello," addresses the reader and guesses nothing, which is
   * the safe end of the rule this check exists for — a derived name produces "Hi
   * Northgatedanceschool" over and over. Requiring a word after the greeting rejected a
   * correct message with "does not open by addressing anybody", which is not what was
   * wrong with it.
   */
  const g = body.match(/^\s*(Hi|Hello|Hey|Dear|Good morning|Good afternoon|Good evening)(?:\s+([^,\n]+))?\s*,/i)
  if (g) {
    const used = (g[2] || '').trim()
    if (used && !/^(there|all|team)$/i.test(used)) {
      const want = greetingFor(msg.to || lead.email || '', lead.name || lead.company || '')
      if (!want.byName) add(`the message greets "${used}" but the address gives no safe first name (${want.why}). Use "Hi there"`)
      else if (want.name.toLowerCase() !== used.toLowerCase()) add(`the greeting says "${used}" where the address supports "${want.name}"`)
    }
  } else if (K.require_greeting !== false) {
    add('no greeting: the message does not open by addressing anybody')
  }

  /* ---- 10. required phrases, per angle or per install */
  for (const p of [...(msg.requirePhrases || []), ...(K.required_phrases || [])]) {
    if (!body.toLowerCase().includes(String(p).toLowerCase())) add(`a required phrase is missing: "${p}"`)
  }

  /* ---- 11. never twice */
  const to = String(msg.to || '').toLowerCase()
  if (to) {
    if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(to)) add(`"${to}" is not a well-formed address`)
    const [local] = to.split('@')
    if (/[.\-_+]{2,}/.test(local) || /^[.\-_+]/.test(local) || /[.\-_+]$/.test(local) || local.length > 64) {
      add(`the local part of "${to}" looks like two fields run together by a harvest, not an address somebody published`)
    }
    if (/%[0-9a-f]{2}/i.test(to)) add(`"${to}" is still percent-encoded: a mailto needs URL-decoding before it is an address`)
    if (msg.checkSuppression !== false && loadSuppression().has(to)) {
      add(`${to} is on the suppression list: already contacted, or asked not to be written to again`)
    }
  }

  return { ok: reasons.length === 0, reasons }
}

/* ----------------------------------------------------------------- batch ---- */

export function checkBatch(messages, cfg) {
  const passed = []
  const dropped = []
  for (const m of messages) {
    const lead = m.lead || m
    const r = check(m, lead, cfg)
    if (r.ok) passed.push(m)
    else dropped.push({ to: m.to, name: m.name || lead.name || '', reasons: r.reasons })
  }
  return { passed, dropped, repetition: fingerprint(passed) }
}

/* ------------------------------------------------------------------- CLI ---- */

async function main() {
  const argv = process.argv.slice(2)
  const cmd = argv[0] || 'check'
  const arg = (n, d) => { const i = argv.indexOf(`--${n}`); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : d }
  const file = argv.find((a) => !a.startsWith('--') && /\.json$/i.test(a))

  if (cmd === 'rules') {
    const cfg = loadConfig(arg('campaign', activeCampaign()))
    const K = cfg.profile?.copy || {}
    return console.log(JSON.stringify({
      campaign: cfg.campaign,
      bannedPhrases: [...BANNED_DEFAULT, ...(K.banned_phrases || [])].filter((b) => !(K.allow_phrases || []).map((s) => s.toLowerCase()).includes(b.toLowerCase())).length,
      wordCap: K.word_cap || 240,
      wordFloor: K.word_floor || 45,
      pricesInColdEmail: K.prices_in_cold_email !== false,
      requireClosingQuestion: K.require_closing_question !== false,
      requireVerifiedSpecific: K.require_verified_specific !== false,
      requiredPhrases: K.required_phrases || [],
      compliance: {
        commercial: cfg.profile?.compliance?.commercial_email !== false,
        optOutLine: cfg.profile?.compliance?.opt_out_line || '(NOT SET: no cold email can pass)',
        postalAddress: cfg.profile?.compliance?.postal_address || '(NOT SET: no cold email can pass)'
      },
      configValid: validateConfig(cfg)
    }, null, 2))
  }

  if (!file) {
    console.error('Usage: node guard.mjs check messages.json [--out passed.json] [--campaign name]\n       node guard.mjs rules [--campaign name]')
    process.exit(1)
  }
  const cfg = loadConfig(arg('campaign', activeCampaign()))
  const v = validateConfig(cfg)
  if (!v.ok) {
    console.error(`Configuration is incomplete, so nothing can be checked against it:\n  - ${v.errors.join('\n  - ')}`)
    process.exit(2)
  }
  const raw = JSON.parse(readFileSync(file, 'utf8'))
  const messages = Array.isArray(raw) ? raw : raw.messages || raw.items || []
  const out = checkBatch(messages, cfg)
  const dest = arg('out')
  if (dest) writeFileSync(dest, JSON.stringify(out.passed, null, 2))
  console.log(JSON.stringify({
    checked: messages.length,
    passed: out.passed.length,
    dropped: out.dropped.length,
    repetition: out.repetition,
    drops: out.dropped,
    wrote: dest || null,
    warnings: v.warnings
  }, null, 2))
  process.exit(out.dropped.length && !dest ? 1 : 0)
}

const isMain = (url) => { try { return realpathSync(fileURLToPath(url)) === realpathSync(process.argv[1] || '') } catch { return false } }
if (isMain(import.meta.url)) main().catch((e) => { console.error(e.message); process.exit(1) })
