---
name: osm-scout
description: Find local businesses of any trade, anywhere in the world, that publish an email address, straight from OpenStreetMap. No key, no quota, no account. Use when the prospects are businesses with a physical place: trades, shops, studios, clinics, venues, restaurants, salons, gyms, schools, agencies.
---

# OSM scout: local businesses that publish an email

The one discovery source that does not care what market you are in. OpenStreetMap holds
millions of businesses tagged by what they are and where they are, a usable fraction of
them carrying `email` or `contact:email`, and the Overpass API serves it to anybody with
no key and no account.

```bash
node scripts/scout.mjs --trades "plumber,electrician" --region gb --limit 200 --out leads.json
node scripts/scout.mjs --tags '["shop"="bakery"]' --bbox "51.3,-0.5,51.7,0.3" --out london-bakeries.json
node scripts/scout.mjs --list-trades          # the built-in trade shorthands
node scripts/scout.mjs --list-regions         # the built-in boxes
```

## Three things it gets right, each one a cost already paid

**The email filter goes inside the query.** Asking Overpass for every plumber in a
country and filtering locally times out; asking only for the ones carrying an email is a
small result set and returns.

**A 502 or 504 means the public instance is busy, not a bad query.** Retried with
exponential backoff against the mirrors that work. Of six documented mirrors only two
do: one has a broken database, one answers non-JSON, one no longer resolves, and one
holds a partial extract that returns zero for North America.

**Results are written after every region.** A run that holds hundreds of rows in memory
and is stopped before its single final write loses all of them.

## What it does not do

It does not qualify anybody. An OSM record proves a business exists and published an
address; it proves nothing about whether money moves through it. Run `qualify.mjs` next,
and read `references/qualification.md` first.
