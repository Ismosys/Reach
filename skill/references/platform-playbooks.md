# Platform playbooks: worked examples

These are real, working adapters from the install this skill was built from. Its market
was independent musicians and music businesses, which is **not** a market most installs
will share. They are here for two reasons: they are proof of what a usable adapter looks
like, and the reasoning in each one transfers to any market.

Read one before building a new adapter. Do not assume your prospects are on these
platforms.

The code is in `adapters/music/`. `./install.sh --with-adapters` copies it into the
installed skill and installs its dependencies; a plain install leaves it in the
repository. Either way `scouts.mjs list` reports what this machine actually has, and
`scouts.mjs run <name> -- <flags>` runs one. Nothing else in the skill depends on them:
qualification, research, copy, drafting and replies all work with no adapter at all,
but **discovery does not**, so an install with none cannot enumerate a platform.

## What every adapter does

1. Takes a **grid** of search terms, usually `what they do × where they are`.
2. Enumerates candidates from a free, keyless public endpoint.
3. Fetches each candidate's own public page for the contact address and the evidence.
4. Emits `{ stats, leads }` where every field came from something it actually read.
5. Reserves or records what it found, so a second run does not re-find it.

If a platform cannot support steps 2 and 3, it is not a source. See
`discovery.md`, "A platform you have not used before".

## The four, and the transferable lesson in each

| Adapter | Source | The lesson |
|---|---|---|
| `youtube-artist-scout` | the platform's own internal API via an open client library, no key, no quota | **Look for the endpoint the website itself uses.** Most platforms have a public JSON or GraphQL endpoint behind their own search. Open the site's search in a browser, watch the network tab. This is the single most common way a "closed" platform turns out to be enumerable. |
| `podcast-scout` | a vendor's free search API, then each result's own public feed | **The directory gives you the candidate; the prospect's own feed gives you the facts.** Two phases, always. |
| `patreon-scout` | a membership platform's public JSON | **Yield can be fatally low.** About 0.5% of creators checked. Measure before scaling, and report the number. |
| `x-artist-scout` | a social platform's web API, inside the user's own logged-in browser profile | **Using your own session is legitimate; scraping behind somebody else's login is not.** Treat a login-gated platform as the user's own data, accessed with their own browser, at a human rate. |

## Lessons that transfer to any market

**Never use the platform's "reveal contact" button.** On one platform it sits behind a
sign-in and a captcha. Addresses come from the public description or the public page, or
the prospect is not a lead. A prospect who only has a hidden contact form is not reachable
and should not be counted as one.

**Relay and alias addresses are the biggest silent contamination.** On one podcast source,
**68% of owner emails were host relay aliases** that bounce or never reach a person. Strip
the hosting platforms' alias domains or two-thirds of the list is undeliverable. Every
market has an equivalent: aggregator contact forms, marketplace relays, "contact via our
app" addresses.

**A marketplace strips contact details by design.** The people listed on one are often
proven spenders — an annual lead fee plus a commission on every booking — and are
unreachable through the marketplace itself precisely because the marketplace sells the
introduction. The pitch that works on those prospects is "stop paying
commission", and the way to reach them is anywhere other than the marketplace.

**A storefront on somebody else's platform is not their own site.** Eight of ten leads in
one run linked a marketplace storefront, and the code called each one "their own site", so
they were dropped for the wrong reason and the log read as if the filter were working. Two
separate facts, and both need handling explicitly: the storefront is not a site of theirs,
and a marketplace seller is often a different business from the one you are pitching.

**Platform wording is not interchangeable.** One template written for a video platform
hardcoded "on YouTube", "subscribers" and "releases". All three were false for a DJ on a
mixing platform, and the mismatch is the clearest possible signal that the copy was
written for somebody else. Make the platform name, the audience word and the output word
fields, and check 80 generated messages for cross-contamination in both directions before
a batch goes out.

**Dormancy, not reachability, is usually the constraint.** A six-figure user count can
produce single-digit qualified leads. Of the accounts that publish an address at all,
expect most to be dormant and many to have gone years without posting. Doubling the search
terms doubles the users and adds next to nothing: **more terms is the wrong lever.**

**Find a free prominence filter.** Any scraped pool contains the already-famous, who are
not prospects. Querying a free encyclopedia for each name worked: look up the bare name
**and** the disambiguated forms, because the article for a band called Daughters is at
"Daughters (band)" while the bare title is a disambiguation page. Fail open.

**Decode obfuscated addresses.** One CDN's email-protection obfuscation hides addresses
behind a three-line XOR decode. Implementing it took one address source from an apparent
4.3% hit rate to a real 41.9%. If a market's sites commonly use an obfuscator, not
decoding it means discarding most of the pool and concluding the pool is empty.

**Fetch the pages that actually pay.** The homepage and `/contact` win almost every
address there is to win, while `/contact-us`, `/booking` and `/press` win **essentially
none**. Two fetches, not six.

**Guard every runner against import.** A module that does its work at import time will do
that work when something imports it for a helper. One such import appended a batch of
unintended drafts; another re-ran an entire gate. Put the work behind a main check, and for anything
destructive, refuse to be imported at all.

## Building a new adapter

Write it as a standalone script that prints JSON, not as something coupled to this skill:

```
node my-adapter.mjs --terms "a,b,c" --places "x,y" --limit 100 --out leads.json
```

Each lead should carry, at minimum:

```json
{
  "name": "", "email": "", "profile_url": "", "source": "the named directory or platform",
  "found_at": "ISO date", "verified": { "a_fact": "exactly what you read" },
  "pay_signals": ["signal_name"], "pay_proof": { "signal_name": "what proved it" }
}
```

`source` and `found_at` exist for the provenance sentence, which is a compliance
statement (`compliance.md`). `verified` is the contract the guard enforces: nothing can be
claimed in an email that is not in it.

Then: `records.mjs filter`, the gate, research, pitch, `guard.mjs`, `draft.mjs`.
