#!/usr/bin/env node
// Read mail over IMAP so Claude can answer with the conversation in front of it.
//
//   node read-mail.mjs inbox [--email a@x.com] [--limit 25] [--days 14] [--unread]
//   node read-mail.mjs replies [--days 30] [--limit 50]      prospect replies, ranked
//   node read-mail.mjs thread --to prospect@x.com            the whole conversation
//   node read-mail.mjs search --query 'FROM "studio"' [--mailbox INBOX]
//   node read-mail.mjs drafts [--email a@x.com] [--limit 20] read back what is queued
//   node read-mail.mjs contacted --to prospect@x.com         has anyone written to them
//
// Every operation here is read-only: EXAMINE rather than SELECT, BODY.PEEK rather than
// BODY, so reading a message never marks it seen and never moves it. Add --bodies to
// pull message text; without it you get headers and a one-line preview, which is
// usually enough to decide what to read.
//
// Output is JSON on stdout, progress on stderr, so it pipes.

import { Imap, parseHeaders, plainBody, decodeHeader, addr } from './imap.mjs'
import { accountsFor, loadAccounts, activeCampaign, readJournal, loadSuppression } from './config.mjs'
import { realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const argv = process.argv.slice(2)
const cmd = (argv[0] || 'inbox').toLowerCase()
const arg = (n, d) => {
  const i = argv.indexOf(`--${n}`)
  return i >= 0 && argv[i + 1] !== undefined && !argv[i + 1].startsWith('--') ? argv[i + 1] : d
}
const flag = (n) => argv.includes(`--${n}`)
const LIMIT = Number(arg('limit', '25'))
const DAYS = Number(arg('days', '30'))
const BODIES = flag('bodies')
const log = (m) => process.stderr.write(`${m}\n`)
const die = (m) => { console.error(m); process.exit(1) }

/** IMAP SINCE wants "1-Jan-2026". */
const since = (days) => {
  const d = new Date(Date.now() - days * 86400000)
  const M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  return `${d.getDate()}-${M[d.getMonth()]}-${d.getFullYear()}`
}

const pick = () => {
  const want = arg('email') ? [arg('email')] : []
  const list = want.length
    ? loadAccounts().filter((a) => a.email.toLowerCase() === want[0].toLowerCase())
    : accountsFor(activeCampaign())
  if (!list.length) die(want.length ? `No account ${want[0]}. Run: node accounts.mjs list` : 'No enabled accounts. Run: node accounts.mjs add --email you@gmail.com --name "Your Name" --stdin-password')
  return list
}

async function withAccount(a, fn) {
  const c = new Imap({ host: a.host, port: a.port, secure: a.secure })
  await c.connect()
  await c.login(a.email, a.appPassword)
  try { return await fn(c) } finally { await c.logout() }
}

/** Newest n sequence numbers from a search, so a 40k-message inbox stays cheap. */
const newest = (seqs, n) => seqs.slice(-n)

const summarise = (h) => ({
  date: h.headers.date || '',
  from: addr(h.headers.from || ''),
  to: (h.headers.to || '').split(',').map((s) => addr(s).email).filter(Boolean),
  subject: h.headers.subject || '',
  messageId: h.headers['message-id'] || '',
  inReplyTo: h.headers['in-reply-to'] || '',
  references: h.headers.references || '',
  unread: !/\\Seen/i.test(h.flags || ''),
  seq: h.seq
})

/* ------------------------------------------------------------------ inbox ---- */
async function inbox() {
  const res = []
  for (const a of pick()) {
    try {
      await withAccount(a, async (c) => {
        const crit = [`SINCE ${since(DAYS)}`, flag('unread') ? 'UNSEEN' : ''].filter(Boolean).join(' ')
        const seqs = await c.searchRaw('INBOX', crit || 'ALL')
        const hs = await c.fetchHeaders('INBOX', newest(seqs, LIMIT))
        const msgs = []
        for (const h of hs.reverse()) {
          const m = summarise(h)
          if (BODIES) m.body = clip(plainBody(await c.fetchMessage('INBOX', h.seq)), 4000)
          msgs.push(m)
        }
        res.push({ account: a.email, matched: seqs.length, shown: msgs.length, messages: msgs })
        log(`${a.email}: ${seqs.length} in the last ${DAYS} days, showing ${msgs.length}`)
      })
    } catch (e) { res.push({ account: a.email, error: e.message }) }
  }
  return { command: 'inbox', days: DAYS, accounts: res }
}

/* ---------------------------------------------------------------- replies ---- */
/**
 * Prospect replies: inbound mail whose sender is an address this install has written
 * to. The journal is the source of truth for that, with the suppression list as a
 * fallback for a history imported from elsewhere.
 *
 * A reply in a thread the recipient started is solicited mail, so the cold-email
 * rules (opt-out footer, closing question) do not apply to your answer. That
 * distinction is why `replyToThread` is reported per message.
 */
async function replies() {
  const j = readJournal()
  const written = new Map()
  for (const e of j) if (e.to) written.set(String(e.to).toLowerCase(), e)
  const supp = loadSuppression()
  const res = []
  for (const a of pick()) {
    try {
      await withAccount(a, async (c) => {
        const seqs = await c.searchRaw('INBOX', `SINCE ${since(DAYS)}`)
        const hs = await c.fetchHeaders('INBOX', newest(seqs, Math.max(LIMIT * 4, 100)))
        const hits = []
        for (const h of hs.reverse()) {
          const m = summarise(h)
          const known = written.get(m.from.email) || (supp.has(m.from.email) ? { to: m.from.email } : null)
          if (!known) continue
          m.pitchedAs = known.campaign || null
          m.pitchedAt = known.at || null
          m.replyToThread = !!(m.inReplyTo || m.references) || /^re:/i.test(m.subject)
          m.body = clip(plainBody(await c.fetchMessage('INBOX', h.seq)), BODIES ? 8000 : 700)
          m.intent = classify(m.subject, m.body)
          hits.push(m)
          if (hits.length >= LIMIT) break
        }
        res.push({ account: a.email, scanned: hs.length, replies: hits.length, messages: hits })
        log(`${a.email}: ${hits.length} reply/replies from addresses you have written to`)
      })
    } catch (e) { res.push({ account: a.email, error: e.message }) }
  }
  const all = res.flatMap((r) => r.messages || [])
  return {
    command: 'replies',
    days: DAYS,
    journalEntries: j.length,
    accounts: res,
    byIntent: tally(all.map((m) => m.intent)),
    note: 'A reply is solicited mail. Your answer does not need the cold-email footer or a hard close, but it does need a closing question.'
  }
}

/**
 * A first read of what the reply wants, so an unanswered price-ask cannot sit unseen.
 * Deliberately crude and never the last word: Claude reads the body itself. The
 * ordering matters, because an opt-out outranks everything else in the message.
 */
function classify(subject, body) {
  const t = `${subject}\n${body}`.toLowerCase()
  if (/\b(unsubscribe|remove me|stop writing|take me off|do not (contact|email)|not interested)\b/.test(t)) return 'opt_out'
  if (/\b(auto.?reply|out of (the )?office|on (annual )?leave|away until|undeliverable|delivery (has )?failed|mail delivery|address not found)\b/.test(t)) return 'auto_or_bounce'
  if (/\b(how much|what.{0,12}(cost|charge|price)|pricing|quote|rates?|budget|ballpark|estimate)\b/.test(t)) return 'price_ask'
  if (/\b(call|zoom|meet|chat|phone|schedule|calendar|book a time)\b/.test(t)) return 'wants_a_call'
  if (/\b(yes|let.s do it|sounds good|go ahead|interested|send (it|the|over)|i.d like|please do)\b/.test(t)) return 'positive'
  if (/\b(already have|we.re (all )?set|no thanks|not (right )?now|maybe later|not a priority|too expensive|can.t afford)\b/.test(t)) return 'objection'
  if (/\?/.test(body)) return 'question'
  return 'other'
}

const tally = (xs) => xs.reduce((a, x) => ({ ...a, [x]: (a[x] || 0) + 1 }), {})

/* ----------------------------------------------------------------- thread ---- */
/**
 * Everything exchanged with one address, across every configured account and every
 * mailbox that holds it: Inbox, Sent, Drafts, and the provider's All Mail if present.
 * This is the context a follow-up needs, and the reason not to draft one blind.
 */
async function thread() {
  const to = (arg('to') || '').trim().toLowerCase()
  if (!to.includes('@')) die('Need --to prospect@example.com')
  const res = []
  for (const a of pick()) {
    try {
      await withAccount(a, async (c) => {
        const drafts = await c.drafts().catch(() => '')
        const sent = await c.special('Sent')
        const all = await c.special('All')
        const boxes = [...new Set(['INBOX', sent, drafts, all].filter(Boolean))]
        const msgs = []
        for (const box of boxes) {
          // OR on both arms: their reply is FROM them, our pitch is TO them.
          const seqs = await c.searchRaw(box, `OR TO "${to}" FROM "${to}"`).catch(() => [])
          if (!seqs.length) continue
          const hs = await c.fetchHeaders(box, newest(seqs, 40))
          for (const h of hs) {
            const m = summarise(h)
            m.mailbox = box
            m.direction = m.from.email === a.email.toLowerCase() ? 'outbound' : (m.from.email === to ? 'inbound' : 'other')
            m.isDraft = box === drafts
            m.body = clip(plainBody(await c.fetchMessage(box, h.seq)), 8000)
            msgs.push(m)
          }
        }
        // Chronological, so the conversation reads as a conversation.
        msgs.sort((x, y) => new Date(x.date || 0) - new Date(y.date || 0))
        if (msgs.length) res.push({ account: a.email, mailboxes: boxes, messages: msgs })
        log(`${a.email}: ${msgs.length} message(s) with ${to}`)
      })
    } catch (e) { res.push({ account: a.email, error: e.message }) }
  }
  const flat = res.flatMap((r) => r.messages || [])
  const lastInbound = [...flat].reverse().find((m) => m.direction === 'inbound')
  return {
    command: 'thread',
    prospect: to,
    accounts: res,
    total: flat.length,
    inbound: flat.filter((m) => m.direction === 'inbound').length,
    outbound: flat.filter((m) => m.direction === 'outbound').length,
    pendingDrafts: flat.filter((m) => m.isDraft).length,
    lastInbound: lastInbound ? { date: lastInbound.date, subject: lastInbound.subject, intent: classify(lastInbound.subject, lastInbound.body) } : null,
    answerFrom: lastInbound ? res.find((r) => (r.messages || []).includes(lastInbound))?.account : null,
    note: 'Reply from the account that holds the thread, signed with that account name. Replying from a different inbox breaks the thread and reads as a different person.'
  }
}

/* ----------------------------------------------------------------- others ---- */
async function search() {
  const query = arg('query', '')
  if (!query) die(`Need --query with raw IMAP search criteria, e.g.\n  --query 'FROM "bandcamp"'\n  --query 'SUBJECT "quote" SINCE 1-Nov-2026'\n  --query 'TEXT "mailing list" UNSEEN'`)
  const box = arg('mailbox', 'INBOX')
  const res = []
  for (const a of pick()) {
    try {
      await withAccount(a, async (c) => {
        const seqs = await c.searchRaw(box, query)
        const hs = await c.fetchHeaders(box, newest(seqs, LIMIT))
        const msgs = []
        for (const h of hs.reverse()) {
          const m = summarise(h)
          if (BODIES) m.body = clip(plainBody(await c.fetchMessage(box, h.seq)), 4000)
          msgs.push(m)
        }
        res.push({ account: a.email, mailbox: box, matched: seqs.length, messages: msgs })
      })
    } catch (e) { res.push({ account: a.email, error: e.message }) }
  }
  return { command: 'search', query, accounts: res }
}

async function drafts() {
  const res = []
  for (const a of pick()) {
    try {
      await withAccount(a, async (c) => {
        const box = await c.drafts()
        const seqs = await c.searchRaw(box, 'ALL')
        const hs = await c.fetchHeaders(box, newest(seqs, LIMIT))
        const msgs = []
        for (const h of hs.reverse()) {
          const m = summarise(h)
          // Gmail stores CRLF. A check written against \n silently passes everything,
          // so normalise before anything inspects this text.
          m.body = clip(plainBody(await c.fetchMessage(box, h.seq)).replace(/\r\n/g, '\n'), BODIES ? 8000 : 900)
          msgs.push(m)
        }
        res.push({ account: a.email, mailbox: box, queued: seqs.length, messages: msgs })
        log(`${a.email}: ${seqs.length} draft(s) waiting for you to review and send`)
      })
    } catch (e) { res.push({ account: a.email, error: e.message }) }
  }
  return { command: 'drafts', accounts: res, note: 'Nothing here has been sent. You send each one yourself from your mail app.' }
}

async function contacted() {
  const to = (arg('to') || '').trim().toLowerCase()
  if (!to.includes('@')) die('Need --to prospect@example.com')
  const supp = loadSuppression().has(to)
  const j = readJournal().filter((e) => String(e.to || '').toLowerCase() === to)
  const res = []
  for (const a of pick()) {
    try {
      await withAccount(a, async (c) => {
        const sent = await c.special('Sent')
        const d = await c.drafts().catch(() => '')
        res.push({ account: a.email, inSent: await c.hasMailTo(sent, to), inDrafts: await c.hasMailTo(d, to) })
      })
    } catch (e) { res.push({ account: a.email, error: e.message }) }
  }
  const anywhere = supp || j.length > 0 || res.some((r) => r.inSent || r.inDrafts)
  return {
    command: 'contacted', prospect: to,
    onSuppressionList: supp, journalEntries: j.length, perAccount: res,
    contactedBefore: anywhere,
    verdict: anywhere ? 'Already contacted. Do not cold-pitch again: read the thread and follow up instead.' : 'No record of contact from this install.'
  }
}

const clip = (s, n) => (s && s.length > n ? `${s.slice(0, n)}\n...[truncated, ${s.length} chars total]` : s || '')

const COMMANDS = { inbox, replies, thread, search, drafts, contacted }

async function main() {
  const fn = COMMANDS[cmd]
  if (!fn) die(`Unknown command "${cmd}". One of: ${Object.keys(COMMANDS).join(', ')}.`)
  console.log(JSON.stringify(await fn(), null, 2))
}

const isMain = (url) => {
  try { return realpathSync(fileURLToPath(url)) === realpathSync(process.argv[1] || '') } catch { return false }
}
if (isMain(import.meta.url)) main().catch((e) => die(e.message))

export { classify, since }
