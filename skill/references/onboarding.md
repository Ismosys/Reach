# Onboarding: the interview

Run this once per user, and again whenever their business changes. It is a conversation,
not a form. Ask in batches of two or three, in plain language, and follow up when an
answer is vague, because a vague answer here produces generic email later and nothing
downstream can recover from it.

**Do not fill anything in on the user's behalf.** A shipped default in somebody's profile
is another business's identity.

## Why it is an interview and not a questionnaire

The single highest-leverage answer in this whole system is the user's answer to *"what,
specifically, do you sell, and to whom?"* Everything else is downstream of it: the angles,
the stakes, the close, the disqualifiers. A questionnaire accepts "marketing services for
small businesses" and moves on. You should not.

Push until you could recognise their ideal prospect in a search result:

> "Small businesses" covers a dentist and a record label. Who have you actually been
> paid by, and what did they have in common?

> When you say SEO, what does the buyer receive? A report, a set of changes made for
> them, an ongoing retainer?

## Part 1: who they are

- Their real name, as it would sign an email. A pitch signed by nobody is not sendable.
- What they call themselves. "Independent web designer", "freelance illustrator",
  "two-person SEO shop".
- Where they are. It sets timezone sense, and whether a local-search angle exists.
- How long they have been doing this, if they want to say.
- **Proof they can point at.** A named client, a number they stand behind, a before and
  after. Each must be true and checkable, because a pitch may cite it. Do not accept
  "lots of happy clients".

## Part 2: what they sell

For each service: the name, what the buyer actually receives, the deliverables named one
by one, the price, and the terms.

Two questions that matter more than they look:

- **"What is the smaller, easier yes?"** Most installs should have one: a cheaper or
  narrower version of the main service. It is the option a hesitant prospect can
  actually take, and they can only take it if they know it exists. Naming both the full
  version and the narrower one in every pitch to a prospect who has nothing is a
  deliberate bet on the smaller commitment.
- **"What would a competitor not be able to say honestly?"** That is the positioning. If
  there is no answer, the pitches will compete on price, which is a losing game in cold
  email.

## Part 3: what a win is

"What does a good month look like, in numbers?" Two paid builds, five retainer clients,
one speaking slot. The close in every pitch is derived from this, so a goal of "more
exposure" produces a pitch that asks for nothing.

Then: **what do you give away for free in the first email?** The strongest version is a
specific fix the prospect can use whether or not they ever reply. The line that makes
people answer is some version of *"do these two things today regardless of whether we
ever speak again"*. It works because it is the only part of a cold email that is not
about the sender.

## Part 4: who they want

- Who, named as those people would name themselves.
- Their best ever customer, described concretely.
- **Who actually decides and pays** in that kind of organisation. Writing to the wrong
  person is the most common silent failure in outreach: the mail is read, it is just read
  by somebody with no budget.
- Who to exclude, and why. Specifics beat categories, and the best exclusions come from
  leads they wish they had not written to.

## Part 5: where those people are

For each platform the user names: how to search it, what the query shape is, whether a
contact address is published there, and what it costs. Write each one into
`targeting.platforms` with a `yields` field, and fill that field in after the first run.

If they name a platform nobody here has used, **investigate it before promising anything**
(`discovery.md`, "A platform you have not used before"). Three questions decide whether it
is a source at all: can you enumerate the people on it, does it publish a contact address,
and does it show any evidence that money moves.

If they do not know where their prospects are, that is a research task, not a blocker.
Ask what their last three customers had in common and work backwards from that.

## Part 6: qualification, which is where this is won or lost

Explain the rule plainly, then get their version of it:

> Most of any scraped pool is reachable only at a free mail address, and that is the
> group that does not buy. A big pool is not a source. So the gate asks one question about
> every prospect: is there public evidence that money already moves here? Two independent
> signals, or we do not write to them.

Then ask: **"in your market, what is public proof that somebody already spends money?"**
Their answers become `qualification.pay_signals`, each with what it proves and exactly
what must be *seen* to record it. And: **"what looks like a signal but isn't?"** Those
become `never_counts`. In most markets that list is all the free profiles, which is
exactly where people with no budget live.

Also establish activity: what tells you this prospect is working *now*, not "sometime
this year"? Make it measurable, and set `missing_history_is: "drop"`, because the whole
point of the rule is to stop assuming.

## Part 7: the angles

An angle is a claim the user can **verify**, plus how it is verified. Ask for three to
five, ranked, and for each: what you tell the prospect, and exactly what you must observe
first. The guard refuses any message asserting a claim with no verified value behind it,
so an angle with no verification method cannot be used at all. That constraint is the
point: it is "never invent a fact", enforced mechanically.

Ask too which claims **cannot be made from one page**. If an angle asserts something
about a whole site or a whole catalogue, it needs rechecking against the other obvious
places before anybody is told. Make that recheck one-directional: a positive match drops
the claim, a failed fetch changes nothing. Judging something absent from a failed fetch is
how 18 dead sites once became 58.

## Part 8: their rules

Ask directly: "what are your rules? Things I should always or never do." Write them to
`rules.md` in their own words. Tell them this file outranks every default in the skill, and
that they can add to it any time with:

```bash
node scripts/onboard.mjs rules --append "Never write to anyone in the EU."
```

Prompt for the categories they will not think of unprompted: research depth, pitch
length, subject lines, personalisation, which inbox, follow-up intervals, exclusions, and
whether prices may appear in a cold email.

## Part 9: compliance, which is not optional

Walk them through `compliance.md`. You need two things before a single cold email can be
drafted, and the guard enforces both:

- an **opt-out line** they will honour
- a **postal address where post can actually be delivered**. A city and ZIP with no street
  or box number does not satisfy the law. It becomes visible to every recipient, so a
  private mailbox service is the usual answer.

Ask which jurisdictions they are willing to write to. Several require prior consent rather
than opt-out, which makes cold mail to individuals there unlawful however well written.
Put the answer in `geographies.exclude`, because the gate applies it **before** any page
is fetched, which also saves the fetching.

## Part 10: their email accounts

`email-accounts.md`. One account works. Several raise daily volume and give each a
sender name. Each needs an app password, never a normal password, and the user adds them
themselves:

```bash
node scripts/accounts.mjs add --email you@gmail.com --name "Your Name" --stdin-password
node scripts/accounts.mjs test
```

## Writing it down

Collect the answers into a single JSON file and hand it to the script. Anything you did
not ask keeps the example default and is reported as unanswered, so a partial run is
safe:

```bash
node scripts/onboard.mjs init --from /tmp/answers.json
node scripts/onboard.mjs show          # check nothing says CHANGEME
node scripts/doctor.mjs                # confirm the whole install
```

`answers.json` is `{ "profile": {...}, "targeting": {...}, "rules": "markdown" }`, shaped
like `config-templates/profile.example.json` and `targeting.example.json`. There are five
filled-in examples in `examples/` covering a music promoter, a web developer targeting
local businesses, a designer targeting authors, a US SEO freelancer, and a three-inbox
setup. Read the closest one before writing a new profile: it is faster than starting from
the template and it shows the level of specificity to aim for.

## After onboarding

Do not run it again at the start of every session. Read the config, apply it, work. Come
back here only when the user says their business, audience, rules or accounts have
changed, in which case `onboard.mjs set` or `rules --append` is usually enough.
