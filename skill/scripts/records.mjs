#!/usr/bin/env node
// The record of who has been contacted, and the one question it answers: have we
// written to this person before?
//
//   node records.mjs status                        counts, by campaign and inbox
//   node records.mjs check prospect@example.com    one address
//   node records.mjs filter leads.json --out fresh.json   drop everyone already worked
//   node records.mjs suppress a@x.com b@y.com --note "asked to stop"
//   node records.mjs import old-list.txt --note "imported from a previous tool"
//   node records.mjs sync-from-mail [--days 3650]  rebuild from your Sent folders
//
// Two files, both plain text so you can read and edit them yourself:
//   records/suppression.txt   every address that must never be cold-pitched again
//   records/journal.jsonl     every draft ever written, append-only
//
// The suppression list is the asset, not the lead list. It is what lets a second, third
// and fourth campaign run without writing to the same people, and what makes an opt-out
// request actually stick. Treat it as permanent: never prune it to free up leads.

import { readFileSync, writeFileSync, existsSync, realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { Imap, parseHeaders, addr } from './imap.mjs'
import { loadSuppression, addSuppression, readJournal, paths, accountsFor, activeCampaign } from './config.mjs'

const argv = process.argv.slice(2)
const cmd = (argv[0] || 'status').toLowerCase()
const arg = (n, d) => { const i = argv.indexOf(`--${n}`); return i >= 0 && argv[i + 1] !== undefined && !argv[i + 1].startsWith('--') ? argv[i + 1] : d }
const out = (o) => console.log(JSON.stringify(o, null, 2))
const die = (m) => { console.error(m); process.exit(1) }
const tally = (xs) => xs.reduce((a, x) => ({ ...a, [x || '(none)']: (a[x || '(none)'] || 0) + 1 }), {})

async function main() {
  const supp = loadSuppression()
  const j = readJournal()

  if (cmd === 'status') {
    const byDay = tally(j.map((e) => String(e.at || '').slice(0, 10)))
    return out({
      files: { suppression: paths().suppression, journal: paths().journal },
      suppressed: supp.size,
      drafts: j.length,
      byCampaign: tally(j.map((e) => e.campaign)),
      byInbox: tally(j.map((e) => e.inbox)),
      byAngle: tally(j.map((e) => e.angle)),
      lastSevenDays: Object.fromEntries(Object.entries(byDay).sort().slice(-7)),
      note: 'Suppression is permanent by design. A lead removed from it is a person written to twice.'
    })
  }

  if (cmd === 'check') {
    const a = (argv[1] || arg('to') || '').toLowerCase()
    if (!a.includes('@')) die('Usage: node records.mjs check prospect@example.com')
    const hits = j.filter((e) => String(e.to || '').toLowerCase() === a)
    return out({
      address: a,
      suppressed: supp.has(a),
      drafts: hits.length,
      history: hits,
      verdict: supp.has(a) || hits.length
        ? 'Contacted before. Do not cold-pitch: read the thread (node read-mail.mjs thread --to ' + a + ') and follow up instead.'
        : 'No record. Safe to pitch, subject to the gate.'
    })
  }

  if (cmd === 'filter') {
    const file = argv.find((x) => !x.startsWith('--') && /\.json$/i.test(x))
    if (!file) die('Usage: node records.mjs filter leads.json --out fresh.json')
    const raw = JSON.parse(readFileSync(file, 'utf8'))
    const leads = Array.isArray(raw) ? raw : raw.leads || raw.items || []
    const already = new Set([...supp, ...j.map((e) => String(e.to || '').toLowerCase())])
    const seen = new Set()
    const fresh = []
    const why = { contacted: 0, duplicate: 0, noEmail: 0 }
    for (const l of leads) {
      const e = String(l.email || l.to || '').trim().toLowerCase()
      if (!e.includes('@')) { why.noEmail++; continue }
      if (already.has(e)) { why.contacted++; continue }
      if (seen.has(e)) { why.duplicate++; continue }
      seen.add(e)
      fresh.push(l)
    }
    const dest = arg('out')
    if (dest) writeFileSync(dest, JSON.stringify(fresh, null, 2))
    return out({ in: leads.length, fresh: fresh.length, excluded: why, wrote: dest || null })
  }

  if (cmd === 'suppress') {
    const addrs = argv.slice(1).filter((x) => x.includes('@'))
    if (!addrs.length) die('Usage: node records.mjs suppress a@x.com [b@y.com ...] --note "why"')
    const n = addSuppression(addrs, arg('note', 'added by hand'))
    return out({ added: n, alreadyThere: addrs.length - n, total: loadSuppression().size })
  }

  if (cmd === 'import') {
    const file = argv[1]
    if (!file || !existsSync(file)) die('Usage: node records.mjs import old-list.txt')
    const text = readFileSync(file, 'utf8')
    const found = [...new Set((text.match(/[\w.+-]+@[\w-]+\.[\w.-]+/g) || []).map((s) => s.toLowerCase()))]
    const n = addSuppression(found, arg('note', `imported from ${file}`))
    return out({ foundInFile: found.length, added: n, total: loadSuppression().size })
  }

  if (cmd === 'sync-from-mail') {
    // Rebuild history from what the mail server actually holds. Useful on a fresh
    // install over an inbox that already did outreach by hand, and after any run that
    // crashed before journalling.
    const days = Number(arg('days', '3650'))
    const d = new Date(Date.now() - days * 86400000)
    const M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
    const sinceStr = `${d.getDate()}-${M[d.getMonth()]}-${d.getFullYear()}`
    const accounts = accountsFor(activeCampaign())
    if (!accounts.length) die('No enabled accounts.')
    const found = new Set()
    const per = []
    for (const a of accounts) {
      const c = new Imap({ host: a.host, port: a.port, secure: a.secure })
      try {
        await c.connect()
        await c.login(a.email, a.appPassword)
        let n = 0
        for (const box of [await c.special('Sent'), await c.drafts().catch(() => '')].filter(Boolean)) {
          const seqs = await c.searchRaw(box, `SINCE ${sinceStr}`)
          const hs = await c.fetchHeaders(box, seqs, ['TO'])
          for (const h of hs) {
            for (const part of String(h.headers.to || '').split(',')) {
              const e = addr(part).email
              if (e.includes('@')) { found.add(e); n++ }
            }
          }
        }
        per.push({ account: a.email, addresses: n })
        process.stderr.write(`${a.email}: ${n} addresses in Sent and Drafts\n`)
      } catch (e) {
        per.push({ account: a.email, error: e.message })
      } finally { await c.logout() }
    }
    const n = addSuppression([...found], 'seen in Sent or Drafts')
    return out({ perAccount: per, distinct: found.size, newlySuppressed: n, total: loadSuppression().size })
  }

  die(`Unknown command "${cmd}". One of: status, check, filter, suppress, import, sync-from-mail.`)
}

const isMain = (url) => { try { return realpathSync(fileURLToPath(url)) === realpathSync(process.argv[1] || '') } catch { return false } }
if (isMain(import.meta.url)) main().catch((e) => die(e.message))
