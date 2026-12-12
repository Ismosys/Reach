#!/usr/bin/env node
// Local businesses of any trade, anywhere, that publish an email. From OpenStreetMap
// via Overpass: no key, no quota, no account.
//
// This is the market-agnostic discovery source. The other adapters in this repository
// are music-specific examples; this one works for whatever trade you name, which is why
// it lives under adapters/universal.
//
// Three things it gets right, each one a cost already paid:
//
//   - THE EMAIL FILTER GOES INSIDE THE QUERY. Asking Overpass for every plumber in a
//     country and filtering locally times out. Asking only for those carrying an email
//     is a small result set and returns.
//
//   - A 502 OR 504 MEANS THE INSTANCE IS BUSY, NOT A BAD QUERY. Retry with backoff. Of
//     six documented mirrors only two work: one's database is broken server-side, one
//     answers non-JSON, one no longer resolves, and one holds a partial extract that
//     returns zero for North America.
//
//   - RESULTS ARE WRITTEN AFTER EVERY REGION. A run holding hundreds of rows in memory,
//     stopped before its single final write, loses all of them.

import { writeFileSync, existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const MIRRORS = [
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass-api.de/api/interpreter'
]

const UA = process.env.OUTREACH_ENGINE_UA ||
  'outreach-engine/1.0 (lead research via Overpass; one query per region; respects usage policy)'

/** Trade shorthands -> OSM tag filters. Anything not here can be passed with --tags. */
const TRADES = {
  // building and trades
  plumber: ['["craft"="plumber"]', '["shop"="plumber"]'],
  electrician: ['["craft"="electrician"]'],
  carpenter: ['["craft"="carpenter"]', '["craft"="joiner"]'],
  builder: ['["craft"="builder"]', '["office"="construction_company"]'],
  roofer: ['["craft"="roofer"]'],
  painter: ['["craft"="painter"]'],
  plasterer: ['["craft"="plasterer"]'],
  locksmith: ['["craft"="locksmith"]', '["shop"="locksmith"]'],
  landscaper: ['["craft"="gardener"]', '["shop"="garden_centre"]'],
  cleaner: ['["shop"="dry_cleaning"]', '["shop"="laundry"]', '["craft"="cleaning"]'],
  // health and personal
  dentist: ['["amenity"="dentist"]'],
  physio: ['["healthcare"="physiotherapist"]'],
  vet: ['["amenity"="veterinary"]'],
  optician: ['["shop"="optician"]'],
  salon: ['["shop"="hairdresser"]', '["shop"="beauty"]'],
  tattoo: ['["shop"="tattoo"]'],
  gym: ['["leisure"="fitness_centre"]'],
  // food
  restaurant: ['["amenity"="restaurant"]'],
  cafe: ['["amenity"="cafe"]'],
  bakery: ['["shop"="bakery"]'],
  butcher: ['["shop"="butcher"]'],
  caterer: ['["craft"="caterer"]'],
  brewery: ['["craft"="brewery"]'],
  // professional
  solicitor: ['["office"="lawyer"]'],
  accountant: ['["office"="accountant"]'],
  architect: ['["office"="architect"]'],
  estate_agent: ['["office"="estate_agent"]'],
  insurance: ['["office"="insurance"]'],
  // education and childcare
  school: ['["amenity"="school"]'],
  nursery: ['["amenity"="kindergarten"]'],
  driving_school: ['["amenity"="driving_school"]'],
  language_school: ['["amenity"="language_school"]'],
  // creative and music trades, kept as shorthands
  music_shop: ['["shop"="music"]', '["shop"="musical_instrument"]'],
  instrument_rental: ['["shop"="musical_instrument_rental"]'],
  recording_studio: ['["studio"="audio"]', '["studio"="recording"]'],
  nightclub: ['["amenity"="nightclub"]'],
  venue: ['["amenity"="events_venue"]', '["amenity"="theatre"]'],
  arts_centre: ['["amenity"="arts_centre"]'],
  dance_school: ['["amenity"="dancing_school"]', '["leisure"="dance"]'],
  piano_tuner: ['["craft"="piano_tuner"]'],
  photographer: ['["craft"="photographer"]', '["shop"="photo"]'],
  print_shop: ['["shop"="copyshop"]', '["craft"="printer"]'],
  florist: ['["shop"="florist"]'],
  pet_groomer: ['["shop"="pet_grooming"]']
}

/*
 * Regions as bounding boxes.
 *
 * The big markets are split finer than you would expect. One box covering Texas and
 * California was more than a public instance would serve, and both were silently
 * skipped; smaller boxes return.
 */
const REGIONS = {
  'us-northeast': '38.0,-80.0,47.5,-66.8',
  'us-southeast': '24.4,-91.0,38.0,-75.0',
  'us-midwest': '36.0,-104.0,49.6,-80.0',
  'us-texas': '25.8,-107.0,36.5,-93.5',
  'us-mountain': '31.0,-120.0,49.0,-104.0',
  'us-california': '32.4,-124.5,42.1,-114.1',
  'us-northwest': '41.9,-125.0,49.1,-116.4',
  'ca-east': '43.0,-80.0,52.0,-57.0',
  'ca-west': '48.0,-139.0,60.0,-110.0',
  gb: '49.8,-8.2,60.9,1.8',
  ie: '51.3,-10.6,55.5,-5.9',
  au: '-43.7,112.9,-10.0,153.7',
  nz: '-47.3,166.4,-34.1,178.6',
  es: '35.9,-9.4,43.8,3.4',
  it: '36.6,6.6,47.1,18.5',
  fr: '41.3,-5.2,51.1,9.6',
  se: '55.3,11.0,69.1,24.2',
  pl: '49.0,14.1,54.9,24.2'
}

const argv = process.argv.slice(2)
const arg = (n, d) => { const i = argv.indexOf(`--${n}`); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : d }
const all = (n) => argv.flatMap((a, i) => (a === `--${n}` && argv[i + 1] ? [argv[i + 1]] : []))
const flag = (n) => argv.includes(`--${n}`)
const list = (s) => String(s || '').split(',').map((x) => x.trim()).filter(Boolean)

if (flag('list-trades')) {
  console.log(JSON.stringify({ trades: Object.keys(TRADES).sort(), note: 'Anything not here: pass --tags \'["shop"="x"]\' directly.' }, null, 2))
  process.exit(0)
}
if (flag('list-regions')) {
  console.log(JSON.stringify({ regions: REGIONS, note: 'Or pass --bbox "south,west,north,east".' }, null, 2))
  process.exit(0)
}
if (flag('help') || !argv.length) {
  console.log(`Usage:
  node scout.mjs --trades "plumber,electrician" --region gb [--limit 200] [--out leads.json]
  node scout.mjs --tags '["shop"="bakery"]' --bbox "51.3,-0.5,51.7,0.3" --out x.json
  node scout.mjs --list-trades | --list-regions

  --trades     comma-separated shorthands (see --list-trades)
  --tags       a raw OSM tag filter; repeatable. Use when no shorthand fits.
  --region     one or more built-in boxes, comma-separated (see --list-regions)
  --bbox       south,west,north,east
  --limit      stop after this many leads (default 500)
  --out        write here after EVERY region, not at the end
  --no-exclude skip the already-contacted list`)
  process.exit(0)
}

const trades = list(arg('trades', ''))
const rawTags = all('tags')
const regions = list(arg('region', ''))
const bbox = arg('bbox', '')
const limit = Number(arg('limit', '500'))
const out = arg('out', '')
const useExclude = !flag('no-exclude')

const filters = [
  ...rawTags,
  ...trades.flatMap((t) => {
    const f = TRADES[t]
    if (!f) {
      console.error(`unknown trade "${t}". Run --list-trades, or pass --tags '["key"="value"]'.`)
      process.exit(1)
    }
    return f
  })
]
if (!filters.length) { console.error('Need --trades or --tags.'); process.exit(1) }

/*
 * Which trade found this business, rather than which OSM tag sorts first.
 *
 * A London locksmith is tagged craft=shoemaker and shop=locksmith — cobbling and key
 * cutting are the same shop on the same high street — and reading the tags in a fixed
 * order labelled "Tudor Locksmiths" a shoemaker. The label is what a pitch calls them,
 * so it is derived from the filter that matched the query the operator actually ran.
 */
const WANTED = new Map() // "key=value" -> [trade shorthand, ...]
for (const t of trades) {
  for (const f of TRADES[t] || []) {
    const m = /\["([^"]+)"="([^"]+)"\]/.exec(f)
    if (!m) continue
    const k = `${m[1]}=${m[2]}`
    WANTED.set(k, [...(WANTED.get(k) || []), t])
  }
}
const TAG_KEYS = ['craft', 'shop', 'office', 'amenity', 'healthcare', 'leisure', 'studio', 'tourism', 'club']

/** The trades the operator asked for that this element really matches. */
function matchedTrades(tags) {
  const hit = new Set()
  for (const k of TAG_KEYS) {
    const v = tags[k]
    if (!v) continue
    // OSM allows a semicolon list in one value.
    for (const one of String(v).split(';').map((x) => x.trim()).filter(Boolean)) {
      for (const t of WANTED.get(`${k}=${one}`) || []) hit.add(t)
    }
  }
  return [...hit]
}

const boxes = []
for (const r of regions) {
  if (!REGIONS[r]) { console.error(`unknown region "${r}". Run --list-regions.`); process.exit(1) }
  boxes.push([r, REGIONS[r]])
}
if (bbox) boxes.push(['bbox', bbox])
if (!boxes.length) { console.error('Need --region or --bbox.'); process.exit(1) }

/* The email filter is part of the query. Filtering locally times out. */
const EMAIL_KEYS = ['["email"~"."]', '["contact:email"~"."]']

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/**
 * One Overpass call, with the retry policy the public instances need.
 *
 * 429 and 5xx are "busy", not "wrong": backed off and retried, and the mirrors are
 * tried in turn. Anything else is reported as itself.
 */
async function overpass(query, { attempts = 4 } = {}) {
  let last = ''
  for (let i = 0; i < attempts; i++) {
    for (const url of MIRRORS) {
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ data: query }),
          signal: AbortSignal.timeout(180_000)
        })
        if (res.status === 429 || res.status >= 500) { last = `HTTP ${res.status} (busy)`; continue }
        if (!res.ok) { last = `HTTP ${res.status}`; continue }
        const text = await res.text()
        try { return JSON.parse(text) } catch { last = 'non-JSON response'; continue }
      } catch (e) {
        last = String(e?.message || e)
      }
    }
    await sleep(3000 * (i + 1))      // exponential-ish; the instances want the gap
  }
  throw new Error(`every Overpass mirror failed: ${last}`)
}

/** The already-contacted list, so a second run does not re-find the same businesses. */
const taken = new Set()
if (useExclude) {
  const p = process.env.OUTREACH_ENGINE_CONTACTS ||
    join(process.env.OUTREACH_ENGINE_HOME || join(homedir(), '.outreach-engine'), 'records', 'suppression.txt')
  if (existsSync(p)) {
    try {
      const raw = readFileSync(p, 'utf8')
      if (raw.trim().startsWith('{')) {
        for (const c of Object.values(JSON.parse(raw).contacts || {})) {
          if (c?.email) taken.add(String(c.email).toLowerCase())
        }
      } else {
        for (const l of raw.split('\n')) if (l.includes('@')) taken.add(l.trim().toLowerCase())
      }
    } catch { /* an unreadable list must not stop a run; it only means less dedupe */ }
  }
}

const seen = new Set()
const leads = []
const stats = { queries: 0, elements: 0, noEmail: 0, taken: 0, duplicate: 0, kept: 0, regionsDone: 0, errors: [] }

const save = () => {
  if (!out) return
  writeFileSync(out, JSON.stringify({ stats, leads }, null, 2))
}

for (const [name, box] of boxes) {
  if (leads.length >= limit) break
  const parts = []
  for (const f of filters) {
    for (const k of EMAIL_KEYS) {
      for (const kind of ['node', 'way']) parts.push(`${kind}${f}${k}(${box});`)
    }
  }
  const query = `[out:json][timeout:170];(${parts.join('')});out tags center;`
  stats.queries++
  let j
  try {
    j = await overpass(query)
  } catch (e) {
    stats.errors.push(`${name}: ${e.message}`)
    save()                                  // written after EVERY region, failures included
    continue
  }
  for (const el of j.elements || []) {
    stats.elements++
    const t = el.tags || {}
    const email = String(t.email || t['contact:email'] || '').trim().toLowerCase()
    if (!email || !/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(email)) { stats.noEmail++; continue }
    if (taken.has(email)) { stats.taken++; continue }
    if (seen.has(email)) { stats.duplicate++; continue }
    seen.add(email)
    const website = String(t.website || t['contact:website'] || t.url || '').trim()
    leads.push({
      name: t.name || t.operator || '',
      email,
      website,
      domain: (() => { try { return website ? new URL(/^https?:/i.test(website) ? website : `https://${website}`).hostname.replace(/^www\./, '') : '' } catch { return '' } })(),
      // The queried trade that matched. Falls back to the raw tag for a --tags run,
      // where there is no shorthand to report.
      trade: matchedTrades(t)[0] || t.craft || t.shop || t.office || t.amenity || t.healthcare || t.leisure || t.studio || '',
      trades: matchedTrades(t),
      // Every trade tag the business publishes, so a second trade is visible rather
      // than silently dropped: this is how a locksmith turns out to also be a cobbler.
      osmTags: Object.fromEntries(TAG_KEYS.filter((k) => t[k]).map((k) => [k, t[k]])),
      phone: t.phone || t['contact:phone'] || '',
      city: t['addr:city'] || '',
      postcode: t['addr:postcode'] || '',
      street: [t['addr:housenumber'], t['addr:street']].filter(Boolean).join(' '),
      country: t['addr:country'] || '',
      lat: el.lat ?? el.center?.lat ?? null,
      lon: el.lon ?? el.center?.lon ?? null,
      osm: `https://www.openstreetmap.org/${el.type}/${el.id}`,
      // The provenance line in the email is written from this, never from an assumption.
      source: 'OpenStreetMap',
      source_detail: `published as the ${t.email ? 'email' : 'contact:email'} tag on ${el.type}/${el.id}, region ${name}`,
      region: name
    })
    stats.kept++
    if (leads.length >= limit) break
  }
  stats.regionsDone++
  save()
  if (!flag('quiet')) {
    process.stderr.write(`${name}: ${stats.kept} kept so far (${stats.elements} elements seen)\n`)
  }
}

save()
const payload = { stats, leads }
if (out) console.log(JSON.stringify({ stats, out, leads: `${leads.length} written to ${out}` }, null, 2))
else console.log(JSON.stringify(payload, null, 2))
