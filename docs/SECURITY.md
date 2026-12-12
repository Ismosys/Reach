# Security

## The sending restriction, and how it is enforced

This skill **cannot send email**. It speaks IMAP, and the only write it performs is
`APPEND` into a mailbox flagged `\Draft`. You send every message yourself from your own
mail client.

That is a property of the code, not a promise in a document, and it is re-derived on your
machine on demand:

```bash
node skill/scripts/doctor.mjs --no-send-proof-only
```

The check walks every executable file in the installed skill and searches for the things
transmitting mail requires: a sending library, a transport constructor, a send call,
Python's `smtplib`, an SMTP hostname, an SMTP port (25, 465, 587), an SMTP protocol verb,
and an `APPEND` into Sent, which is how a sent message would be faked. It reports the file
and line of anything it finds. A clean result is not an assertion; it is a search you can
read and repeat.

Two tests in the suite assert the same thing, over the skill and over the bundled
adapters, so an accidental regression fails the build.

If you want automated sending, this is the wrong tool and you should use a transactional
or cold-email provider with its own authenticated domain. Do not bolt a transport onto
this one: the human read before each send is the most effective guard in the system, and
`compliance.md` explains why a set of consumer mailboxes is the wrong rail for volume
anyway.

## Credentials

- Stored only in `~/.outreach-engine/accounts.json`, at mode `0600`. The loader tightens
  the permissions if it finds them loose and says so on stderr.
- **Never printed.** `accounts.mjs list` reports only that a password is set and its
  length. No script logs one, and no error message includes one.
- **Never committed.** `.gitignore` excludes `accounts.json`, `senders.json`,
  `profile.json`, `targeting.json`, `rules.md`, `state.json`, `records/` and
  `campaigns/`. The configuration directory is outside the repository to begin with.
- Use an **app password**, never your account password. For Gmail that needs 2-Step
  Verification; the password is scoped to mail and revocable on its own.
- `--stdin-password` prompts instead of taking the password as an argument, which keeps it
  out of your shell history, out of the process list, and out of the conversation
  transcript. **Never paste an app password into a chat message.**
- `accounts.mjs remove` deletes the stored credential. **Revoke it at the provider too**:
  a deleted file is not a revoked password.
- `$OUTREACH_ENGINE_ACCOUNTS` relocates the credential file alone, for an encrypted
  volume or a separate disk.

## What leaves your machine

| To | What | When |
|---|---|---|
| your mail server, over TLS | IMAP commands: login, list, search, fetch, append | when you read mail or draft |
| public web pages you ask it to read | ordinary HTTP requests | during research and discovery |

No telemetry. No analytics. No third-party API. No account with anyone. The skill makes
no outbound connection you did not ask for.

TLS is on by default (`--insecure` exists for a local test server and should not be used
against anything else).

## Your prospects' data

You are handling other people's contact details, so:

- **Keep the suppression list forever**, including everyone who asked you to stop. It is
  the only thing that makes an opt-out stick across campaigns and reinstalls.
- **Log where each address was published.** Several regimes expect you to be able to say
  how you obtained it, and the provenance sentence in your email is a compliance
  statement that must be true.
- **Do not put a prospect's details anywhere you would not put a customer's.** The records
  are plain text on your disk; treat that disk accordingly.
- **Honour a deletion request.** Suppress the address and delete the lead record.
- Tracking pixels and link wrappers are a privacy problem in consent jurisdictions.
  Nothing here adds either, and you should not add them by hand.

See `skill/references/compliance.md` for the opt-out, postal address and jurisdiction
rules, which are enforced by the guard rather than left to memory.

## Reviewing this skill yourself

It is deliberately small and dependency-free so you can read all of it:

```bash
wc -l skill/scripts/*.mjs                               # under 2,000 lines in total
grep -rn "fetch(\|http\|net\|tls" skill/scripts/        # every outbound call
npm test                                                # 136 tests
node skill/scripts/doctor.mjs --no-send-proof-only      # the send-path proof
```

There are no dependencies to audit, no post-install scripts, and no network calls at
install time.

## Reporting a problem

Open an issue. If it concerns credential handling or the sending restriction, say so in
the title and do not include any real address, password or transcript in the report.
