// What a prospect's own site says about itself, and which claims that licenses.
//
// This is the file that decides whether a pitch may say "you are renting this", or that
// a page is parked, or that a title is wrong. Each rule below exists because the
// obvious version of it produced emails that were false.
//
// BUILDER IS NOT HOST. "You are paying a monthly fee for this site" is only true of a
// site-builder fingerprint. A hosting or CDN fingerprint says nothing about who built
// the page: 19 such claims went out after matching i0.wp.com and secureserver.net,
// which are hosting. A store or payment widget proves even less, since a hand-built
// site can embed one. And a framework fingerprint means the opposite: somebody who
// ships Next or Hugo wrote their own site and does not need a stranger to explain it.
//
// NO FINGERPRINT MEANS HAND-BUILT. Not "unknown, pitch anyway". A site with no builder
// signature was written by someone, possibly the recipient, and the rent angle is false
// for them. No verified finding means skip the lead; there is no fallback template.
//
// ABSENCE NEEDS A COMPLETE READ. Every claim about something a page lacks is gated on
// having seen the closing tag that would have contained it. See fetch.mjs.
//
// THE TITLE ANGLE IS MOSTLY WRONG. Checked by hand, the "your title does not match your
// heading" finding is wrong on the large majority of sites it fires on, because a
// deliberate SEO title legitimately differs from an H1. Only two shapes are real: a title that is a
// bare company name, and one carrying a leftover "Home -" prefix.

import { realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

/**
 * Site builders: a subscription somebody pays monthly. This is the only family of
 * fingerprint that licenses a claim about renting.
 */
export const BUILDERS = {
  Wix: /wixstatic\.com|static\.wixstatic|wix\.com\/website/i,
  Squarespace: /static1\.squarespace|squarespace\.com\/(?:universal|static)|sqs-block/i,
  Weebly: /weebly\.com\/(?:uploads|editor)|weeblysite\.com|weebly-site/i,
  'WordPress.com': /wpcomsh|s[0-9]\.wp\.com\/wp-content\/mu-plugins|\.wordpress\.com\//i,
  GoDaddy: /img[0-9]?\.wsimg\.com|godaddysites\.com|\/websitebuilder\//i,
  Duda: /dudamobile|multiscreensite\.com|dudaone/i,
  Kajabi: /kajabi-storefronts|kajabi\.com\//i,
  Jimdo: /jimdo-storage|jimdofree|jimdosite/i,
  Bandzoogle: /bandzoogle/i,
  Shopify: /myshopify\.com|Shopify\.theme|shopify-section|cdn\.shopify\.com\/s\/files\/[^"]+\/assets\/theme/i,
  Square: /\.square\.site|square-online|squareupsites/i,
  BigCommerce: /mybigcommerce\.com|bigcommerce\.com\/stencil/i,
  Webflow: /webflow\.io|uploads-ssl\.webflow\.com|assets(?:-global)?\.website-files\.com/i,
  Format: /\.format\.com|format-assets/i,
  Cargo: /cargo\.site|cargocollective\.com/i
}

/**
 * Builders whose fingerprint is host-ambiguous: a store or payment widget on a page
 * proves nothing about who built the page around it.
 */
/**
 * Builders whose fingerprint can also appear as a storefront or widget bolted onto a
 * site somebody else built.
 *
 * Membership here suppresses the builder **only when a self-hosted CMS is on the same
 * page** — the rule is `not (builder in STORE and cms)`, never an unconditional
 * exclusion. Reading it as unconditional silently reclassified every GoDaddy Website
 * Builder, Webflow and WordPress.com site as "unknown", and those are renters: the
 * most valuable classification this file produces.
 */
export const STORE_ONLY = new Set(['Shopify', 'BigCommerce', 'Square', 'GoDaddy', 'WordPress.com', 'Webflow'])

/**
 * Hosts that belong to a platform, not to the prospect.
 *
 * "They own a domain" is usually the first pay signal an install configures, and a
 * platform subdomain looks exactly like a domain in a lead file: `aureliaskin.square.site`
 * passed a hand-written check that only knew about Wix and Squarespace, and became
 * public proof of a registrar bill that nobody pays. The list is shared so every
 * install tests the same thing.
 */
export const PLATFORM_HOSTS = [
  'wixsite.com', 'wix.com', 'squarespace.com', 'sqsp.net', 'weebly.com', 'weeblysite.com',
  'wordpress.com', 'blogspot.com', 'business.site', 'square.site', 'godaddysites.com',
  'myshopify.com', 'mybigcommerce.com', 'webflow.io', 'webnode.page', 'jimdosite.com',
  'jimdofree.com', 'bandzoogle.com', 'cargo.site', 'format.com', 'carrd.co', 'notion.site',
  'substack.com', 'medium.com', 'github.io', 'netlify.app', 'vercel.app', 'pages.dev',
  'herokuapp.com', 'glitch.me', 'replit.app', 'linktr.ee', 'bandcamp.com', 'tumblr.com'
]

/**
 * Is this host the prospect's own registered domain, or a platform's?
 *
 * @returns {{own: boolean, platform: string|null, why: string}}
 */
export function ownsDomain(domain) {
  const d = String(domain || '').replace(/^www\./, '').trim().toLowerCase()
  if (!d) return { own: false, platform: null, why: 'no domain given' }
  const hit = PLATFORM_HOSTS.find((h) => d === h || d.endsWith(`.${h}`))
  if (hit) return { own: false, platform: hit, why: `${d} is a subdomain of ${hit}: the platform pays the registrar, not them` }
  if (!d.includes('.')) return { own: false, platform: null, why: `${d} is not a domain name` }
  return { own: true, platform: null, why: `${d} is registered to somebody, and a domain is a recurring bill` }
}

/** Self-hosted software. The owner has a site of their own, not a subscription. */
export const OWNED_CMS = {
  WordPress: /wp-content\/themes\/|wp-includes\/|\/wp-json\//i,
  Drupal: /sites\/all\/|\/core\/misc\/drupal\.js|Drupal\.settings/i,
  Joomla: /\/media\/jui\/|option=com_content|Joomla!/i
}

/**
 * A builder that is the hosted edition of a self-hosted CMS.
 *
 * A WordPress.com site matches both the WordPress.com builder and the WordPress CMS,
 * and it really is rented. Every other builder matching next to a self-hosted CMS is a
 * leftover, not a bill: see the leftover rule in describe().
 */
export const HOSTED_TWIN = { 'WordPress.com': 'WordPress' }

/** Hosting and CDNs. Never evidence about who built anything. */
export const HOSTING = {
  'WP Engine / Automattic CDN': /i[0-2]\.wp\.com|wp\.com\/wp-content/i,
  'GoDaddy hosting': /secureserver\.net/i,
  Cloudflare: /cdn-cgi\/|cloudflareinsights/i,
  Netlify: /netlify\.app|netlifyglobalcdn/i,
  Vercel: /vercel\.app|vercel-dns/i,
  'GitHub Pages': /github\.io/i
}

/** A technical owner wrote their own site and is not a prospect for explaining it. */
export const FRAMEWORK = /next\/static|__NEXT_DATA__|\/_nuxt\/|data-reactroot|gatsby-|astro-island|svelte-|jekyll|hugo_/i

/*
 * Placeholder and default pages. A parked domain is not a website.
 *
 * Split by how much the phrase proves on its own, because one list did not work. A
 * single pattern applied to any page flagged squarespace.com itself as parked, off the
 * words "website builder" in its own marketing copy. Calling a prospect's live site
 * parked is among the worst things this skill could put in an email, so the phrases that
 * are only suggestive now need a page short enough to have nothing else on it.
 */
export const PARKED_STRONG = /account\s+suspended|domain\s+(is\s+)?(parked|for\s+sale)|buy\s+this\s+domain|index\s+of\s*\/|welcome\s+to\s+nginx|apache2?\s+(ubuntu|debian|centos)|default\s+(web\s*)?page|just\s+another\s+wordpress|website\s+startup\s+guide|cpanel|plesk/i

export const PARKED_WEAK = /coming\s+soon|under\s+construction|future\s+home|test\s+page|under\s+maintenance|maintenance\s+mode|we'?ll\s+be\s+right\s+back|site\s+temporarily|startup\s+guide|hostgator|bluehost|website\s+builder/i

/** A page with this little text on it has nothing but its placeholder. */
export const SHORT_PAGE_CHARS = 800

/*
 * Parked domains that carry no placeholder WORDS at all.
 *
 * Found by checking this file's own output against a real site. sovereignelectric.net
 * returned, in its entirety:
 *
 *   <!DOCTYPE html><html><head><script>window.onload=function(){
 *     window.location.href="/lander"}</script></head></html>
 *
 * 114 bytes. It has a real </head>, so the completeness gate passed, and it has no
 * title, no viewport and no description, so all three absence findings fired and every
 * one of them was literally true. They were also worthless: the domain is parked, and
 * "your site has no title tag" said to a parking page is a pitch about a website the
 * recipient does not have. A phrase-based test cannot catch this because there are no
 * phrases. The shape is the evidence: a redirect to a lander, or a document with a head
 * and no content.
 *
 * This matters beyond one bad sentence. A separate pass over 400 parked domains
 * produced zero usable leads, so detecting them is the difference between a lead and a
 * wasted research slot.
 */
export const PARKED_REDIRECT = /location\.(?:href|replace)\s*(?:=|\()\s*["'][^"']*\/(?:lander|parking|park|default|holding|cgi-sys\/defaultwebpage)/i

/** Domain-parking and for-sale services, by the host they redirect or iframe to. */
export const PARKED_HOSTS = /(sedoparking|sedo\.com|afternic|parkingcrew|bodis\.com|dan\.com|hugedomains|undeveloped\.com|domainmarket|above\.com\/park|namecheap\.com\/domains\/registration|parklogic|skenzo|cashparking)/i

/** Kept for callers that want the old single test; strong only, so it cannot misfire. */
export const PARKED = PARKED_STRONG

/*
 * HTML entities become the characters a visitor actually sees.
 *
 * The copy guard requires a quoted finding to appear in the message verbatim, so a
 * title read as "Website Builder &mdash; Squarespace" would be quoted into an email with
 * the entity still in it, which is not what anybody's page says.
 */
const ENTITIES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', mdash: '\u2014',
  ndash: '\u2013', hellip: '\u2026', lsquo: '\u2018', rsquo: '\u2019',
  ldquo: '\u201c', rdquo: '\u201d', middot: '\u00b7', bull: '\u2022', trade: '\u2122',
  reg: '\u00ae', copy: '\u00a9', deg: '\u00b0', eacute: '\u00e9', egrave: '\u00e8'
}
export function decodeEntities(s) {
  return String(s)
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&([a-z][a-z0-9]{1,8});/gi, (m, name) => {
      const v = ENTITIES[name.toLowerCase()]
      return v === undefined ? m : v
    })
}

/**
 * Where a fingerprint appears, not merely whether it does.
 *
 * The unit judged is the token the match sits inside — the whole quoted URL or word,
 * found by walking out to the nearest delimiter — and not a window of surrounding
 * bytes. A window bleeds across neighbouring tags, so a script tag next to a JSON-LD
 * image block reads as an image, and the distinction collapses exactly when two
 * builders are in play and it matters most.
 *
 * `assetOnly` is true when every occurrence sits in a static asset reference: an
 * image, font or media file. Those survive a migration off a builder.
 */
export function evidenceFor(html, re) {
  const src = String(html)
  const global = new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`)
  const DELIM = /["'()<>\s,;]/
  const ASSET = /\.(?:png|jpe?g|gif|bmp|webp|avif|svg|ico|woff2?|eot|ttf|otf|mp4|webm|ogg|mp3|wav|pdf)$/i
  let hits = 0
  let assetHits = 0
  for (const m of src.matchAll(global)) {
    hits++
    let a = m.index
    let b = m.index + m[0].length
    while (a > 0 && !DELIM.test(src[a - 1])) a--
    while (b < src.length && !DELIM.test(src[b])) b++
    const token = src.slice(a, b)
    const path = token.split(/[?#]/)[0]
    if (ASSET.test(path)) assetHits++
  }
  return { hits, assetHits, assetOnly: hits > 0 && assetHits === hits }
}

const tag = (html, re) => {
  const m = String(html).match(re)
  return m ? decodeEntities(m[1].replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim() : ''
}
const strip = (s) => decodeEntities(String(s).replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim()

/**
 * Everything the page licenses a claim about.
 *
 * `page` is a result from fetch.mjs: it carries the html and the completeness flags, and
 * this function will not report an absence the read could not establish.
 */
export function describe(page) {
  const html = page?.html || ''
  const complete = page?.complete || { head: false, body: false }
  const readable = page?.reason === 'OK' && html.length > 0

  if (!readable) {
    /*
     * The same keys as a readable page, all empty. An early return with a short shape
     * made a caller read `ownership` as undefined on some leads and treat it as
     * a value; anything downstream that branches on a field must find the field here.
     */
    return {
      url: page?.url, host: page?.host, readable: false, reason: page?.reason || 'UNREAD',
      complete,
      ownership: 'unknown',
      ownershipWhy: 'the page could not be read, so nothing is known about who built it',
      builders: [], builderNamed: null, builderAmbiguous: false, formerBuilders: [],
      storeWidgets: [], hosting: [], selfHostedCms: [], framework: false,
      parked: false, parkedWhy: null, emptyShell: false,
      title: '', h1: '', titleIssue: null,
      disqualified: null,
      // The distinction that matters: nothing here may be written in an email.
      claimable: [],
      notClaimable: ['no-title', 'no-viewport', 'no-description', 'rents-site', 'title', 'parked'],
      note: page?.live
        ? 'The name resolves but this network could not read the page. Nothing about this site may be asserted; that includes calling it dead.'
        : 'The name does not resolve. "No working website" is supportable; nothing about the page content is.'
    }
  }

  const matched = Object.entries(BUILDERS)
    .map(([name, re]) => ({ name, ...evidenceFor(html, re) }))
    .filter((m) => m.hits > 0)

  /*
   * Two builders cannot both be billing them. When more than one matches, the tie is
   * broken on WHERE the fingerprint sits, not on how often it appears.
   *
   * Found on a real dentist's site: it runs on Duda (multiscreensite.com in its
   * scripts) and also matched Squarespace, once, from an image still hot-linked to
   * static1.squarespace.com inside its JSON-LD — an asset left behind when they moved
   * off it. "You are paying Squarespace every month" would have named the wrong vendor
   * to someone who would know instantly. The leftover is recorded as a former builder,
   * which is a different and more interesting fact than the one we nearly asserted.
   *
   * Asset-only evidence is weaker, not worthless: a Wix site really does serve its
   * images from wixstatic.com, and on its own that is the signal. It loses only to a
   * rival that is wired into the page's own infrastructure.
   */
  const infra = matched.filter((m) => !m.assetOnly)
  const live = infra.length && matched.length > infra.length ? infra : matched
  const builders = live.map((m) => m.name)
  const formerBuilders = matched.filter((m) => !live.includes(m)).map((m) => m.name)
  const cms = Object.entries(OWNED_CMS).filter(([, re]) => re.test(html)).map(([k]) => k)
  /*
   * A store or widget fingerprint is discounted only alongside an owned CMS — and not
   * when the builder is that CMS's own hosted edition, because a WordPress.com site
   * matches both WordPress.com and WordPress and is genuinely rented.
   */
  const isTwinOf = (b) => Boolean(HOSTED_TWIN[b]) && cms.includes(HOSTED_TWIN[b])
  const widget = (b) => STORE_ONLY.has(b) && cms.length > 0 && !isTwinOf(b)
  // Mutable: a self-hosted CMS can demote a builder out of this list, below.
  const structural = builders.filter((b) => !widget(b))
  const storeOnly = builders.filter((b) => widget(b))
  const hosting = Object.entries(HOSTING).filter(([, re]) => re.test(html)).map(([k]) => k)
  const framework = FRAMEWORK.test(html)

  const text = strip(html.slice(0, 20_000))

  /*
   * An empty shell: a document that parses, reaches </head>, and then says nothing. No
   * text, no heading, no image. It is not a website, so no finding ABOUT a website may
   * be derived from it, and in particular its missing title is not a defect in a site
   * the recipient does not have.
   */
  const emptyShell = text.length < 40 && !/<img\b|<h1\b|<h2\b/i.test(html)

  const redirectToLander = PARKED_REDIRECT.test(html)
  const parkingService = PARKED_HOSTS.test(html)
  const strongPhrase = PARKED_STRONG.test(text)
  const weakPhrase = text.length < SHORT_PAGE_CHARS && PARKED_WEAK.test(text)

  const parked = strongPhrase || weakPhrase || redirectToLander || parkingService || emptyShell
  const parkedWhy = redirectToLander
    ? `a scripted redirect to a parking lander: ${(html.match(PARKED_REDIRECT) || [''])[0].slice(0, 70)}`
    : parkingService
      ? `a domain-parking service in the markup: ${(html.match(PARKED_HOSTS) || [''])[0]}`
      : strongPhrase
        ? `an unambiguous placeholder phrase: ${(text.match(PARKED_STRONG) || [''])[0]}`
        : weakPhrase
          ? `a placeholder phrase on a page with only ${text.length} characters of text: ${(text.match(PARKED_WEAK) || [''])[0]}`
          : emptyShell
            ? `the document reaches </head> and then contains nothing: ${text.length} characters of text, no heading and no image`
            : ''

  const title = complete.head || /<\/title\s*>/i.test(html) ? tag(html, /<title[^>]*>([\s\S]{0,300}?)<\/title>/i) : ''
  const h1 = tag(html, /<h1[^>]*>([\s\S]{0,300}?)<\/h1>/i)

  /*
   * Who pays for this site, stated only as strongly as the evidence allows.
   *
   * 'rents' requires a structural builder fingerprint. A store widget or a hosting
   * signature leaves the answer unknown, and unknown is not a licence to guess: the
   * rent claim went out 19 times on hosting matches alone.
   */
  let ownership = 'unknown'
  let ownershipWhy = ''
  /*
   * Which vendor may be named. One structural fingerprint names it; two mean they are
   * on a builder but we do not know which, and a pitch must not guess between them.
   */
  /*
   * A self-hosted CMS on the page makes a builder fingerprint a leftover.
   *
   * Measured on a Dublin electrician: 88 wp-content references, wp-includes, wp-json —
   * a WordPress site — and nine sqs-block class names sitting in a footer text widget,
   * carrying YUI ids generated in 2017. Somebody pasted a Squarespace code block into
   * a WordPress widget when they moved. Builders were tested before the CMS, so the
   * verdict was "you are paying Squarespace" to a WordPress owner.
   *
   * The exception is a builder that is the hosted edition of the CMS present, because
   * a WordPress.com site matches both and really is rented.
   */
  const leftoverByCms = cms.length ? structural.filter((b) => !isTwinOf(b)) : []
  if (leftoverByCms.length) {
    for (const b of leftoverByCms) {
      structural.splice(structural.indexOf(b), 1)
      if (!formerBuilders.includes(b)) formerBuilders.push(b)
    }
  }

  const builderNamed = structural.length === 1 ? structural[0] : null
  if (structural.length) {
    ownership = 'rents'
    ownershipWhy = builderNamed
      ? `a ${builderNamed} fingerprint in the markup: a site-builder subscription`
      : `fingerprints for more than one builder (${structural.join(', ')}), so they are on one but which is unresolved: do not name a vendor`
  } else if (framework) {
    ownership = 'built-it-themselves'
    ownershipWhy = 'a framework build artefact: whoever runs this wrote the site'
  } else if (cms.length) {
    ownership = 'self-hosted'
    ownershipWhy = `${cms.join(', ')}, installed on their own hosting rather than rented`
  } else if (storeOnly.length || hosting.length) {
    ownership = 'unknown'
    ownershipWhy = `only ${[...storeOnly, ...hosting].join(', ')} found, which is a store widget or hosting and says nothing about who built the page`
  } else {
    ownership = 'hand-built'
    ownershipWhy = 'no builder fingerprint at all, so somebody wrote this site, possibly the recipient'
  }

  // Only the two shapes that survived checking. Anything else is not a finding.
  const titleIssue = (() => {
    if (!title) return null
    if (/^home\s*[-|–—:]/i.test(title)) return { kind: 'home-prefix', quote: title }
    if (title.length < 40 && h1 && strip(h1).toLowerCase() === title.toLowerCase()) return null
    if (/^[\w'&.\- ]{2,40}$/.test(title) && !/[-|–—:]/.test(title)) return { kind: 'bare-name', quote: title }
    return null
  })()

  const claimable = []
  if (parked) {
    // The only finding a parked domain supports is that it is parked. Everything else
    // would be a statement about a website that does not exist.
    claimable.push('parked')
  } else if (ownership === 'built-it-themselves') {
    /*
     * A framework build artefact means a developer runs this site. Their missing
     * viewport tag is a true finding and still not a pitch: the recipient knows more
     * about their own stack than the sender does, and an email explaining it reads as
     * exactly what it is. This is a disqualifier rather than a lead, which is how the
     * example configurations already describe it.
     */
  } else {
    if (ownership === 'rents') claimable.push('rents-site')
    if (titleIssue) claimable.push(`title:${titleIssue.kind}`)
    if (complete.head && title === '') claimable.push('no-title')
    if (complete.head && !/<meta[^>]+name=["']viewport["']/i.test(html)) claimable.push('no-viewport')
    if (complete.head && !/<meta[^>]+name=["']description["']/i.test(html)) claimable.push('no-description')
  }

  return {
    url: page.url,
    host: page.host,
    readable: true,
    reason: 'OK',
    complete,
    ownership,
    ownershipWhy,
    builders: structural,
    builderNamed,
    builderAmbiguous: structural.length > 1,
    formerBuilders,
    storeWidgets: storeOnly,
    hosting,
    selfHostedCms: cms,
    framework,
    parked,
    parkedWhy,
    title,
    h1: h1 ? strip(h1) : '',
    titleIssue,
    claimable,
    // Spelled out, because the rule is easy to forget and expensive to break.
    emptyShell,
    disqualified: parked ? 'parked' : ownership === 'built-it-themselves' ? 'technical owner' : null,
    notClaimable: parked
      ? ['no-title', 'no-viewport', 'no-description', 'rents-site', 'title']
      : ownership === 'built-it-themselves'
        ? ['no-title', 'no-viewport', 'no-description', 'rents-site', 'title']
        : [
            ...(complete.head ? [] : ['no-title', 'no-viewport', 'no-description']),
            // A leftover asset shows an old URL, not a move. They may simply have
            // taken an image from a site built on that builder.
            ...(formerBuilders.length ? ['former-builder'] : []),
            // Only where a builder exists but cannot be singled out. With no builder
            // at all there is no name to withhold, and listing one implies otherwise.
            ...(structural.length > 1 ? ['builder-name'] : []),
          ],
    note: parked
      ? 'Parked or empty. The only supportable finding is that the domain is parked; a missing title here is not a defect in a site they do not have. A pass over 400 parked domains produced zero usable leads, so this is usually a skip rather than a lead.'
      : ownership === 'built-it-themselves'
        ? 'A developer runs this site. Any defect found here is real and still not a pitch, because the recipient understands their own stack better than the sender. Skip.'
        : !complete.head
            ? 'The read did not reach </head>, so nothing may be claimed about the title, description or viewport: a cut-off read looks exactly like an absence.'
          : formerBuilders.length
            ? `A ${formerBuilders.join(', ')} fingerprint survives on this page — a hot-linked asset, or markup pasted into a widget — while the page itself is built on ${builderNamed || cms.join(', ') || 'something else'}. The current bill is what the page is wired into. A leftover is not proof they migrated, so do not tell them they did.`
          : structural.length > 1
            ? `Fingerprints for ${structural.join(' and ')} are both wired in, so they rent but it is unresolved which. Say they rent; do not name a vendor.`
          : null
  }
}

/**
 * UK only: does the site itself declare the business is incorporated?
 *
 * PECR reg 22 bars unsolicited marketing email to an individual subscriber, and in the
 * UK a sole trader or unincorporated partnership is one. A limited company or LLP is a
 * corporate subscriber and is not covered, so the only question is incorporation.
 *
 * Name-matching a register is the obvious route and the wrong one: several identically
 * named companies exist in different counties, and a near miss produces an unlawful
 * email rather than a bad one. Instead the company tells us itself: the Companies
 * (Trading Disclosures) Regulations 2015 reg 25 require a UK company to publish its
 * registered number on its website. A page carrying one is the business's own
 * declaration, which is primary evidence and free.
 *
 * FAILS CLOSED. No number means held back, not cleared: a company that has not complied
 * with reg 25 looks identical to a sole trader, and the guess must not be the one that
 * sends the email.
 */
export function ukIncorporation(html) {
  const text = strip(String(html || '')).slice(0, 400_000)
  const NUMBER = /(?:compan(?:y|ies)|registration|registered)\s*(?:(?:reg(?:istration|istered)?\.?)\s*)?(?:no\.?|number|#)\s*(?:is\s+)?[:.\-]?\s*((?:SC|NI|OC|SO|NC|SL|NL)?\d{6,8})\b/i
  // The gap is lazy on purpose: a greedy run of non-digits swallows the "SC" of
  // SC123456 and logs a number that is wrong in a compliance record.
  const PLACE = /registered\s+in\s+(england(?:\s+and\s+wales)?|scotland|wales|northern\s+ireland)[^0-9]{0,60}?((?:SC|NI|OC|SO|NC|SL|NL)?\d{6,8})\b/i
  const SUFFIX = /\b(ltd\.?|limited|l\.?l\.?p\.?|plc)\b/i
  const VAT = /\bVAT\s*(?:reg(?:istration)?\.?)?\s*(?:no\.?|number)?\s*[:.]?\s*(GB\s?\d{9}|\d{9})/i

  const n = text.match(NUMBER) || text.match(PLACE)
  const number = n ? (n[2] || n[1]) : ''
  const vat = (text.match(VAT) || [])[1] || ''
  const suffix = SUFFIX.test(text)

  if (number) {
    return { incorporated: true, evidence: `company number ${number} published on the site`, number, vat, mayEmail: true }
  }
  return {
    incorporated: false,
    evidence: suffix ? 'a "Ltd"/"LLP" in the text but no published company number' : 'no company number published',
    number: '',
    vat,
    // Held back, not cleared.
    mayEmail: false,
    why: 'A UK business that publishes no company number cannot be distinguished from a sole trader, who is an individual subscriber under PECR reg 22. Held back rather than cleared.'
  }
}

export const isMain = (url) => {
  try { return realpathSync(fileURLToPath(url)) === realpathSync(process.argv[1] || '') } catch { return false }
}

if (isMain(import.meta.url)) {
  const argv = process.argv.slice(2)
  const uk = argv.includes('--uk')
  const urls = argv.filter((a) => !a.startsWith('--'))
  if (!urls.length) {
    console.error('Usage: node site.mjs <url> [url...] [--uk]    what each site licenses a claim about')
    process.exit(1)
  }
  const { readMany } = await import('./fetch.mjs')
  const pages = await readMany(urls, { concurrency: Math.min(8, urls.length) })
  const out = pages.map((p) => {
    const d = describe(p)
    if (uk && d.readable) d.ukSubscriber = ukIncorporation(p.html)
    return d
  })
  console.log(JSON.stringify(out, null, 2))
}
