# Troubleshooting

**A scout exits with `MISSING_DEPENDENCY`, or `scouts.mjs list` shows `ready: false`.**
Its npm dependency is not installed. The `install` field in `scouts.mjs list` holds the
exact command, or re-run `./install.sh --with-adapters`, which installs all of them.

**`x-artist-scout` exits with `NEED_LOGIN`.**
Expected on a new machine: it reads X inside a Chrome profile you have logged in
yourself, so there is nothing to read until you do. Its output prints the Chrome command
and the profile path. `$X_SCOUT_PROFILE` picks a different directory, `$CHROME_PATH` a
different browser. `PROFILE_BUSY` instead means that Chrome window is still open: quit it.

**`patreon-scout` returns `errors` and no hits.**
The platform rate-limits by IP and then stops accepting connections from it altogether,
which looks identical to a broken adapter. Check whether the host answers at all before
assuming the code is wrong: `curl -sS -o /dev/null -w "%{http_code}\n" https://www.patreon.com/`.
A `000` is a refused connection, not an HTTP status. Wait, or run from a different
address. See also `egress IP` in the notes: judge a dead host by DNS, not by one fetch.

**Claude says it cannot check YouTube, X, Patreon or any other platform.**
Nothing is refusing you: no discovery adapter is installed, so there is no script on that
machine that enumerates a platform. `install.sh` copies the skill only; the four worked
adapters are left in the clone, because most installs have no use for a music scout. Run:

```bash
node ~/.claude/skills/outreach-engine/scripts/scouts.mjs list
```

If that reports `count: 0`, re-run the installer with the adapters:

```bash
cd Reach && ./install.sh --with-adapters
```

That copies them in and runs their npm installs. Then `scouts.mjs list` shows four, and
`scouts.mjs run youtube-artist-scout -- --genres "indie" --cities "Denver" --limit 20`
works. If `list` shows an adapter whose `ready` is `false`, its dependencies are missing
and the `install` field holds the exact command. Adapters you keep elsewhere: set
`OUTREACH_ENGINE_ADAPTERS=/path/to/adapters`, which replaces the built-in locations.

For a platform no adapter covers, `skill/references/discovery.md` is the procedure and
`platform-playbooks.md` is a worked example to copy. Research, qualification, copy,
drafting and replies all work with no adapter at all.

Start here, always:

```bash
node ~/.claude/skills/outreach-engine/scripts/doctor.mjs
```

It names the failing check and usually the fix. `--offline` skips the network.

## Setup

**"profile.json is missing. Run onboarding."**
Nothing is configured yet. Say "set up outreach" in Claude Code, or
`node scripts/onboard.mjs scaffold` and edit the files by hand.

**"N value(s) are still the shipped template text and must be replaced"**
A template value survived. `node scripts/onboard.mjs show` lists them under
`unanswered`. A shipped default in your profile is another business's identity, so the
configuration will not validate until they are gone. Fields you deliberately left blank
appear under `deliberatelyEmpty` and are fine.

**Claude does not use the skill.**
Restart Claude Code after installing. Check `ls ~/.claude/skills/outreach-engine/SKILL.md`.
If it is there, ask for it by name: "use the outreach-engine skill".

**"Node $MAJOR found; this needs Node 18 or newer."**
Upgrade Node. Nothing else is required.

## Email accounts

**"refuses password sign-in and requires OAuth2"**
The mailbox is on Outlook.com or Microsoft 365. Microsoft retired Basic authentication for
IMAP, so the server advertises `LOGINDISABLED` and refuses every password, app passwords
included. This is not a misconfiguration and there is nothing to fix on your side: this
skill signs in with an app password only. Use a provider that accepts one (Gmail, Google
Workspace, Fastmail, iCloud, Zoho, Yahoo), or read that mailbox in Outlook and draft from
elsewhere. The measured provider table is in `skill/references/email-accounts.md`.

**"the server rejected the app password"**
Almost always one of: you used your normal password; 2-Step Verification is not fully
enabled; the app password was revoked; or you created it on a different account. Create a
fresh one and re-add the account with `--stdin-password`.

**The app passwords page does not exist on my Google account.**
2-Step Verification is not finished, or the account is on Advanced Protection, or 2SV uses
only security keys. Add another second factor, or use a different account.

**"could not connect to imap.gmail.com:993"**
Port 993 is blocked, usually by a corporate network or a VPN. Try another network. If you
are on a non-Gmail provider, check the host with `--host`.

**"could not find the Drafts folder"**
An unusual mailbox layout. `node scripts/accounts.mjs test` prints how many mailboxes it
saw; the folder must carry the IMAP `\Drafts` special-use flag or be named Drafts. Some
self-hosted servers need the flag set server-side.

**Reading is slow on a huge mailbox.**
Lower `--limit` and `--days`. The reader fetches the newest matches only, but a search
over a mailbox with tens of thousands of messages still takes a moment.

## Drafting

**"Refusing to draft a batch this repetitive."**
The batch is one or two skeletons wearing different names. Add more wordings per slot,
split it across more angles, or make it smaller. `guard.mjs check` prints the repetition
profile and an example skeleton. `--force` exists; using it is how a batch of
near-identical emails ends up needing to be redrafted rather than sent.

**"Nothing left to draft after the guard, the journal and the suppression list."**
Normal and usually correct. The output lists each drop with its reason: most often
already contacted, or no verified finding. If everything dropped for one reason, that
reason is the thing to fix.

**Everything dropped with "no verified specific survived into the body".**
A `verified` value is a short quotable fact that must appear verbatim: a page title, a
heading, a filename, a count. If your finding is an absence, record it as `true` rather
than as a sentence, because there is nothing to quote. See the header of `guard.mjs`.

**"Every inbox has reached its daily cap."**
Wait, add an account, or raise a cap:
`node scripts/accounts.mjs set --email a@x.com --daily-cap 30`. Caps are per inbox per
day and survive across runs, which is the point.

**Drafts appear in Gmail but not in my desktop client.**
The client has not synced the Drafts folder. Force a refresh, or check that the folder is
subscribed.

**A draft is addressed to the right person but signed with the wrong name.**
The signature comes from the account's `name`. Fix it with
`node scripts/accounts.mjs set --email a@x.com --name "The Right Name"`, and check
`--rules` and `--signature` on that account too.

## The guard

**It refuses a message I think is fine.**
Read the reason; it is specific. The common ones are a genuine finding:

| Reason | What it means |
|---|---|
| banned phrase | one of the defaults, or one of your own from `profile.copy.banned_phrases` |
| does not end on a question | the ask must be the last line above the footer |
| the quoted text carries a character we never write | do not edit their words: use another verified finding, or drop the lead |
| a price appears in a cold email | your install has `prices_in_cold_email: false` |
| the prospect's own name or domain never appears | the message is generic |
| asserts "X" but there is no verified value for it | remove the claim or verify it |

`node scripts/guard.mjs rules` shows exactly what your install enforces.

**I want to allow a phrase the default list bans.**
`node scripts/onboard.mjs set --path profile.copy.allow_phrases --value '["reach out"]'`.
Deliberate is fine; accidental is what the list is for.

**Can I turn the guard off?**
No, and that is the design. Individual rules are configurable
(`profile.copy.*`), and the compliance rules are not, because they are law.

## Records

**It says a prospect was already contacted and I do not think they were.**
`node scripts/records.mjs check them@example.com` shows whether it came from the
suppression list or the journal, and from which inbox. If you inherited a mailbox or
imported a list, this is usually correct and worth trusting.

**I want to re-contact someone on the suppression list.**
Only if they did not ask you to stop. Edit `~/.outreach-engine/records/suppression.txt` by
hand and delete that line. Never prune the list wholesale to free up prospects.

**I did outreach before installing this.**
`node scripts/records.mjs sync-from-mail --days 3650` walks Sent and Drafts in every
configured account and suppresses every address it finds. Run it once at setup.

## Discovery

**A platform returns nothing, or far less than its own notes say.**
The platform changed something. Check the `stats` block, open the same search in a
browser, and look at what the page's own requests return now.

**Overpass returns a 502.**
Retry, and try another mirror. It means the server is busy, not that the query is wrong.
Put the email filter inside the query and save after every region.

**Half the sites look dead.**
Probably not. Parallel liveness checks fabricate dead sites: the same 400 domains gave 58
dead at high concurrency and 18 at low. Judge by DNS, not by a failed request, and never
from a timeout: your own IP may be blocked by a CDN.

## Still stuck

```bash
node scripts/doctor.mjs > /tmp/doctor.json      # no credentials in the output
npm test
```

Open an issue with the doctor output and the exact command. Remove any real prospect
addresses first.
