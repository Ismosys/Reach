# Qualification: who is worth writing to

The gate is the highest-value component in this system, and the least intuitive. It
exists to throw away most of a pool. A gate that passes 80% of what it sees is not
working.

`qualify.mjs` runs this page. It works offline, drops a lead with a named reason, and
reports the drop rate as a number so you can see whether the gate is doing its job:

```sh
node <skill>/scripts/qualify.mjs leads.json               # the offline gate
node <skill>/scripts/qualify.mjs leads.json --prominence  # plus the Wikipedia filter
```

If its `dropRate` comes back low, the gate is not loose — your pool is. Read `byReason`
and fix the source, not the threshold.

## The rule: two pay signals, or no pitch

**Every prospect needs two independent public signals that money already moves.**

The reasoning behind it: most of any scraped pool is reachable only at a free mail
address, and that is the group that does not buy. Enthusiasm is not budget, and a large
pool is not a source.

A signal must be something you **saw**, not something you inferred:

- a host, a domain, a published credit, a page element, a DNS record
- never a brand name mentioned in passing, never a vibe, never "they look successful"

Each passing lead carries the signals, the proof, and the field that qualified it, so the
reason is auditable and a pitch can cite it. `qualify.mjs` enforces this literally: a
signal with an empty `evidence` field does not count, a signal not in the install's own
configured list does not count, and the same signal named twice counts once. That last
one matters — two readings of one fact is one fact.

**What counts** depends entirely on the market, which is why it is configured. Patterns
that generalise:

| Kind of signal | Why it is proof | Examples across markets |
|---|---|---|
| They pay a registrar | a domain is a recurring bill | own domain, not a platform subdomain |
| They pay a platform | a paid tier, not a free one | a site builder subscription, a paid storefront, a paid membership tier |
| They pay for email | free mail does not put business records on your own domain | an MX record pointing at a paid provider. The cheapest honest signal in the system: it alone qualifies a large share of a business pool. |
| They sell something | a checkout is money moving in | a store, a cart, published rates, a booking system you pay for |
| Somebody pays them regularly | recurring revenue | a paid membership or subscription platform |
| They pay a third party | an agency, a distributor, a booking agent | a named vendor, a role address on a company domain |
| They pay for advertising | a conversion tag that can only exist inside a funded account | a Google Ads `AW-` conversion id. **Not** a free-to-install pixel. |
| They pay for membership | a trade body costs money | an association badge you can verify |

**What never counts**: free profiles. Every market has its own set — social accounts,
link-in-bio pages, streaming profiles, free directory listings — and they are exactly
where people with no budget live. A prospect whose
entire presence is free profiles is dropped by name.

Two traps when deriving signals from free tiers:

- **A free tier proves use, not spending.** Scheduling tools, analytics pixels and link
  pages are free to install. Exclude them explicitly or the gate inflates.
- **A signal must identify the thing you think it does.** Six patterns once used to
  detect "this prospect rents a site" actually matched *hosting* or an embedded widget,
  which would have told people they rent something they own outright. A hosting
  fingerprint is not a builder fingerprint; an embedded player is not a platform. And if
  a self-hosted signature is on the same page, the platform signature is a widget.
  `site.mjs` keeps these four categories apart — `builders`, `hosting`, `storeWidgets`,
  `selfHostedCms` — and will not call anything rent on the strength of the last three.

## The activity rule: are they working now?

"Active" meaning one sign of life inside a year is a bar a dormant prospect passes.

Set measurable conditions and require **all** of them, with missing history as a drop
rather than a pass, because the point of the rule is to stop assuming. The original
install's five, for a creator pool, with the reason for each:

| Condition | Threshold | Why |
|---|---|---|
| Last public activity | within 45 days | working now, not sometime this year |
| Activity in 12 months | 6 or more | sustained, not one burst |
| Activity lifetime | 15 or more | a catalogue, not a first attempt |
| Account age | a year or more | survived a year |
| Audience size | a floor **and a ceiling** | above the ceiling they have a team and already buy this |

The ceiling is the one people forget. The largest prospects are not your prospects: they
have staff, agencies and procurement.

Measured consequence of ignoring dormancy: on one platform, 779 of 1,908 candidates
published an address, but 561 were dormant and 450 of those had not posted in over three
years. Reachability was never the constraint.

## Disqualify on sight, before writing

Each of these is a lead that cost something:

- **No verified finding.** Nothing specific and true to say, so there is nothing to write.
  No fallback template exists. Messages built on a general argument are the weakest in
  any batch, and a polite brush-off is the best they produce.
- **Already contacted.** The suppression list and the journal. `records.md`.
- **A role or third-party mailbox** where the pitch needs a person: `booking@`, `press@`,
  `info@` for a personal approach. Those are somebody else's job.
- **A gatekeeper, identified by domain as well as mailbox.** `will@brightlineagency.com`
  passes every local-part filter and belongs to an agent. Match agency, management,
  talent, booking, records, entertainment, publicity and publishing in the domain too.
- **An address found on two or more different sites.** That is an agency, a vendor, or the
  site's own developer, not the prospect. 17 of 17 in one sample.
- **An institution**: `.edu`, `.gov`, `.mil`, `.k12.*`, `.ac.*`, `.gc.ca`. They own their
  domain, have an IT department and buy through procurement, so a pitch about ownership or
  agility misreads who they are.
- **A multi-label domain you have not read by hand.** `sites.google.com` is Google's
  domain, `academy.example.org` is a department of an organisation that owns the domain,
  `phoenix.chain.com` is one location of a chain. But `shop.theirname.com` is genuinely
  theirs. This cannot be automated on label count alone.
- **A technical owner, where the service is technical.** A `<meta name="generator">`
  naming a static site generator, or hand-rolled markup with no CMS trace, means somebody
  built it themselves. They already own everything, they are technical, and they will
  tell you so: *"I own and maintain the site. It was built from scratch and not using any
  web designers."* `site.mjs` returns `disqualified: 'technical owner'` here and an
  empty `claimable`, so a true finding on a developer's own site still cannot be pitched.
- **A parked, placeholder or default page.** Not a prospect's site: nothing to audit.
  Match on the **title and headings only**, never body text, because "coming soon" is a
  normal thing for a working site to say about a product. Host setup wording is decisive
  anywhere in a title; softer phrases only count when the title is short. `site.mjs`
  splits exactly that way, after squarespace.com itself was flagged parked for using the
  phrase "website builder" in its own marketing copy. It also catches the shell that has
  a real `</head>` and nothing else: a one-line redirect to `/lander` passes every
  completeness check and supports no claim but `parked`.
- **The already-famous.** A scraped pool contains household names. Filter them out with a
  free encyclopedia lookup, checking the disambiguated title forms too, and fail open.
  `qualify.mjs --prominence` does this, 50 names a request, and sets `failedOpen` when
  the lookup itself failed so a network problem never silently passes a famous name.
- **An excluded jurisdiction.** Applied **before** any fetch, because every lead it drops
  is also a request not made. `compliance.md`.

## Jurisdiction needs two independent arms

A country field alone is not enough, and neither is an address TLD. The TLD arm catches
leads whose country field is missing or wrong, while the country arm catches a prospect in
an excluded country using a free global mail address, which the TLD arm cannot see. **Any
new gate must carry both.** A rule that lives in one code path and not the others is how
an excluded-country lead reaches a drafts folder.

`qualify.mjs` carries both arms: the TLD, and the words on the prospect's own page. The
second arm is what catches a barred-country business trading on a `.com`.

## Enforce the same rule more than once

Both the pay rule and the jurisdiction rule should be checked in the gate, again in the
drafter's own filter, and again in a pre-flight audit that reads the gated file rather
than the built one. That is not redundancy for its own sake: it means a pool that skipped
a step cannot reach a draft by accident.

## Report the drop rate honestly

A gate run should print how many were dropped and why, in order. An illustrative shape,
with invented numbers:

```
2,000 rows -> 420 mailable -> 260 readable -> 95 gated -> 71 qualified -> 68 drafted
```

On any source you have worked before, the largest single cut is usually the suppression
list rather than the gate.
If the user sees only the final number they will think the gate is too harsh. Show them
the funnel.

And when a gate qualifies nobody, say so plainly rather than loosening it. Zero
qualified from a big pool is information: usually that the platform's population cannot
pay, which is a reason to change source, not to change the bar.
