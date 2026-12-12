// The gate: decide whether a prospect may be written to at all.
//
// This runs before any research and before a word of copy is written, because the
// cheapest lead is the one you never research. It enforces four things, and each one
// was learned by getting it wrong at scale.
//
// TWO INDEPENDENT PAY SIGNALS. Public proof that money already moves through this
// prospect, from two sources that do not depend on each other. A free platform profile
// never counts, however active. The inversion that forces this: a segment that
// obviously "needs a website" is the segment with no money, measured on four separate
// platforms, while the segments with budget already have sites. Pitching need rather
// than evidence of spend is how a large send volume produces a handful of warm replies,
// a few price questions, and no closes at all.
//
// PROMINENCE. Any scraped pool contains the already-famous: sample a few hundred gated
// leads and expect household names, a major-label act and a well-known label. One of
// those is worse than wasted: it teaches the recipient that the sender is
// indiscriminate, and when several mailboxes share one reputation that cost is shared
// too. English Wikipedia is the free filter, and it is set to over-drop, because losing
// a real prospect costs one lead while writing to a major act costs standing.
//
// JURISDICTION. Some countries bar this email outright, and the check must be on two
// independent arms (where the business is, and what the business is), because either
// alone has holes.
//
// FAIL CLOSED, ALWAYS. A signal that could not be verified is absent, never assumed.
// Except for the prominence lookup, which fails OPEN: if Wikipedia cannot be reached,
// every lead is kept and the uncertainty is reported, because a network failure must
// not silently delete a pool.

import { readFileSync, realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { loadConfig } from './config.mjs'

/*
 * Countries where this kind of email is barred or effectively barred.
 *
 * Germany: UWG section 7 requires prior express consent for business email too, with no
 * B2B exemption. Netherlands: the Telecommunicatiewet applies the consent rule to legal
 * persons as well. UK: PECR reg 22 covers individual subscribers, and a sole trader or
 * unincorporated partnership is one, so a UK lead needs positive evidence of
 * incorporation rather than an assumption of it (see site.mjs ukIncorporation).
 */
export const BARRED = {
  DE: 'UWG §7 requires prior express consent for unsolicited email, business recipients included. No B2B exemption.',
  AT: 'TKG §174 mirrors the German rule: prior consent required.',
  NL: 'Telecommunicatiewet art. 11.7 applies the consent requirement to legal persons too.'
}

/**
 * Consent jurisdictions where a third-party source is not a basis to send.
 *
 * CASL allows implied consent where the recipient "has conspicuously published, or has
 * caused to be conspicuously published" the address. The CRTC held in Blackstone (2016)
 * that this is not a licence to contact any address found online, and the Federal Court
 * of Appeal held in CompuFinder (2020) that the sender carries the burden of showing the
 * recipient published it themselves — which it noted may be impossible when the
 * addresses came from third-party sources.
 *
 * An email tag on an OpenStreetMap node may have been added by a volunteer mapper. The
 * lead file cannot tell you which, so the source decides: their own site clears them,
 * a directory does not.
 */
export const NEEDS_FIRST_PARTY_SOURCE = {
  CA: 'CASL: implied consent needs the business to have published the address itself. CRTC Blackstone (2016) and FCA CompuFinder (2020) put that burden on the sender, and note that third-party sources may not discharge it.'
}

/** Sources that are the prospect publishing their own address. */
const FIRST_PARTY = /own site|their site|contact page|website|first.?party|site:|on their own/i

export const NEEDS_INCORPORATION_EVIDENCE = {
  GB: 'PECR reg 22 covers individual subscribers, and a UK sole trader or unincorporated partnership is one. Needs the business\'s own published company number.',
  UK: 'PECR reg 22 covers individual subscribers, and a UK sole trader or unincorporated partnership is one. Needs the business\'s own published company number.'
}

const COUNTRY_WORDS = {
  DE: /\b(germany|deutschland|berlin|münchen|munich|hamburg|köln|cologne|frankfurt|stuttgart|düsseldorf)\b/i,
  AT: /\b(austria|österreich|vienna|wien|salzburg|graz|innsbruck)\b/i,
  NL: /\b(netherlands|nederland|holland|amsterdam|rotterdam|utrecht|den haag|the hague|eindhoven)\b/i,
  GB: /\b(united kingdom|england|scotland|wales|northern ireland|london|manchester|birmingham|glasgow|edinburgh|bristol|leeds|liverpool)\b/i,
  // A bounding box crosses a border: a us-midwest OSM run returned Kitchener, Ontario.
  CA: /\b(canada|ontario|quebec|québec|alberta|manitoba|saskatchewan|british columbia|nova scotia|new brunswick|newfoundland|toronto|montreal|montréal|vancouver|calgary|edmonton|ottawa|winnipeg|kitchener|mississauga|hamilton, on)\b/i
}

const TLD_COUNTRY = { de: 'DE', at: 'AT', nl: 'NL', uk: 'GB', ca: 'CA' }

/**
 * Where is this prospect, on two independent arms?
 *
 * The domain's TLD and the text they wrote about themselves. Either alone has holes: a
 * German business on a .com is invisible to the first, and a business that never names
 * its city is invisible to the second. Any arm that says "barred" is enough.
 */
export function jurisdiction({ domain = '', country = '', text = '', source = '' } = {}) {
  const arms = []
  const explicit = String(country || '').trim().toUpperCase()
  if (explicit) arms.push({ arm: 'declared country', code: explicit === 'UK' ? 'GB' : explicit })

  const host = String(domain || '').replace(/^https?:\/\//i, '').split('/')[0].toLowerCase()
  const tld = host.split('.').pop()
  if (TLD_COUNTRY[tld]) arms.push({ arm: `.${tld} domain`, code: TLD_COUNTRY[tld] })

  for (const [code, re] of Object.entries(COUNTRY_WORDS)) {
    const m = String(text || '').match(re)
    if (m) arms.push({ arm: `the words "${m[0]}" on their own page`, code })
  }

  const codes = [...new Set(arms.map((a) => a.code))]
  const barred = codes.filter((c) => BARRED[c])
  const conditional = codes.filter((c) => NEEDS_INCORPORATION_EVIDENCE[c])

  if (barred.length) {
    return {
      ok: false, codes, arms,
      reason: `${barred.join(', ')}: ${barred.map((c) => BARRED[c]).join(' ')}`,
      suppress: true
    }
  }
  const firstPartyNeeded = codes.filter((c) => NEEDS_FIRST_PARTY_SOURCE[c])
  if (firstPartyNeeded.length && !FIRST_PARTY.test(String(source || ''))) {
    return {
      ok: false, codes, arms, conditional: true,
      reason: `${firstPartyNeeded.join(', ')}: ${firstPartyNeeded.map((c) => NEEDS_FIRST_PARTY_SOURCE[c]).join(' ')} This address came from "${source || 'an unrecorded source'}".`,
      resolveBy: 'Find the address published on the business\'s own site and record that as the source, or drop the lead.',
      suppress: false
    }
  }
  if (conditional.length) {
    return {
      ok: false, codes, arms, conditional: true,
      reason: `${conditional.join(', ')}: ${conditional.map((c) => NEEDS_INCORPORATION_EVIDENCE[c]).join(' ')}`,
      resolveBy: 'Run site.mjs ukIncorporation on their own site. A published company number clears them; nothing else does.',
      suppress: false
    }
  }
  return { ok: true, codes, arms, reason: codes.length ? `${codes.join(', ')}: no bar found` : 'no location evidence either way' }
}

/**
 * Count the pay signals a lead actually carries.
 *
 * `lead.signals` is a list of `{ name, evidence }`. A signal with no evidence string
 * does not count: "probably sells merch" is not a signal, and the whole point of the
 * gate is that every element of it was seen.
 */
export function paySignals(lead, cfg) {
  const q = cfg?.targeting?.qualification || {}
  const min = Number(q.min_pay_signals ?? 2)
  const defined = (q.pay_signals || []).map((s) => s.name).filter(Boolean)
  const never = (q.never_counts || []).map((s) => String(s).toLowerCase())

  /*
   * `signals` is the field; `pay_signals` is accepted because that is the name in the
   * configuration and reaching for it on a lead is the obvious mistake. Silently
   * reading neither reported "0 of 2 pay signals" about a lead carrying three.
   */
  const given = Array.isArray(lead.signals) ? lead.signals
    : Array.isArray(lead.pay_signals) ? lead.pay_signals
    : []
  const counted = []
  const rejected = []
  for (const s of given) {
    const name = typeof s === 'string' ? s : s?.name
    const evidence = typeof s === 'string' ? '' : s?.evidence
    if (!name) continue
    if (!evidence || !String(evidence).trim()) {
      rejected.push({ name, why: 'no evidence recorded: a signal you did not see does not count' })
      continue
    }
    if (never.some((n) => n && (String(name).toLowerCase().includes(n) || String(evidence).toLowerCase().includes(n)))) {
      rejected.push({ name, why: 'on the configured never_counts list' })
      continue
    }
    if (defined.length && !defined.includes(name)) {
      rejected.push({ name, why: `not one of this install's configured pay signals (${defined.join(', ')})` })
      continue
    }
    counted.push({ name, evidence: String(evidence) })
  }
  // Independence: two readings of the same source are one signal.
  const sources = new Set(counted.map((c) => c.name))
  return {
    ok: sources.size >= min,
    min,
    counted,
    rejected,
    distinct: sources.size,
    // True of this install, not of this lead: with nothing configured the gate accepts
    // any named signal, so it is a warning reported once and never a drop reason.
    unconfigured: !defined.length,
    reason: sources.size >= min
      ? `${sources.size} independent pay signals, each with evidence`
      : !given.length
        ? `no pay signals recorded on this lead (needs ${min}). Research has not run, or it wrote them where the gate does not read: the field is "signals".`
      : `${sources.size} of ${min} required pay signals. Public proof that money already moves is the gate; need is not a signal.`
  }
}

const WIKI_API = 'https://en.wikipedia.org/w/api.php'

/**
 * Drop the already-famous, 50 names a request, no key.
 *
 * Both the bare name and the disambiguated forms are looked up: a band called Daughters
 * has its article at "Daughters (band)", so checking the bare title alone misses it.
 *
 * FAILS OPEN. A network failure keeps every lead and says so in `errors`, because
 * silently emptying a pool is worse than one wasted send.
 */
export async function prominenceFilter(names, { disambiguators = ['band', 'musician', 'company'], fetchImpl = fetch } = {}) {
  const titles = []
  for (const n of names) {
    const base = String(n || '').trim()
    if (!base) continue
    titles.push(base)
    for (const d of disambiguators) titles.push(`${base} (${d})`)
  }
  const found = new Set()
  const errors = []
  for (let i = 0; i < titles.length; i += 50) {
    const batch = titles.slice(i, i + 50)
    const url = `${WIKI_API}?${new URLSearchParams({
      action: 'query', prop: 'extracts', exintro: '1', explaintext: '1',
      redirects: '1', format: 'json', formatversion: '2', titles: batch.join('|')
    })}`
    try {
      const res = await fetchImpl(url, {
        headers: { 'User-Agent': 'outreach-engine/1.0 (prominence filter; batch lookup; respects robot policy)' }
      })
      if (!res.ok) { errors.push(`HTTP ${res.status}`); continue }
      const j = await res.json()
      for (const p of j?.query?.pages || []) {
        if (p.missing || !p.extract) continue
        // The article's own title, less any disambiguator, is what matched.
        found.add(String(p.title).replace(/\s*\([^)]*\)\s*$/, '').toLowerCase())
      }
    } catch (e) {
      errors.push(String(e?.message || e))
    }
  }
  const prominent = names.filter((n) => found.has(String(n).trim().toLowerCase()))
  return {
    prominent,
    kept: names.filter((n) => !found.has(String(n).trim().toLowerCase())),
    errors,
    // Said out loud, because a silent empty result is the failure mode that matters.
    failedOpen: errors.length > 0,
    note: errors.length
      ? 'Wikipedia could not be reached for part of this batch, so those leads were KEPT. Re-run the filter before drafting.'
      : null
  }
}

/**
 * The whole gate for one lead, offline: no network, so it is safe to run on a big pool.
 *
 * Returns `{ pass, reasons }`. Prominence is separate because it needs the network and
 * batches far more efficiently across a pool than one lead at a time.
 */
export function gate(lead, cfg) {
  const reasons = []
  const pay = paySignals(lead, cfg)
  if (!pay.ok) reasons.push(pay.reason)

  const jur = jurisdiction({
    domain: lead.domain || lead.website,
    country: lead.country,
    // The city and postcode are the prospect's own words about where they are, and a
    // bounding box crosses borders: this is the second arm doing its job.
    text: [lead.text, lead.about, lead.city, lead.postcode, lead.street].filter(Boolean).join(' '),
    source: [lead.source, lead.source_detail].filter(Boolean).join(' ')
  })
  if (!jur.ok) reasons.push(jur.reason)

  /*
   * A disqualifier the research already found. site.mjs decides that a parked domain
   * or a developer's own site is not a prospect and returns `disqualified`; nothing
   * read it, so a salon whose site was a framework build — a technical owner, the
   * disqualifier every example config names — passed the gate on its pay signals.
   */
  const site = lead.research || lead.site || {}
  if (site.disqualified) {
    reasons.push(site.disqualified === 'technical owner'
      ? 'a technical owner: the site is a framework build, so they already own everything and will say so'
      : site.disqualified === 'parked'
        ? 'the domain is parked or empty, so there is no site to talk about'
        : `disqualified by research: ${site.disqualified}`)
  }
  if (site.readable === false) {
    reasons.push(`the site could not be read (${site.reason || 'unknown'}), so nothing about it can be claimed and there is no angle`)
  }

  // A configured disqualifier, matched against whatever the lead says about itself.
  const dq = (cfg?.targeting?.qualification?.disqualifiers || []).filter(Boolean)
  const blob = `${lead.name || ''} ${lead.text || ''} ${lead.about || ''}`.toLowerCase()
  const hit = dq.filter((d) => {
    const needle = String(d).toLowerCase().replace(/^(if|skip them if)\s+/, '').slice(0, 40)
    return needle.length > 6 && blob.includes(needle)
  })
  for (const h of hit) reasons.push(`configured disqualifier: ${h}`)

  if (!lead.email) reasons.push('no contact address: a prospect you cannot reach is not a lead')
  else {
    // Re-use the harvester's rule rather than a second opinion about addresses.
    if (/^(no-?reply|noreply|donotreply|postmaster|abuse)@/i.test(lead.email)) {
      reasons.push('the address is a no-reply mailbox')
    }
  }

  return { pass: reasons.length === 0, reasons, pay, jurisdiction: jur }
}

export const isMain = (url) => {
  try { return realpathSync(fileURLToPath(url)) === realpathSync(process.argv[1] || '') } catch { return false }
}

if (isMain(import.meta.url)) {
  const argv = process.argv.slice(2)
  const arg = (n, d) => { const i = argv.indexOf(`--${n}`); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : d }
  const file = argv.find((a) => !a.startsWith('--'))
  if (!file) {
    console.error('Usage: node qualify.mjs leads.json [--campaign name] [--out gated.json] [--prominence]')
    process.exit(1)
  }
  const cfg = loadConfig(arg('campaign'))
  const raw = JSON.parse(readFileSync(file, 'utf8'))
  const leads = Array.isArray(raw) ? raw : (raw.leads || [])

  const results = leads.map((l) => ({ lead: l, ...gate(l, cfg) }))
  let passed = results.filter((r) => r.pass)
  let prominence = null

  if (argv.includes('--prominence') && passed.length) {
    prominence = await prominenceFilter(passed.map((r) => r.lead.name).filter(Boolean))
    const drop = new Set(prominence.prominent.map((n) => String(n).toLowerCase()))
    for (const r of passed) {
      if (drop.has(String(r.lead.name || '').toLowerCase())) {
        r.pass = false
        r.reasons.push('has an English Wikipedia article: too established for a cold pitch')
      }
    }
    passed = passed.filter((r) => r.pass)
  }

  const out = {
    in: leads.length,
    passed: passed.length,
    dropped: results.length - passed.length,
    dropRate: leads.length ? `${Math.round(((results.length - passed.length) / leads.length) * 100)}%` : '0%',
    byReason: results.filter((r) => !r.pass).reduce((acc, r) => {
      // Cut on a word boundary: a reason sliced mid-word reads like a bug in the gate.
      const full = r.reasons[0] || 'unknown'
      const key = full.length <= 80 ? full : `${full.slice(0, 80).replace(/\s+\S*$/, '')}…`
      acc[key] = (acc[key] || 0) + 1
      return acc
    }, {}),
    prominence,
    warnings: [
      ...(results.some((r) => r.pay?.unconfigured)
        ? ['This install configures no pay_signals, so the gate counted any named signal with evidence. That is looser than the rule this gate exists to enforce: run onboard.mjs and name the signals that prove money moves in your market.']
        : [])
    ],
    note: 'A high drop rate is the gate working. Report it rather than loosening it.',
    leads: passed.map((r) => ({ ...r.lead, _gate: { pay: r.pay.counted, jurisdiction: r.jurisdiction.codes } }))
  }
  const outFile = arg('out')
  if (outFile) {
    const { writeFileSync } = await import('node:fs')
    writeFileSync(outFile, JSON.stringify(out, null, 2))
  }
  console.log(JSON.stringify({ ...out, leads: outFile ? `${passed.length} written to ${outFile}` : out.leads }, null, 2))
}
