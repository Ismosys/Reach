// End to end, without touching the network: config -> guard -> records -> draft --dry-run.
// Run: node --test "tests/*.test.mjs"
import { test, before } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)))
const SCRIPTS = join(ROOT, 'skill', 'scripts')
const HOME = mkdtempSync(join(tmpdir(), 'oe-pipe-'))
process.env.OUTREACH_ENGINE_HOME = HOME
const env = { ...process.env, OUTREACH_ENGINE_HOME: HOME }

const run = (script, args, opts = {}) =>
  execFileSync('node', [join(SCRIPTS, script), ...args], { env, encoding: 'utf8', ...opts })
const tryRun = (script, args) => {
  try { return { ok: true, out: run(script, args) } }
  catch (e) { return { ok: false, out: `${e.stdout || ''}${e.stderr || ''}`, status: e.status } }
}
const json = (s) => JSON.parse(s.slice(s.indexOf('{')))

const OPT = 'If you would rather I did not write again, reply with the word stop and I will not.'
const POST = 'Varga Web, 1335 Dublin Road, Box 212, Columbus, OH 43215'

// Three wordings per slot, as pitching.md requires, so a batch is not a fingerprint.
const OPENERS = [
  (d) => `I came across your listing in the Columbus chamber directory and had a proper look at ${d}.`,
  (d) => `Your entry in the Columbus chamber directory is how I found ${d}, and I had a proper look at it.`,
  (d) => `I was going through the Columbus chamber directory and stopped on ${d} for long enough to check a few things.`
]
const FINDINGS = [
  (d) => `There is no meta viewport tag on the homepage, so a phone renders ${d} at desktop width and the visitor has to pinch and scroll before they find your number.`,
  (d) => `The homepage carries no meta viewport tag. That one missing line is why ${d} comes up shrunk on a phone, with the number too small to tap.`,
  (d) => `${d} has no meta viewport tag on its homepage, which is what makes a phone shrink the whole page to fit and bury the phone number.`
]
const STAKES = [
  'Most of the people looking for your trade are standing somewhere holding a phone, so that is where the call is won or lost.',
  'Nearly all of this traffic is on a phone, and a page that needs pinching loses the caller before the number is read.',
  'The visitor on a phone is the one who was going to call, and they are the one the shrunk page turns away.'
]
const CLOSES = [
  'Would a written page plan for a site you own outright be useful?',
  'Shall I put together the page plan for a site that belongs to you?',
  'Want me to write out what the five pages would hold?'
]

let variants
before(async () => { variants = await import(join(SCRIPTS, 'variants.mjs')) })

const LEADS = [
  ['tim@novakplumbing.com', 'novakplumbing.com', 'Tim'], ['rick@hartleyhvac.com', 'hartleyhvac.com', 'Rick'],
  ['dana@brightsmiledental.com', 'brightsmiledental.com', 'Dana'], ['owner@oakleafroofing.com', 'oakleafroofing.com', 'there'],
  ['greg@summitelectricoh.com', 'summitelectricoh.com', 'Greg'], ['info@maplelawncare.com', 'maplelawncare.com', 'there'],
  ['karen@westsidephysio.com', 'westsidephysio.com', 'Karen'], ['paul@delawaretreeservice.com', 'delawaretreeservice.com', 'Paul'],
  ['sandra@claytondrivingschool.com', 'claytondrivingschool.com', 'Sandra'], ['mike@rivervalleyplumbers.com', 'rivervalleyplumbers.com', 'Mike'],
  ['hello@grandviewdance.com', 'grandviewdance.com', 'there'], ['nina@shortnorthchiro.com', 'shortnorthchiro.com', 'Nina']
]

const build = (vary = true) => LEADS.map(([to, domain, greet]) => {
  const pick = (slot, arr) => (vary ? arr[variants.vindex(domain, slot, arr.length)] : arr[0])
  const body = [
    `Hi ${greet},`, '',
    pick('opener', OPENERS)(domain), '',
    pick('finding', FINDINGS)(domain), '',
    pick('stakes', STAKES), '',
    'It is a single tag and whoever maintains the site can add it today, whether or not we ever speak again.', '',
    pick('close', CLOSES), '', 'Best,', 'Tom Varga', '', OPT, POST
  ].join('\n')
  return {
    to, domain, subject: `${domain} on a phone`, angle: 'nomobile', cold: true,
    // An absence has nothing to quote, so it is recorded as a checked boolean.
    verified: { viewport: true }, claims: ['viewport'],
    name: domain, body
  }
})

test('setup: a configured install with one account', () => {
  run('onboard.mjs', ['init', '--from', join(ROOT, 'examples', 'b-web-developer.json')])
  // Written directly rather than via accounts.mjs, which would try to log in.
  writeFileSync(join(HOME, 'accounts.json'), JSON.stringify([
    { id: 'a', label: 'main', name: 'Tom Varga', email: 'tom@vargaweb.test', appPassword: 'abcdefghijklmnop', dailyCap: 8, enabled: true },
    { id: 'b', label: 'second', name: 'Tom Varga', email: 'hello@vargaweb.test', appPassword: 'abcdefghijklmnop', dailyCap: 8, enabled: true }
  ], null, 2), { mode: 0o600 })
  const o = json(run('onboard.mjs', ['show']))
  assert.equal(o.validation.ok, true)
  assert.equal(o.unanswered.length, 0, `unreplaced values: ${o.unanswered.join(', ')}`)
})

test('the guard passes a varied batch and reports it as healthy', () => {
  const f = join(HOME, 'messages.json')
  writeFileSync(f, JSON.stringify(build(true), null, 2))
  const o = json(run('guard.mjs', ['check', f, '--out', join(HOME, 'passed.json')]))
  assert.equal(o.checked, 12)
  assert.equal(o.dropped, 0, `drops: ${JSON.stringify(o.drops, null, 1)}`)
  assert.equal(o.passed, 12)
  assert.equal(o.repetition.healthy, true, o.repetition.verdict)
  assert.ok(o.repetition.distinctSkeletons >= 8, `only ${o.repetition.distinctSkeletons} distinct shapes`)
})

test('one template per slot is caught as a fingerprint', () => {
  const f = join(HOME, 'same.json')
  writeFileSync(f, JSON.stringify(build(false), null, 2))
  const o = json(run('guard.mjs', ['check', f, '--out', join(HOME, 'same-passed.json')]))
  assert.equal(o.passed, 12, 'each message is individually fine')
  assert.equal(o.repetition.healthy, false, 'but the batch is one skeleton')
  assert.equal(o.repetition.distinctSkeletons, 1)
})

test('draft refuses a fingerprinted batch rather than writing it', () => {
  const r = tryRun('draft.mjs', [join(HOME, 'same-passed.json'), '--dry-run'])
  assert.equal(r.ok, false, 'should refuse')
  assert.match(r.out, /Refusing to draft a batch this repetitive/)
})

test('draft --dry-run plans across both inboxes and writes nothing', () => {
  const o = json(run('draft.mjs', [join(HOME, 'passed.json'), '--dry-run']))
  assert.equal(o.dryRun, true)
  assert.equal(o.sendable, 12)
  assert.deepEqual(Object.values(o.plan), [6, 6], 'one shared queue, split evenly')
  assert.ok(o.sample.body.includes(OPT) && o.sample.body.includes(POST), 'the rendered sample carries the footer')
  assert.match(o.note, /Nothing was written/)
  assert.ok(!existsSync(join(HOME, 'records', 'journal.jsonl')), 'a dry run journals nothing')
})

test('daily caps bound the batch', () => {
  writeFileSync(join(HOME, 'accounts.json'), JSON.stringify([
    { id: 'a', name: 'Tom Varga', email: 'tom@vargaweb.test', appPassword: 'abcdefghijklmnop', dailyCap: 3, enabled: true }
  ], null, 2), { mode: 0o600 })
  const o = json(run('draft.mjs', [join(HOME, 'passed.json'), '--dry-run']))
  assert.deepEqual(o.plan, { 'tom@vargaweb.test': 3 })
  assert.equal(o.overflow, 9, 'the rest waits for tomorrow or another inbox')
})

test('the suppression list removes a prospect from the next batch', () => {
  run('records.mjs', ['suppress', 'tim@novakplumbing.com', '--note', 'asked to stop'])
  const chk = json(run('records.mjs', ['check', 'tim@novakplumbing.com']))
  assert.equal(chk.suppressed, true)
  assert.match(chk.verdict, /Contacted before/)

  const leads = join(HOME, 'leads.json')
  writeFileSync(leads, JSON.stringify(LEADS.map(([email]) => ({ email })), null, 2))
  const f = json(run('records.mjs', ['filter', leads, '--out', join(HOME, 'fresh.json')]))
  assert.equal(f.in, 12)
  assert.equal(f.fresh, 11)
  assert.equal(f.excluded.contacted, 1)

  // and the guard refuses them even if they survive into a message file.
  // No --out plus at least one drop is a non-zero exit, on purpose.
  const r = tryRun('guard.mjs', ['check', join(HOME, 'messages.json')])
  assert.equal(r.ok, false, 'dropping a lead with no --out should exit non-zero')
  const o = json(r.out)
  assert.equal(o.dropped, 1)
  assert.match(JSON.stringify(o.drops), /suppression list/)
})

test('records filter drops duplicates and leads with no address', () => {
  const f = join(HOME, 'messy.json')
  writeFileSync(f, JSON.stringify([
    { email: 'new1@example.com' }, { email: 'NEW1@example.com' }, { email: '' },
    { name: 'no address at all' }, { email: 'new2@example.com' }
  ]))
  const o = json(run('records.mjs', ['filter', f, '--out', join(HOME, 'messy-out.json')]))
  assert.equal(o.fresh, 2)
  assert.equal(o.excluded.duplicate, 1)
  assert.equal(o.excluded.noEmail, 2)
})

test('guard rules reports what this install actually enforces', () => {
  const o = json(run('guard.mjs', ['rules']))
  assert.equal(o.pricesInColdEmail, false)
  assert.equal(o.wordCap, 220)
  assert.equal(o.compliance.postalAddress, POST)
  assert.ok(o.bannedPhrases > 40, 'defaults plus this install\'s own')
})

test('doctor passes offline on a configured install', () => {
  const r = tryRun('doctor.mjs', ['--offline'])
  const o = json(r.out)
  const failed = o.checks.filter((c) => c.ok === false).map((c) => c.check)
  assert.deepEqual(failed, [], `failed: ${failed.join('; ')}`)
  assert.match(o.verdict, /cannot send/)
})

test('a message file with no sendable messages fails loudly', () => {
  const f = join(HOME, 'empty.json')
  writeFileSync(f, JSON.stringify([{ to: 'x@y.com' }]))
  const r = tryRun('draft.mjs', [f, '--dry-run'])
  assert.equal(r.ok, false)
  assert.match(r.out, /No messages with a to, subject and body/)
})
