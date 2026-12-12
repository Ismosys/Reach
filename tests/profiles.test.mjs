// Test §9: the same engine, five different businesses.
//
// Each example profile is loaded as its own campaign in a throwaway config directory,
// validated, then used to check a representative good message and a representative bad
// one. What this proves is the claim the whole repository rests on: the research,
// qualification and copy intelligence are identical for every install, while the
// identity, audience, angles, banned words and compliance footer are entirely the
// installer's own.
//
// Run: node --test "tests/*.test.mjs"
import { test, before } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)))
const SCRIPTS = join(ROOT, 'skill', 'scripts')
const HOME = mkdtempSync(join(tmpdir(), 'oe-test-'))
process.env.OUTREACH_ENGINE_HOME = HOME       // for the in-process imports below
const env = { ...process.env, OUTREACH_ENGINE_HOME: HOME }   // and for the child processes

const PROFILES = [
  { id: 'a', file: 'a-music-promoter.json', who: 'music promoter -> musicians' },
  { id: 'b', file: 'b-web-developer.json', who: 'web developer -> local businesses' },
  { id: 'c', file: 'c-designer-authors.json', who: 'designer -> authors and presses' },
  { id: 'd', file: 'd-seo-freelancer.json', who: 'SEO freelancer -> US businesses' },
  { id: 'e', file: 'e-three-accounts.json', who: 'VA agency, three inboxes, two campaigns' }
]

const run = (script, args) => execFileSync('node', [join(SCRIPTS, script), ...args], { env, encoding: 'utf8' })
const json = (s) => JSON.parse(s.slice(s.indexOf('{')))

let guard, config

before(async () => {
  // config.mjs reads the home directory at import time, so the env must be set first.
  guard = await import(join(SCRIPTS, 'guard.mjs'))
  config = await import(join(SCRIPTS, 'config.mjs'))
  for (const p of PROFILES) {
    run('onboard.mjs', ['init', '--from', join(ROOT, 'examples', p.file), '--campaign', p.id])
  }
})

/** A message built from a profile's own configuration: footer, signer, options. */
function messageFor(cfg, { verified, claims, body, subject, to }) {
  const C = cfg.profile.compliance
  return {
    to,
    subject,
    cold: true,
    checkSuppression: false,
    verified,
    claims,
    persona: cfg.profile.operator.name,
    body: `${body}\n\nBest,\n${cfg.profile.operator.name}\n\n${C.opt_out_line}\n${C.postal_address}`
  }
}

const GOOD = {
  a: {
    to: 'dana@danalowell.com',
    subject: 'the genre tag on Weather Front',
    verified: { release_tag: 'Weather Front', missing_tag: 'no genre tag on the release page' },
    claims: ['release_tag', 'missing_tag'],
    body: `Hi there,\n\nI came across Weather Front on your Bandcamp page and played it twice before writing this. The thing I noticed is that there is no genre tag on the release page at all, which is the field most curator tools read first when they are deciding what a track is.\n\nThat is a two minute fix and worth making whether or not we ever speak again: add the two tags you would use yourself, on the release rather than the artist page.\n\nThe reason it matters is that editorial submission windows close before a record is three weeks old, so a release that is hard to classify gets skipped rather than queued.\n\nWould a short written read of how Weather Front is positioned be useful?`
  },
  b: {
    to: 'tim@novakplumbing.com',
    subject: 'novakplumbing.com on a phone',
    verified: { viewport: 'no meta viewport tag on the homepage' },
    claims: ['viewport'],
    body: `Hi Tim,\n\nI came across your listing in the Columbus chamber directory and had a proper look at novakplumbing.com. There is no meta viewport tag on the homepage, which means a phone renders the page at desktop width and the visitor has to pinch and scroll to find your number.\n\nMost of the traffic to a plumbing site is somebody standing in a wet kitchen holding a phone, so that one missing line is costing you calls. It is a single tag and your current provider can add it today, whether or not we ever speak again.\n\nThe other thing worth knowing is that the site is rented: the template was never yours, so it goes when the subscription stops.\n\nWould a written page plan for a site you own outright be useful?`
  },
  c: {
    to: 'helena@helenamarchbooks.com',
    subject: 'The Salt Road at thumbnail size',
    verified: { title: 'The Salt Road', thumbnail_issue: 'the subtitle is unreadable below about 120 pixels wide' },
    claims: ['title', 'thumbnail_issue'],
    body: `Hi Helena,\n\nI found The Salt Road in a store listing and did what a buyer does, which is look at the cover at thumbnail size. At that size the subtitle is unreadable below about 120 pixels wide, and the title holds up well, so the cover is doing most of its job and losing the one line that says what kind of book it is.\n\nWorth fixing whether or not we ever speak again: set the subtitle at roughly twice its current size and drop the tracking, and leave the title exactly as it is.\n\nI ask because the series is unfinished, and a subtitle that reads at 80 pixels is the cheapest thing on a cover to get right before the next one.\n\nWould a thumbnail read of all three covers side by side be useful?`
  },
  d: {
    to: 'marie@beltonsupply.com',
    subject: 'robots.txt on beltonsupply.com',
    verified: { robots_rule: 'Disallow: /products/' },
    claims: ['robots_rule'],
    body: `Hi Marie,\n\nI came across Belton Supply in the MHEDA member directory and crawled a few pages. Your robots.txt carries the line "Disallow: /products/", which blocks the whole product section from being crawled, so none of those pages can appear in a search result at all.\n\nThat is almost certainly left over from a staging setup. Removing that one line is the fix, and your developer can do it this week whether or not we ever speak again.\n\nI am not going to tell you what it is worth, because I cannot see your figures from out here. I can tell you the pages are currently not in the race.\n\nWould the next three findings in priority order be useful?`
  },
  e: {
    to: 'jo@fieldandform.co.uk',
    subject: 'the coordinator role you posted',
    verified: { job_ad: 'Studio Coordinator', founder_address: 'the contact page address is the founder\'s own' },
    claims: ['job_ad', 'founder_address'],
    body: `Hi Jo,\n\nYou posted a Studio Coordinator role 14 days ago, and the address on your contact page is your own rather than a studio mailbox, so I suspect the admin is currently landing on you while the role is open.\n\nThat is the need I work on, at about a quarter of the cost of the hire and with somebody in place in a fortnight rather than three months. The same person every week, interviewed by you, trained on your tools first.\n\nWorth saying that if you want the hire rather than the arrangement, the posting reads well and I would leave it running.\n\nWould the task list I put together from your own site be useful?`
  }
}

for (const p of PROFILES) {
  test(`[${p.id}] ${p.who}: configuration is valid`, () => {
    const cfg = config.loadConfig(p.id)
    const v = config.validateConfig(cfg)
    assert.deepEqual(v.errors, [], `errors: ${v.errors.join('; ')}`)
    assert.equal(v.ok, true)
    assert.ok(cfg.profile.operator.name && !/CHANGEME/.test(cfg.profile.operator.name))
    assert.ok(cfg.profile.compliance.postal_address.length > 20)
    assert.ok(cfg.targeting.qualification.pay_signals.length >= 4, 'a real install needs several pay signals')
    assert.ok(cfg.targeting.opportunities.length >= 3, 'needs ranked, verifiable angles')
    assert.ok(cfg.rules.length > 400, 'rules.md should carry the installer\'s own rules')
  })

  test(`[${p.id}] a researched message passes that install's guard`, () => {
    const cfg = config.loadConfig(p.id)
    const m = messageFor(cfg, GOOD[p.id])
    const r = guard.check(m, m, cfg)
    assert.deepEqual(r.reasons, [], `should pass: ${JSON.stringify(r.reasons, null, 1)}`)
  })

  test(`[${p.id}] that install's own banned phrases are enforced`, () => {
    const cfg = config.loadConfig(p.id)
    const own = cfg.profile.copy.banned_phrases
    assert.ok(own.length >= 5, 'each example should carry market-specific banned phrases')
    const g = GOOD[p.id]
    const m = messageFor(cfg, { ...g, body: `${g.body.slice(0, -1)} and ${own[0]}?` })
    const r = guard.check(m, m, cfg)
    assert.equal(r.ok, false)
    assert.ok(r.reasons.some((x) => x.includes(own[0])), `expected "${own[0]}" to be refused, got ${JSON.stringify(r.reasons)}`)
  })

  test(`[${p.id}] a price in a cold email is refused`, () => {
    const cfg = config.loadConfig(p.id)
    const g = GOOD[p.id]
    const m = messageFor(cfg, { ...g, body: g.body.replace('Hi', 'It is $1,200 all in. Hi') })
    assert.equal(guard.check(m, m, cfg).ok, false)
  })

  test(`[${p.id}] an unverified claim is refused`, () => {
    const cfg = config.loadConfig(p.id)
    const g = GOOD[p.id]
    const m = messageFor(cfg, { ...g, claims: [...g.claims, 'something_i_did_not_check'] })
    const r = guard.check(m, m, cfg)
    assert.equal(r.ok, false)
    assert.ok(r.reasons.some((x) => x.includes('something_i_did_not_check')))
  })

  test(`[${p.id}] the install's own compliance footer is required`, () => {
    const cfg = config.loadConfig(p.id)
    const g = GOOD[p.id]
    const m = messageFor(cfg, g)
    m.body = m.body.replace(cfg.profile.compliance.postal_address, '')
    const r = guard.check(m, m, cfg)
    assert.equal(r.ok, false)
    assert.ok(r.reasons.some((x) => x.includes('postal address is missing')))
  })
}

test('configurations stay independent of each other', () => {
  const a = config.loadConfig('a')
  const d = config.loadConfig('d')
  assert.notEqual(a.profile.operator.name, d.profile.operator.name)
  assert.notEqual(a.profile.compliance.postal_address, d.profile.compliance.postal_address)

  // D bans "I noticed some issues with your website"; A does not, and must not inherit it.
  const dBan = 'I noticed some issues with your website'
  assert.ok(d.profile.copy.banned_phrases.includes(dBan))
  assert.ok(!a.profile.copy.banned_phrases.includes(dBan))

  // A's message must not be judged against D's footer, and vice versa.
  const ma = messageFor(a, GOOD.a)
  assert.equal(guard.check(ma, ma, a).ok, true, "A's message passes A's config")
  assert.equal(guard.check(ma, ma, d).ok, false, "A's message must fail D's config: different footer")
})

test('a campaign inherits the base config and appends its rules', () => {
  // B as base, then a campaign that overrides only the word cap.
  run('onboard.mjs', ['init', '--from', join(ROOT, 'examples', 'b-web-developer.json')])
  run('onboard.mjs', ['campaign', 'new', 'tight'])
  writeFileSync(join(HOME, 'campaigns', 'tight', 'profile.json'), JSON.stringify({ copy: { word_cap: 90 } }))
  writeFileSync(join(HOME, 'campaigns', 'tight', 'rules.md'), '- Keep it under 90 words for this campaign.\n')
  const base = config.loadConfig(null)
  const tight = config.loadConfig('tight')
  assert.equal(base.profile.copy.word_cap, 220)
  assert.equal(tight.profile.copy.word_cap, 90, 'the campaign overrides')
  assert.equal(tight.profile.operator.name, base.profile.operator.name, 'and inherits everything else')
  assert.ok(tight.rules.includes('under 90 words'), 'campaign rules are present')
  assert.ok(tight.rules.includes('Two pay signals'), 'and the standing rules are NOT replaced')
})

test('onboard show reports unanswered template values', () => {
  run('onboard.mjs', ['campaign', 'new', 'blank'])
  run('onboard.mjs', ['scaffold', '--campaign', 'blank'])
  const o = json(run('onboard.mjs', ['show', '--campaign', 'blank']))
  assert.ok(o.unanswered.length > 5, 'a scaffolded campaign is full of CHANGEME and should say so')
  // An untouched template must not validate even when it inherits a valid base config,
  // or a half-finished setup would silently draft somebody else's copy.
  assert.equal(o.validation.ok, false, 'and it must not validate')
})

test('a finished configuration reports nothing unanswered', () => {
  // The complement of the test above, and the one that catches an over-eager placeholder
  // rule. It regressed once: the check for an unreplaced "<your name>" was written
  // /^<.*>$/, which greedily swallows "<genre> + <recent month>" as well. That is a real
  // answer in example C, so a complete configuration was reported as unfinished.
  for (const p of PROFILES) {
    const o = json(run('onboard.mjs', ['show', '--campaign', p.id]))
    assert.deepEqual(o.unanswered, [], `${p.file} should be complete, but show flagged: ${o.unanswered.join(', ')}`)
  }
})

test('a bare placeholder is still caught, a slot notation is not', () => {
  run('onboard.mjs', ['campaign', 'new', 'slots'])
  run('onboard.mjs', ['scaffold', '--campaign', 'slots'])
  run('onboard.mjs', ['set', '--campaign', 'slots', '--path', 'profile.operator.name', '--value', '<your name>'])
  run('onboard.mjs', ['set', '--campaign', 'slots', '--path', 'profile.operator.role', '--value', '<trade> in <city>'])
  const o = json(run('onboard.mjs', ['show', '--campaign', 'slots']))
  assert.ok(o.unanswered.includes('profile.operator.name'), 'a bare <your name> is an unreplaced placeholder')
  assert.ok(!o.unanswered.includes('profile.operator.role'), 'a multi-slot string is an answer, not a placeholder')
})

test('no send path exists, proved by scanning the installed skill', async () => {
  const { proveNoSendPath } = await import(join(SCRIPTS, 'doctor.mjs'))
  const r = proveNoSendPath(join(ROOT, 'skill'))
  assert.ok(r.scanned >= 8, 'should have scanned the scripts')
  assert.deepEqual(r.findings, [], `found a send path: ${JSON.stringify(r.findings, null, 1)}`)
})

test('the music adapters carry no send path either', async () => {
  const { proveNoSendPath } = await import(join(SCRIPTS, 'doctor.mjs'))
  const r = proveNoSendPath(join(ROOT, 'adapters'))
  assert.deepEqual(r.findings, [], `found a send path in the adapters: ${JSON.stringify(r.findings, null, 1)}`)
})

const tracked = () =>
  execFileSync('git', ['ls-files'], { cwd: ROOT, encoding: 'utf8' })
    .split('\n')
    .filter((f) => f && f !== 'tests/profiles.test.mjs')

test('no personal data is in the repository', () => {
  /*
   * The needles are deliberately NOT written here. A list of "strings that must never
   * appear" sitting in a public file publishes every one of them, and splitting them
   * across a `+` hides them from grep and from nobody at all. So this test checks the
   * shapes that hold for every installer, and takes installer-specific strings from
   * outside the repository: `.private-strings` (gitignored, one per line) or
   * $OUTREACH_ENGINE_PRIVATE_STRINGS. With neither configured the shape checks still run.
   */
  const supplied = []
  try {
    supplied.push(...readFileSync(join(ROOT, '.private-strings'), 'utf8').split('\n'))
  } catch { /* none configured, which is the normal case for a fresh clone */ }
  supplied.push(...(process.env.OUTREACH_ENGINE_PRIVATE_STRINGS || '').split(','))
  const PRIVATE = supplied.map((s) => s.trim()).filter((s) => s.length >= 4)

  // A path out of somebody's home directory says who built this and on what machine.
  const HOME = /\/(?:Users|home)\/(?!you\b|user\b|me\b|name\b|runner\b)[a-z][a-z0-9._-]+\//i
  // The owner's handle belongs in a clone URL and nowhere else: anywhere inside the
  // skill it would mean something is hardcoded to one installer.
  const OWNER = 'Ismo' + 'sys'
  const CLONE_URL_OK = new Set(['README.md', 'docs/INSTALL.md', 'install.sh'])

  const hits = []
  for (const f of tracked()) {
    let t = ''
    try { t = readFileSync(join(ROOT, f), 'utf8') } catch { continue }
    for (const n of PRIVATE) if (t.includes(n)) hits.push(`${f}: a configured private string`)
    const home = t.match(HOME)
    if (home) hits.push(`${f}: a path out of somebody's home directory, ${home[0]}`)
    if (t.includes(OWNER) && !CLONE_URL_OK.has(f)) hits.push(`${f}: the owner's handle outside a clone URL`)
  }
  assert.deepEqual(hits, [], `personal data in the repo:\n${hits.join('\n')}`)
})

test('no record of anybody\'s outreach activity is in the repository', () => {
  /*
   * The methodology is published. The campaign it was learned from is not, and this test
   * is the difference between the two.
   *
   * A rule reads "a batch drafted on one skeleton is a fingerprint, so redraft it". A
   * record reads "<N> messages across one skeleton had to be deleted and redrafted" --
   * which tells a reader how much mail somebody sent, how badly it went and what they did
   * about it. Anyone with the repository link can read that, and anyone running this skill
   * will quote it back at them as a warning. The rule is the useful half; the count is
   * somebody's private operating history and compliance record. (The illustrations here
   * are deliberately written with <N> rather than a figure, for the same reason.)
   *
   * Scanning for numbers cannot separate them: "check it by hand against 50 prospects" is
   * a threshold and "<N> emails went out with no opt-out line" is a disclosure, and no
   * regex tells those apart. The phrasing does, because a log is written in the past tense
   * about one particular run. These are the phrases that turned rules into records here
   * before. Add to the list rather than working around it.
   */
  const LOG = [
    'the original install', 'the original market', 'the original operator',
    'in one run', 'on one run', 'in a single run', 'one such run',
    'measured on one', 'measured over', 'ever emailed',
    'one operator', 'this operator', 'had to be deleted'
  ]
  const hits = []
  for (const f of tracked()) {
    let t = ''
    try { t = readFileSync(join(ROOT, f), 'utf8') } catch { continue }
    const low = t.toLowerCase()
    for (const p of LOG) if (low.includes(p)) hits.push(`${f}: "${p}"`)
  }
  assert.deepEqual(hits, [], `a record of somebody's activity in the repo:\n${hits.join('\n')}`)
})
