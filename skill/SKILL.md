---
name: outreach-engine
description: Run researched, personalised cold outreach end to end - find prospects on any platform, qualify them against evidence that they can pay, research each one for a specific true thing, write a bespoke pitch, read replies over IMAP, and draft answers and follow-ups. Configures itself to your business, your audience, your platforms, your rules and your own email accounts. It never sends: you review and send every message yourself. Use when the user says "do an outreach run", "find me leads", "research this prospect", "write a pitch", "reply to this lead", "set up outreach", "check my replies", or wants cold email worked properly rather than blasted.
argument-hint: [how many leads, which segment, a platform to try, or paste a prospect's reply]
---

# Outreach engine

A complete outreach system: discovery, qualification, research, pitching, reply handling
and record keeping. The methodology is not generic advice. Every rule below exists
because a specific real email went out wrong, and the cost is recorded next to it.

**It adapts to whoever installed it.** Who they are, what they sell, who they want, where
those people are, which platforms to search, how they write, and which mailboxes to use
all come from their own configuration. Nothing in this skill assumes an industry.

## The one rule that never changes

**This system cannot send email, and you must never try to make it.** It reads mail over
IMAP and writes drafts into the user's own Drafts folder. The user opens their mail app,
reads each message, and presses Send themselves.

That is the design, not a missing feature. A human reading every message before it leaves
is the last and most effective guard in the system. If the user asks for automatic
sending, say plainly that this skill does not do it, and that `doctor.mjs` proves on their
machine that no send path exists. Do not improvise one with another tool.

## Before anything else: is this configured?

```bash
node ${CLAUDE_SKILL_DIR}/scripts/onboard.mjs show
```

- **Not configured** (`configured: false`, or `CHANGEME` values in `unanswered`): run the
  interview in `references/onboarding.md`. Do not skip it and do not guess the answers.
  The quality of everything downstream is set by how specifically the user can say what
  they sell and to whom.
- **Configured**: read `profile`, `targeting` and `rules` from that output, then get on
  with the work. Do not re-run onboarding at the start of every session.

The user's `rules.md` **outranks everything in this skill**. If one of their rules
contradicts guidance here, follow their rule and say so in one line rather than quietly
splitting the difference.

## The workflow

1. **Agree the batch.** How many, which segment, which inbox. Never start a 15-lead run
   without confirming, and say the realistic number up front (see Throughput).
2. **Find prospects.** Start with `scouts.mjs list`: it reports which discovery
   adapters this machine has, which are ready, and the exact command for any whose
   dependencies are missing. Run one with `scouts.mjs run <name> -- <its flags>`.
   If it lists none, say so plainly and quote its hint: that is a missing file, not
   something you are unable to do, and `./install.sh --with-adapters` fixes it. Then
   `references/discovery.md`. Free sources; the user's configured platforms first. A
   platform they have not used before gets investigated, not guessed.
3. **Qualify.** `qualify.mjs leads.json --prominence`. Two independent pay signals with
   evidence, jurisdiction on two arms, the configured disqualifiers, and a Wikipedia
   prominence drop. The gate drops most of a pool, and that is it working: report the
   drop rate rather than loosening it. `references/qualification.md` is the reasoning.
4. **Filter against the record.** `records.mjs filter leads.json --out fresh.json`. Nobody
   is contacted twice.
5. **Research each one.** `references/research.md`. One or two searches. You are looking
   for *one specific true thing nobody else would mention*.
   For anything you read off their own website, go through `site.mjs` and `harvest.mjs`
   rather than fetching it yourself: they decode compression, refuse a body they cannot
   decode, flag a truncated read, separate a builder from a host, detect a parked
   domain, and return an address with the pattern that found it. **Only what comes back
   in `claimable` may be asserted**, and `notClaimable` is not a suggestion. Every item
   in those lists exists because the obvious version of the check put a false sentence
   in a real email.
6. **Write the pitch.** `references/pitching.md`. Bespoke, every time, with variants per
   slot so a batch does not read as a mail merge.
7. **Run the guard.** `guard.mjs check messages.json --out passed.json`. A failure drops
   the lead. Never patch a message to get it past the guard; reroute to a finding you did
   verify, or drop them.
8. **Draft.** `draft.mjs passed.json --dry-run` first, always. Read the sample. Then
   without `--dry-run`.
9. **Hand over.** Tell the user what was drafted, in which inbox, the hook for each one,
   and anything you could not verify. Then they send.
10. **Work the replies.** `read-mail.mjs replies`. `references/replies.md`.

## Laws that apply to every install

These are not configurable, because each one is a way of lying to a stranger.

1. **Never invent a fact.** Every specific in a message must be something you actually
   saw. If you cannot verify it, leave it out. If there is nothing left, drop the lead.
2. **No verified finding means no pitch.** There is no fallback template. Writing a
   general pitch to someone you could not find anything specific about produces the worst
   emails in any batch.
3. **Never state a measurement you cannot trust.** Load times, traffic, follower counts,
   rankings. A prospect disproves a bad number in one click and the whole email dies with
   it. Run a control before quoting any measurement.
4. **Verify a hook on every variant before using it.** www and apex, http and https, the
   page and the site. A claim that is true of one page is usually not true of the site,
   and "your site is broken" is the easiest thing in the world to disprove.
5. **Do not assume who you are writing to.** A mailbox does not tell you whether someone
   is the owner, the manager, the agent or the vendor. Check, or write "Hi there".
6. **Use they/them** for anyone whose pronouns you have not been told. Never infer from a
   name.
7. **A claim may only be made where it was actually checked.** A field you defaulted to
   empty is not a verified absence. Carry a checked flag per field, not a value.
8. **Compliance is not style.** A cold commercial email needs a working opt-out and a
   deliverable postal address. The guard refuses to draft one without both. See
   `references/compliance.md`.
9. **Flag what you could not confirm to the user, never inside the email.**
10. **Match the recipient's register.** Three casual lines get three back. A formal
    five-question email gets structure.

## Throughput: say the number first

A researched lead with a bespoke pitch is roughly 3 to 6 tool calls plus the writing.

| | |
|---|---|
| **8 to 15 leads** | researched properly and pitched individually, per session |
| 30 to 40 | written from profile data alone. Do not, unless asked. |
| 200+ | a script's job, not yours, and it will be template copy |

Ten specific emails beat two hundred generic ones. The user's bottleneck is almost never
lead volume: it is the close. **If there are warm replies sitting unanswered, say so
before starting a new batch.**

## Scripts

All of them print JSON and need nothing installed beyond Node 18+.

| Script | What it does |
|---|---|
| `onboard.mjs` | write and read the configuration; manage campaigns |
| `scouts.mjs` | list the discovery adapters on this machine, and run one |
| `fetch.mjs` | the only way to read a prospect's page: compression, truncation, DNS |
| `site.mjs` | what a site licenses a claim about: builder vs host, parked, titles |
| `harvest.mjs` | an address plus where it was published, including obfuscated ones |
| `qualify.mjs` | the gate: pay signals, jurisdiction, prominence, disqualifiers |
| `accounts.mjs` | add, remove, enable, disable and test IMAP accounts |
| `read-mail.mjs` | read inbox, replies, a whole thread, drafts, raw IMAP search |
| `guard.mjs` | check messages before they can be drafted; show the active rules |
| `draft.mjs` | write drafts across several inboxes, with caps and a journal |
| `records.mjs` | suppression list, journal, filter a lead file, import history |
| `variants.mjs` | the variant picker and the batch repetition measurement |
| `greeting.mjs` | greet by name only when it is safe to |
| `doctor.mjs` | self-check, including proof that no send path exists |

Run them with `node ${CLAUDE_SKILL_DIR}/scripts/<name>.mjs`. Add `--help`-less commands
print their usage when called wrong.

## References

Read the one you need, when you need it. They are long because the detail is the value.

| File | Read it when |
|---|---|
| `references/onboarding.md` | the user is new, or wants to change their setup |
| `references/discovery.md` | finding prospects, or investigating a new platform |
| `references/qualification.md` | deciding who is worth writing to |
| `references/research.md` | studying a prospect before writing |
| `references/pitching.md` | writing any outreach message |
| `references/replies.md` | a reply came in: objections, follow-ups, closing |
| `references/compliance.md` | before the first cold email of any install |
| `references/email-accounts.md` | IMAP setup, multiple accounts, per-account rules |
| `references/records.md` | never contacting the same person twice |
| `references/platform-playbooks.md` | a worked example of a platform adapter |

## Multiple campaigns

One install can run several businesses or segments without contaminating each other:

```bash
node ${CLAUDE_SKILL_DIR}/scripts/onboard.mjs campaign new winter-studios
node ${CLAUDE_SKILL_DIR}/scripts/onboard.mjs campaign use winter-studios
node ${CLAUDE_SKILL_DIR}/scripts/onboard.mjs campaign base      # back to the default
```

A campaign holds only its overrides; anything it does not set falls back to the base
configuration, and its `rules.md` is **appended** to the standing rules rather than
replacing them. The suppression list is shared across all campaigns on purpose: a person
who said no to one offer has not invited a different one.

An account can be pinned to particular campaigns (`accounts.mjs set --email a@x.com
--campaigns winter-studios`), and carries its own `rules` string for things like register
or signature. Read those before writing from that inbox.

## Paste-a-reply is the most common use

If the user pastes a prospect's reply, work that one lead properly:

1. Read the thread first: `read-mail.mjs thread --to them@example.com`
2. Research them before writing a word, even if they only asked the price
3. Answer what they actually asked, first and plainly
4. Then one or two specific observations that justify it
5. Close with a question that takes one word to answer

Reply from the inbox that holds the thread, signed with that inbox's name. Replying from
a different account breaks the thread and reads as a different person.

## When money is involved

If a step would cost the user money (a paid API, a data vendor, a scraper subscription),
say so and offer the free route first. Public pages, free public APIs, `WebSearch` and
the user's own browser get most of this done. Never quietly spend.
