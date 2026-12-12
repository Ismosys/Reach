# Install and first run

## Requirements

- **Node 18 or newer.** `node --version`. No npm dependencies: everything the skill uses
  is in Node's standard library.
- **Claude Code**, or any client that loads skills from `~/.claude/skills`.
- **A mailbox with IMAP and an app password.** Gmail, Google Workspace, Fastmail, iCloud,
  Zoho, Yahoo or a self-hosted server. **Not Outlook.com or Microsoft 365**: Microsoft
  retired Basic authentication for IMAP and requires OAuth2, which this skill does not
  implement. See `skill/references/email-accounts.md` for the measured provider table.

macOS and Linux are the tested platforms. Everything in `skill/` is portable; one of the
optional music adapters launches Chrome and needs `$CHROME_PATH` set off macOS.

## 1. Install the skill

```bash
git clone https://github.com/Ismosys/Reach.git
cd Reach
./install.sh --with-adapters     # or plain ./install.sh, see below
npm test                         # 136 tests, no network needed
```

`--with-adapters` also installs the four worked discovery adapters and their npm
dependencies. Without it you get the skill alone, which can qualify, research, write,
guard, draft and read replies, but has no tool for step 2 of the workflow and so cannot
enumerate a platform: asked to find prospects on YouTube it will tell you no adapter is
installed. Their market is independent musicians, and the code transfers; see
`skill/references/platform-playbooks.md`. Check what you have at any time with:

```bash
node ~/.claude/skills/outreach-engine/scripts/scouts.mjs list
```


`npm test` needs no network and no credentials: the IMAP client is exercised against a
mock server. The first real check against your own mailbox is `accounts.mjs test` in
step 3.

`./install.sh --link` symlinks instead of copying, so edits in the repo take effect
immediately. An existing skill of the same name is moved aside with a timestamp, never
overwritten.

`$CLAUDE_SKILLS_DIR` relocates the install target.

Then **restart Claude Code** so it reads the new skill.

## 2. Configure your business

In Claude Code:

> set up outreach

Claude runs the interview in `references/onboarding.md`. It takes ten to twenty minutes
if you answer properly, and the quality of everything afterwards is set here. It will
push back on vague answers, which is the point: "marketing services for small businesses"
covers a dentist and a record label.

You will be asked for:

- who you are, and proof you can point at
- what you sell, including the smaller easier option, and the prices (for replies, not
  for cold email)
- what a win looks like in numbers
- who you want, who decides, who to exclude
- where those people are publicly listed with a contact address
- **what counts as public proof that somebody already spends money** in your market
- your angles, and exactly what must be observed before each can be claimed
- your own rules
- your opt-out line and a **deliverable postal address**

To do it by hand instead, or to see the expected shape:

```bash
node ~/.claude/skills/outreach-engine/scripts/onboard.mjs scaffold
# then edit ~/.outreach-engine/profile.json, targeting.json, rules.md
node ~/.claude/skills/outreach-engine/scripts/onboard.mjs show
```

Or start from the closest of the five worked examples:

```bash
node ~/.claude/skills/outreach-engine/scripts/onboard.mjs \
  init --from examples/b-web-developer.json
```

`show` lists anything still carrying the shipped template text, and the configuration
will not validate until none is left.

## 3. Add a mailbox

```bash
cd ~/.claude/skills/outreach-engine/scripts
node accounts.mjs add --email you@gmail.com --name "Your Name" --stdin-password
node accounts.mjs test
```

`--stdin-password` prompts for the password rather than taking it on the command line,
which keeps it out of your shell history and out of the conversation. Always use it.

For Gmail you need 2-Step Verification on, then an app password from
myaccount.google.com/apppasswords. The 16 characters are shown once. Details and other
providers: `skill/references/email-accounts.md`.

## 4. Confirm the install

```bash
node ~/.claude/skills/outreach-engine/scripts/doctor.mjs
```

It checks your Node version, your configuration, your credential file's permissions, that
the guard actually refuses a bad message, that the greeting allowlist behaves, that the
variant picker is stable across processes, and that **no send path exists in the installed
skill**. Every enabled account is logged into and its Drafts folder located.

`--offline` skips the network. `--no-send-proof-only` runs just the send-path proof.

## 5. First run

Start small and read what it produces:

> find me 5 prospects, research them properly, and show me the pitches before drafting
> anything

Then:

```bash
node scripts/guard.mjs check messages.json --out passed.json
node scripts/draft.mjs passed.json --dry-run     # read the rendered sample
node scripts/draft.mjs passed.json               # writes drafts, sends nothing
```

Open your mail app. The drafts are in Drafts. Read each one, and send the ones you are
happy with.

## Where your files are

```
~/.outreach-engine/
  profile.json         who you are, what you sell
  targeting.json       who you want, where, what disqualifies them
  rules.md             your own rules; these outrank the skill's defaults
  accounts.json        your IMAP accounts, mode 0600
  state.json           which campaign is active
  campaigns/<name>/    per-campaign overrides
  records/
    suppression.txt    everyone contacted. Permanent. Never prune it.
    journal.jsonl      every draft ever written
    daylog.json        today's per-inbox counts
```

`$OUTREACH_ENGINE_HOME` moves the whole directory; `$OUTREACH_ENGINE_ACCOUNTS` moves just
the credential file, which is how to put it on an encrypted volume.

## Upgrading

```bash
cd Reach && git pull && ./install.sh && npm test
node ~/.claude/skills/outreach-engine/scripts/doctor.mjs
```

Your configuration is untouched: it lives outside the repository. If a new version adds a
config field, `doctor.mjs` names it.

## Uninstalling

```bash
rm -rf ~/.claude/skills/outreach-engine
```

That leaves `~/.outreach-engine` in place. Delete it too if you want the configuration
and records gone, but **export the suppression list first** if you will ever do outreach
again: it is the record of who has already been contacted and who asked you to stop.

Revoke the app passwords at your mail provider.
