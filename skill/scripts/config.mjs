// Configuration: everything that used to be hardcoded in a personal pipeline.
//
// Nothing in this repository knows who you are. Identity, services, audience, platforms,
// jurisdictions, copy rules, pricing and email accounts all live outside it, under
// $OUTREACH_ENGINE_HOME (default ~/.outreach-engine), which is yours and is never
// committed. A campaign may override any of it, so one install can run several
// businesses without them contaminating each other.
//
//   home/
//     profile.json          who you are, what you sell, how you sign off, compliance
//     targeting.json        who you want, where, which platforms, what disqualifies
//     rules.md              your own rules, in your own words. Authoritative.
//     accounts.json         IMAP accounts. chmod 600. Never committed, never printed.
//     state.json            which campaign is active
//     campaigns/<name>/     the same four files, overriding the ones above
//     records/
//       suppression.txt     every address ever contacted, one per line
//       journal.jsonl       every draft written, append-only
//       daylog.json         per-inbox counts for today, so caps hold across runs

import { existsSync, mkdirSync, readFileSync, writeFileSync, chmodSync, statSync, appendFileSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

export const SKILL_DIR = dirname(dirname(fileURLToPath(import.meta.url)))
export const HOME = process.env.OUTREACH_ENGINE_HOME || join(homedir(), '.outreach-engine')

export const paths = (campaign) => {
  const base = HOME
  const camp = campaign ? join(base, 'campaigns', campaign) : null
  return {
    home: base,
    campaign: camp,
    records: join(base, 'records'),
    suppression: join(base, 'records', 'suppression.txt'),
    journal: join(base, 'records', 'journal.jsonl'),
    daylog: join(base, 'records', 'daylog.json'),
    accounts: process.env.OUTREACH_ENGINE_ACCOUNTS || join(base, 'accounts.json'),
    state: join(base, 'state.json')
  }
}

export function ensureHome() {
  const p = paths()
  mkdirSync(p.records, { recursive: true })
  mkdirSync(join(p.home, 'campaigns'), { recursive: true })
  return p
}

const readJson = (f, fallback = null) => {
  if (!existsSync(f)) return fallback
  try { return JSON.parse(readFileSync(f, 'utf8')) } catch (e) {
    throw new Error(`${f} is not valid JSON (${e.message}). Fix it or delete it and re-run onboarding.`)
  }
}

/** Deep merge, campaign over base. Arrays replace; objects merge. */
function merge(base, over) {
  if (over === undefined || over === null) return base
  if (Array.isArray(over) || typeof over !== 'object') return over
  const out = { ...(base && typeof base === 'object' ? base : {}) }
  for (const [k, v] of Object.entries(over)) out[k] = merge(out[k], v)
  return out
}

export function activeCampaign() {
  const s = readJson(paths().state, {})
  return s?.campaign || null
}

export function setActiveCampaign(name) {
  ensureHome()
  writeFileSync(paths().state, JSON.stringify({ campaign: name || null, changed: new Date().toISOString() }, null, 2))
  return name
}

export function listCampaigns() {
  const dir = join(HOME, 'campaigns')
  if (!existsSync(dir)) return []
  return readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)
}

/**
 * The resolved config for a campaign: base files, then the campaign's own on top.
 * `rules` is concatenated rather than replaced, because a campaign rule is an addition
 * to your standing rules, not a licence to forget them.
 */
export function loadConfig(campaign = activeCampaign()) {
  const p = paths(campaign)
  const profile = merge(readJson(join(p.home, 'profile.json')), campaign ? readJson(join(p.campaign, 'profile.json')) : null)
  const targeting = merge(readJson(join(p.home, 'targeting.json')), campaign ? readJson(join(p.campaign, 'targeting.json')) : null)
  const baseRules = existsSync(join(p.home, 'rules.md')) ? readFileSync(join(p.home, 'rules.md'), 'utf8') : ''
  const campRules = campaign && existsSync(join(p.campaign, 'rules.md')) ? readFileSync(join(p.campaign, 'rules.md'), 'utf8') : ''
  return {
    campaign,
    profile,
    targeting,
    rules: [baseRules, campRules].filter(Boolean).join('\n\n---\n\n'),
    configured: !!(profile && targeting)
  }
}

/**
 * What must be true before a single cold email may be drafted.
 * Fails closed and names the file to fix. The compliance checks are not style
 * preferences: US CAN-SPAM requires a working opt-out and a real postal address on
 * commercial mail, with no bulk threshold, and Canada's CASL requires an address too.
 */
export function validateConfig(cfg) {
  const errs = []
  const warns = []
  const P = cfg.profile || {}
  const T = cfg.targeting || {}

  if (!cfg.profile) errs.push('profile.json is missing. Run onboarding.')
  if (!cfg.targeting) errs.push('targeting.json is missing. Run onboarding.')
  if (!cfg.profile || !cfg.targeting) return { ok: false, errors: errs, warnings: warns }

  if (!P.operator?.name) errs.push('profile.operator.name is empty: pitches need a real person to sign them.')
  if (!P.business?.what_you_do) errs.push('profile.business.what_you_do is empty: without it every pitch is generic.')
  if (!Array.isArray(P.services) || !P.services.length) errs.push('profile.services is empty: there is nothing to offer.')
  if (!P.outreach_goal) warns.push('profile.outreach_goal is empty: the close will be vague.')

  const C = P.compliance || {}
  if (C.commercial_email !== false) {
    if (!C.opt_out_line) errs.push('profile.compliance.opt_out_line is empty. Commercial email needs a working opt-out.')
    if (!C.postal_address) errs.push('profile.compliance.postal_address is empty. CAN-SPAM and CASL require a real postal address where post can be delivered. A city and ZIP with no street or box number does not satisfy it.')
    else if (!/\d/.test(C.postal_address)) warns.push('profile.compliance.postal_address has no number in it. A deliverable address usually has a street or box number.')
  }

  if (!Array.isArray(T.audience?.who) || !T.audience.who.length) errs.push('targeting.audience.who is empty: there is no one to look for.')
  if (!Array.isArray(T.platforms) || !T.platforms.length) warns.push('targeting.platforms is empty: discovery will have to be improvised each run.')
  if (!Array.isArray(T.qualification?.pay_signals) || T.qualification.pay_signals.length < 1) {
    warns.push('targeting.qualification.pay_signals is empty. Without proof that money already moves you will pitch people who cannot buy.')
  }
  const g = T.qualification?.min_pay_signals
  if (g !== undefined && (!Number.isInteger(g) || g < 0)) errs.push('targeting.qualification.min_pay_signals must be a whole number.')

  // An untouched template must not validate, even when a campaign inherits a complete
  // base config: a shipped default in somebody's profile is another business's identity.
  const placeholders = []
  const scan = (o, path = '') => {
    for (const [k, val] of Object.entries(o || {})) {
      const p2 = path ? `${path}.${k}` : k
      if (typeof val === 'string') { if (/^(CHANGEME|TODO|CHANGE ?ME)\b/i.test(val.trim())) placeholders.push(p2) }
      else if (Array.isArray(val)) val.forEach((v, i) => { if (typeof v === 'string' && /^CHANGEME\b/i.test(v.trim())) placeholders.push(`${p2}[${i}]`); else if (v && typeof v === 'object') scan(v, `${p2}[${i}]`) })
      else if (val && typeof val === 'object') scan(val, p2)
    }
  }
  scan({ profile: P, targeting: T })
  if (placeholders.length) {
    errs.push(`${placeholders.length} value(s) are still the shipped template text and must be replaced: ${placeholders.slice(0, 8).join(', ')}${placeholders.length > 8 ? ', ...' : ''}`)
  }

  if (!cfg.rules?.trim()) warns.push('rules.md is empty. Your own rules override every default in this skill, so it is worth writing.')

  return { ok: errs.length === 0, errors: errs, warnings: warns }
}

/* --------------------------------------------------------------- accounts ---- */

/**
 * IMAP accounts. Read from disk every time, never cached in a module global, never
 * printed. An app password is not a password you can rotate casually, so the file is
 * forced to 0600 and the loader complains if it is not.
 */
export function loadAccounts({ require: req = false } = {}) {
  const f = paths().accounts
  if (!existsSync(f)) {
    if (req) throw new Error(`No email accounts configured. Expected ${f}. Run:\n  node ${join(SKILL_DIR, 'scripts', 'accounts.mjs')} add`)
    return []
  }
  try {
    const mode = statSync(f).mode & 0o777
    if (mode & 0o077) {
      chmodSync(f, 0o600)
      process.stderr.write(`[outreach-engine] tightened ${f} to 0600 (it was ${mode.toString(8)}).\n`)
    }
  } catch { /* best effort */ }
  const raw = readJson(f, [])
  const list = Array.isArray(raw) ? raw : raw.accounts || raw.senders || []
  return list
    .filter((a) => a && a.email && a.appPassword)
    .map((a, i) => ({
      id: String(a.id || a.email || i),
      label: String(a.label || '').trim(),
      name: String(a.name || '').trim(),
      email: String(a.email).trim(),
      appPassword: String(a.appPassword).replace(/\s+/g, ''),
      host: a.host || 'imap.gmail.com',
      port: Number(a.port || 993),
      secure: a.secure !== false,
      dailyCap: Number.isFinite(a.dailyCap) ? Number(a.dailyCap) : 25,
      enabled: a.enabled !== false,
      signature: a.signature || '',
      rules: a.rules || '',
      campaigns: Array.isArray(a.campaigns) ? a.campaigns : null
    }))
}

export function saveAccounts(list) {
  ensureHome()
  const f = paths().accounts
  writeFileSync(f, JSON.stringify(list, null, 2), { mode: 0o600 })
  try { chmodSync(f, 0o600) } catch { /* best effort */ }
  return f
}

/** Accounts usable for this campaign, in rotation order. */
export function accountsFor(campaign, only = []) {
  const want = new Set(only.map((s) => String(s).trim().toLowerCase()).filter(Boolean))
  return loadAccounts()
    .filter((a) => a.enabled)
    .filter((a) => !a.campaigns || !campaign || a.campaigns.includes(campaign))
    .filter((a) => !want.size || want.has(a.email.toLowerCase()) || want.has(a.label.toLowerCase()))
}

/** Redacted for printing or logging. Never let an app password reach a transcript. */
export const safeAccount = (a) => ({
  label: a.label, name: a.name, email: a.email, host: a.host, port: a.port,
  dailyCap: a.dailyCap, enabled: a.enabled, campaigns: a.campaigns,
  appPassword: a.appPassword ? `set (${a.appPassword.length} chars)` : 'MISSING',
  rules: a.rules || ''
})

/* ---------------------------------------------------------------- records ---- */

export function loadSuppression() {
  const f = paths().suppression
  if (!existsSync(f)) return new Set()
  return new Set(
    readFileSync(f, 'utf8').split('\n')
      .map((l) => l.split('#')[0].trim().toLowerCase())
      .filter((l) => l.includes('@'))
  )
}

export function addSuppression(addresses, note = '') {
  ensureHome()
  const have = loadSuppression()
  const add = [...new Set(addresses.map((a) => String(a).trim().toLowerCase()).filter((a) => a.includes('@')))]
    .filter((a) => !have.has(a))
  if (add.length) {
    appendFileSync(paths().suppression, add.map((a) => (note ? `${a}  # ${note}` : a)).join('\n') + '\n')
  }
  return add.length
}

export function journal(entry) {
  ensureHome()
  appendFileSync(paths().journal, JSON.stringify({ at: new Date().toISOString(), ...entry }) + '\n')
}

export function readJournal() {
  const f = paths().journal
  if (!existsSync(f)) return []
  return readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => {
    try { return JSON.parse(l) } catch { return null }
  }).filter(Boolean)
}

const today = () => new Date().toISOString().slice(0, 10)

export function loadDaylog() {
  const d = readJson(paths().daylog, {}) || {}
  return d.day === today() ? { day: d.day, counts: d.counts || {} } : { day: today(), counts: {} }
}

export function saveDaylog(d) {
  ensureHome()
  writeFileSync(paths().daylog, JSON.stringify(d, null, 2))
}

export { readJson }
