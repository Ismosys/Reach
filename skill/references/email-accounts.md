# Email accounts over IMAP

This skill talks to the user's own mailboxes over IMAP, with an app password, to do two
things: **read** mail, and **write drafts**. It has no send path. `doctor.mjs` proves that
on the user's machine by searching every executable file in the skill for the APIs, ports
and protocol verbs that transmitting mail requires.

## Setting one up

```bash
node scripts/accounts.mjs add --email you@gmail.com --name "Your Name" --stdin-password
node scripts/accounts.mjs test
```

`--stdin-password` prompts, which keeps the password out of the shell history and out of
the conversation transcript. **Always prefer it.** Never ask the user to paste an app
password into chat.

For Gmail, in order:

1. Turn on **2-Step Verification** at myaccount.google.com/security. App passwords only
   exist on accounts that have it. If 2SV uses **only** security keys, or the account is
   on Advanced Protection, app passwords are unavailable: add another second factor or use
   a different account.
2. Create an app password at myaccount.google.com/apppasswords. Copy the **16 characters**;
   that is the only time they are shown. Spaces are fine, the loader strips them.
3. IMAP itself needs no setting on Gmail any more; it is on for everyone.

Other providers work too, with `--host` and `--port`. These were measured on 2026-12-09
by connecting and reading the advertised capabilities: each advertises `AUTH=PLAIN` and
answers a wrong password with `AUTHENTICATIONFAILED`, which is what a working app-password
login looks like.

| Provider | Host | Password login |
|---|---|---|
| Gmail / Google Workspace | `imap.gmail.com` | yes |
| Fastmail | `imap.fastmail.com` | yes |
| iCloud | `imap.mail.me.com` | yes |
| Zoho | `imap.zoho.com` | yes |
| Yahoo | `imap.mail.yahoo.com` | yes |
| **Outlook.com / Microsoft 365** | `outlook.office365.com` | **no: OAuth2 only** |

Microsoft retired Basic authentication for Outlook.com and Microsoft 365 IMAP. That host
advertises `LOGINDISABLED` and answers `LOGIN` with "Basic authentication is disabled",
and an app password is not a workaround. This skill authenticates with an app password
only, so a Microsoft mailbox cannot be used for drafting; read that mailbox in Outlook and
use another provider here. Proton needs its local Bridge running and the Bridge's own
generated password, on `127.0.0.1:1143`.

Any self-hosted server works if it accepts `LOGIN` over TLS.

## Managing them

```bash
node scripts/accounts.mjs list                                  # redacted, never prints a password
node scripts/accounts.mjs test --email a@x.com                  # one account
node scripts/accounts.mjs disable --email a@x.com               # keep it, stop using it
node scripts/accounts.mjs enable  --email a@x.com
node scripts/accounts.mjs remove  --email a@x.com               # deletes the credential
node scripts/accounts.mjs set --email a@x.com --daily-cap 15
node scripts/accounts.mjs set --email a@x.com --rules "formal register, no first names"
node scripts/accounts.mjs set --email a@x.com --campaigns winter-studios,spring
```

`remove` deletes the stored credential. Tell the user to revoke it at the provider too: a
deleted file is not a revoked password.

## Why several accounts

One is enough to start. Several raise total daily volume while keeping each mailbox's
volume low, and each carries its own sender name, so a message reads as coming from a
person rather than a pipeline.

If you go this way, keep each mailbox's own daily volume low — 20 to 25 drafts a day is a
sane ceiling. But read the shared reputation warning in `compliance.md` first: mailboxes at one provider used for one
campaign are not independent senders, and the provider's terms usually describe that
setup. The honest framing for a user who wants real volume is that this is the wrong rail
for it.

## Per-account rules

Each account carries a `rules` string and a `signature`. Read them before writing
anything from that inbox, and apply them over the general guidance. Typical uses:

- a different register per persona
- a particular sign-off or signature block
- "this inbox only writes to existing customers"
- "this inbox is the one the <X> campaign replies come to"

Pin an account to campaigns with `--campaigns`, and it will not be used by any other.

## How drafting across several accounts works

`draft.mjs` keeps **one shared queue**. Each inbox pulls the next message until its daily
cap is used. That matters: a dead login does not strand its share of the batch, and the
inboxes fill evenly rather than one being exhausted first.

Per message, per inbox, in order:

1. The copy guard. A failure **drops the lead**.
2. The journal and the suppression list, re-read from disk at draft time, never from an
   earlier snapshot. A stale snapshot once called six already-emailed prospects fresh.
3. That inbox's own Sent and Drafts, by IMAP `SEARCH TO`. A prospect pitched from there
   before, by this tool or by hand, is skipped and offered to another inbox.
4. `APPEND` into the Drafts folder with the `\Draft` flag.
5. The journal entry is written **before the next append**, so resuming after a transient
   error cannot draft the same prospect twice.

`SEARCH TO` per address, not a bulk header fetch: a bulk scan was tried first and silently
missed 19 known drafts, reporting zero, because the server does not return a header for
every message in one request.

## Reading mail

```bash
node scripts/read-mail.mjs inbox --days 14 --limit 25        # recent mail
node scripts/read-mail.mjs replies --days 30                 # prospect replies, classified
node scripts/read-mail.mjs thread --to them@example.com      # the whole conversation
node scripts/read-mail.mjs drafts                            # what is queued for review
node scripts/read-mail.mjs search --query 'SUBJECT "quote" UNSEEN'
node scripts/read-mail.mjs contacted --to them@example.com
```

Everything is read-only: `EXAMINE` rather than `SELECT`, `BODY.PEEK` rather than `BODY`, so
reading a message never marks it seen and never moves it. Add `--bodies` for full text.

Two decoding details that matter, both of which caused real misreadings:

- **Headers are RFC 2047 encoded.** A subject with an accent or an emoji is stored as
  `=?UTF-8?B?...?=`, so a plain-text test against the raw header matches nothing. One
  undecoded `Re:` was enough to make an audit read a warm reply as a cold email and report
  problems on every run. `read-mail.mjs` decodes them.
- **Servers store CRLF.** A check written against `\n` silently passes every message. The
  reader normalises before anything inspects the text.

## Security

- Credentials live in `~/.outreach-engine/accounts.json` at mode `0600`, outside this
  repository. The loader tightens the permissions if it finds them loose and says so.
- App passwords are **never** printed by any command. `list` shows only that one is set
  and how long it is.
- Nothing is committed: `.gitignore` excludes the config directory, and the repository has
  no credential file of any kind.
- Use an app password, never the account's main password, and revoke it at the provider
  when an account is removed.
- `$OUTREACH_ENGINE_HOME` relocates the whole configuration directory;
  `$OUTREACH_ENGINE_ACCOUNTS` relocates just the credential file, which is how to put it
  on an encrypted volume or a different disk.

## Troubleshooting

| Symptom | Cause |
|---|---|
| "the server rejected the app password" | a normal password was used, 2SV is not fully on, or the password was revoked |
| App passwords page does not appear | 2-Step Verification is not finished, or the account is on Advanced Protection |
| "could not connect" | port 993 blocked by a firewall or VPN, or the wrong host |
| "could not find the Drafts folder" | an unusual provider layout: check `accounts.mjs test`, which lists every mailbox it found |
| Drafts appear but with odd characters | an old client; the drafter writes base64 UTF-8, which any current client reads |
| Everything hits the cap immediately | the daylog counted earlier runs today. `--daily-cap`, or wait. |
