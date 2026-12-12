# Methodology: why each rule is here

This skill was not designed in one go. Nearly every rule in it is here because the obvious
alternative was tried first and failed in a specific way, so each section states the
failure before the rule.

**Your market and your numbers will differ.** What transfers is not any figure but the
shape of the mistakes, because they are mistakes about people and evidence rather than
about an industry. Where a ratio is quoted it is a property of the web or of a protocol,
not a record of anybody's campaign.

No prospect is named and no run is reported. The examples are invented to show the shape.

---

## 1. The funnel fails at the price, not the reply

Run cold outreach at any volume and the losses concentrate in one place, and it is not
where people expect. Lead volume, deliverability and reply rate are all easier to improve
than the conversation that begins once somebody is actually interested.

This reframes everything else. A prospect asks what it costs, is told, and does not buy,
because the answer was a number with nothing around it: no date, no payback, and no
question they could answer in one word. Every stage before that one is cheap to improve,
and improving it changes nothing.

**What it produced:** every warm reply must end in a closing question. A real date, the
number and the deposit, and a one-word question. And no price in a cold email at all: a
figure in a first contact is only something to decline.

→ `references/replies.md`

## 2. Two pay signals, or no pitch

Most of any scraped pool is reachable only at a free mail address, and that is the group
that does not buy. Enthusiasm is not budget, and a large pool is not a source.

**What it produced:** every prospect needs two independent **public** signals that money
already moves, each one a host, a domain, a published credit, a page element or a DNS
record. Never an inference. Free platform profiles never count: they are exactly where
people with no budget live.

Rank the signals by what they cost the prospect, not by how easy they are to detect.
Owning a domain is the commonest and the weakest. A platform subscription, a direct sales
page, ticketing, a store and recurring payments each cost real money every month. A domain
on its own is one signal, which is why one is not enough.

For businesses the cheapest honest signal is an MX record pointing at a paid mail provider:
free webmail does not put business mail records on your own domain. It qualifies a large
share of a business pool by itself, for one DNS lookup and no page fetch at all.

→ `references/qualification.md`

## 3. The needy segment cannot pay

This holds wherever it is checked: **the segments with money already have the thing you
want to sell them.** The prospect who obviously needs your service is usually the one who cannot
afford it, and "you need X" is a pitch aimed squarely at people with no money.

The consequence is counter-intuitive and worth more than any other single idea here:

**The reject pile is the best lead source you have.** Prospects a filter threw away for
"already has one" are proven buyers: somebody already decided they want this and is paying
monthly. Sample such a pile and a large minority turn out to be renting a paid platform
right now, which is a far better rate than any fresh scrape achieves.

Paid directories are the same logic: a listing somebody paid for usually carries their own
domain, and sometimes their published rates. People who paid to be listed are people who
spend money to get customers.

## 4. No verified finding means no email

When no specific finding turns up, the temptation is to fall back on a general argument.
Those are always the weakest messages in a batch, and a polite brush-off is the best they
produce.

**What it produced:** there is no fallback template. If you cannot name one specific true
thing about a prospect, you do not write to them.

The reasoning error underneath it was subtler and worth stating separately: **the absence
of a signal is not the absence of information.** When every "rented platform" fingerprint
failed to match, the conclusion drawn was "platform unknown". The correct conclusion was
"they built it themselves", which makes them the worst possible prospect: they own
everything, they are technical, and they are the ones who reply to tell you so.

→ `references/research.md`

## 5. One template per angle is a fingerprint

Stratifying a batch across angles protects you only while the batch is smaller than the
pool. Draft a whole remainder and most of it lands on one angle, which with one template
is a batch of near-identical bodies leaving a handful of mailboxes that share a sending
reputation.

**What it produced:** three or more wordings per slot, chosen by `crc32` of the prospect's
own key, salted per slot. A checksum rather than a random pick, so a rerun gives the same
prospect the same copy and a duplicate still looks like a duplicate. Salted per slot,
because unsalted, three variants across five slots give three distinct emails rather than
243. Never a language's built-in string hash: those are salted per process, so a lead gets
different copy on every run.

**And then measure it.** Strip the name, the quotes and the numbers out of every body and
count the distinct remainders. Roughly one skeleton per message is healthy. A few hundred
messages across a single skeleton is a fingerprint, and has to be redrafted, not sent.

→ `references/pitching.md`, `skill/scripts/variants.mjs`

## 6. Compliance is not a tone question

A house style that covers tone, hooks and voice, and says nothing about the law, will ship
commercial mail with no opt-out line and no postal address.

That is how it gets missed: everything written down is about how the email reads.
**Tone rules are not the whole of what makes an email sendable.**

US CAN-SPAM requires a working opt-out and a deliverable physical postal address on
commercial mail. There is no bulk threshold, it applies to a single message, and it
applies based on where the **recipient** is. A city and postcode with no street or box
number does not satisfy it.

**What it produced:** both lines are applied centrally so no template can omit them, and
the guard **fails closed** on either being absent. The closing-question rule then applies
to the line above the footer.

Separately, a jurisdiction filter that lives in one code path and not the others will let
prospects in a consent jurisdiction reach a drafts folder. It belongs in every gate, on two
independent arms, and **before** any page is fetched — every lead it drops is also a
request you never made to a stranger's server.

→ `references/compliance.md`

## 7. Two whole angles were wrong, and plausible

**A title tag and a heading that differ is normal, correct design.** The title is written
for a search result, the heading for a visitor. Check this angle by hand and the large
majority of sites it fires on have nothing wrong at all. Requiring a single heading and a
low word overlap does not screen that out,
it *selects* for it: a descriptive title plus a short tagline is exactly a low-overlap
pair. The angle was telling people with correct markup to break it.

**Never pitch anybody about their footer.** The stale-copyright-year angle was deleted
from every template and every gate. A cosmetic finding is not a reason to email a
stranger.

**What it produced:** before scaling an angle, check it by hand against 50 prospects and
count how many are genuine. An angle that fires on good prospects is worse than no angle.

## 8. A signal must identify the thing you think it does

Patterns that look like they detect "this prospect rents their site" routinely match
*hosting* or an embedded widget instead, which tells people they rent something they own
outright.

| Matched | Actually meant |
|---|---|
| a CDN image host | a plugin on a self-hosted install |
| a hosting company's asset domain | hosting for a site they built themselves |
| a commerce platform's CDN | a payment button embedded on somebody else's site |
| a payment provider's domain | a payment block |

And the standing rule behind all of them: **if a self-hosted signature is on the same
page, the platform signature is a widget, not the platform.**

## 9. Measure a source before scaling it

A six-figure user count can yield single-digit qualified prospects, and doubling the search
terms doubles the users without moving the yield. The constraint is almost never pool size.
It is dormancy: most accounts that publish an address stopped posting years ago, and a dead
account is unreachable however good its contact details look.

Some sources are worse than low-yield. Where a platform issues each owner a relay alias,
the majority of "owner emails" bounce, and the list stays undeliverable until those domains
are stripped. Parked-domain lists yield nothing at all, because nobody is behind them.

**What it produced:** check 100 and report the yield before building a pipeline. And never
quote "addresses on disk" as a pool size — on a source you have worked before, the largest
single cut is usually the suppression list, which is a fact about the source, not the gate.

→ `references/discovery.md`

## 10. The greeting is the first two words and it gives you away

Deriving a first name from a mailbox works on personal addresses and fails badly on
business listings, where it produces **a named greeting for a large minority of them, and
most of those are wrong**.
"Hi Northgatedanceschool". "Hi Receptionist". "Hi President". "Hi Contactus".

The costs are not symmetric, which is the whole argument. "Hi there" to a real person
reads as a normal email and loses nothing. A mangled company name tells the reader a
machine wrote it, in the first two words, and no finding further down the message recovers
from that.

**What it produced:** an allowlist of about 1,160 first names. A name is used only when the
mailbox token *is* one. That removes about six in seven of the named greetings, leaves
only genuine ones, and correctly refuses a venue's name that happens to also be a
person's.

Three more laws came from the same place: never greet a company or an act by its name;
never put a person's first name on a mailbox that is not provably theirs ("Hi Richard" to
Richard's agent ends the read); and never misspell a name you could have read correctly,
because a mailbox spelled one way and a domain spelled another is one name spelled two
ways, and the domain is usually right.

→ `skill/scripts/greeting.mjs`

## 11. Fail closed, and drop the lead

A guard that only reports problems means defects get fixed *after* the mail has gone out,
which is not fixing them at all.

**What it produced:** the copy guard runs on every message and a failure **drops the
prospect**. Never patch a message to get it past the guard: reroute to a finding you did
verify, or drop them. A dropped lead costs one lead. A claim a prospect disproves in one
click costs the email, the reply, and the next one.

And the rules are enforced more than once on purpose: in the gate, again in the drafter's
own filter, and again in a pre-flight audit reading the gated file rather than the built
one. That is not redundancy for its own sake; it means a pool that skipped a step cannot
reach a draft by accident.

→ `skill/scripts/guard.mjs`

## 12. Engineering mistakes that produced plausible, wrong data

The dangerous failures were not crashes. They were the ones that returned something that
looked real.

- **A bulk header scan reports zero drafts where dozens exist**, because the server does
  not return a header for every message in one request. Ask the server per address with
  `SEARCH TO`.
- **A stale suppression snapshot calls an already-emailed prospect fresh.** Re-read the
  list from disk at draft time, never from a copy taken earlier in the run.
- **Parallel liveness checks fabricate dead sites**: the same list of domains gives several
  times as many "dead" at high concurrency as at low. Judge by DNS, never from a timeout,
  and remember your own IP may be blocked by a CDN.
- **A backgrounded shell loop wrote a directory of empty files**, and an empty file looks
  exactly like a dead website.
- **Fetching and parsing in one thread pool starves the fetchers**: fewer than half the
  workers end up with a request actually in flight. Threads for I/O, processes for parsing,
  which turns a 45-second harvest into a 4-second one.
- **Importing a pipeline runner for one helper executes it**, appending a batch of
  unintended drafts. Another import re-ran an entire gate. Guard every runner, and have
  anything destructive refuse to be imported at all.
- **Encoded headers broke a text check silently.** One undecoded `Re:` made an audit read
  a warm reply as a cold email and report problems on every run.
- **A check written against `\n` passed every message**, because the server stores CRLF.
- **A per-process hash gave the same prospect different copy on a rerun**, which is how a
  duplicate stops looking like one.
- **Defaulting a field to empty asserts an absence about pages nobody has opened.**
  Carry a per-field *checked* flag, not just a value.
- **A hardcoded source line makes the provenance sentence false for every prospect who
  came from somewhere else**, and a row carrying only a category label is one about to have
  a publication invented for it.

Each of these is now either a rule in a reference file or a mechanical check in a script.

## 13. What the pitch is actually for

The best hook, in every segment worth checking, has one shape: **something the prospect is
already paying for that is quietly not working.** Give away the fix, then make the
argument.

The line that makes people reply is the one that is useful whether or not they ever
answer:

> Do these two today regardless of whether we ever speak again.

It works because it is the only part of a cold email that is not about the sender.

→ `references/pitching.md`

---

## What is not in here

No identity, service list, price, postal address, audience, platform, mailbox or house
rule belongs in this repository, and none is in it. Those are the configurable part, and
they live in `profile.json`, `targeting.json`, `rules.md` and `accounts.json` in your own
home directory — on your machine, never in the skill.

What is left is the part that is expensive to learn.
