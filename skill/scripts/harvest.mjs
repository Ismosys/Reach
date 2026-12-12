// Pull a contact address out of a page, and record where it was published.
//
// Two things make this more than a regex for '@'.
//
// PROVENANCE. Compliance rules in several jurisdictions turn on where an address was
// published and whether it was offered for this kind of contact. The footer of every
// cold email states that, so the statement has to be derived from the page rather than
// hardcoded: a hardcoded source line makes the claim false for every lead from elsewhere.
// Every address therefore comes back with the pattern that found it and the URL it was
// found on, and the caller writes the footer from that.
//
// OBFUSCATION. A large share of addresses are not in the markup as text.
// Cloudflare's email protection stores them XOR-encoded in a data-cfemail attribute,
// and a scan that ignores it undercounts badly: on one pool of sites with a particular
// builder, readable addresses went from a measured 4.3% to 41.9% once the decoder was
// added. Ten times the reachable leads from the same pool, from three lines of XOR.
//
// Staged, because the whole-document scans are the expensive ones and most pages are
// answered by the anchored patterns in milliseconds. Every quantifier is bounded: an
// unbounded one backtracks for seconds on a minified page.

import { realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

/** Assets and files that merely look like addresses. */
const JUNK = /\.(png|jpe?g|gif|svg|webp|css|js|woff2?|ico|mp3|mp4|pdf)$/i

/** Placeholders shipped by a theme, not a person's address. */
const BADLOC = /^(info|example|your|email|name|user|username|test|noreply|no-reply|donotreply|sentry|support)@(example|domain|email|yoursite|yourdomain|sentry|wix|squarespace)/i

/** Vendors, CDNs and schema namespaces: never the prospect. */
const BADDOM = /(sentry\.io|wixpress\.com|example\.(com|org|net)|domain\.com|email\.com|yourdomain|squarespace\.com|godaddy\.com|schema\.org|w3\.org|sentry-next|\.local|localhost|bandcamp\.com|wix\.com|weebly\.com|shopify\.com|cloudflare|jsdelivr|unpkg|gstatic|googleapis|fontawesome|typekit|bootstrapcdn|sentry\.wixpress)/i

/** The order they are tried in, which is also roughly how trustworthy each one is. */
export const SOURCES = ['mailto', 'cfemail', 'cf_url', 'json-ld', 'plaintext', 'meta', 'at_dot', 'at_only', 'js_concat']

/**
 * Cloudflare's email obfuscation: byte zero is the XOR key, the rest is the address.
 *
 * Three lines, and on one measured pool it was the difference between 4.3% of sites
 * having a readable address and 41.9%.
 */
export function cfDecode(hex) {
  const s = String(hex || '')
  if (!/^[0-9a-fA-F]+$/.test(s) || s.length < 4 || s.length % 2) return null
  const b = []
  for (let i = 0; i < s.length; i += 2) b.push(parseInt(s.slice(i, i + 2), 16))
  const key = b[0]
  let out = ''
  for (let i = 1; i < b.length; i++) {
    const c = b[i] ^ key
    if (c < 32 || c > 126) return null      // not printable ASCII: not an address
    out += String.fromCharCode(c)
  }
  return out
}

/**
 * Normalise one candidate, or reject it.
 *
 * The percent-decoding is not cosmetic. A mailto href is URL-encoded, so a newline or a
 * space inside it arrives as %0A or %20, and skipping the decode put an address like
 * "%20cw@band.com" into a real Drafts folder as a real recipient.
 */
export function cleanAddress(raw) {
  let e = String(raw || '').trim()
  e = e.replace(/^mailto:/i, '').split('?')[0]
  try { e = decodeURIComponent(e) } catch { /* a stray % is not fatal; keep it as it came */ }
  e = e.replace(/[\s ]+/g, '')                     // including the decoded %20 and %0A
  e = e.replace(/^[<"'(\[]+|[>"'),.;\]]+$/g, '').toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(e)) return null
  if (e.length > 90) return null
  // A surviving '%' means the decode above failed on malformed input. The character is
  // technically legal in a local part and almost never used, while a half-decoded
  // escape is exactly what put "%20cw@band.com" in a Drafts folder. Fail closed.
  if (e.includes('%')) return null
  if (JUNK.test(e) || BADLOC.test(e) || BADDOM.test(e)) return null
  return e
}

/**
 * Every address on the page, each with the pattern that found it.
 *
 * Returns `[{ email, source }]`, best source first. The caller picks, and writes the
 * provenance from `source` plus the page URL rather than from an assumption.
 */
export function harvest(html, { cap = 800_000 } = {}) {
  const page = String(html || '').slice(0, cap)   // an address is never past here
  const hits = new Map()
  const push = (raw, source) => {
    const e = cleanAddress(raw)
    if (!e) return
    if (!hits.has(e)) hits.set(e, source)
  }

  // Stage one: anchored on a literal, so there is nothing to backtrack over.
  for (const m of page.matchAll(/mailto:([^"'\s>]{3,160})/gi)) push(m[1], 'mailto')
  for (const m of page.matchAll(/data-cfemail=["']([0-9a-fA-F]{4,200})["']/gi)) {
    const d = cfDecode(m[1]); if (d) push(d, 'cfemail')
  }
  for (const m of page.matchAll(/\/cdn-cgi\/l\/email-protection#([0-9a-fA-F]{4,200})/gi)) {
    const d = cfDecode(m[1]); if (d) push(d, 'cf_url')
  }
  for (const m of page.matchAll(/["']email["']\s{0,3}:\s{0,3}["']([^"']{3,120})["']/gi)) push(m[1], 'json-ld')
  if (hits.size) return rank(hits)

  // Stage two: whole-document scans.
  for (const m of page.matchAll(/[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,80}\.[A-Za-z]{2,24}/g)) push(m[0], 'plaintext')
  for (const m of page.matchAll(/<meta[^>]{0,400}content=["']([^"']{0,200}@[^"']{0,200})["']/gi)) push(m[1], 'meta')
  if (hits.size) return rank(hits)

  // Stage three: hand-rolled obfuscation. Rare, and the costliest to look for.
  for (const m of page.matchAll(/([A-Za-z0-9._%+-]{1,64})\s{0,3}(?:\[at\]|\(at\)|&#64;|\sat\s)\s{0,3}([A-Za-z0-9.-]{1,80})\s{0,3}(?:\[dot\]|\(dot\)|\sdot\s)\s{0,3}([A-Za-z]{2,24})/gi)) {
    push(`${m[1]}@${m[2]}.${m[3]}`, 'at_dot')
  }
  for (const m of page.matchAll(/([A-Za-z0-9._%+-]{1,64})\s{0,3}(?:\[at\]|\(at\))\s{0,3}([A-Za-z0-9.-]{1,80}\.[A-Za-z]{2,24})/gi)) {
    push(`${m[1]}@${m[2]}`, 'at_only')
  }
  for (const m of page.matchAll(/["']([A-Za-z0-9._%+-]{1,64})["']\s{0,3}\+\s{0,3}["']@["']\s{0,3}\+\s{0,3}["']([A-Za-z0-9.-]{1,80}\.[A-Za-z]{2,24})["']/gi)) {
    push(`${m[1]}@${m[2]}`, 'js_concat')
  }
  return rank(hits)
}

function rank(hits) {
  return [...hits.entries()]
    .map(([email, source]) => ({ email, source }))
    .sort((a, b) => SOURCES.indexOf(a.source) - SOURCES.indexOf(b.source))
}

/** Relay and no-reply addresses that cannot receive a reply, or reach nobody who reads it. */
const RELAY = /@(anchor\.fm|spotify\.com|spotifyforcreators\.com|buzzsprout\.com|podbean\.com|libsyn\.com|spreaker\.com|redcircle\.com|acast\.com|megaphone\.fm|simplecast\.com|captivate\.fm|transistor\.fm|riverside\.fm|rss\.com)$|^(no-?reply|noreply|donotreply|postmaster|abuse|mailer-daemon)@/i

/**
 * Is this address worth writing to at all?
 *
 * Relay aliases are the trap worth naming: on one podcast pool 68% of the "owner"
 * addresses belonged to the hosting platform rather than the show, so two thirds of
 * that list was undeliverable before a word was written.
 */
export function deliverable(email) {
  const e = String(email || '').toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(e)) return { ok: false, reason: 'not an address' }
  if (RELAY.test(e)) return { ok: false, reason: 'platform relay or no-reply alias: reaches the host, not the prospect' }
  return { ok: true, reason: '' }
}

/**
 * Which addresses in a batch belong to somebody other than the prospect.
 *
 * An address that appears on two or more unrelated sites is an agency, a vendor, or the
 * developer who built them: checked by hand on 17 such addresses, 17 of 17 were. Writing
 * to one pitches the prospect's own supplier, and the "I noticed your site" opening is
 * then addressed to the person who made it.
 */
export function sharedAddresses(rows) {
  const byEmail = new Map()
  for (const r of rows) {
    const e = String(r.email || '').toLowerCase()
    if (!e) continue
    let host = String(r.domain || r.host || '')
    try { if (/^https?:/i.test(host)) host = new URL(host).hostname } catch { /* as given */ }
    host = host.replace(/^www\./i, '').toLowerCase()
    if (!host) continue
    if (!byEmail.has(e)) byEmail.set(e, new Set())
    byEmail.get(e).add(host)
  }
  const shared = []
  for (const [email, hosts] of byEmail) {
    // Same registrable-ish root is one owner with several hosts, not a shared vendor.
    const roots = new Set([...hosts].map((h) => h.split('.').slice(-2).join('.')))
    if (roots.size >= 2) shared.push({ email, sites: [...hosts].sort(), verdict: 'agency, vendor or the site developer: not the prospect' })
  }
  return shared.sort((a, b) => b.sites.length - a.sites.length)
}

export const isMain = (url) => {
  try { return realpathSync(fileURLToPath(url)) === realpathSync(process.argv[1] || '') } catch { return false }
}

if (isMain(import.meta.url)) {
  const args = process.argv.slice(2)
  if (!args.length) {
    console.error('Usage: node harvest.mjs <url> [url...]    addresses on each page, with provenance')
    process.exit(1)
  }
  const { readMany } = await import('./fetch.mjs')
  const pages = await readMany(args, { concurrency: Math.min(8, args.length) })
  const rows = pages.map((p) => {
    const found = p.html ? harvest(p.html) : []
    return {
      url: p.url,
      host: p.host,
      readable: p.reason === 'OK',
      reason: p.reason,
      addresses: found.map((f) => ({ ...f, ...deliverable(f.email) })),
      provenance: found.length ? `published on ${p.url} (found as ${found[0].source})` : null
    }
  })
  const shared = sharedAddresses(rows.flatMap((r) => r.addresses.map((a) => ({ email: a.email, domain: r.host }))))
  console.log(JSON.stringify({ pages: rows, sharedAcrossSites: shared }, null, 2))
}
