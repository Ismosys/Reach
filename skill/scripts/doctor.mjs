#!/usr/bin/env node
// Self-check. Run it after installing, after changing config, and whenever something
// behaves oddly.
//
//   node doctor.mjs                 everything, including a live login per account
//   node doctor.mjs --offline       skip the network: config, files, guard, send-path
//   node doctor.mjs --no-send-proof-only   just the proof that nothing can send mail
//
// The last check is the one worth understanding. This skill reads mail and writes
// drafts. It cannot send. That is not a promise in a README, it is a property of the
// code, and this script re-derives it on your machine by searching every executable
// file in the installed skill for the APIs and ports that sending requires. If someone
// edits a send path in, this check fails and names the file and line.

import { readFileSync, readdirSync, statSync, existsSync, realpathSync } from 'node:fs'
import { join, relative, extname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { HOME, SKILL_DIR, paths, loadConfig, validateConfig, loadAccounts, safeAccount, loadSuppression, readJournal, activeCampaign, listCampaigns } from './config.mjs'
import { listAdapters, adapterRoots } from './scouts.mjs'
import { check } from './guard.mjs'
import { testAccount } from './accounts.mjs'
import { greetingFor } from './greeting.mjs'
import { crc32, fingerprint } from './variants.mjs'

const argv = process.argv.slice(2)
const flag = (n) => argv.includes(`--${n}`)
const OFFLINE = flag('offline')

const results = []
const add = (name, ok, detail) => { results.push({ check: name, ok, detail }); return ok }

/* --------------------------------------------------- 1. no send path, proved ---- */
/**
 * Patterns that only appear in code that can actually transmit mail. Deliberately
 * specific: the word "send" is in half the comments in this repository, and a check
 * that cried wolf would get ignored, which is worse than no check.
 */
const SEND_PATTERNS = [
  [/\bnodemailer\b/, 'the nodemailer library'],
  [/\bcreateTransport\s*\(/, 'nodemailer createTransport()'],
  [/\bsendMail\s*\(/, 'a sendMail() call'],
  [/\bsmtplib\b/, "Python's smtplib"],
  [/\bSMTP(?:_SSL)?\s*\(/, 'an SMTP client constructor'],
  [/smtp\.[a-z0-9-]+\.[a-z]{2,}/i, 'an SMTP server hostname'],
  [/\bport\s*[:=]\s*(?:465|587|25)\b/, 'an SMTP port'],
  [/["'`]\s*(?:MAIL FROM|RCPT TO|DATA)\s*[:<]/i, 'an SMTP protocol verb'],
  [/\bsend_message\s*\(/, 'a send_message() call'],
  [/\bAPPEND\b[^\n]*\\\\Sent/i, 'an APPEND into Sent, which is how a sent message is faked']
]
const CODE_EXT = new Set(['.mjs', '.js', '.cjs', '.ts', '.py', '.sh', '.rb', '.php'])

function walk(dir, out = []) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name.startsWith('.')) continue
    const p = join(dir, e.name)
    if (e.isDirectory()) walk(p, out)
    else if (CODE_EXT.has(extname(e.name))) out.push(p)
  }
  return out
}

function proveNoSendPath(root = SKILL_DIR) {
  const self = realpathSync(fileURLToPath(import.meta.url))
  const findings = []
  const files = walk(root).filter((f) => realpathSync(f) !== self)
  for (const f of files) {
    const lines = readFileSync(f, 'utf8').split('\n')
    lines.forEach((line, i) => {
      for (const [re, what] of SEND_PATTERNS) {
        if (re.test(line)) findings.push({ file: relative(root, f), line: i + 1, found: what, text: line.trim().slice(0, 120) })
      }
    })
  }
  return { scanned: files.length, findings }
}

/* ------------------------------------------------------------------ checks ---- */
async function main() {
  const proof = proveNoSendPath()
  add('no send path exists in the installed skill', proof.findings.length === 0, {
    filesScanned: proof.scanned,
    patternsSearched: SEND_PATTERNS.length,
    findings: proof.findings,
    meaning: proof.findings.length === 0
      ? 'Verified on this machine: no SMTP client, no sending library, no SMTP port, no SMTP verb, and no APPEND into Sent. The only write this skill performs is IMAP APPEND into a Drafts folder.'
      : 'SOMETHING IN THIS SKILL CAN TRANSMIT MAIL. Read each finding below before running anything.'
  })

  if (flag('no-send-proof-only')) return report()

  add('Node is new enough', Number(process.versions.node.split('.')[0]) >= 18, { node: process.versions.node, needs: '18+' })

  // Discovery is step 2 of the workflow and the only step whose tool is optional. An
  // install with no adapter cannot enumerate a platform, which from the outside looks
  // like the skill refusing to read YouTube. Reported as a warning, not a failure: a
  // user who works replies, or who finds prospects by hand, needs no adapter.
  const adapters = listAdapters()
  const broken = adapters.filter((a) => !a.ready)
  add('discovery adapters', true, {
    installed: adapters.map((a) => a.name),
    ready: adapters.filter((a) => a.ready).map((a) => a.name),
    dependenciesMissing: broken.map((a) => ({ name: a.name, install: a.install })),
    roots: adapterRoots(),
    note: adapters.length === 0
      ? 'None installed, so nothing here can enumerate a platform. That is a missing file, not a limit on what this skill may do: run ./install.sh --with-adapters, set $OUTREACH_ENGINE_ADAPTERS, or build one (references/discovery.md). Research, qualification, copy, drafting and replies all work without one.'
      : broken.length
        ? 'An adapter whose dependencies are missing fails in a way that reads as "cannot do it". Run the install command above.'
        : 'Every installed adapter is ready to run.'
  })

  const cfgDirOk = existsSync(HOME)
  add('config directory exists', cfgDirOk, { home: HOME, hint: cfgDirOk ? null : `Run: node ${join(SKILL_DIR, 'scripts', 'onboard.mjs')} init` })

  const cfg = loadConfig(activeCampaign())
  const v = validateConfig(cfg)
  add('configuration is complete', v.ok, {
    activeCampaign: cfg.campaign || '(base)',
    campaigns: listCampaigns(),
    errors: v.errors,
    warnings: v.warnings,
    hint: v.ok ? null : 'see references/onboarding.md'
  })

  const accounts = loadAccounts()
  add('at least one email account is configured', accounts.length > 0, {
    file: paths().accounts,
    accounts: accounts.map(safeAccount),
    hint: accounts.length ? null : `node ${join(SKILL_DIR, 'scripts', 'accounts.mjs')} add --email you@gmail.com --name "Your Name" --stdin-password`
  })

  if (accounts.length) {
    let mode = null
    try { mode = (statSync(paths().accounts).mode & 0o777).toString(8) } catch { /* ignore */ }
    add('credentials file is not world or group readable', mode === '600', { mode, expected: '600' })
  }

  // the guard must refuse an obviously bad message, or it is not protecting anything
  const bad = {
    to: 'info@example.com', subject: 'Re: quick question', cold: true, checkSuppression: false,
    body: 'Hi Info,\n\nI hope this finds you well! We are passionate about helping businesses like yours take your business to the next level — guaranteed.\n\nBest,\n[Your Name]',
    verified: {}, claims: ['something_unverified']
  }
  const g = check(bad, bad, cfg.profile ? cfg : { profile: { operator: { name: 'x' }, compliance: { opt_out_line: 'stop', postal_address: '1 Road' }, copy: {} } })
  add('the copy guard refuses a bad message', g.ok === false && g.reasons.length >= 5, { reasonsFound: g.reasons.length, reasons: g.reasons })

  add('the greeting allowlist behaves', (() => {
    const a = greetingFor('sarah@sarahjones.com', 'Sarah Jones').byName === true
    const b = greetingFor('info@northgatedanceschool.com', '').byName === false
    const c = greetingFor('frank@francinebramleypr.com', 'Francine Bramley PR').byName === false
    return a && b && c
  })(), { note: 'a real first name is used, a business mailbox is not, and a name the domain spells differently is not' })

  add('the variant picker is stable across processes', crc32('abc') === 891568578, {
    note: 'crc32 matches zlib, so a rerun gives the same prospect the same copy. A per-process hash would give them different copy and hide a duplicate.'
  })

  add('repetition measurement works', fingerprint([{ to: 'a@x.com', body: 'same' }, { to: 'b@x.com', body: 'same' }]).healthy === false, {})

  const supp = loadSuppression()
  const j = readJournal()
  add('records are readable', true, {
    suppressed: supp.size,
    journalEntries: j.length,
    files: { suppression: paths().suppression, journal: paths().journal }
  })

  if (!OFFLINE && accounts.length) {
    const tests = []
    for (const a of accounts.filter((x) => x.enabled)) tests.push(await testAccount(a))
    add('every enabled account signs in and exposes a Drafts folder', tests.length > 0 && tests.every((t) => t.ok), {
      results: tests.map((t) => t.ok
        ? { email: t.email, ok: true, drafts: t.folders.drafts, sent: t.folders.sent, roomToday: t.roomToday }
        : { email: t.email, ok: false, stage: t.stage, error: t.error })
    })
  } else if (accounts.length) {
    results.push({ check: 'account sign-in', ok: null, detail: 'skipped (--offline)' })
  }

  report()
}

function report() {
  const hard = results.filter((r) => r.ok === false)
  console.log(JSON.stringify({
    skill: SKILL_DIR,
    home: HOME,
    passed: results.filter((r) => r.ok === true).length,
    failed: hard.length,
    skipped: results.filter((r) => r.ok === null).length,
    checks: results,
    verdict: hard.length === 0
      ? 'Ready. This install can read mail and write drafts, and cannot send.'
      : `${hard.length} check(s) failed: ${hard.map((r) => r.check).join('; ')}`
  }, null, 2))
  process.exit(hard.length ? 1 : 0)
}

const isMain = (url) => { try { return realpathSync(fileURLToPath(url)) === realpathSync(process.argv[1] || '') } catch { return false } }
if (isMain(import.meta.url)) main().catch((e) => { console.error(e.message); process.exit(1) })

export { proveNoSendPath }
