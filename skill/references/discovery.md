# Discovery: finding prospects

The user's configured platforms come first. This file is how to work them, how to take on
one nobody has tried, and the traps that cost real time.

## What you have to discover with

Discovery is the one step that needs a tool outside the skill, because every source has
its own shape. See what this install has:

```sh
node <skill>/scripts/scouts.mjs list
node <skill>/scripts/scouts.mjs run osm-scout -- --trades "plumber,dentist" --region gb
```

If that list is empty, discovery has no tool — **that is a missing file, not a
capability limit, and not a reason to tell the user you cannot read a platform.** The
adapters ship with the repository and are installed by `./install.sh --with-adapters`.
A `ready: false` adapter is one whose npm dependencies are not installed; `scouts.mjs`
names the package and the command.

`osm-scout` is the market-agnostic one: local businesses from OpenStreetMap by trade and
region, no key and no account, 44 trades from plumber to solicitor to dance school. If
your prospects have a street address, start there and read
`adapters/universal/README.md`. The adapters under `adapters/music/` are worked examples
of the harder case — a platform with no open data — and `platform-playbooks.md` covers
what transfers from them to a source nobody has written an adapter for yet.

## The shape of every discovery run

1. **A query grid**, not a query. Almost every source is searched as
   `<what they do> × <where they are>`, or `<what they make> × <niche>`. One search
   returns the famous and the irrelevant; a grid of 40 × 90 returns the working middle,
   which is where your prospects are.
2. **Enumerate, then enrich.** The search result is a candidate. The profile or listing
   page is where the contact address and the evidence live. Keep those two phases
   separate: it is the difference between a run you can resume and one you restart.
3. **Record only what you actually read.** Every field in a lead should be traceable to
   something on a page you fetched. A lead carrying an inferred field will eventually put
   that inference in an email.
4. **Write after every region or batch.** A run that stops at 80% having written nothing
   has produced nothing, and an interrupted run loses everything it was holding.

## Where prospects with budgets actually are

The counter-intuitive finding, measured across several platforms: **the segments that can
pay already have the thing you want to sell them.** The needy prospect is needy because
they have no money. So:

- A pool of people with nothing is a pool of people who cannot buy.
- **The reject pile is usually the best lead source you have.** Prospects your filter
  threw away for "already has one" are proven buyers: somebody already decided they want
  this and is paying for it monthly. Sample such a pile and a large minority turn out to
  be renting a paid builder right now, which is a far better rate than any fresh scrape
  produces.
- Paid directories and trade publications are the densest free source there is. Open PDF
  directories are thick with addresses, most of them on the listee's own domain, and
  often alongside published rates. People who paid to be listed somewhere are, by
  definition, people who spend money to get customers.
- Membership lists, award shortlists, conference exhibitor lists and "our suppliers" pages
  all work the same way.

So when a user's instinct is "find me people who don't have X yet", push back once: the
prospects who already pay for a worse X are easier to sell and can actually transact.

## Free sources that work in most markets

| Source | What it gives | Notes |
|---|---|---|
| OpenStreetMap via Overpass | businesses with a published email, by region and type | free, no key. Put the email filter **inside** the query or you pull a whole continent and filter locally. A 502 means retry a mirror, not a bad query. Only some mirrors work; split by region and save per region. |
| Trade directories and PDF guides | the densest pool of proven spenders | often enumerable by URL pattern. Join text runs carefully: PDF harvests run two fields together. |
| Public platform APIs | creators, businesses, venues, shows | many are keyless. Look for a public GraphQL or JSON endpoint behind the site's own search before assuming you need a key. |
| Wikipedia | a free prominence filter | query it to drop the already-famous from a scraped pool. Look up the bare name **and** the disambiguated forms, and fail open. |
| `WebSearch` | enrichment, and finding directories | good for the one true thing, bad for enumeration |

## A platform you have not used before

The user is entitled to name a platform nobody here has worked. Investigate it before
promising anything, and tell them what you find, including when the answer is no.

**Three questions decide whether it is a source at all:**

1. **Can you enumerate?** Is there a search, a directory, a sitemap, a public API, a
   paginated browse? Open the site's own search in a browser and watch the network tab: a
   keyless JSON or GraphQL endpoint behind it is the single most common win.
2. **Is a contact address published?** Not "is there a contact button". A platform with a
   contact form and no address is not a source: forms are captcha-protected and a
   captcha-protected form cannot be completed in an automated browser at all. Measured:
   repeated correct solves still loop forever, because an automated browser carries
   markers that score the session as a bot. Print the field values for the user to paste
   into their own browser instead, and check for `recaptcha`, `hcaptcha` or `turnstile` in
   the page source before promising anything.
3. **Does it show evidence that money moves?** If everyone on the platform is there for
   free and nothing on a profile indicates spending, it will fail the gate wholesale, and
   you will have built a pipeline that qualifies nobody.

**Then measure before scaling.** Check 100 and report: how many had an address, how many
passed the gate, how many were already contacted. Write the number into
`targeting.platforms[].yields`. Two shapes to expect: a platform whose six-figure user
count yields single-digit qualified leads, where doubling the search terms doubles the
users and adds almost no drafts, because the constraint is dormancy rather than pool
size; and a source that looks like a goldmine until most of its addresses turn out to be
host relay aliases that bounce.

**Respect the platform.** Public pages at a human rate, the robots policy, no login walls
you were not given access to, no captcha circumvention. Send a descriptive user agent and
**no contact detail in it** without asking: the user's email is their private information.

## Fetching at scale, without fabricating results

Three failure modes, all of which produce data that looks real:

- **Fetch and parse are different pools.** In one thread pool the parsing holds the
  interpreter lock and starves the fetchers: 32 workers gave 14 requests actually in
  flight. Threads for I/O, processes for regex. 95 pages then harvest in 4 seconds
  instead of 45.
- **Parallel liveness checks fabricate dead sites.** The same 400 domains gave 58 dead at
  high concurrency and 18 at low. Judge a site dead by DNS, not by a failed HTTP request,
  and never from a timeout: your own egress IP may be blocked by a CDN, in which case the
  failure is about you.
- **A backgrounded shell loop writes empty files.** Sixty of them, silently, and an empty
  file looks exactly like a dead website. Use a real parallel runner with a known
  concurrency.

## Hand-off to qualification

A discovery run ends with a leads file and an honest count: how many checked, how many
had an address, how many are new. Then `records.mjs filter` removes everyone already
worked, and `qualification.md` takes over.

Never quote "addresses on disk" as a pool size. On a source you have worked before, the
largest single cut is usually not the gate at all: it is the suppression list.
