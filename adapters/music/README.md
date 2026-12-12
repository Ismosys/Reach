# Example adapters: the music market

Four working discovery adapters from the install this skill was built from. Its market was
independent musicians, producers, podcasters and music businesses.

**These are examples, not requirements.** Nothing in the skill depends on them, and most
installs will never use them. They are here because a working adapter is worth more than a
description of one, and because the reasoning in each transfers to any market. The
transferable lessons are collected in `skill/references/platform-playbooks.md`: read that
first.

| Adapter | Finds | Source | Needs | Measured 2026-12-11 |
|---|---|---|---|---|
| `youtube-artist-scout` | artists, bands, producers | the platform's internal API via `youtubei.js`, no key | `npm i` | works: 100 videos → 67 channels → 4 leads with public emails |
| `podcast-scout` | independent podcasters | a vendor's free search API, then each show's own feed | nothing | works: 103 shows → 84 checked → 7 leads; 4 relay aliases rejected |
| `patreon-scout` | creators on a membership platform | the platform's public JSON, plus the linked channel | `npm i` | works, but the platform rate-limits an IP quickly: 52 hits, then the host stopped accepting connections from this address |
| `x-artist-scout` | people posting new work | the platform's web API inside your own logged-in Chrome profile | `npm i`, a logged-in profile, `$CHROME_PATH` off macOS | needs the login; exits `NEED_LOGIN` with the commands to set one up |

`install.sh --with-adapters` runs every `npm i` above for you, and
`scouts.mjs list` reports which of them are ready on this machine. An adapter whose
dependency is missing is reported as not ready rather than run, because that failure is
otherwise indistinguishable from the skill being unable to read the platform.

## Running one

Through the skill, which checks the dependencies first:

```bash
node ~/.claude/skills/outreach-engine/scripts/scouts.mjs list
node ~/.claude/skills/outreach-engine/scripts/scouts.mjs run youtube-artist-scout -- \
  --genres "indie,shoegaze" --cities "Denver,Austin" --pages 2 --out leads.json
```

Or directly:

```bash
cd adapters/music/youtube-artist-scout/scripts
npm install
node scout.mjs --genres "indie,shoegaze" --cities "Denver,Austin" --pages 2 --out leads.json
node activity.mjs --in leads.json --out leads-activity.json      # adds upload history
```

`podcast-scout` and `patreon-scout` write to stdout and take no `--out`; redirect them.

### The X scout's login

It reads X inside a Chrome profile you have logged in yourself, which is your own
session rather than a scrape behind someone else's. Set one up once:

```bash
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  --user-data-dir="$HOME/.agent-reach/browser/profile"      # log in to x.com, then quit
```

`$X_SCOUT_PROFILE` chooses a different directory and `$CHROME_PATH` a different browser.
The adapter prints both paths in its error when the profile is not logged in.

Then take the output into the normal pipeline:

```bash
node ../../../../skill/scripts/records.mjs filter leads-activity.json --out fresh.json
# then qualify, research, pitch, guard, draft
```

## What they read, and what they never do

They read public pages and public endpoints at a human rate. They never log in on the
user's behalf, never ask for a password, never touch a "reveal contact details" control
behind a sign-in or a captcha, and never write to any record. `x-artist-scout` uses the
user's **own** browser profile, which they logged into themselves.

Each prints `{ stats, leads }`. Check `stats` before trusting a run: a yield far from what
its own SKILL.md records usually means the platform changed something.

## The never-twice list

Each adapter can read an optional JSON list of already-contacted prospects and skip them
in-flight, at `$OUTREACH_ENGINE_CONTACTS` (default
`~/.outreach-engine/records/contacts.json`, shape `{ "contacts": { "a@x.com": {...} } }`).
That is a convenience only. The authoritative record is
`~/.outreach-engine/records/suppression.txt`, so run `records.mjs filter` on the output
regardless.
