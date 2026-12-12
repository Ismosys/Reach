#!/usr/bin/env node
// Write finished messages into your own Drafts folders over IMAP. Nothing is ever sent.
//
//   node draft.mjs messages.json --dry-run      the plan, one rendered sample, repetition
//   node draft.mjs messages.json                write the drafts
//   node draft.mjs messages.json --accounts "a@x.com,b@x.com" --campaign spring
//
// THERE IS NO SEND PATH. This file speaks IMAP APPEND into a \Draft mailbox and nothing
// else. You open your mail app, read each draft, and press Send yourself. That is not a
// limitation that was left in: it is the design, because a human reading each message
// before it goes is the last and best guard in the system.
//
// Seven behaviours here are each a mistake already made once:
//
//   1. The suppression list is re-read from disk at draft time, never from a snapshot
//      taken earlier in the run. A stale snapshot called six already-emailed leads fresh.
//   2. The guard runs on every message and a failure DROPS the lead. A guard that only
//      reports gets its defects fixed after the mail has gone out, which is not fixing.
//   3. Every successful APPEND is journalled before the next begins, so resuming after
//      a transient error cannot draft the same prospect twice.
//   4. Repetition is measured before anything is written: a few hundred messages across
//      one skeleton is a fingerprint, and has to be redrafted rather than sent.
//   5. Each inbox checks its own Sent and Drafts for the address, so a prospect pitched
//      before, by this tool or by hand, is never pitched again from there.
//   6. Caps are per inbox per day and survive across runs via the daylog.
//   7. One shared queue: every inbox pulls the next message until its cap is used, so a
//      dead login does not strand its share of the batch.

import { readFileSync, realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { Imap } from './imap.mjs'
import { check } from './guard.mjs'
import { fingerprint } from './variants.mjs'
import {
  loadConfig, validateConfig, accountsFor, activeCampaign,
  loadSuppression, journal, readJournal, loadDaylog, saveDaylog
} from './config.mjs'

const argv = process.argv.slice(2)
const arg = (n, d) => { const i = argv.indexOf(`--${n}`); return i >= 0 && argv[i + 1] !== undefined && !argv[i + 1].startsWith('--') ? argv[i + 1] : d }
const flag = (n) => argv.includes(`--${n}`)
const log = (m) => process.stderr.write(`[${new Date().toTimeString().slice(0, 8)}] ${m}\n`)
const die = (m) => { console.error(m); process.exit(1) }

/* ------------------------------------------------------------------ MIME ---- */
// RFC 2047 for a non-ASCII subject; base64 for the body so any character survives
// whatever the server does with encodings.
const needsEnc = (s) => /[^\x20-\x7e]/.test(String(s))
const encHeader = (s) => (needsEnc(s) ? `=?UTF-8?B?${Buffer.from(String(s), 'utf8').toString('base64')}?=` : String(s))
const encAddr = (name, email) => (name ? `${needsEnc(name) ? encHeader(name) : `"${name.replace(/"/g, '')}"`} <${email}>` : email)

export function mime({ fromName, fromEmail, to, subject, text, inReplyTo, references }) {
  const body = Buffer.from(String(text).replace(/\r?\n/g, '\r\n'), 'utf8')
    .toString('base64').replace(/(.{76})/g, '$1\r\n')
  const id = `<${Date.now().toString(36)}.${Math.random().toString(36).slice(2)}@${fromEmail.split('@')[1] || 'localhost'}>`
  return [
    `From: ${encAddr(fromName, fromEmail)}`,
    `To: ${to}`,
    `Subject: ${encHeader(subject)}`,
    `Date: ${new Date().toUTCString()}`,
    `Message-ID: ${id}`,
    ...(inReplyTo ? [`In-Reply-To: ${inReplyTo}`] : []),
    ...(references ? [`References: ${references}`] : []),
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=utf-8',
    'Content-Transfer-Encoding: base64',
    '',
    body
  ].join('\r\n')
}

/* ------------------------------------------------------------------ main ---- */
async function main() {
  const file = argv.find((a) => !a.startsWith('--') && /\.json$/i.test(a))
  if (!file) die('Usage: node draft.mjs messages.json [--dry-run] [--accounts "a@x.com,..."] [--campaign name] [--limit n]')

  const campaign = arg('campaign', activeCampaign())
  const cfg = loadConfig(campaign)
  const v = validateConfig(cfg)
  if (!v.ok) die(`Configuration is incomplete, so nothing can be drafted:\n  - ${v.errors.join('\n  - ')}\n\nFix those, then re-run. Onboarding: see the skill's references/onboarding.md.`)
  for (const w of v.warnings) log(`warning: ${w}`)

  const raw = JSON.parse(readFileSync(file, 'utf8'))
  const incoming = (Array.isArray(raw) ? raw : raw.messages || raw.items || [])
    .filter((m) => m && m.to && m.subject && m.body)
  if (!incoming.length) die(`No messages with a to, subject and body in ${file}.`)

  const accounts = accountsFor(campaign, (arg('accounts', '') || '').split(',').filter(Boolean))
  if (!accounts.length) die(`No enabled accounts${campaign ? ` for campaign "${campaign}"` : ''}. Run:\n  node accounts.mjs list`)

  /* ---- 1. the guard, then suppression, then dedupe. In that order. */
  const suppression = loadSuppression()            // re-read now, not earlier
  const journalled = new Set(readJournal().map((e) => String(e.to || '').toLowerCase()))
  const dropped = []
  const seen = new Set()
  const queue = []
  for (const m of incoming) {
    const to = String(m.to).toLowerCase()
    const lead = m.lead || m
    const r = check(m, lead, cfg)
    if (!r.ok) { dropped.push({ to, reasons: r.reasons }); continue }
    if (journalled.has(to)) { dropped.push({ to, reasons: ['already drafted by an earlier run (journal)'] }); continue }
    if (suppression.has(to)) { dropped.push({ to, reasons: ['on the suppression list'] }); continue }
    if (seen.has(to)) { dropped.push({ to, reasons: ['the same address appears twice in this batch'] }); continue }
    seen.add(to)
    queue.push(m)
  }

  const rep = fingerprint(queue)
  const limit = Number(arg('limit', '0'))
  const batch = limit > 0 ? queue.slice(0, limit) : queue

  log(`${incoming.length} in, ${batch.length} sendable, ${dropped.length} dropped`)
  for (const d of dropped.slice(0, 25)) log(`  DROP ${d.to}: ${d.reasons[0]}`)
  log(`repetition: ${rep.verdict}`)

  if (!rep.healthy && !flag('force')) {
    console.log(JSON.stringify({ refused: true, reason: rep.verdict, repetition: rep, dropped }, null, 2))
    die('Refusing to draft a batch this repetitive. Add variants, split it across more angles, or pass --force if you have a reason.')
  }
  if (!batch.length) {
    console.log(JSON.stringify({ drafted: 0, dropped, repetition: rep }, null, 2))
    die('Nothing left to draft after the guard, the journal and the suppression list.')
  }

  /* ---- 2. room today */
  const daylog = loadDaylog()
  const used = (e) => daylog.counts[e.toLowerCase()] || 0
  const room = new Map(accounts.map((a) => [a.id, Math.max(0, a.dailyCap - used(a.email))]))
  const totalRoom = [...room.values()].reduce((x, y) => x + y, 0)
  log(`inboxes: ${accounts.map((a) => `${a.email} ${room.get(a.id)}/${a.dailyCap}`).join(', ')} = ${totalRoom} today`)
  if (!totalRoom) die('Every inbox has reached its daily cap. Try tomorrow, add an account, or raise a cap with:\n  node accounts.mjs set --email a@x.com --daily-cap 30')

  /* ---- 3. dry run */
  if (flag('dry-run')) {
    const cap = new Map(room)
    const plan = new Map(accounts.map((a) => [a.email, 0]))
    const line = [...batch]
    let i = 0
    while (line.length) {
      let placed = false
      for (let t = 0; t < accounts.length; t++) {
        const a = accounts[(i + t) % accounts.length]
        if ((cap.get(a.id) ?? 0) > 0) {
          line.shift()                       // consume the queue, or this reports caps
          plan.set(a.email, plan.get(a.email) + 1)
          cap.set(a.id, cap.get(a.id) - 1)
          i = (i + t + 1) % accounts.length
          placed = true
          break
        }
      }
      if (!placed) break
    }
    const a0 = accounts[0]
    const m0 = batch[0]
    return console.log(JSON.stringify({
      dryRun: true,
      campaign,
      sendable: batch.length,
      dropped,
      repetition: rep,
      plan: Object.fromEntries(plan),
      overflow: line.length,
      wordCounts: summaryStats(batch.map((m) => m.body.split(/\s+/).length)),
      sample: {
        from: `${a0.name} <${a0.email}>`,
        to: m0.to,
        subject: m0.subject,
        body: m0.body
      },
      note: 'Nothing was written. Read the sample, then re-run without --dry-run.'
    }, null, 2))
  }

  /* ---- 4. draft. One shared queue; each inbox pulls until its cap is used. */
  const line = [...batch]
  const result = { drafted: [], skipped: [], failed: [] }

  await Promise.all(accounts.map(async (a) => {
    if ((room.get(a.id) ?? 0) <= 0) return
    let c = null
    let draftsPath = ''
    let sentPath = null
    const open = async () => {
      c = new Imap({ host: a.host, port: a.port, secure: a.secure })
      await c.connect()
      await c.login(a.email, a.appPassword)
      draftsPath = await c.drafts()
    }
    try { await open() } catch (e) { log(`${a.email}: ${e.message} — the other inboxes keep taking from the queue`); return }

    while ((room.get(a.id) ?? 0) > 0 && line.length) {
      const m = line.shift()
      const to = String(m.to).toLowerCase()
      try {
        if (sentPath === null) sentPath = await c.special('Sent')
        if (await c.hasMailTo(sentPath, to) || await c.hasMailTo(draftsPath, to)) {
          result.skipped.push({ to, inbox: a.email, reason: `already in ${a.email}'s Sent or Drafts` })
          continue
        }
        const persona = m.persona || a.name
        const body = String(m.body).replace(/\[Your Name\]|\{\{\s*sender_name\s*\}\}|\{sender_name\}/gi, persona)
        await c.append(draftsPath, mime({
          fromName: a.name, fromEmail: a.email, to: m.to,
          subject: String(m.subject).trim(), text: body,
          inReplyTo: m.inReplyTo, references: m.references
        }))
        // journal BEFORE the next append, so a crash cannot lose the record of this one
        journal({ to, inbox: a.email, persona, campaign: campaign || null, subject: m.subject, angle: m.angle || null, claims: m.claims || [] })
        daylog.counts[a.email.toLowerCase()] = used(a.email) + 1
        saveDaylog(daylog)
        room.set(a.id, room.get(a.id) - 1)
        result.drafted.push({ to, inbox: a.email })
      } catch (e) {
        // Put it back: a transient server error should not cost the lead.
        result.failed.push({ to, inbox: a.email, error: e.message })
        try { await c.logout() } catch { /* ignore */ }
        try { await open() } catch { log(`${a.email}: lost the connection and could not get it back`); break }
      }
    }
    try { await c.logout() } catch { /* ignore */ }
  }))

  const perInbox = result.drafted.reduce((acc, d) => ({ ...acc, [d.inbox]: (acc[d.inbox] || 0) + 1 }), {})
  log(`drafted ${result.drafted.length}, skipped ${result.skipped.length}, failed ${result.failed.length}, left ${line.length}`)
  console.log(JSON.stringify({
    campaign,
    drafted: result.drafted.length,
    perInbox,
    skipped: result.skipped,
    failed: result.failed,
    left: line.map((m) => m.to),
    dropped,
    repetition: rep,
    note: 'NOTHING WAS SENT. Open your mail app, read each draft, and send the ones you are happy with.'
  }, null, 2))
}

const summaryStats = (xs) => {
  if (!xs.length) return null
  const s = [...xs].sort((a, b) => a - b)
  return { min: s[0], median: s[Math.floor(s.length / 2)], max: s[s.length - 1] }
}

const isMain = (url) => { try { return realpathSync(fileURLToPath(url)) === realpathSync(process.argv[1] || '') } catch { return false } }
if (isMain(import.meta.url)) main().catch((e) => die(e.message))
