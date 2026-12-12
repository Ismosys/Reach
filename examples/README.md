# Five worked configurations

The same engine, five different businesses. Each file is a complete configuration you can
load, and each is also a test fixture: `tests/profiles.test.mjs` runs all five through
validation, through the guard with a representative researched message, and through the
guard again with a deliberately bad one.

| File | Who | What it demonstrates |
|---|---|---|
| `a-music-promoter.json` | independent music promoter → musicians | The hardest market here: most of its population has no money, so the pay gate carries the whole weight. Note the long `never_say` list, because this market is full of scams and the copy has to not sound like one. |
| `b-web-developer.json` | web developer → local service businesses | A market with revenue and a budget line. Mechanical angles that can be verified by fetching two pages, and the payback arithmetic that belongs in the reply rather than the pitch. |
| `c-designer-authors.json` | book designer → self-publishing authors and small presses | An individual with a project rather than a business with a budget. The pay signals are a published paid title and an editor credit, not a domain. Note the disqualifier "if the cover is genuinely good, skip them". |
| `d-seo-freelancer.json` | SEO freelancer → US businesses | The market where it is easiest to sound like spam, so the strictest copy rules in the set and the longest `never_claim` list. Every finding must be quoted from the prospect's own site, never from an estimate tool. |
| `e-three-accounts.json` | VA agency, three mailboxes, two campaigns | Multi-account and multi-campaign setup across three providers, with different caps, personas and per-inbox rules. The `_setup` array holds the exact commands. |

## Loading one

```bash
node skill/scripts/onboard.mjs init --from examples/b-web-developer.json

# or as a campaign, leaving your base configuration alone
node skill/scripts/onboard.mjs init --from examples/d-seo-freelancer.json --campaign seo
```

Then `node skill/scripts/onboard.mjs show` to read it back.

## Reading one before you write your own

Worth doing. These are not minimal examples; they are the level of specificity the system
needs to produce email anybody answers. In particular, look at:

- **`qualification.pay_signals`** — each one names *what must be seen*, never an
  inference. That field is the difference between a gate and a guess.
- **`qualification.disqualifiers`** — most entries read like somebody's regret, because
  that is where good disqualifiers come from.
- **`opportunities[].verified_by`** — an angle with no verification method cannot be used
  at all: the guard refuses any message asserting a claim with no verified value behind
  it.
- **`research.never_claim`** — the market-specific lies that are easy to tell by accident.
- **`rules`** — written in the installer's own voice, because that file outranks every
  default in the skill.

None of these five is a real business. The names and addresses are invented, the figures
are plausible rather than measured, and the email domains use the reserved `.example`
suffix so a copied config can never reach a stranger.
