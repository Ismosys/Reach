# Universal adapters

Discovery that does not care what market you are in. The adapters under
`adapters/music/` were built for musicians; these were built for everyone, and they
are the ones to start from if your prospects are plumbers, dentists, restaurants,
solicitors, salons, schools or anything else with a street address.

They are not installed by default. Install them with the skill:

```sh
./install.sh --with-adapters
```

and list what landed:

```sh
node ~/.claude/skills/outreach-engine/scripts/scouts.mjs list
```

## osm-scout

Local businesses from OpenStreetMap, through the Overpass API. No key, no account, no
rate card — it is the same data that renders on openstreetmap.org, queried for the
businesses in a region that have published an email address.

```sh
cd adapters/universal/osm-scout/scripts

node scout.mjs --trades "dentist,salon" --region us-midwest --limit 200 --out leads.json
node scout.mjs --list-trades
node scout.mjs --list-regions
```

44 trades and 18 regions are named shorthands — `plumber`, `electrician`, `dentist`,
`solicitor`, `accountant`, `restaurant`, `salon`, `school` and so on, across the US by
area, Canada, GB, IE, AU, NZ, ES, IT, FR, SE and PL. `--trades` and `--region` both
take comma-separated lists. Anything not on those lists you reach directly:

```sh
--tags '["shop"="bakery"]'             # a raw OSM tag filter, repeatable
--bbox "51.28,-0.51,51.69,0.33"        # south,west,north,east
```

`--out` is written after **every** region rather than at the end, and
`--no-exclude` skips the already-contacted list (you normally want it on).

### What was measured building it

**The email filter belongs inside the query.** Filtering after the fact means pulling
every business in a region and discarding 95% of it. `EMAIL_KEYS` goes in the Overpass
query, so the server does the work and the response is small enough to finish.

**Two mirrors work, and they disagree about regions.** `overpass-api.de` and
`maps.mail.ru` are both live; the others in the usual lists time out or 404. They have
different load at different times of day, so the scout tries both.

**A 502 means retry, not a bad query.** Overpass sheds load by returning 429 and 5xx.
The scout backs off and retries rather than reporting zero results, which is what a
naive client does and why Overpass gets described as unreliable.

**Save after every region, not at the end.** A long multi-region run that dies on the
last request used to lose everything before it. Each region is written as it lands.

**A region is a rectangle, not a border.** `--region gb` reaches across the Irish Sea
and returns Dublin businesses; the US boxes spill into Canada and Mexico. This is not
worth fixing in the box, because the gate decides jurisdiction from the TLD and from
the words on the prospect's own page, which is more reliable than geometry. It does mean
you cannot read `--region gb` as "UK leads" — a 40-lead GB run came back with 4 Irish
businesses, and the gate separated them correctly.

**The trade reported is the trade you asked for.** OSM lets one business carry several
trade tags, and reading them in a fixed order labelled a London locksmith a shoemaker —
`craft=shoemaker` and `shop=locksmith`, a cobbler who also cuts keys. A lead carries
`trade` (the shorthand that matched your query), `trades` (all of yours that matched)
and `osmTags` (everything the business publishes), so the second trade is visible
without being asserted.

### What it gives you, and what you still owe the lead

Every row carries `source` and `source_detail`, because the compliance footer has to
say where the address was published and that line is a factual claim. A row that came
from OSM says OSM.

### Canada, and why the source field matters

An `email` tag on an OSM node may have been added by a volunteer mapper rather than by
the business. Under CASL the sender carries the burden of showing that the recipient
published the address themselves, so for a Canadian prospect an OSM tag is not by itself
a basis to send. Bounding boxes cross borders — a `us-midwest` run returned a barbershop
in Kitchener, Ontario — so this is not hypothetical. `compliance.md` has the detail.

What it does **not** do is qualify. OSM tells you a business exists and published an
address; it says nothing about whether money moves there, which is the gate in
`qualify.mjs`, or about who built their site, which is `site.mjs`. A list of local
businesses is a list of leads only after both have run.
