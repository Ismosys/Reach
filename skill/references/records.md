# Records: never contacting the same person twice

Two plain-text files, both under `~/.outreach-engine/records/`, both readable and editable
by the user:

| File | What it is |
|---|---|
| `suppression.txt` | every address that must never be cold-pitched again, one per line, with an optional `# note` |
| `journal.jsonl` | every draft ever written: address, inbox, persona, campaign, subject, angle, claims, timestamp |

**The suppression list is the asset, not the lead list.** It is what lets a second, third
and fourth campaign run without writing to the same people, and what makes an opt-out
actually stick. Treat it as permanent and never prune it to free up prospects.

## Commands

```bash
node scripts/records.mjs status                               # counts by campaign, inbox, angle, day
node scripts/records.mjs check them@example.com               # one address, with history
node scripts/records.mjs filter leads.json --out fresh.json   # drop everyone already worked
node scripts/records.mjs suppress a@x.com --note "asked to stop"
node scripts/records.mjs import old-list.txt                  # a previous tool's history
node scripts/records.mjs sync-from-mail --days 3650           # rebuild from your Sent folders
```

`filter` is the one to run on every lead file before research begins. Researching somebody
you already wrote to is the most wasteful thing this system can do, and it happens
silently.

`sync-from-mail` matters on a fresh install over a mailbox that already did outreach by
hand: it walks Sent and Drafts in every configured account and suppresses every address
found. Run it once at setup, and again after any run that crashed before journalling.

## Why the journal is append-only, and written before the next message

A journal entry is written immediately after each successful append and before the next
one begins. Resuming after a transient server error then cannot draft the same prospect
twice.

The reason it is a separate append-only file rather than a field on the lead record: the
application that owned the lead list rewrote it wholesale on every save, so anything
stored there was periodically clobbered. The suppression list and the journal live in their
own files for exactly that reason. **If this skill is ever integrated with another tool's
database, keep these two files outside it.**

## Three traps

**A stale snapshot is not the suppression list.** Loading it once at the start of a long
run and using that copy at draft time called six already-emailed prospects fresh.
`draft.mjs` re-reads from disk at draft time.

**Check the right domain.** A pre-flight audit that compared the *address* domain against
the suppression list flagged 196 clean leads, because every free-mail address matches a
provider somebody was emailed at once. Compare the whole address, or the prospect's own
site domain, never the mail provider.

**Dedupe on more than the address.** One prospect often appears twice in a pool under two
listings. Dedupe by address, and also by the prospect's own identifier or domain, or two
near-identical emails go to the same business at two mailboxes.

## What to tell the user after a run

- how many were drafted, in which inbox
- the hook for each one, in a line
- anything you could not verify
- how many were dropped, and the top reasons
- how many were already contacted

That last number is the one that tells them whether the source is exhausted. On a source
worked more than once, it is usually the largest single cut of all — which is a fact about
the source, not about the gate.
