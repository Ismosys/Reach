#!/usr/bin/env node
// Manage the email accounts this skill reads from and drafts into.
//
//   node accounts.mjs list                                 what is configured (redacted)
//   node accounts.mjs add --email you@gmail.com --name "Your Name" \
//        --app-password "abcd efgh ijkl mnop" [--label work] [--daily-cap 25] \
//        [--host imap.gmail.com] [--port 993] [--campaigns a,b] [--rules "..."]
//   node accounts.mjs add --email you@gmail.com --name "You" --stdin-password
//   node accounts.mjs test [--email a@x.com]               log in, find the folders, log out
//   node accounts.mjs enable|disable|remove --email a@x.com
//   node accounts.mjs set --email a@x.com --daily-cap 15 --rules "formal register only"
//
// An app password is never printed back, never logged, and never written anywhere but
// accounts.json at 0600. Use --stdin-password to keep it out of your shell history.
//
// This file can sign in, list folders, search and append. It cannot send: there is no
// SMTP client anywhere in this skill. `doctor.mjs` proves that.

import { createInterface } from 'node:readline'
import { realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { Imap, ImapError } from './imap.mjs'
import { loadAccounts, saveAccounts, safeAccount, paths, ensureHome, loadDaylog } from './config.mjs'

const argv = process.argv.slice(2)
const cmd = (argv[0] || 'list').toLowerCase()
const arg = (n, d) => {
  const i = argv.indexOf(`--${n}`)
  return i >= 0 && argv[i + 1] !== undefined && !argv[i + 1].startsWith('--') ? argv[i + 1] : d
}
const flag = (n) => argv.includes(`--${n}`)
const out = (o) => console.log(JSON.stringify(o, null, 2))
const die = (m) => { console.error(m); process.exit(1) }

async function readStdin(prompt) {
  process.stderr.write(prompt)
  const rl = createInterface({ input: process.stdin })
  for await (const line of rl) { rl.close(); return line.trim() }
  return ''
}

/**
 * Turn a failed LOGIN into advice that is true for the provider that refused it.
 *
 * The distinction that matters is a wrong password versus a provider that will not
 * accept a password at all. Measured 2026-12-09: outlook.office365.com advertises
 * LOGINDISABLED and answers LOGIN with "Basic authentication is disabled", because
 * Microsoft retired Basic authentication for Outlook.com and Microsoft 365 IMAP in
 * favour of OAuth2. That string contains "authentication", so a generic keyword test
 * reads it as a bad password and sends the installer to create a Google app password,
 * which cannot ever work on that host. Gmail, Fastmail, iCloud, Zoho and Yahoo all
 * advertise AUTH=PLAIN and were measured accepting a password login on the same day.
 */
export function explainLoginFailure(host, e) {
  const msg = String(e?.message ?? e)
  if (/basic authentication is disabled|logindisabled|oauth|modern auth/i.test(msg)) {
    return `${host} refuses password sign-in and requires OAuth2 ("${msg.slice(0, 80)}"). ` +
      'This skill authenticates with an app password only, so no credential will work on this host. ' +
      'Microsoft retired Basic authentication for Outlook.com and Microsoft 365 IMAP. ' +
      'Providers measured accepting an app password: Gmail, Google Workspace, Fastmail, iCloud, Zoho, Yahoo.'
  }
  if (e instanceof ImapError && /auth|credential|password|invalid|login|failed/i.test(msg)) {
    return 'the server rejected the app password. For Gmail: create one at myaccount.google.com/apppasswords ' +
      '(it needs 2-Step Verification on that account, and is unavailable if 2SV uses only security keys or ' +
      'Advanced Protection). Use the 16 characters, not your normal password.'
  }
  return `sign-in failed (${msg}).`
}

/** Connect, find Drafts / Sent / Inbox, report, disconnect. The "Test" button. */
export async function testAccount(a) {
  const c = new Imap({ host: a.host, port: a.port, secure: a.secure })
  try {
    await c.connect()
  } catch (e) {
    return { email: a.email, ok: false, stage: 'connect', error: `could not reach ${a.host}:${a.port} (${e.message}). Check the host, the port, and whether a firewall or VPN is blocking 993.` }
  }
  try {
    await c.login(a.email, a.appPassword)
  } catch (e) {
    await c.logout()
    return { email: a.email, ok: false, stage: 'login', error: explainLoginFailure(a.host, e) }
  }
  try {
    const drafts = await c.drafts()
    const sent = await c.special('Sent')
    const boxes = (await c.boxes()).map((b) => b.name)
    const inbox = boxes.find((b) => /^inbox$/i.test(b)) || 'INBOX'
    const used = loadDaylog().counts[a.email.toLowerCase()] || 0
    return {
      email: a.email, ok: true, label: a.label, name: a.name,
      folders: { drafts, sent, inbox }, mailboxes: boxes.length,
      dailyCap: a.dailyCap, usedToday: used, roomToday: Math.max(0, a.dailyCap - used),
      canSend: false
    }
  } catch (e) {
    return { email: a.email, ok: false, stage: 'folders', error: e.message }
  } finally {
    await c.logout()
  }
}

async function main() {
  const list = loadAccounts()

  if (cmd === 'list') {
    return out({
      file: paths().accounts,
      accounts: list.length,
      enabled: list.filter((a) => a.enabled).length,
      totalDailyCap: list.filter((a) => a.enabled).reduce((n, a) => n + a.dailyCap, 0),
      detail: list.map(safeAccount),
      note: 'App passwords are stored at 0600 and never printed. Nothing in this skill can send mail.'
    })
  }

  if (cmd === 'add') {
    const email = (arg('email') || '').trim()
    if (!email.includes('@')) die('Need --email you@example.com')
    if (list.some((a) => a.email.toLowerCase() === email.toLowerCase())) {
      die(`${email} is already configured. Use "set" to change it, or "remove" first.`)
    }
    let pass = arg('app-password', '')
    if (flag('stdin-password') || !pass) {
      pass = await readStdin(`App password for ${email} (not your normal password; input is not echoed to the transcript): `)
    }
    if (!pass) die('No app password given. Create one at myaccount.google.com/apppasswords for Gmail.')
    const a = {
      id: email.toLowerCase(),
      label: arg('label', ''),
      name: arg('name', ''),
      email,
      appPassword: pass.replace(/\s+/g, ''),
      host: arg('host', 'imap.gmail.com'),
      port: Number(arg('port', '993')),
      secure: !flag('insecure'),
      dailyCap: Number(arg('daily-cap', '25')),
      enabled: true,
      signature: arg('signature', ''),
      rules: arg('rules', ''),
      campaigns: arg('campaigns') ? arg('campaigns').split(',').map((s) => s.trim()).filter(Boolean) : null
    }
    if (!a.name) die('Need --name "The name that signs mail from this inbox". A pitch signed by nobody is not sendable.')
    ensureHome()
    saveAccounts([...list, a])
    const r = flag('no-test') ? { skipped: true } : await testAccount(a)
    return out({ added: safeAccount(a), file: paths().accounts, test: r })
  }

  if (cmd === 'test') {
    const want = (arg('email') || '').toLowerCase()
    const pick = want ? list.filter((a) => a.email.toLowerCase() === want) : list
    if (!pick.length) die(want ? `No account ${want}.` : `No accounts configured yet. Add one:\n  node accounts.mjs add --email you@gmail.com --name "Your Name" --stdin-password`)
    const results = []
    for (const a of pick) {
      const r = await testAccount(a)
      results.push(r)
      process.stderr.write(r.ok ? `ok   ${r.email} -> drafts: ${r.folders.drafts} (${r.roomToday}/${r.dailyCap} left today)\n` : `FAIL ${r.email} [${r.stage}] ${r.error}\n`)
    }
    out({ tested: results.length, working: results.filter((r) => r.ok).length, results, sending: 'not supported by design' })
    process.exit(results.every((r) => r.ok) ? 0 : 1)
  }

  if (['remove', 'enable', 'disable', 'set'].includes(cmd)) {
    const want = (arg('email') || arg('label') || '').toLowerCase()
    if (!want) die(`Need --email or --label to say which account.`)
    const i = list.findIndex((a) => a.email.toLowerCase() === want || a.label.toLowerCase() === want)
    if (i < 0) die(`No account matching ${want}. Run "list".`)
    if (cmd === 'remove') {
      const [gone] = list.splice(i, 1)
      saveAccounts(list)
      return out({ removed: gone.email, remaining: list.length, note: 'Its app password is gone from disk. Revoke it at the provider too.' })
    }
    if (cmd === 'enable' || cmd === 'disable') {
      list[i].enabled = cmd === 'enable'
      saveAccounts(list)
      return out({ [cmd + 'd']: list[i].email, detail: safeAccount(list[i]) })
    }
    for (const [k, v] of [['name', arg('name')], ['label', arg('label')], ['signature', arg('signature')], ['rules', arg('rules')], ['host', arg('host')]]) {
      if (v !== undefined) list[i][k] = v
    }
    if (arg('daily-cap') !== undefined) list[i].dailyCap = Number(arg('daily-cap'))
    if (arg('port') !== undefined) list[i].port = Number(arg('port'))
    if (arg('campaigns') !== undefined) list[i].campaigns = arg('campaigns') ? arg('campaigns').split(',').map((s) => s.trim()) : null
    if (flag('stdin-password')) list[i].appPassword = (await readStdin(`New app password for ${list[i].email}: `)).replace(/\s+/g, '')
    saveAccounts(list)
    return out({ updated: safeAccount(list[i]) })
  }

  die(`Unknown command "${cmd}". One of: list, add, test, set, enable, disable, remove.`)
}

// Path comparison, not string comparison: a repo path containing a space is
// percent-encoded in import.meta.url and a naive compare silently runs nothing.
export const isMain = (url) => {
  try { return realpathSync(fileURLToPath(url)) === realpathSync(process.argv[1] || '') } catch { return false }
}

if (isMain(import.meta.url)) main().catch((e) => die(e.message))
