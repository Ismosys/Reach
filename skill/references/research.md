# Research: the one true thing

Before writing, find something true about this prospect that no template could contain.
**This is the whole job.** Everything else in a pitch is scaffolding around it.

## What you are looking for

## The tools that do the checking

Four scripts hold the parts of this page that are mechanical. They exist because each
rule below was broken first, in production, and prose did not stop it happening again.

```sh
node <skill>/scripts/fetch.mjs https://prospect.com          # read a page honestly
node <skill>/scripts/site.mjs https://prospect.com           # who built it, what may be claimed
node <skill>/scripts/harvest.mjs https://prospect.com        # addresses on the page
node <skill>/scripts/qualify.mjs leads.json --prominence     # the gate
```

`site.mjs` is the one to internalise, because it answers a question in a form the rest
of this page keeps insisting on: it returns `claimable` and `notClaimable`. **Only what
comes back in `claimable` may be asserted.** `notClaimable` is not a list of weaker
options to fall back on; it is the list of things that are either untrue here or true
and worthless. A parked domain really has no title tag, and saying so is worthless.

Read a page through `fetch.mjs` and never with a bare `fetch()`. It decompresses gzip,
reports whether the read reached `</head>`, and tells DNS failure apart from a host that
is merely unreachable from this machine — three distinctions that each produced a batch
of confidently false claims before the script existed.

## What you are looking for

One specific, verifiable, slightly surprising fact. Shapes that work:

| Shape | Why it lands |
|---|---|
| Their own words, quoted back | proves you read what they wrote, not their category |
| Something they are paying for that is quietly not working | useful to them before it is useful to you; `site.mjs` establishes whether they pay at all |
| A detail only someone who looked would know | a leftover filename, a placeholder title, a dead link on the page they ask people to share |
| A mismatch between what they say and what the page does | they take bookings with nowhere to send people |
| A fact from their own biography | not inferred from a name or a photo |

Invented examples, in the shape the real ones take:

- A prospect's own sentence from an earlier message, reused as the subject line: *"an old
  site that most of my work is too big to put on"*.
- A featured track still titled `ROADMAP -High-Balanced MASTER`: a session export
  filename, published.
- A page title reading "General 2 - Dreaming Ansible HQ" while the heading said something
  else entirely.
- A contact address that was literally `name.bookings@gmail.com`: taking bookings with
  nowhere to send people.
- "22 years an Air Force officer, 200 songs, finally sharing them": from their own
  biography page, not guessed.

**If you cannot find one, say so and either dig further or skip the lead.** Do not pad
with generalities. There is no fallback template, and the attempt to write one anyway is
the single most expensive mistake in this system's history.

## Where to look, free

- The prospect's own about, bio or story page. First-party, and where the interesting
  facts live. `fetch.mjs` sends a normal browser user agent already.
- Their most recent public output, and what it is called.
- The page they themselves ask people to visit or share.
- `<title>`, `<meta name="description">`, OG tags, schema type, alt text, SSL, mobile
  viewport: all free to check and all frequently broken. `site.mjs` checks these and,
  more importantly, refuses to let you claim them where the check was not genuine.
- A search for their name plus their trade, for a credit or a mention they would not
  expect you to have found.

Two searches is usually the budget. More than that and the lead is not worth the time, or
you are looking for something that is not there.

## Verification: the part that cannot be skipped

**Check every variant before using a hook.** Of three defect hooks found in one batch,
two were wrong:

| Looked like | Actually |
|---|---|
| Their site is down | Only one subpage 404s; the homepage is fine |
| A placeholder address was left on their site | It was the platform's own form-validation string inside bundled JavaScript |
| They only have an auto-generated platform URL | Their real domain exists and resolves |

So: www and apex, http and https, the page and the site. A claim true of one page is
usually not true of the site, and *"your site is broken"* is the easiest thing in the
world for a prospect to disprove. `fetch.mjs` exports `readMany`, which reads a list of
variants at a sane concurrency — raise it and you will manufacture dead hosts, which is
measured below.

**And a host that does not answer you is not a host that is down.** On one egress a
liveness pass reported 58 dead sites where 18 were dead; the rest were a blocked IP
range. `fetch.mjs` returns `UNREACHABLE_FROM_HERE` rather than `DNS_NXDOMAIN` for
exactly this, and `site.mjs` lets an unread page support no finding at all, including
the finding that it is dead.

**Never state a measurement you cannot trust.** A load time that looks catastrophic may
be your own network. Run a control against something known to be fast, and if the control
is slow too, drop the claim entirely.

**A claim may only be made where it was actually checked.** Defaulting a field to empty
and then treating empty as absent nearly asserted a missing description about sites
nobody had opened. Carry a per-field `checked` flag, not just a value. In the message
schema this skill uses, that is what `verified` is for, and the guard refuses any claim
without a value behind it.

**A claim about a whole site or a whole body of work cannot be made from one page.** If
the angle is "there is no X anywhere", check the other obvious places first, and make the
recheck one-directional: a positive match drops the claim, a failed fetch changes nothing.
Dropping a claim costs a lead; a claim a prospect disproves in one click costs the email
and the next one.

## Findings that are not findings

Two whole angles look sound and are mostly wrong. Both are worth naming, because both are
exactly the kind of thing a gate will happily scale:

**A title tag and a heading that say different things is normal, correct design.** The
title is written for a search result, the heading for a visitor. Check it by hand and the
large majority of sites it fires on have nothing wrong. Requiring a single heading and low
word overlap does not
screen this out, it *selects* for it: a descriptive title plus a short tagline is exactly
a low-overlap pair. Telling those owners their two headlines are "doing different jobs"
is telling a stranger to break something that works.

Only two shapes earn an email: a title that opens with "Home", which spends the strongest
position in the line on a menu label, or a title that is the bare business name while a
real descriptive sentence sits on the same page unused.

**A fingerprint on the page is not always a bill they pay.** Hosting is not a builder:
`i0.wp.com` and `secureserver.net` say who serves the bytes, and a gate that reads them as
builders will make "you are paying monthly for this" claims that are simply false. Nor is a leftover
asset a current vendor: one prospect ran on Duda and also matched Squarespace, once,
from an image still hot-linked from the site they had moved off. `site.mjs` returns
`builderNamed` only when exactly one builder is genuinely wired into the page, and
`null` when two are, because a pitch that guesses between two vendors is wrong half the
time in front of the one person certain to notice.

**Never pitch anybody about their footer.** The stale-copyright-year angle was deleted
from every template and gate. A cosmetic finding is not a reason to email a stranger.

The general lesson: before scaling an angle, check it against 50 prospects by hand and
count how many are genuine. An angle that fires on good prospects is worse than no angle.

## Quoting their own page back at them

- **Respect your storage cap.** If strings are clipped on the way in, a quote can end
  mid-word: *"...based in Brewer, Maine and servin"*. Test the raw stored value's length
  against the cap exactly, because a genuinely long heading is fine. The guard does this
  when `quote_clip_length` is configured.
- **Strip a trailing full stop** from a quoted phrase of four words or more, because the
  template adds its own punctuation and it renders as `".".` Four words or more leaves an
  abbreviation like "Sonalysts, inc." untouched.
- **Never let a banned character ride in on a quotation.** Do not edit somebody's own
  words either: try the prospect's other verified findings in rank order and use the
  first that passes, and drop the lead only when there is none.
- **A heading is only a heading if it reads like one.** Cookie banners, carts, scroll
  arrows and nav labels all use heading markup on real sites. Require some length, reject
  anything matching cookie, cart, menu, skip to, search, newsletter, sign up, log in,
  loading, and compare by token overlap rather than substring.

## The site you audit and the mailbox you write to are two different things

A business often has two domains: the one the site is on, and the one the mail is on. A
roofer's site is on `cedarlineroofing.com`, and the address published on it is
`info@cedarlinegc.com` — the general contracting company behind it. Two consequences, and
both of them cost real emails:

- **Never rebuild an address from the domain you researched.** `info@cedarlineroofing.com` looks
  obviously right and goes nowhere, or to a stranger who now has your pitch. Use the
  address on the record. The guard refuses a message whose recipient is not the lead's
  published address.
- **Audit the site the pitch names, not the recipient's domain.** Keying research on the
  mail domain checks a page nobody is going to read your email about. The guard refuses
  a message that names a domain which is neither the lead's site nor its mail host,
  because a claim may only be made about a page that was actually opened.

Two domains is also a stronger pay signal than one, not a problem: somebody is paying
two registrars and running business mail on a separate company domain.

## Say only what the record actually shows

If you found a prospect through a directory that listed an address and you inferred the
domain from it, the sentence is *"I came across your listing in <named guide> and had a
proper look at <domain>"*, not *"I came across <domain> in <guide>"*.

And where the record names no publication, **do not name one**. Rows routinely carry only
a bare source label, and attributing one of those to a specific magazine is a guess in
every email it goes into. The provenance line is a compliance statement: it is the one
sentence whose whole job is to say truthfully where a stranger got their address. A
hardcoded source makes it false for every prospect who came from somewhere else.

## Before you write

You should be able to answer all of these. If you cannot, research is not finished:

- What is the one true thing, and where exactly did I see it?
- Did I check it on every variant?
- Who is this mailbox, and is it the person who decides?
- What does this prospect lose by leaving things as they are?
- What is the free thing I can give them that is useful even if they never reply?
