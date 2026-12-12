# Compliance

Not a style topic. Read this before the first cold email of any install, and tell the
user plainly that this skill enforces it and will refuse to draft without it.

**This is a practical summary written by a practitioner, not legal advice.** Laws
change and differ by jurisdiction. The user should get their own advice and then put the
answer in their config, where the gate and the guard apply it.

## The two things every cold commercial email needs

1. **A working opt-out.** A sentence telling them how to stop, which you honour.
2. **A valid physical postal address** where post can actually be delivered.

The footer, applied centrally so no template can omit it:

```
If you would rather I did not write again, reply with the word stop and I will not.
<street or box number, city, region, postcode>
```

Three details that cost something to learn:

- **There is no bulk threshold.** US CAN-SPAM applies to a single message, and it applies
  based on where the **recipient** is, so writing to US prospects brings you under it
  wherever you send from. Canada's CASL requires a mailing address too.
- **A city, region and postcode with no street or box number does not satisfy it.** The
  address becomes visible to every recipient, so a private mailbox service is the usual
  answer. The guard warns when the configured address has no number in it.
- **The closing-question rule then applies to the line above the footer**, not to the last
  line of the message.

This is easy to miss, because a house style covers tone, hooks and voice and says nothing
about compliance. **Tone rules are not the whole of what makes an email sendable.** Which is why the guard fails closed on both
lines rather than trusting a template to include them.

## Jurisdictions: consent versus opt-out

The important distinction is not "strict versus relaxed", it is **consent versus
opt-out**. Where prior consent is required, cold commercial email to an individual is
unlawful however well written, and no amount of personalisation fixes it.

Patterns worth knowing, all to be confirmed with the user's own advice:

| Where | Practical position |
|---|---|
| US | opt-out regime: cold B2B and B2C mail lawful with a working opt-out and a postal address |
| Canada | consent-based (CASL), with limited business-relationship exemptions, and a mailing address required. **Read the note below before using a directory or scraped source here.** |
| EU / EEA | consent for individuals; some member states treat B2B more leniently, and Germany and the Netherlands are stricter again |
| UK | consent for individuals, and **PECR reg 2 treats an unincorporated sole trader as an individual subscriber**, which puts most freelancers and small traders out of reach |

The measured consequence of that last row: on ten real prospects in a consent jurisdiction
checked for incorporation, **one** disclosed a company number, and it was an institutional
domain excluded anyway. The slice was not worth working, so it stayed suppressed.

### Canada: who published the address is the whole question

CASL allows implied consent where the recipient "has conspicuously published, or has
caused to be conspicuously published" the address, the publication carries no statement
refusing unsolicited mail, and the message relates to their business role. It is easy to
read that as "the address was public, so I may write", and that reading has been tested
and rejected:

- The CRTC held in its 2016 *Blackstone* decision that the provision is not a licence to
  contact any address found online, and that a third party reproducing or selling
  addresses does not create implied consent.
- The Federal Court of Appeal held in *CompuFinder* (2020) that the **sender** carries the
  burden of establishing all three criteria, including showing how the recipients
  themselves published the address — and observed that this may not be possible when
  the addresses came from third-party sources.

This bears directly on every directory, map and scraped source. An email tag on an
OpenStreetMap node may have been added by a volunteer mapper rather than by the
business, and the lead file cannot tell you which. So for a Canadian prospect, a
published address is not by itself a basis to send: either establish that the business
published it themselves — their own site's contact page, their own listing — or treat
Canada as a consent jurisdiction and leave the lead alone.

Two practical consequences:

- **Record where each address came from, per lead, and keep it.** This is what the
  `source` and `source_detail` fields exist for. If it ever matters, the question asked
  will be who published the address, and "it was on the internet" is not an answer.
- **A region filter is not a border.** A bounding box reaches across one: a
  `us-midwest` bounding box reaches past 49°N, so it returns Canadian businesses. Decide
  jurisdiction from the prospect's own evidence, not from the query that found them.

Note the statutory wording is dated in the Justice Laws text, so confirm the current
section 10(9) with your own advice rather than relying on this summary.

**Apply the jurisdiction filter before any page is fetched**, not after: every lead it
drops is also a request never made to a stranger's server.

**And carry two independent arms** (`qualification.md`): the prospect's own country field,
and the address TLD. The TLD arm catches leads whose country field is missing or wrong,
which is most of them; the country arm catches a prospect in an excluded
country using a global free mail address, which the TLD arm cannot see.

## Honour an opt-out immediately

Any wording counts: "stop", "unsubscribe", "remove me", "do not contact me again", or a
reply that simply says no. Suppress the address the moment you see it:

```bash
node scripts/records.mjs suppress them@example.com --note "asked to stop"
```

The suppression list is shared across every campaign on this install, deliberately. A
person who declined one offer has not invited a different one from the same sender.

**Never prune the suppression list to free up leads.** It is the asset, not the lead list.

## Log where every address was published

For each prospect, record the source: the named directory, the page, the date. Two
reasons:

- Several regimes expect you to be able to say how you obtained an address.
- The provenance sentence in the email is a compliance statement, and it must be true.
  Hardcoding one source makes it false for every prospect who came from somewhere else.
  Where the record names no publication, **do not name one**: a row carrying only a bare
  category label is a row about to have a publication invented for it, and that is a guess
  in every email it reaches.

Say only what the record shows. If a directory listed an address and the domain was
inferred from it, the sentence is "I came across your listing in <named guide> and had a
proper look at <domain>".

## Sending, and why this skill does not

The user sends every message themselves, from their own mail client. Four things worth
telling them about that:

- **Shared reputation is real.** A set of mailboxes at one provider, used for the same
  campaign, share a sending reputation. Fifteen accounts is not fifteen independent
  senders, and most providers' terms describe that setup directly. Treat the whole set as
  one sender when judging volume.
- **Keep per-inbox volume low.** 20 to 25 a day per mailbox is a working figure. The total
  across a set is limited by what the provider will tolerate from one reputation, not by
  how many mailboxes you own. Caps are enforced per inbox per day by `draft.mjs` and
  survive across runs.
- **Warm an inbox before using it.** A brand-new mailbox whose first ever action is 25
  cold emails is the classic spam signature. Log in, send real mail, wait.
- **Turn tracking off.** Open-tracking pixels and link wrappers hurt deliverability and
  are a privacy problem in consent jurisdictions. Nothing in this skill adds either.

If a user asks for an automated sending rail, the honest answer is that a mailbox set at a
consumer provider is the wrong rail for volume, and a dedicated transactional or
cold-email provider with its own domain and authentication is the right one. That is a
decision for them, outside this skill.
