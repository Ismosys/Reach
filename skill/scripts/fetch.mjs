// One honest page reader for everything in this skill that reads a prospect's own site.
//
// Every factual claim in a cold email about somebody's website rests on this file, so it
// fails closed: a page it could not decode returns '' and the lead is dropped. It never
// returns a garbled body, because a garbled body silently becomes a factual claim. An
// unreadable page must cost a lead, never cost the truth.
//
// Three incidents are encoded here, each one a batch of false claims that went out.
//
// 1. COMPRESSION. A raw HTTPS request decompresses nothing, and plenty of servers
//    compress a response that never asked for it: measured, five of eighteen sites
//    under audit returned Content-Encoding: gzip unasked. Decoding deflate output as
//    text gives thousands of replacement characters, a string containing no <title>, no
//    </head> and no viewport, so the gate concluded the sites lacked all of them and
//    wrote emails saying so. Four firms and arts centres with perfectly good titles
//    were written up as "no title tag".
//
// 2. TRUNCATION. The read is capped, so a page can arrive incomplete, and an incomplete
//    page is indistinguishable from one that genuinely lacks what you looked for. 23
//    emails claimed an absence that was really a cut-off read. Every result therefore
//    carries `complete`, and an absence claim is only evidence when the closing tag that
//    would have held the proof was actually seen. Decompression uses Z_SYNC_FLUSH, which
//    returns everything it managed to inflate instead of rejecting a stream whose
//    trailer the cap removed.
//
// 3. EGRESS. A host that refuses this particular network looks exactly like a dead site.
//    Judging "no website" from one failed fetch produced a list of dead domains that
//    were live from anywhere else, and high concurrency produced more of them: 58 dead
//    at 32 parallel, 18 at 8. So liveness is judged by DNS, which does not care who is
//    asking, and the default concurrency is deliberately low.

import { request as httpsRequest } from 'node:https'
import { request as httpRequest } from 'node:http'
import { gunzipSync, inflateSync, inflateRawSync, constants as Z } from 'node:zlib'
import { resolve4, resolve6, resolveMx } from 'node:dns/promises'
import { isIP } from 'node:net'
import { realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

/** Honest: the two encodings this file can actually decode. */
export const ACCEPT_ENCODING = 'gzip, deflate'

/**
 * A descriptive agent, as the discovery rules require, carrying no personal detail of
 * the installer's. $OUTREACH_ENGINE_UA overrides it.
 */
export const UA = process.env.OUTREACH_ENGINE_UA ||
  'outreach-engine/1.0 (lead research; one page per site; respects robots)'

export const DEFAULT_CAP = 400_000
const DEFAULT_TIMEOUT = 25_000

/**
 * Bytes plus the Content-Encoding header -> text, or '' when it cannot be decoded.
 *
 * Z_SYNC_FLUSH is the point: a capped read cuts the stream before its trailer, which a
 * strict call rejects outright while this returns what it inflated.
 */
export function decodeBody(buf, contentEncoding) {
  const enc = String(contentEncoding || '').toLowerCase().trim()
  const opts = { finishFlush: Z.Z_SYNC_FLUSH }
  if (!enc || enc === 'identity' || enc === 'none') return buf.toString('utf8')
  try {
    if (enc === 'gzip' || enc === 'x-gzip') return gunzipSync(buf, opts).toString('utf8')
    if (enc === 'deflate') {
      try { return inflateSync(buf, opts).toString('utf8') }
      catch { return inflateRawSync(buf, opts).toString('utf8') }
    }
  } catch { return '' }
  // br, zstd or anything else we did not ask for and cannot decode. Refusing is the only
  // safe answer: returning those bytes as text is how incident 1 happened.
  return ''
}

/**
 * Did enough of the document arrive for an absence to mean anything?
 *
 * `head` gates any claim about the title, description or viewport; `body` gates a claim
 * about page content. An absence without the matching flag is not evidence.
 */
export function completeness(html) {
  return {
    head: /<\/head\s*>/i.test(html),
    body: /<\/body\s*>|<\/html\s*>/i.test(html)
  }
}

/** Does this name resolve? The only liveness test that is not about our own network. */
export async function resolves(host) {
  // An IP literal needs no DNS, and a resolver asked about one answers ENOTFOUND, which
  // would otherwise read as a dead name and let a reachable host be called dead.
  if (isIP(String(host || '').replace(/^\[|\]$/g, ''))) return true
  for (const fn of [resolve4, resolve6]) {
    try { const a = await fn(host); if (a && a.length) return true } catch { /* next */ }
  }
  return false
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

function once(url, { cap, timeout, redirect = 0 }) {
  return new Promise((done) => {
    let u
    try { u = new URL(url) } catch { return done({ ok: false, error: 'BAD_URL', url }) }
    const call = u.protocol === 'http:' ? httpRequest : httpsRequest
    const req = call(u, {
      method: 'GET',
      headers: { 'User-Agent': UA, 'Accept-Encoding': ACCEPT_ENCODING, Accept: 'text/html,*/*' },
      timeout
    }, (res) => {
      const code = res.statusCode || 0
      const loc = res.headers.location
      if ([301, 302, 303, 307, 308].includes(code) && loc && redirect < 4) {
        res.resume()
        let next
        try { next = new URL(loc, u).toString() } catch { next = null }
        return done(next ? { ok: false, redirectTo: next, status: code } : { ok: false, error: 'BAD_REDIRECT' })
      }
      const chunks = []
      let bytes = 0
      let capped = false
      let settled = false
      res.on('data', (d) => {
        bytes += d.length
        if (bytes <= cap) chunks.push(d)
        else if (!capped) { capped = true; chunks.push(d); res.destroy() }
      })
      const finish = () => {
        if (settled) return
        settled = true
        const raw = Buffer.concat(chunks)
        const html = decodeBody(raw, res.headers['content-encoding'])
        done({
          ok: true,
          status: code,
          url: u.toString(),
          bytes: raw.length,
          capped,
          encoding: res.headers['content-encoding'] || 'identity',
          contentType: res.headers['content-type'] || '',
          html,
          undecodable: raw.length > 0 && html === ''
        })
      }
      res.on('end', finish)
      res.on('close', finish)
      res.on('error', finish)
    })
    req.on('timeout', () => { req.destroy(); done({ ok: false, error: 'TIMEOUT', url: String(url) }) })
    req.on('error', (e) => done({ ok: false, error: e.code || 'NETWORK', url: String(url) }))
    req.end()
  })
}

/**
 * Read one page, honestly.
 *
 * `live` comes from DNS, so a host refusing this network is reported as live but unread
 * rather than dead. `reason` distinguishes the two, because "we could not read it" and
 * "it is not there" lead to different decisions and only one may be written in an email.
 */
/**
 * Who runs mail for this domain, from its MX records.
 *
 * qualification.md calls this the cheapest honest signal there is: an MX record alone
 * qualifies a large share of a business pool. A business that pays per seat for mail on
 * its own domain has a recurring bill and a finance process, which is the whole
 * question the gate is asking.
 *
 * `paid` is the claim, and it is deliberately conservative:
 *  - Google Workspace and Microsoft 365 are per-seat and have no free tier on a custom
 *    domain, so they are proof.
 *  - Zoho, Yandex and a few others have had free custom-domain tiers, so they are
 *    recorded as a provider but not counted as proof. A free tier proves use, not
 *    spending — the trap qualification.md names explicitly.
 *  - A registrar's default or parking MX is not a mail bill at all.
 *
 * @returns {Promise<{domain: string, mx: string[], provider: string|null, paid: boolean,
 *   why: string}>}
 */
export async function mailProvider(domain) {
  const d = String(domain || '').replace(/^www\./, '').trim().toLowerCase()
  if (!d) return { domain: d, mx: [], provider: null, paid: false, why: 'no domain given' }
  let mx = []
  try {
    mx = (await resolveMx(d)).sort((a, b) => a.priority - b.priority).map((r) => r.exchange.toLowerCase())
  } catch (e) {
    const code = e?.code || 'ERROR'
    return { domain: d, mx: [], provider: null, paid: false, why: `no MX record (${code}): mail is not hosted on this domain` }
  }
  if (!mx.length) return { domain: d, mx, provider: null, paid: false, why: 'no MX record: mail is not hosted on this domain' }
  /*
   * A null MX (RFC 7505) is a single empty or root exchange, and it is a declaration
   * that the domain accepts no mail at all — example.com publishes one. It is not an
   * unrecognised provider: anything sent to this domain bounces, so a lead resting on
   * an address here is not reachable however good it looks.
   */
  if (mx.every((x) => x === '' || x === '.')) {
    return { domain: d, mx, provider: null, paid: false, nullMx: true, why: 'a null MX (RFC 7505): this domain declares that it accepts no mail, so anything sent to it bounces' }
  }
  const joined = mx.join(' ')
  const PAID = [
    ['Google Workspace', /aspmx\.l\.google\.com|aspmx[0-9]?\.googlemail\.com|googlemail\.com$/],
    ['Microsoft 365', /\.mail\.protection\.outlook\.com|\.olc\.protection\.outlook\.com/],
    ['Fastmail', /messagingengine\.com/],
    ['Proton Mail', /protonmail\.ch|mail\.protonmail\.ch|protonmail\.com/],
    ['Rackspace', /emailsrvr\.com/],
    ['Mimecast', /mimecast\.com/],
    ['Barracuda', /barracudanetworks\.com/],
    ['Intermedia', /intermedia\.net/]
  ]
  // Real providers, but each has offered a free custom-domain tier at some point.
  const UNPAID_POSSIBLE = [
    ['Zoho', /zoho\.(?:com|eu)|zohomail/],
    ['Yandex', /mx\.yandex/],
    ['Mail.ru', /mx\.mail\.ru/],
    ['iCloud', /icloud\.com/],
    ['Migadu', /migadu\.com/]
  ]
  // Registrar defaults and parking: not a mail bill.
  const DEFAULTS = [
    ['GoDaddy (registrar default)', /secureserver\.net|domaincontrol\.com/],
    ['Namecheap (registrar default)', /registrar-servers\.com|privateemail\.com/],
    ['IONOS (registrar default)', /kundenserver\.de|1and1\.|ionos\./],
    ['parking', /mailerhost|no-?mail|localhost/]
  ]
  for (const [name, re] of PAID) {
    if (re.test(joined)) return { domain: d, mx, provider: name, paid: true, why: `MX points at ${name}, which is billed per seat on a custom domain` }
  }
  for (const [name, re] of UNPAID_POSSIBLE) {
    if (re.test(joined)) return { domain: d, mx, provider: name, paid: false, why: `MX points at ${name}, which has offered a free custom-domain tier: a provider, not proof of spending` }
  }
  for (const [name, re] of DEFAULTS) {
    if (re.test(joined)) return { domain: d, mx, provider: name, paid: false, why: `MX is ${name}: bundled with the domain, not a separate mail bill` }
  }
  // Mail on a host of their own is still somebody's bill, but not a nameable one.
  return { domain: d, mx, provider: 'self-hosted or unrecognised', paid: false, why: `MX is ${mx[0]}, which is not a provider this list recognises: check it by hand before counting it` }
}

export async function readPage(url, { cap = DEFAULT_CAP, timeout = DEFAULT_TIMEOUT, attempts = 2 } = {}) {
  let host = ''
  try { host = new URL(url).hostname } catch { /* reported below */ }
  if (!host) return { url, host: '', live: false, html: '', status: 0, reason: 'BAD_URL', complete: { head: false, body: false } }

  const live = await resolves(host)
  let last = null
  for (let i = 0; i < attempts; i++) {
    let target = url
    for (let hop = 0; hop < 5; hop++) {
      const r = await once(target, { cap, timeout, redirect: hop })
      if (r.redirectTo) { target = r.redirectTo; continue }
      last = r
      break
    }
    if (last && last.ok) break
    if (i + 1 < attempts) await sleep(600 * (i + 1))
  }

  if (!last || !last.ok) {
    return {
      url, host, live, html: '', status: 0,
      reason: live ? `UNREACHABLE_FROM_HERE:${last?.error || 'UNKNOWN'}` : 'DNS_NXDOMAIN',
      complete: { head: false, body: false }
    }
  }
  if (last.undecodable) {
    return { ...last, host, live, html: '', reason: `UNDECODABLE:${last.encoding}`, complete: { head: false, body: false } }
  }
  return { ...last, host, live, reason: 'OK', complete: completeness(last.html) }
}

/**
 * Read many pages at a low, fixed concurrency.
 *
 * Eight, not thirty-two. Raising it does not merely go faster: at 32 the same batch
 * reported 58 unreachable hosts and at 8 reported 18, so 40 of them were an artefact of
 * our own parallelism and would have become 40 false "your site is down" claims.
 */
export async function readMany(urls, { concurrency = 8, onEach, ...opts } = {}) {
  const out = new Array(urls.length)
  let next = 0
  const worker = async () => {
    for (;;) {
      const i = next++
      if (i >= urls.length) return
      out[i] = await readPage(urls[i], opts)
      if (onEach) onEach(out[i], i)
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, Math.min(concurrency, urls.length)) }, worker))
  return out
}

export const isMain = (url) => {
  try { return realpathSync(fileURLToPath(url)) === realpathSync(process.argv[1] || '') } catch { return false }
}

if (isMain(import.meta.url)) {
  const args = process.argv.slice(2).filter((a) => !a.startsWith('--'))
  if (!args.length) {
    console.error('Usage: node fetch.mjs <url> [url...]    reports how readable each page is')
    process.exit(1)
  }
  const results = await readMany(args, { concurrency: Math.min(8, args.length) })
  console.log(JSON.stringify(results.map((r) => ({
    url: r.url, host: r.host, live: r.live, status: r.status ?? 0, reason: r.reason,
    encoding: r.encoding ?? '', bytes: r.bytes ?? 0, capped: r.capped ?? false,
    complete: r.complete, chars: r.html.length
  })), null, 2))
}
