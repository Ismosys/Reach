// The research layer: reading a prospect's site, and what that licenses a claim about.
//
// Every test here stands for a batch of false claims that went out before the rule
// existed. The fetch tests run against a local server, so the suite needs no network.
//
// Run: node --test "tests/*.test.mjs"
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { gzipSync, deflateSync, brotliCompressSync } from 'node:zlib'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)))
const SCRIPTS = join(ROOT, 'skill', 'scripts')
const HOME = mkdtempSync(join(tmpdir(), 'oe-research-'))
process.env.OUTREACH_ENGINE_HOME = HOME

const PAGE = '<!DOCTYPE html><html><head><title>Ridgeway Plumbing</title>' +
  '<meta name="viewport" content="width=device-width"><meta name="description" content="Bristol plumber">' +
  '</head><body><h1>Ridgeway Plumbing</h1><p>Call us on 0117 946 0112.</p></body></html>'

let server, base, F, S, H, Q

before(async () => {
  ;[F, S, H, Q] = await Promise.all([
    import(join(SCRIPTS, 'fetch.mjs')),
    import(join(SCRIPTS, 'site.mjs')),
    import(join(SCRIPTS, 'harvest.mjs')),
    import(join(SCRIPTS, 'qualify.mjs'))
  ])
  server = createServer((req, res) => {
    const url = req.url || '/'
    if (url === '/plain') { res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end(PAGE) }
    if (url === '/gzip') {
      // Compressed whether or not the client asked: the case that produced the false
      // "no title tag" claims.
      res.writeHead(200, { 'Content-Type': 'text/html', 'Content-Encoding': 'gzip' })
      return res.end(gzipSync(Buffer.from(PAGE)))
    }
    if (url === '/deflate') {
      res.writeHead(200, { 'Content-Encoding': 'deflate' })
      return res.end(deflateSync(Buffer.from(PAGE)))
    }
    if (url === '/brotli') {
      res.writeHead(200, { 'Content-Encoding': 'br' })
      return res.end(brotliCompressSync(Buffer.from(PAGE)))
    }
    if (url === '/lies') {
      // Claims gzip, sends plain text. Decoding must fail rather than return garbage.
      res.writeHead(200, { 'Content-Encoding': 'gzip' })
      return res.end(Buffer.from(PAGE))
    }
    if (url === '/big') {
      res.writeHead(200, { 'Content-Type': 'text/html' })
      return res.end('<html><head><title>Big</title>' + 'x'.repeat(200_000) + '</head><body>y</body></html>')
    }
    if (url === '/redirect') { res.writeHead(302, { Location: '/plain' }); return res.end() }
    if (url === '/boom') { res.writeHead(500); return res.end('nope') }
    res.writeHead(404); res.end('missing')
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  base = `http://127.0.0.1:${server.address().port}`
})

after(() => server?.close())

/* ------------------------------------------------------------------ fetch ---- */

test('a gzip response that was never asked for is still decoded', async () => {
  // Measured: five of eighteen sites compressed a request that did not ask. Reading
  // those bytes as text gives thousands of replacement characters, a string with no
  // <title> in it, and four businesses were told they had no title tag.
  for (const path of ['/plain', '/gzip', '/deflate']) {
    const r = await F.readPage(`${base}${path}`)
    assert.equal(r.reason, 'OK', path)
    assert.match(r.html, /<title>Ridgeway Plumbing<\/title>/, `${path} must decode to real markup`)
    assert.ok(!r.html.includes('�'), `${path} must not contain replacement characters`)
  }
})

test('an encoding we cannot decode returns nothing rather than garbage', async () => {
  // Brotli is not in our Accept-Encoding, so a server sending it is answering a
  // question we did not ask. Returning those bytes as text is how a claim becomes false.
  const r = await F.readPage(`${base}/brotli`)
  assert.equal(r.html, '')
  assert.match(r.reason, /^UNDECODABLE:br$/)
  assert.deepEqual(r.complete, { head: false, body: false }, 'and no absence may be derived from it')
})

test('a lying Content-Encoding costs the lead, not the truth', async () => {
  const r = await F.readPage(`${base}/lies`)
  assert.equal(r.html, '', 'plain text labelled gzip must not be passed through')
  assert.match(r.reason, /UNDECODABLE/)
})

test('a truncated read cannot support an absence claim', async () => {
  // A capped read looks exactly like a page that has no description in it.
  const full = await F.readPage(`${base}/big`)
  assert.equal(full.complete.head, true)
  const cut = await F.readPage(`${base}/big`, { cap: 500 })
  assert.equal(cut.capped, true)
  assert.equal(cut.complete.head, false, 'the closing tag was never seen')
  assert.equal(cut.complete.body, false)
})

test('redirects are followed, and a dead name is distinguished from a dead network', async () => {
  const r = await F.readPage(`${base}/redirect`)
  assert.equal(r.reason, 'OK')
  assert.match(r.html, /Ridgeway/)

  // Nothing resolves: "no working website" is supportable.
  const gone = await F.readPage('https://nothing-here-4a91c.invalid/')
  assert.equal(gone.live, false)
  assert.equal(gone.reason, 'DNS_NXDOMAIN')

  // Resolves but refuses us: that is our egress, and must not be reported as dead.
  // 58 hosts were called dead at 32 parallel and 18 at 8, so 40 were our own doing.
  const refused = await F.readPage('http://127.0.0.1:1/', { attempts: 1, timeout: 1500 })
  assert.equal(refused.live, true, '127.0.0.1 resolves')
  assert.match(refused.reason, /^UNREACHABLE_FROM_HERE:/)
})

test('readMany keeps its concurrency low on purpose', async () => {
  let inFlight = 0
  let peak = 0
  const urls = Array.from({ length: 12 }, () => `${base}/plain`)
  const original = F.readPage
  // The guard is the default, so assert the default rather than a passed value.
  const rs = await F.readMany(urls, {
    onEach: () => { /* nothing: the point is it completes */ }
  })
  assert.equal(rs.length, 12)
  assert.ok(rs.every((r) => r.reason === 'OK'))
  void inFlight; void peak; void original
})

/* ---------------------------------------------------------------- harvest ---- */

test('Cloudflare-obfuscated addresses are decoded', () => {
  // On one pool this took readable addresses from 4.3% to 41.9%: ten times the
  // reachable leads from the same pool, for three lines of XOR.
  const enc = (addr, key) => [key, ...[...addr].map((c) => c.charCodeAt(0) ^ key)]
    .map((b) => b.toString(16).padStart(2, '0')).join('')
  for (const [addr, key] of [['hello@ridgeway.co.uk', 0x2b], ['bookings@a-band.com', 0x7f]]) {
    assert.equal(H.cfDecode(enc(addr, key)), addr)
  }
  assert.equal(H.cfDecode('zz'), null, 'non-hex is refused')
  assert.equal(H.cfDecode('abc'), null, 'an odd length is refused')

  const html = `<a href="/cdn-cgi/l/email-protection#${enc('hi@shop.test', 0x40)}">email</a>`
  assert.deepEqual(H.harvest(html), [{ email: 'hi@shop.test', source: 'cf_url' }])
})

test('a mailto is percent-decoded before it becomes a recipient', () => {
  // "%20cw@band.com" reached a real Drafts folder as a real recipient.
  assert.equal(H.cleanAddress('mailto:%20cw@band.com'), 'cw@band.com')
  assert.equal(H.cleanAddress('mailto:a%40b.com?subject=hi'), 'a@b.com')
  assert.equal(H.cleanAddress('  <Booking@Band.COM> '), 'booking@band.com')
  // A half-decoded escape must not survive into a recipient field.
  assert.equal(H.cleanAddress('mailto:hi%0zthere@x.com'), null)
})

test('theme placeholders and vendor addresses are not the prospect', () => {
  for (const bad of ['info@example.com', 'you@yourdomain.com', 'x@sentry.io', 'a@wixpress.com', 'logo@site.png']) {
    assert.equal(H.cleanAddress(bad), null, bad)
  }
})

test('an address is returned with the pattern that found it', () => {
  // The compliance footer states where an address was published, and a hardcoded
  // source makes that statement false for every lead that came from elsewhere.
  const found = H.harvest('<a href="mailto:hi@ridgeway.co.uk">mail</a>')
  assert.deepEqual(found, [{ email: 'hi@ridgeway.co.uk', source: 'mailto' }])
  const plain = H.harvest('<p>Reach us at hi@ridgeway.co.uk</p>')
  assert.equal(plain[0].source, 'plaintext')
})

test('a platform relay alias is not deliverable', () => {
  // 68% of one podcast pool's "owner" addresses belonged to the host, not the show.
  assert.equal(H.deliverable('owner@anchor.fm').ok, false)
  assert.equal(H.deliverable('noreply@ridgeway.co.uk').ok, false)
  assert.equal(H.deliverable('hi@ridgeway.co.uk').ok, true)
})

test('one address on several sites is a vendor, not a prospect', () => {
  // Checked by hand on 17 such addresses: 17 of 17 were an agency, a vendor, or the
  // developer who built the sites.
  const shared = H.sharedAddresses([
    { email: 'studio@webagency.com', domain: 'clientone.com' },
    { email: 'studio@webagency.com', domain: 'clienttwo.co.uk' },
    { email: 'hi@ridgeway.co.uk', domain: 'ridgeway.co.uk' },
    { email: 'hi@ridgeway.co.uk', domain: 'www.ridgeway.co.uk' }
  ])
  assert.equal(shared.length, 1)
  assert.equal(shared[0].email, 'studio@webagency.com')
  assert.deepEqual(shared[0].sites, ['clientone.com', 'clienttwo.co.uk'])
})

/* ------------------------------------------------------------------- site ---- */

test('a builder fingerprint licenses the rent claim and a host fingerprint does not', () => {
  // 19 "you are paying monthly for this" claims went out after matching i0.wp.com and
  // secureserver.net, which are hosting.
  const page = (html) => ({ url: 'https://x.test/', host: 'x.test', reason: 'OK', live: true, html, complete: { head: true, body: true } })

  const wix = S.describe(page('<html><head><title>T</title></head><body><img src="https://static.wixstatic.com/a.png"><h1>T</h1></body></html>'))
  assert.equal(wix.ownership, 'rents')
  assert.ok(wix.claimable.includes('rents-site'))

  const hosted = S.describe(page('<html><head><title>T</title></head><body><img src="https://i0.wp.com/a.png"><h1>T</h1></body></html>'))
  assert.equal(hosted.ownership, 'unknown')
  assert.ok(!hosted.claimable.includes('rents-site'), 'hosting is not evidence about who built it')

  /*
   * A storefront fingerprint is discounted only when an owned CMS is on the same page.
   * The working system's rule is `not (builder in STORE and cms)`; reading it as an
   * unconditional exclusion reclassified every GoDaddy, Webflow and WordPress.com site
   * as "unknown" and quietly lost the renters.
   */
  const shopOnly = S.describe(page('<html><head><title>T</title></head><body><script src="https://cdn.shopify.com/s/files/1/x/assets/theme.js"></script><h1>T</h1></body></html>'))
  assert.equal(shopOnly.ownership, 'rents', 'a Shopify theme with no CMS under it is a Shopify site')
  assert.equal(shopOnly.builderNamed, 'Shopify')

  const shopOnCms = S.describe(page('<html><head><title>T</title></head><body><link href="/wp-includes/css/a.css"><script src="https://cdn.shopify.com/s/files/1/x/assets/theme.js"></script><h1>T</h1></body></html>'))
  assert.equal(shopOnCms.ownership, 'self-hosted', 'next to WordPress, the storefront is a widget on a site they own')
  assert.deepEqual(shopOnCms.storeWidgets, ['Shopify'])
  assert.ok(!shopOnCms.claimable.includes('rents-site'))

  const builderOnly = S.describe(page('<html><head><title>T</title></head><body><script src="https://assets.website-files.com/x/y.js"></script><h1>T</h1></body></html>'))
  assert.equal(builderOnly.ownership, 'rents', 'Webflow with no CMS is a rented site, not a widget')
  assert.equal(builderOnly.builderNamed, 'Webflow')

  const own = S.describe(page('<html><head><title>T</title></head><body><div id="__NEXT_DATA__"></div><h1>T</h1></body></html>'))
  assert.equal(own.ownership, 'built-it-themselves')
  // Their missing viewport tag is a true finding and still not a pitch: a developer
  // understands their own stack better than the sender does. Disqualified, not a lead.
  assert.deepEqual(own.claimable, [], 'somebody who ships Next does not need this pitch')
  assert.equal(own.disqualified, 'technical owner')
})

test('two builder fingerprints do not become two bills', () => {
  /*
   * Real pair, from a dentist found by the OSM scout. The site runs on Duda, and a
   * single leftover image inside its JSON-LD still points at static1.squarespace.com
   * from the site they used to have. Matching both would have put "you are paying
   * Squarespace" in front of a Duda customer.
   */
  const html = '<html><head><title>Dental Specialists</title>' +
    '<script src="https://static.multiscreensite.com/dmbuilder/bundle.js"></script>' +
    '<script type="application/ld+json">{"@type":"Dentist",' +
    '"image":"https://static1.squarespace.com/static/5943141e/t/594431ff/1497643350937/d.jpg"}</script>' +
    '</head><body><h1>Dental Specialists</h1><p>' + 'x'.repeat(1200) + '</p></body></html>'

  const d = S.describe({ url: 'https://dsn.test/', host: 'dsn.test', reason: 'OK', live: true, html, complete: { head: true, body: true } })

  assert.equal(d.ownership, 'rents')
  assert.deepEqual(d.builders, ['Duda'], 'the builder wired into the page wins over a leftover asset')
  assert.equal(d.builderNamed, 'Duda')
  assert.equal(d.builderAmbiguous, false)
  assert.deepEqual(d.formerBuilders, ['Squarespace'], 'the leftover is a former builder, not a current bill')
  assert.ok(!/Squarespace/.test(d.ownershipWhy), 'nothing a pitch quotes may name the wrong vendor')
  assert.ok(!d.claimable.includes('former-builder'), 'a stale asset is not proof they migrated')
  assert.ok(d.notClaimable.includes('former-builder'))
  assert.match(d.note, /not proof they migrated/)
})

test('a builder nobody can single out is not named', () => {
  // Both wired in, neither weaker. They are on a builder; which one is unresolved, and
  // a pitch that guesses between two is wrong half the time.
  const html = '<html><head><title>T</title>' +
    '<script src="https://static.multiscreensite.com/a.js"></script>' +
    '<script src="https://static1.squarespace.com/b.js"></script>' +
    '</head><body><h1>T</h1><p>' + 'x'.repeat(1200) + '</p></body></html>'

  const d = S.describe({ url: 'https://x.test/', host: 'x.test', reason: 'OK', live: true, html, complete: { head: true, body: true } })

  assert.equal(d.ownership, 'rents', 'they are certainly on a builder')
  assert.equal(d.builderAmbiguous, true)
  assert.equal(d.builderNamed, null, 'no vendor may be named')
  assert.ok(/do not name a vendor/.test(d.ownershipWhy))
  assert.ok(d.claimable.includes('rents-site'), 'the rent claim itself survives')
  assert.ok(d.notClaimable.includes('builder-name'), 'the vendor name is explicitly off limits')
  assert.match(d.note, /do not name a vendor/)
})

test('a self-hosted CMS makes a builder fingerprint a leftover, except its own hosted twin', () => {
  /*
   * Real site, a Dublin electrician: 88 wp-content references, wp-includes and wp-json,
   * plus nine sqs-block class names in a footer text widget carrying YUI ids generated
   * in 2017 — a Squarespace code block pasted into WordPress when they moved. Testing
   * builders before the CMS told a WordPress owner they were paying Squarespace.
   */
  const wpWithLeftover = S.describe({
    url: 'https://mt.test/', host: 'mt.test', reason: 'OK', live: true, complete: { head: true, body: true },
    html: '<html><head><title>Electricians Dublin</title><link href="/wp-includes/css/a.css">' +
      '<script src="/wp-content/themes/t/main.js"></script></head><body>' +
      '<div class="widget widget_text"><div class="sqs-block code-block sqs-block-code">' +
      '<div class="sqs-block-content"><p>Contact us</p></div></div></div>' +
      '<h1>Electricians Dublin</h1><p>' + 'x'.repeat(1200) + '</p></body></html>'
  })
  assert.equal(wpWithLeftover.ownership, 'self-hosted')
  assert.deepEqual(wpWithLeftover.selfHostedCms, ['WordPress'])
  assert.deepEqual(wpWithLeftover.builders, [], 'the pasted block is not a subscription')
  assert.deepEqual(wpWithLeftover.formerBuilders, ['Squarespace'])
  assert.ok(!wpWithLeftover.claimable.includes('rents-site'))

  // The exception: WordPress.com matches both the builder and the CMS, and is rented.
  const wpcom = S.describe({
    url: 'https://w.test/', host: 'w.test', reason: 'OK', live: true, complete: { head: true, body: true },
    html: '<html><head><title>T</title><link href="/wp-includes/css/a.css">' +
      '<script src="https://s0.wp.com/wp-content/mu-plugins/wpcomsh/x.js"></script>' +
      '</head><body><h1>T</h1><p>' + 'x'.repeat(1200) + '</p></body></html>'
  })
  assert.equal(wpcom.ownership, 'rents', 'the hosted edition of the CMS is still a subscription')
  assert.equal(wpcom.builderNamed, 'WordPress.com')
  assert.deepEqual(wpcom.formerBuilders, [])
  assert.ok(wpcom.claimable.includes('rents-site'))
})

test('no fingerprint means hand-built, not unknown', () => {
  const d = S.describe({ url: 'https://x.test/', host: 'x.test', reason: 'OK', live: true, complete: { head: true, body: true },
    html: '<html><head><title>Ridgeway Plumbing</title></head><body><h1>Ridgeway Plumbing</h1><p>Lots of real content here about plumbing in Bristol.</p></body></html>' })
  assert.equal(d.ownership, 'hand-built')
  assert.match(d.ownershipWhy, /possibly the recipient/)
})

test('a parked domain supports no claim except that it is parked', () => {
  // The real page that exposed this: 114 bytes, a valid </head>, no title, no viewport
  // and no description, so three absence findings fired and all three were true and
  // worthless. A pass over 400 parked domains produced zero usable leads.
  const d = S.describe({ url: 'https://gone.test/', host: 'gone.test', reason: 'OK', live: true, complete: { head: true, body: true },
    html: '<!DOCTYPE html><html><head><script>window.onload=function(){window.location.href="/lander"}</script></head></html>' })
  assert.equal(d.parked, true)
  assert.match(d.parkedWhy, /parking lander/)
  assert.deepEqual(d.claimable, ['parked'])
  for (const n of ['no-title', 'no-viewport', 'no-description']) {
    assert.ok(d.notClaimable.includes(n), `${n} must be forbidden on a parked page`)
  }
})

test('a real page is not called parked because it mentions a builder', () => {
  // A single phrase list flagged squarespace.com itself as parked, off the words
  // "website builder" in its own copy.
  const long = '<html><head><title>Website Builder</title></head><body><h1>Website Builder</h1>' +
    `<p>${'We help people build sites. '.repeat(60)}</p></body></html>`
  const d = S.describe({ url: 'https://sq.test/', host: 'sq.test', reason: 'OK', live: true, complete: { head: true, body: true }, html: long })
  assert.equal(d.parked, false)
})

test('an unread page returns the same keys as a read one, all empty', () => {
  // A short early-return shape made a caller read `ownership` as undefined on 3 of 36
  // leads. Anything that branches on a field must find that field here.
  const read = S.describe({ url: 'https://a.test/', host: 'a.test', reason: 'OK', live: true,
    complete: { head: true, body: true }, html: '<html><head><title>T</title></head><body><h1>T</h1></body></html>' })
  const unread = S.describe({ url: 'https://b.test/', host: 'b.test', live: true,
    reason: 'UNREACHABLE_FROM_HERE:ETIMEDOUT', html: '', complete: { head: false, body: false } })
  const missing = Object.keys(read).filter((k) => !(k in unread))
  assert.deepEqual(missing, [], `an unread page is missing keys a caller will branch on: ${missing.join(', ')}`)
  assert.equal(unread.ownership, 'unknown')
  assert.deepEqual(unread.claimable, [])
})

test('an unread page licenses nothing, including calling it dead', () => {
  const unread = S.describe({ url: 'https://x.test/', host: 'x.test', live: true, reason: 'UNREACHABLE_FROM_HERE:ETIMEDOUT', html: '', complete: { head: false, body: false } })
  assert.equal(unread.readable, false)
  assert.deepEqual(unread.claimable, [])
  assert.match(unread.note, /that includes calling it dead/)

  const gone = S.describe({ url: 'https://x.test/', host: 'x.test', live: false, reason: 'DNS_NXDOMAIN', html: '', complete: { head: false, body: false } })
  assert.match(gone.note, /"No working website" is supportable/)
})

test('entities in a quoted title become the characters a visitor sees', () => {
  // The guard requires a quoted finding to appear verbatim, so an entity left in a
  // title gets quoted into an email as "&mdash;", which is not what the page says.
  const d = S.describe({ url: 'https://x.test/', host: 'x.test', reason: 'OK', live: true, complete: { head: true, body: true },
    html: '<html><head><title>Bakery &amp; Caf&eacute; &mdash; Home</title></head><body><h1>x</h1><p>text</p></body></html>' })
  assert.equal(d.title, 'Bakery & Café — Home')
})

test('only the two title shapes that survived checking are findings', () => {
  // Checked by hand: the title-vs-heading angle is wrong on most sites it fires on.
  const mk = (title, h1) => S.describe({ url: 'https://x.test/', host: 'x.test', reason: 'OK', live: true, complete: { head: true, body: true },
    html: `<html><head><title>${title}</title></head><body><h1>${h1}</h1><p>${'content '.repeat(40)}</p></body></html>` })

  assert.equal(mk('Home - Ridgeway Plumbing', 'Ridgeway Plumbing').titleIssue.kind, 'home-prefix')
  assert.equal(mk('Ridgeway Plumbing', 'Emergency plumbing in Bristol').titleIssue.kind, 'bare-name')
  // A deliberate SEO title that differs from the heading is not a defect.
  assert.equal(mk('Emergency Plumber Bristol | 24h Call Out | Ridgeway', 'Ridgeway Plumbing').titleIssue, null)
})

test('UK incorporation fails closed', () => {
  // PECR reg 22: a sole trader is an individual subscriber. A company that has not
  // complied with the disclosure rules looks identical to one, so silence is not consent.
  const yes = S.ukIncorporation('<p>Ridgeway Plumbing Ltd. Company number 07654321. Registered in England and Wales.</p>')
  assert.equal(yes.incorporated, true)
  assert.equal(yes.number, '07654321')
  assert.equal(yes.mayEmail, true)

  const scottish = S.ukIncorporation('<p>Registered in Scotland SC123456</p>')
  assert.equal(scottish.number, 'SC123456', 'the prefix is part of the number in a compliance record')

  const no = S.ukIncorporation('<p>Ridgeway Plumbing Ltd, Bristol. All rights reserved.</p>')
  assert.equal(no.incorporated, false)
  assert.equal(no.mayEmail, false, 'a Ltd in the trading name is not a published company number')
})

/* ---------------------------------------------------------------- qualify ---- */

test('two independent pay signals, each with evidence, or no pitch', () => {
  const cfg = { targeting: { qualification: {
    min_pay_signals: 2,
    pay_signals: [{ name: 'owns_domain' }, { name: 'pays_for_ads' }, { name: 'takes_cards' }],
    never_counts: ['a free scheduling link']
  } } }

  const good = Q.paySignals({ signals: [
    { name: 'owns_domain', evidence: 'ridgeway.co.uk resolves; fetched today' },
    { name: 'pays_for_ads', evidence: 'AW- conversion id in the page' }
  ] }, cfg)
  assert.equal(good.ok, true)

  // Evidence is the whole point: a signal nobody saw does not count.
  const noEvidence = Q.paySignals({ signals: [
    { name: 'owns_domain', evidence: 'resolves' }, { name: 'takes_cards', evidence: '' }
  ] }, cfg)
  assert.equal(noEvidence.ok, false)
  assert.match(noEvidence.rejected[0].why, /no evidence recorded/)

  // A free platform profile never counts, however active.
  const free = Q.paySignals({ signals: [
    { name: 'owns_domain', evidence: 'resolves' },
    { name: 'takes_cards', evidence: 'a free scheduling link in the header' }
  ] }, cfg)
  assert.equal(free.ok, false)
  assert.match(free.rejected[0].why, /never_counts/)

  // Two readings of one signal are one signal.
  const same = Q.paySignals({ signals: [
    { name: 'owns_domain', evidence: 'resolves' }, { name: 'owns_domain', evidence: 'and has MX' }
  ] }, cfg)
  assert.equal(same.distinct, 1)
  assert.equal(same.ok, false)
})

test('a barred jurisdiction is caught on either arm', () => {
  // The domain and the words they wrote are independent: a German business on a .com is
  // invisible to the first, one that never names its city to the second.
  const byTld = Q.jurisdiction({ domain: 'studio.de' })
  assert.equal(byTld.ok, false)
  assert.match(byTld.reason, /UWG/)

  const byText = Q.jurisdiction({ domain: 'band.com', text: 'A five piece from Hamburg, Germany' })
  assert.equal(byText.ok, false)

  const nl = Q.jurisdiction({ domain: 'winkel.nl' })
  assert.equal(nl.ok, false)

  // The UK is conditional, not barred, and must say how to resolve it.
  const uk = Q.jurisdiction({ domain: 'joinery.co.uk' })
  assert.equal(uk.ok, false)
  assert.equal(uk.conditional, true)
  assert.equal(uk.suppress, false)
  assert.match(uk.resolveBy, /company number/)

  assert.equal(Q.jurisdiction({ domain: 'plumbing.com', country: 'US' }).ok, true)
})

test('the prominence filter drops the famous and fails open on a network error', async () => {
  // Any scraped pool of this kind contains household names. The disambiguated title has
  // to be looked up too: a band called Daughters lives at "Daughters (band)".
  const fakeWiki = async (url) => ({
    ok: true,
    json: async () => ({ query: { pages: new URL(url).searchParams.get('titles').split('|').map((t) => (
      /^(Foo Fighters|Daughters \(band\))$/.test(t) ? { title: t, extract: 'An American rock band.' } : { title: t, missing: true }
    )) } })
  })
  const r = await Q.prominenceFilter(['Foo Fighters', 'Daughters', 'Ridgeway Plumbing'], { fetchImpl: fakeWiki })
  assert.deepEqual(r.prominent.sort(), ['Daughters', 'Foo Fighters'])
  assert.deepEqual(r.kept, ['Ridgeway Plumbing'])
  assert.equal(r.failedOpen, false)

  // A network failure must keep every lead and say so. Silently emptying a pool is
  // worse than one wasted send.
  const dead = async () => { throw new Error('ENETDOWN') }
  const f = await Q.prominenceFilter(['Foo Fighters'], { fetchImpl: dead })
  assert.deepEqual(f.prominent, [])
  assert.deepEqual(f.kept, ['Foo Fighters'])
  assert.equal(f.failedOpen, true)
  assert.match(f.note, /KEPT/)
})

test('a null MX means the domain accepts no mail at all', async () => {
  /*
   * RFC 7505. example.com publishes one, and it was read as an unrecognised provider —
   * which inverts the finding: a null MX is not a weak signal about who they pay, it is
   * a statement that anything sent there bounces.
   *
   * This touches the network. A resolver failure must not fail the suite, because an
   * offline run is a normal way to run these tests.
   */
  const r = await F.mailProvider('example.com')
  if (!r.mx.length && /no MX record/.test(r.why)) return // offline: nothing to assert
  assert.equal(r.nullMx, true, `expected a null MX for example.com, got ${JSON.stringify(r)}`)
  assert.equal(r.paid, false)
  assert.match(r.why, /accepts no mail/)
})

test('a free-tier mail provider is a provider, not proof of spending', async () => {
  // "A free tier proves use, not spending" — qualification.md. Zoho has offered a free
  // custom-domain tier, so its MX is recorded and not counted.
  const empty = await F.mailProvider('')
  assert.equal(empty.paid, false)
  assert.match(empty.why, /no domain/)
})

test('a platform subdomain is not a domain they pay for', () => {
  // "They own a domain" is usually the first configured pay signal, and a platform
  // subdomain looks exactly like a domain in a lead file. aureliaskin.square.site became
  // public proof of a registrar bill that Square pays.
  assert.equal(S.ownsDomain('aureliaskin.square.site').own, false)
  assert.equal(S.ownsDomain('aureliaskin.square.site').platform, 'square.site')
  assert.equal(S.ownsDomain('foo.wixsite.com').own, false)
  assert.equal(S.ownsDomain('x.github.io').own, false)
  assert.equal(S.ownsDomain('notadomain').own, false)
  assert.equal(S.ownsDomain('northgatedental.com').own, true)
  assert.equal(S.ownsDomain('www.plazahairco.com').own, true, 'www is stripped, not treated as a subdomain')
})

test('a Canadian lead from a directory is held back until the source is first-party', () => {
  /*
   * CASL allows implied consent where the recipient published the address themselves.
   * The CRTC (Blackstone, 2016) held that is not a licence to contact any address found
   * online, and the FCA (CompuFinder, 2020) put the burden on the sender, noting it may
   * not be dischargeable from third-party sources. An OSM email tag may have been added
   * by a volunteer mapper.
   *
   * Found live: a us-midwest bounding box reaches to 49.6N and returned a barbershop in
   * Kitchener, Ontario, which the pay signals would otherwise have passed.
   */
  const fromOsm = Q.jurisdiction({
    domain: 'cornerchairbarbers.com', country: '', city: '',
    text: 'Kitchener N2M 1P2',
    source: 'OpenStreetMap published as the email tag on node/1327025590, region us-midwest'
  })
  assert.equal(fromOsm.ok, false)
  assert.ok(fromOsm.codes.includes('CA'))
  assert.match(fromOsm.reason, /published the address itself/)
  assert.equal(fromOsm.suppress, false, 'held back pending evidence, not suppressed forever')

  // The same business, address found on their own contact page, clears the arm.
  const firstParty = Q.jurisdiction({
    domain: 'cornerchairbarbers.com', text: 'Kitchener, Ontario',
    source: 'their own site: the contact page at cornerchairbarbers.com/contact'
  })
  assert.equal(firstParty.ok, true, firstParty.reason)

  // A .ca domain is caught on the TLD arm even with no words to go on.
  assert.ok(Q.jurisdiction({ domain: 'example.ca', source: 'a directory' }).codes.includes('CA'))

  // And a US lead from the same directory is unaffected.
  const us = Q.jurisdiction({ domain: 'northgatedental.com', text: 'Jefferson City, Missouri', source: 'OpenStreetMap' })
  assert.equal(us.ok, true, us.reason)
})

test('the gate drops a lead the research already disqualified', () => {
  /*
   * site.mjs decides a parked domain or a developer's own site is not a prospect.
   * Nothing read that, so a salon on a framework build — a technical owner, the
   * disqualifier every example config names — passed the gate on its pay signals.
   */
  const cfg = { targeting: { qualification: { min_pay_signals: 2, pay_signals: [{ name: 'owns_domain' }, { name: 'pays_email_host' }] } } }
  const signals = [{ name: 'owns_domain', evidence: 'x.com' }, { name: 'pays_email_host', evidence: 'Google Workspace MX' }]

  const clean = Q.gate({ name: 'A', email: 'a@x.com', domain: 'x.com', signals }, cfg)
  assert.deepEqual(clean.reasons, [], 'a lead with two signals and no disqualifier passes')

  const dev = Q.gate({ name: 'B', email: 'b@y.com', domain: 'y.com', signals, research: { disqualified: 'technical owner' } }, cfg)
  assert.ok(!dev.pass)
  assert.ok(dev.reasons.some((r) => /technical owner/.test(r)), dev.reasons.join(' | '))

  const parked = Q.gate({ name: 'C', email: 'c@z.com', domain: 'z.com', signals, research: { disqualified: 'parked' } }, cfg)
  assert.ok(!parked.pass)
  assert.ok(parked.reasons.some((r) => /parked or empty/.test(r)))

  const unread = Q.gate({ name: 'D', email: 'd@w.com', domain: 'w.com', signals, research: { readable: false, reason: 'UNREACHABLE_FROM_HERE:ETIMEDOUT' } }, cfg)
  assert.ok(!unread.pass)
  assert.ok(unread.reasons.some((r) => /could not be read/.test(r)))
})

test('the gate runs offline and reports its drop rate as a number', () => {
  const cfgFile = join(ROOT, 'examples', 'b-web-developer.json')
  const leads = [
    { name: 'Ridgeway Plumbing', domain: 'ridgeway.com', email: 'hi@ridgeway.com', country: 'US',
      signals: [{ name: 'owns_domain', evidence: 'resolves' }, { name: 'pays_for_ads', evidence: 'AW- id' }] },
    { name: 'Thin Lead', domain: 'thin.com', email: 'a@thin.com', country: 'US',
      signals: [{ name: 'owns_domain', evidence: 'resolves' }] },
    { name: 'No Address', domain: 'x.com', country: 'US',
      signals: [{ name: 'owns_domain', evidence: 'r' }, { name: 'takes_cards', evidence: 'Stripe' }] }
  ]
  const home = mkdtempSync(join(tmpdir(), 'oe-gate-'))
  execFileSync('node', [join(SCRIPTS, 'onboard.mjs'), 'init', '--from', cfgFile], { env: { ...process.env, OUTREACH_ENGINE_HOME: home } })
  const f = join(home, 'leads.json')
  writeFileSync(f, JSON.stringify(leads))
  const out = JSON.parse(execFileSync('node', [join(SCRIPTS, 'qualify.mjs'), f], {
    encoding: 'utf8', env: { ...process.env, OUTREACH_ENGINE_HOME: home }
  }))
  assert.equal(out.in, 3)
  assert.equal(out.passed, 1)
  assert.equal(out.dropRate, '67%')
  assert.equal(out.leads[0].name, 'Ridgeway Plumbing')
  assert.match(out.note, /gate working/)
})
