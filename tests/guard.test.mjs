// Every assertion here is a real email that went out wrong once.
// Run: node --test tests/
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { check, checkBatch, BANNED_DEFAULT } from '../skill/scripts/guard.mjs'

const CFG = {
  profile: {
    operator: { name: 'Sam Reed' },
    compliance: {
      commercial_email: true,
      opt_out_line: 'If you would rather I did not write again, reply with the word stop and I will not.',
      postal_address: '114 Mill Road, Suite 8, Portland, OR 97204'
    },
    copy: { prices_in_cold_email: false, word_cap: 240, word_floor: 40 }
  },
  targeting: {}
}

const OPT = CFG.profile.compliance.opt_out_line
const POST = CFG.profile.compliance.postal_address

const good = (over = {}) => ({
  to: 'dave@sofasongs.com',
  subject: 'the page title on sofasongs.com',
  cold: true,
  checkSuppression: false,
  name: 'Sofa Songs',
  verified: { title: 'Home - Sofa Songs' },
  claims: ['title'],
  body: [
    'Hi Dave,',
    '',
    'I came across Sofa Songs and had a proper look at the site. The page title reads "Home - Sofa Songs", which spends the strongest position in a search result on a menu label rather than on what you actually do.',
    '',
    'It is a five minute change and worth making whether or not we ever speak again: put the trade and the city in that line instead.',
    '',
    'Would a short written plan for the rest of the page be useful?',
    '',
    'Best,',
    'Sam Reed',
    '',
    OPT,
    POST
  ].join('\n'),
  ...over
})

test('a body written as an array of lines is joined with newlines, not commas', () => {
  // String(array) joins with commas, so an array body arrived as one comma-run and the
  // newline-sensitive checks failed on a correct message: "no sign-off" about a message
  // signed "Thanks, / Tom Varga". An array is the natural shape in a JSON file.
  const asString = good()
  const asArray = { ...asString, body: asString.body.split('\n') }
  const a = check(asString, asString, CFG)
  const b = check(asArray, asArray, CFG)
  assert.deepEqual(a.reasons, [])
  assert.deepEqual(b.reasons, [], 'the same message must pass whether its body is a string or lines')
})

test('an address rebuilt from the domain is refused', () => {
  /*
   * A roofer's site is on cedarlineroofing.com and the address published on it is
   * info@cedarlinegc.com — a second company domain. "info@cedarlineroofing.com" looks right
   * and goes nowhere, or to a stranger who now has the pitch.
   */
  const lead = { name: 'Cedarline Roofing', email: 'info@cedarlinegc.com', domain: 'cedarlineroofing.com', verified: { title: 'cedarlineroofing' } }
  const ok = { ...good(), to: 'info@cedarlinegc.com', name: 'Cedarline Roofing', lead }
  const invented = { ...ok, to: 'info@cedarlineroofing.com' }

  const r = check(invented, lead, CFG)
  assert.ok(r.reasons.some((r2) => /published address is info@cedarlinegc\.com/.test(r2)), r.reasons.join(' | '))
  assert.ok(!check(ok, lead, CFG).reasons.some((r2) => /addressed to/.test(r2)), 'the real address passes')
})

test('verified findings are read from the message as well as the lead', () => {
  // With a lead nested on the message, the message's own `verified` was discarded and
  // the guard reported "nothing verified is recorded" about three checked facts.
  const lead = { name: 'Sofa Songs', email: 'dave@sofasongs.com' }
  const withOnMessage = { ...good(), lead, verified: { title: 'Home - Sofa Songs' } }
  const r = check(withOnMessage, lead, CFG)
  assert.ok(!r.reasons.some((x) => /nothing verified is recorded/.test(x)), r.reasons.join(' | '))
  assert.ok(!r.reasons.some((x) => /asserts "title"/.test(x)), 'the claim is backed by the message\'s own verified map')
  assert.deepEqual(r.reasons, [])

  // And with the findings on the lead instead, which is the other legitimate shape.
  const onLead = { ...good(), lead: { ...lead, verified: { title: 'Home - Sofa Songs' } } }
  delete onLead.verified
  assert.deepEqual(check(onLead, onLead.lead, CFG).reasons, [])
})

const fails = (msg, needle) => {
  const r = check(msg, msg, CFG)
  assert.equal(r.ok, false, `expected a failure mentioning "${needle}" but it passed`)
  assert.ok(r.reasons.some((x) => x.toLowerCase().includes(needle.toLowerCase())),
    `expected "${needle}" in: ${JSON.stringify(r.reasons, null, 1)}`)
}

test('a correct message passes', () => {
  const r = check(good(), good(), CFG)
  assert.deepEqual(r.reasons, [])
  assert.equal(r.ok, true)
})

test('the opt-out line is mandatory on cold commercial mail', () => {
  fails(good({ body: good().body.replace(OPT, '') }), 'opt-out line is missing')
})

test('the postal address is mandatory on cold commercial mail', () => {
  fails(good({ body: good().body.replace(POST, '') }), 'postal address is missing')
})

test('an unconfigured postal address blocks every cold email', () => {
  const cfg = { ...CFG, profile: { ...CFG.profile, compliance: { ...CFG.profile.compliance, postal_address: '' } } }
  const r = check(good(), good(), cfg)
  assert.ok(r.reasons.some((x) => x.includes('no postal address is configured')))
})

test('the message must end on a question, above the footer', () => {
  fails(good({ body: good().body.replace('Would a short written plan for the rest of the page be useful?', 'Let me know.') }),
    'does not end on a question')
})

test('an em dash is refused in our own writing', () => {
  fails(good({ body: good().body.replace('which spends', '— which spends') }), 'banned phrase "—"')
})

test("but a prospect's own name may carry a banned character", () => {
  const m = good({
    name: 'NO BS! Brass',
    to: 'dave@nobsbrass.com',
    subject: 'the page title on nobsbrass.com',
    verified: { title: 'Home - NO BS! Brass' },
    body: good().body.replace(/Sofa Songs/g, 'NO BS! Brass').replace('sofasongs.com', 'nobsbrass.com')
  })
  const r = check(m, m, CFG)
  assert.deepEqual(r.reasons, [])
})

test('a price is refused in a cold email when the install forbids it', () => {
  fails(good({ body: good().body.replace('It is a five minute change', 'The full job is $800 and it is a five minute change') }),
    'price appears in a cold email')
})

test('a recurring price is refused too', () => {
  fails(good({ body: good().body.replace('It is a five minute change', 'It runs 49 a month and is a five minute change') }),
    'recurring price')
})

test('a claim with no verified value is refused', () => {
  fails(good({ claims: ['title', 'no_mailing_list'] }), 'no verified value')
})

test('a lead with nothing verified is refused outright', () => {
  fails(good({ verified: {}, claims: [] }), 'nothing verified is recorded')
})

test('a verified specific must actually survive into the body', () => {
  fails(good({ verified: { title: 'Home - Sofa Songs' }, claims: [], body: good().body.replace('"Home - Sofa Songs", which spends the strongest position in a search result on a menu label rather than on what you actually do', 'your page title could be better and this is a longer sentence to clear the word floor comfortably') }),
    'no verified specific survived')
})

test('an unfilled token is caught', () => {
  fails(good({ body: good().body.replace('Hi Dave,', 'Hi {first_name},') }), 'unfilled {token}')
})

test('an unfilled bracket placeholder is caught', () => {
  fails(good({ body: good().body.replace('Sam Reed', '[Your Name]') }), 'banned phrase "[Your Name]"')
})

test('a missing value printed as None is caught', () => {
  fails(good({ body: good().body.replace('Sofa Songs and', 'None and') }), 'printed into the body as "None"')
})

test('an undecoded HTML entity is caught', () => {
  fails(good({ verified: { title: 'Home &amp; Away' }, body: good().body.replace('"Home - Sofa Songs"', '"Home &amp; Away"') }), 'HTML entity')
})

test('a greeting by a name the address does not support is caught', () => {
  fails(good({ to: 'info@northgatedanceschool.com', body: good().body.replace('Hi Dave,', 'Hi Northgatedanceschool,') }),
    'no safe first name')
})

test('"Hi there" is always acceptable', () => {
  const m = good({ to: 'info@sofasongs.com', body: good().body.replace('Hi Dave,', 'Hi there,') })
  assert.deepEqual(check(m, m, CFG).reasons, [])
})

test('a quoted string cut off at the storage cap is caught', () => {
  const clipped = 'x'.repeat(110)
  fails(good({ quote_clip_length: 110, verified: { heading: clipped }, claims: ['heading'], body: good().body.replace('"Home - Sofa Songs"', `"${clipped}"`) }),
    'storage cap')
})

test('a cold email dressed as a reply is refused', () => {
  fails(good({ subject: 'Re: our conversation' }), 'pretends to be a reply')
})

test('the signature must be the name on the inbox', () => {
  fails(good({ persona: 'Alex Pike' }), 'not signed by Alex Pike')
})

test('a too-thin cold email is refused', () => {
  fails(good({ body: ['Hi Dave,', '', 'Your title says "Home - Sofa Songs". Fix it?', '', 'Best,', 'Sam Reed', '', OPT, POST].join('\n') }), 'too thin')
})

test('a harvested address with two fields run together is refused', () => {
  fails(good({ to: 'inquiries------christopher@gmail.com' }), 'two fields run together')
})

test('a percent-encoded address is refused', () => {
  fails(good({ to: '%20cw@band.com' }), 'percent-encoded')
})

test('a reply is not held to the cold-email rules', () => {
  const m = {
    to: 'dave@sofasongs.com', subject: 'Re: the page title on sofasongs.com', cold: false,
    checkSuppression: false, verified: { title: 'Home - Sofa Songs' }, claims: ['title'],
    body: ['Hi Dave,', '', 'Thanks for coming back. The full build is $800 and takes about two weeks, and the one page version is $350.', '', 'Your title still reads "Home - Sofa Songs", which I would change on day one.', '', 'Shall I send the deposit link?', '', 'Best,', 'Sam Reed'].join('\n')
  }
  const r = check(m, m, CFG)
  assert.deepEqual(r.reasons, [], 'a reply may quote a price and needs no footer')
})

test('a batch of identical bodies is reported as repetitive', () => {
  const msgs = Array.from({ length: 12 }, (_, i) => good({ to: `dave${i}@sofasongs.com` }))
  const out = checkBatch(msgs, CFG)
  assert.equal(out.passed.length, 12)
  assert.equal(out.repetition.healthy, false)
  assert.match(out.repetition.verdict, /too repetitive/)
})

test('the default banned list carries the AI tells', () => {
  for (const tell of ['—', '!', 'reach out', 'I hope this finds you well', 'to the next level']) {
    assert.ok(BANNED_DEFAULT.includes(tell), `${tell} should be banned by default`)
  }
})
