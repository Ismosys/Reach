# Pitching

Read this before writing any outreach message, in any industry. The house style and the
structure below are market-neutral; the arguments come from the user's
`profile.positioning` and `targeting.opportunities`.

## House style

- Plain, warm, specific. Like a competent person who actually looked, not a salesperson.
- **No em dashes.** Commas, full stops, or a colon. The guard refuses them.
- No hype words, no exclamation marks, no emoji, no "I hope this finds you well".
- Short paragraphs. Bold only for section labels, and only in a long reply.
- Match their register exactly. Three casual lines get three back; a formal
  five-question email gets headed sections.
- One specific, verifiable, slightly surprising fact beats three paragraphs of benefits.
- Write at the length the content earns. The guard's floor exists because a message too
  short to carry a researched specific has nothing in it that earns a reply.

If the user's `profile.copy.register` says something different, theirs wins.

## The shape of a cold email

Six parts, in this order. Each is one short paragraph.

1. **Greeting.** By name only when it is safe (see Greeting below), otherwise "Hi there".
2. **The opener: how you found them, and the one true thing.** Names the specific. This
   is the only paragraph that cannot be reused.
3. **The finding, and what it costs them.** What you noticed, stated plainly, and why it
   matters to their business. No catastrophising.
4. **The stakes, in their terms.** The argument from `profile.positioning.core_argument`,
   applied to this prospect. For a business, customers and bookings. For an individual,
   ownership and permanence. Never art to a business owner, never growth metrics to
   somebody who does not care about them.
5. **The offer.** What you do, named. If the user has a smaller option, name both as
   options, so the hesitant prospect knows the smaller one exists.
6. **The close: a question answerable in one word.** Plus the compliance footer, which is
   applied centrally and is not part of the pitch.

## No price in a cold email

**Default: no figure, no range, no "starting from", no monthly.** The number goes in the
**reply**, once they have asked, where there is a conversation around it.

The evidence: fourteen prospects asked the price in a thread, were told, and none bought.
A figure in a cold email is only something to decline. It is also an invitation to
compare you with somebody cheaper before you have said anything they care about.

What does belong in a cold email is **the options, named without numbers**. If the user
sells a full version and a smaller version, both go in, because the bet is that an
uncommitted prospect takes the smaller one and they can only take it if they know it
exists.

This is configurable (`profile.copy.prices_in_cold_email`), and the guard enforces
whichever way it is set. If a user wants prices in cold email, that is their call: say
once what the measurement showed, then do as they ask.

## Subject lines

Short, lowercase, specific, no sales words. The best ones quote something only that
person would recognise.

| Good | Why |
|---|---|
| `the stuff that's too big to upload` | their own words back |
| `before <their unreleased thing> drops` | proves you read their message |
| `Re: <their domain>, a few things I found` | for an audit, and it is genuinely a reply |
| `shall we start Monday?` | for a close |

Avoid anything that reads like the spam everyone deletes: "I noticed some issues with
your website". And **never send a cold email with a fake `Re:`**: it pretends to be a
reply, the guard refuses it, and in some jurisdictions a deceptive subject line is itself
the violation.

One subject line that was the worst in a 750-email run: `who owns <domain>?`. To somebody
who built their own site it reads as an accusation. Never let a subject question
something the prospect might be proud of.

## Variants: three per slot, or a batch becomes a fingerprint

Give every slot at least three wordings of the same verified claim: three openers, three
statements of the finding (each with its own subject), three closes, three versions of
the offer. Pick with `variants.mjs`:

```js
import { vpick, fingerprint } from './variants.mjs'
const opener = vpick(lead.domain || lead.email, 'opener', OPENERS)
```

Why it is a checksum and not a random choice: a rerun must give the same prospect the
same copy, or a duplicate draft stops looking like a duplicate. Why it is salted per
slot: unsalted, three variants across five slots give three distinct emails rather than
243. Why `crc32` and not a language hash: a per-process hash gives a lead different copy
on every run.

**A variant is a rewording of a claim the research verified. It is never a new claim.**

**Then measure it before drafting.** The variant maths promises diversity; only
measurement delivers it:

```bash
node scripts/guard.mjs check messages.json      # prints the repetition profile
```

Roughly one skeleton per message is healthy. A few hundred messages across a single
skeleton is a fingerprint, and has to be redrafted rather than sent. Drafting a whole
remainder is how it happens: most of the batch lands on one angle, and with one template
that is a batch of near-identical bodies from a handful of inboxes that share a sending
reputation. `draft.mjs` refuses a batch that fails this, unless forced.

## Greeting

Use `greeting.mjs`. Four laws, each one a real mistake:

1. **A name only when the mailbox token IS a known first name.** An earlier version
   accepted any all-letter mailbox and produced 211 named greetings, nearly all wrong:
   "Hi Northgatedanceschool", "Hi Receptionist", "Hi President", "Hi Contactus". The
   costs are not symmetric: "Hi there" to a real person reads as a normal email and loses
   nothing, while "Hi Thebrooklyndancecenters" tells the reader a machine wrote it in the
   first two words, and no finding further down recovers from that.
2. **Never greet a company, band or act by its name.** It is not a person.
3. **Never put a person's first name on a mailbox that is not provably theirs.** "Hi
   Richard" to Richard's agent Will ends the read.
4. **Never misspell a name you could have read correctly.** `frank@francinebramleypr.com`
   trades as Francine Bramley PR, so the owner almost certainly spells it Francine.

Most business listings end up at "Hi there", and that is correct.

## Give something away

The strongest paragraph in a cold email is the one that is useful whether or not they
ever reply. Name the two easiest fixes and tell them to do them regardless:

> Do these two today regardless of whether we ever speak again.

That line is what makes people answer. It is also the only part of a cold email that is
not about the sender.

## Writing to a business versus an individual

| | Business | Individual |
|---|---|---|
| Subject of the argument | customers, bookings, revenue | ownership, permanence, control |
| What to show | the payback, **in the reply**: an hourly rate against the cost, so it pays for itself in N hours | what they lose if a platform changes its mind |
| What not to say | anything about their craft or their art | anything about growth, reach, algorithms, "building your brand" |
| Who decides | the owner, not the staff mailbox | them |
| Register | plainer, shorter, more commercial | warmer, slower, more personal |

The payback calculation is unanswerable in a way no benefit statement is, but it needs a
number, so it belongs in the reply rather than the cold email.

For an older or second-career individual buyer, drop growth language entirely. The motive
is permanence: work that exists somewhere that belongs to them, for as long as they want
it there. Expect that segment to be the best individual buyer in most markets, because
they have savings, a legacy motive, and no time.

## Never pitch a redesign, a rebuild or a replacement

Nobody wants one. If the prospect already has the thing you sell, the way in is an
**audit**: find two real defects, give away the fixes, and make the ownership or
improvement argument second. That earns the reply. "You should replace this" does not.

## Writing to somebody who already has what you sell

This is usually the best segment, and it needs a different frame: they are a proven buyer
who is already paying somebody. Rank your angles and use the highest one you verified.
The angle that generalises best across markets is **ownership**: if they are renting the
thing, stopping the subscription takes it away, because it was never theirs.

Two cautions:
- Do not quote what you think their current provider charges them. List prices vary
  enormously and a figure they can check against their own card statement in one click
  will end the email. Say "a plan you pay for monthly", never a number, unless they told
  you the number.
- Do not tell somebody they rent something they own outright. A hosting fingerprint is
  not a provider fingerprint.

## The checklist before anything is drafted

- Every factual claim verified, not inferred, and recorded in `verified`
- The correct persona signature for that inbox
- No em dashes, no exclamation marks, no hype
- Their name spelled as they spell it; their own words spelled as they wrote them, even
  if they typo'd
- A closing question, above the footer
- The opt-out line and the postal address present
- Nothing in the message that you flagged to the user as unconfirmed
- Repetition measured across the batch

Then `guard.mjs` checks every one of those mechanically, and a failure **drops the lead**.
Never edit a message to get it past the guard. Reroute to a finding you actually
verified, or drop the prospect.
