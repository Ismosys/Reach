# Reach

Reach installs **`outreach-engine`**, a Claude skill that runs researched, personalised
cold outreach end to end: it finds prospects, qualifies them against evidence that they
can actually pay, researches each one for a specific true thing, writes a bespoke pitch,
reads replies over IMAP, and drafts answers and follow-ups.

It configures itself to **your** business. Who you are, what you sell, who you want,
where those people are, how you write, and which mailboxes you use are all yours. Nothing
in it assumes an industry.

**It never sends email.** It reads mail and writes drafts into your own Drafts folder.
You open your mail app, read each message, and press Send yourself. That is the design,
not a missing feature, and `doctor.mjs` proves it on your machine by searching every
executable file in the skill for the APIs, ports and protocol verbs that transmitting
mail requires.

## Why this exists

Most "AI outreach" produces a thousand personalised-looking emails that nobody answers.
This is the opposite: the rules in it are not opinions. Each one is here because the
obvious alternative was tried first and failed in a specific, repeatable way.

A few of them, so you can judge whether this is for you:

- **Two public signals that money already moves, or no pitch.** Most of a scraped pool is
  reachable only at a free mail address, and that is the group that does not buy.
  Enthusiasm is not budget.
- **No verified finding means no email.** There is no fallback template. Messages built on
  a general argument are the weakest in any batch and draw brush-offs at best.
- **One template per angle is a fingerprint.** Stratify a batch across angles and the
  remainder still piles onto one, so one template becomes a mailbox of near-identical
  bodies. Three wordings per slot, chosen by a checksum of the prospect's own key, and the
  repetition **measured** before anything is drafted.
- **Prospects who already pay for a worse version of your service are your best market.**
  The ones with nothing are the ones who cannot buy.
- **The funnel fails at the price, not the reply.** Warm replies stall at the quote, not at
  the opening line, so the price conversation is the part worth preparing for.
- **An opt-out line and a deliverable postal address on every cold commercial email.** A
  house style that covers tone and says nothing about the law will ship messages without
  them.

The full list is in [`docs/METHODOLOGY.md`](docs/METHODOLOGY.md).

## Install

Needs **Node 18+** and Claude Code. No dependencies: everything is in Node's standard
library.

```bash
git clone https://github.com/Ismosys/Reach.git
cd Reach
./install.sh --with-adapters   # or plain ./install.sh; --link to edit in place
npm test                       # 136 tests, no network needed
```

`--with-adapters` also installs the four discovery adapters, which is what gives you a
tool for finding prospects. Without it the skill qualifies, researches, writes, guards,
drafts and reads replies, but cannot enumerate a platform. `scouts.mjs list` says which
you have.

Restart Claude Code, then say:

> set up outreach

Claude interviews you, writes your configuration, and gets out of the way. It does not
guess any of your answers: a shipped default in your profile would be somebody else's
business.

Then add a mailbox:

```bash
node ~/.claude/skills/outreach-engine/scripts/accounts.mjs \
  add --email you@gmail.com --name "Your Name" --stdin-password
node ~/.claude/skills/outreach-engine/scripts/doctor.mjs
```

Full walkthrough: [`docs/INSTALL.md`](docs/INSTALL.md).

## Using it

Ask in plain words. The skill routes itself.

> find me 10 prospects on OpenStreetMap in central Ohio and pitch them

> research this one properly before we write anything: novakplumbing.com

> check my replies

> this came in, draft an answer: *[paste]*

> add a rule: never write to anyone in the EU

A run goes: **discover → qualify → filter against your record → research → write →
guard → dry-run → draft → you send → work the replies.** Realistically 8 to 15 prospects
researched and pitched individually per session. Ten specific emails beat two hundred
generic ones, and the skill will tell you that before you ask for two hundred.

## What is in here

```
skill/                      the installed skill
  SKILL.md                  the workflow and the laws that hold for every install
  references/               the methodology, read on demand
    onboarding.md           the interview that configures a new user
    discovery.md            finding prospects, and taking on a new platform
    qualification.md        the gate: pay signals, activity, disqualifiers
    research.md             the one true thing, and how to verify it
    pitching.md             house style, structure, variants, greeting
    replies.md              objections, follow-ups, closing
    compliance.md           opt-out, postal address, jurisdictions
    email-accounts.md       IMAP, multiple accounts, per-account rules
    records.md              never contacting the same person twice
    platform-playbooks.md   a worked adapter, and what transfers from it
  scripts/                  14 scripts, all JSON in and JSON out
  config-templates/         the shape of a configuration
adapters/universal/         discovery for any market: OSM local businesses by
                            trade and region, no key, no account
adapters/music/             four working discovery adapters for music
                            installed by ./install.sh --with-adapters,
                            both found by scouts.mjs
examples/                   five complete configurations, from five different businesses
docs/                       install, security, troubleshooting, methodology
tests/                      136 tests: the guard rule by rule, the five example
                            profiles end to end, and the IMAP client against a mock
                            server that speaks the parts of RFC 3501 this skill uses
```

## The scripts

| Script | What it does |
|---|---|
| `onboard.mjs` | write and read your configuration; manage campaigns |
| `accounts.mjs` | add, remove, enable, disable and test IMAP accounts |
| `read-mail.mjs` | inbox, replies, a whole thread, your drafts, raw IMAP search |
| `guard.mjs` | check messages before they can be drafted; show the active rules |
| `draft.mjs` | write drafts across several inboxes, with caps and a journal |
| `records.mjs` | suppression list, journal, filter a lead file, import history |
| `variants.mjs` | the variant picker and the batch repetition measurement |
| `greeting.mjs` | greet by name only when it is safe to |
| `doctor.mjs` | self-check, including the proof that no send path exists |
| `scouts.mjs` | list the discovery adapters installed, and run one |
| `fetch.mjs` | read a page honestly: gzip, truncation, DNS vs blocked-from-here, MX |
| `site.mjs` | who built and who pays for a site, and what may be claimed about it |
| `harvest.mjs` | pull addresses out of a page, Cloudflare-obfuscated ones included |
| `qualify.mjs` | the offline gate: pay signals, jurisdiction, prominence |

## The copy guard

Nothing becomes a draft without passing it, and **a failure drops the prospect rather
than being patched**. It enforces, among other things: your opt-out line and postal
address, a closing question above the footer, your own banned phrases on top of the
defaults, no price in a cold email if that is your rule, no unfilled placeholders, no
claim without a verified value behind it, your prospect's own name or domain surviving
into the body, and a greeting that the address actually supports.

```bash
node scripts/guard.mjs rules          # what your install enforces right now
node scripts/guard.mjs check messages.json --out passed.json
```

It also refuses to let you edit your way past it. If a quoted title carries a character
you never write, the answer is another verified finding or no email, not a rewrite of
somebody's own words.

## Five example configurations

The same engine, five businesses. Each one is a complete, working config and a test
fixture:

| | Who | What it demonstrates |
|---|---|---|
| A | independent music promoter → musicians | the hardest market: most of the population cannot pay, so the gate carries everything |
| B | web developer → local businesses | a market with revenue and a budget line; payback arithmetic in the reply |
| C | graphic designer → authors and small presses | an individual with a project rather than a business with a budget |
| D | SEO freelancer → US businesses | the market where it is easiest to sound like spam, so the strictest copy rules |
| E | VA agency, three mailboxes, two campaigns | multi-account and multi-campaign setup across three providers |

```bash
node skill/scripts/onboard.mjs init --from examples/b-web-developer.json
```

Read the closest one before writing your own. It is faster than the template and it shows
the level of specificity to aim for.

## Security

- Credentials live in `~/.outreach-engine/accounts.json` at mode `0600`, **outside** this
  repository, and are never printed by any command.
- The IMAP client is tested against a mock server, including literal framing, RFC 2047
  headers, quoted-printable and base64 bodies, and that reading uses `EXAMINE` and
  `BODY.PEEK` so it cannot mark or move anything. Verify it against your own mailbox with
  `node scripts/accounts.mjs test`, which logs in, finds your folders and logs out.
- Use an app password, never your account password. `--stdin-password` keeps it out of
  your shell history and out of the conversation.
- `.gitignore` excludes every configuration and credential filename, and a test fails the
  build if any personal data appears in a tracked file.
- No telemetry, no outbound calls except to your own mail server and whatever public pages
  you ask it to read.

[`docs/SECURITY.md`](docs/SECURITY.md).

## What it will not do

- **Send email.** Ever. Not with SMTP, not with an API, not by asking another tool.
- **Invent a fact** to fill a gap in research.
- **Write to someone it has no verified finding about.**
- **Pretend a cold email is a reply** with a fake `Re:` subject.
- **Fill in your profile for you.**
- Help with captcha circumvention, scraping behind someone else's login, or buying
  address lists.

## Licence

MIT. The methodology is published in the hope it is useful. It was learned in one market
and your own numbers will differ, so measure your own.
