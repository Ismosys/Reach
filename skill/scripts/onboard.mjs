#!/usr/bin/env node
// Persist a configuration that Claude gathered in conversation.
//
//   node onboard.mjs init --from answers.json [--campaign spring-2027]
//   node onboard.mjs show [--campaign name]
//   node onboard.mjs set --path profile.copy.word_cap --value 200
//   node onboard.mjs rules --append "Never write to anyone in the EU."
//   node onboard.mjs campaign new <name> | use <name> | list
//   node onboard.mjs scaffold [--campaign name]     write templates to fill in by hand
//
// The interview itself is not in here, on purpose. A form cannot ask a good follow-up
// question, and the single most valuable thing in this whole system is the quality of
// the answer to "what, specifically, do you sell, and to whom". Claude runs the
// interview (references/onboarding.md) and calls this to write the result down.
//
// `answers.json` may be partial: anything missing keeps the example default, and
// `show` reports what is still unanswered.

import { existsSync, readFileSync, writeFileSync, mkdirSync, appendFileSync, realpathSync, copyFileSync, readdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { HOME, SKILL_DIR, paths, ensureHome, loadConfig, validateConfig, setActiveCampaign, activeCampaign, listCampaigns } from './config.mjs'

const argv = process.argv.slice(2)
const cmd = (argv[0] || 'show').toLowerCase()
const arg = (n, d) => { const i = argv.indexOf(`--${n}`); return i >= 0 && argv[i + 1] !== undefined && !argv[i + 1].startsWith('--') ? argv[i + 1] : d }
const out = (o) => console.log(JSON.stringify(o, null, 2))
const die = (m) => { console.error(m); process.exit(1) }

const TPL = join(SKILL_DIR, 'config-templates')

const readJson = (f) => JSON.parse(readFileSync(f, 'utf8'))
const writeJson = (f, o) => { mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, JSON.stringify(o, null, 2) + '\n') }

/** Deep merge: answers over template. Arrays replace, because a target list is a choice. */
function merge(base, over) {
  if (over === undefined || over === null) return base
  if (Array.isArray(over) || typeof over !== 'object') return over
  const o = { ...(base && typeof base === 'object' ? base : {}) }
  for (const [k, v] of Object.entries(over)) o[k] = merge(o[k], v)
  return o
}

const setPath = (obj, path, value) => {
  const ks = path.split('.')
  let cur = obj
  for (const k of ks.slice(0, -1)) { cur[k] ||= {}; cur = cur[k] }
  cur[ks.at(-1)] = value
  return obj
}

function targetDir(campaign) {
  if (!campaign) return HOME
  const d = join(HOME, 'campaigns', campaign)
  mkdirSync(d, { recursive: true })
  return d
}

function main() {
  ensureHome()
  const campaign = arg('campaign', null)

  if (cmd === 'init') {
    /*
     * `--from file.json`, but a bare path is accepted too: passing the examples file
     * positionally silently ignored it and wrote 42 template placeholders, which looks
     * like the example being rejected rather than a flag being missed.
     */
    const stray = argv.slice(1).find((a) => !a.startsWith('--') && /\.json$/i.test(a))
    const from = arg('from') || stray
    if (stray && !arg('from')) console.error(`(reading answers from ${stray}; the flag is --from)`)
    const answers = from ? readJson(from) : {}
    const dir = targetDir(campaign)
    const profile = merge(readJson(join(TPL, 'profile.example.json')), answers.profile || {})
    const targeting = merge(readJson(join(TPL, 'targeting.example.json')), answers.targeting || {})
    writeJson(join(dir, 'profile.json'), profile)
    writeJson(join(dir, 'targeting.json'), targeting)
    const rules = answers.rules || readFileSync(join(TPL, 'rules.example.md'), 'utf8')
    writeFileSync(join(dir, 'rules.md'), rules.endsWith('\n') ? rules : rules + '\n')
    if (campaign) setActiveCampaign(campaign)
    const cfg = loadConfig(campaign)
    return out({
      wrote: [join(dir, 'profile.json'), join(dir, 'targeting.json'), join(dir, 'rules.md')],
      campaign: campaign || '(base configuration)',
      validation: validateConfig(cfg),
      next: [
        `node ${join(SKILL_DIR, 'scripts', 'accounts.mjs')} add --email you@gmail.com --name "Your Name" --stdin-password`,
        `node ${join(SKILL_DIR, 'scripts', 'doctor.mjs')}`
      ]
    })
  }

  if (cmd === 'scaffold') {
    const dir = targetDir(campaign)
    const wrote = []
    for (const [src, dest] of [['profile.example.json', 'profile.json'], ['targeting.example.json', 'targeting.json'], ['rules.example.md', 'rules.md']]) {
      const d = join(dir, dest)
      if (existsSync(d)) continue
      copyFileSync(join(TPL, src), d)
      wrote.push(d)
    }
    return out({ wrote, skipped: 'anything that already existed', note: 'These are examples. Replace every value: a shipped default in your profile is somebody else\'s business.' })
  }

  if (cmd === 'show') {
    const cfg = loadConfig(campaign ?? activeCampaign())
    const v = validateConfig(cfg)
    // "unanswered" means text still carrying the shipped template, not a field the user
    // deliberately left blank: an empty allow_phrases list is an answer.
    //
    // A bare "<your name>" is an unreplaced placeholder. A string that merely contains
    // angle brackets is not: a search shape like "<genre> + <recent month>" is a real
    // answer, and the slot notation is the point of it. So the test is that the whole
    // value is one placeholder token, which is why the character class excludes <>.
    const unanswered = []
    const empty = []
    const scan = (o, p = '') => {
      for (const [k, val] of Object.entries(o || {})) {
        const path = p ? `${p}.${k}` : k
        if (typeof val === 'string') {
          if (/^(CHANGEME|TODO|CHANGE ?ME)\b/i.test(val.trim()) || /^<[^<>]+>$/.test(val.trim())) unanswered.push(path)
          else if (!val.trim()) empty.push(path)
        } else if (Array.isArray(val)) {
          if (!val.length) empty.push(path)
          val.forEach((v, i) => {
            if (typeof v === 'string' && /^CHANGEME\b/i.test(v.trim())) unanswered.push(`${path}[${i}]`)
            else if (v && typeof v === 'object') scan(v, `${path}[${i}]`)
          })
        } else if (val && typeof val === 'object') scan(val, path)
      }
    }
    scan({ profile: cfg.profile, targeting: cfg.targeting })
    return out({
      home: HOME,
      activeCampaign: cfg.campaign || '(none: using the base configuration)',
      campaigns: listCampaigns(),
      configured: cfg.configured,
      profile: cfg.profile,
      targeting: cfg.targeting,
      rulesChars: cfg.rules.length,
      unanswered,
      deliberatelyEmpty: empty,
      validation: v
    })
  }

  if (cmd === 'set') {
    const path = arg('path')
    let value = arg('value')
    if (!path || value === undefined) die('Need --path profile.copy.word_cap --value 200')
    try { value = JSON.parse(value) } catch { /* a bare string is fine */ }
    const which = path.startsWith('targeting.') ? 'targeting' : 'profile'
    const rel = path.replace(/^(profile|targeting)\./, '')
    const dir = targetDir(campaign ?? activeCampaign())
    const f = join(dir, `${which}.json`)
    if (!existsSync(f)) die(`${f} does not exist yet. Run: node onboard.mjs init`)
    const o = readJson(f)
    setPath(o, rel, value)
    writeJson(f, o)
    return out({ file: f, path: rel, value, validation: validateConfig(loadConfig(campaign ?? activeCampaign())) })
  }

  if (cmd === 'rules') {
    const dir = targetDir(campaign ?? activeCampaign())
    const f = join(dir, 'rules.md')
    const append = arg('append')
    if (append) {
      const stamp = new Date().toISOString().slice(0, 10)
      appendFileSync(f, `\n- ${append}  _(added ${stamp})_\n`)
      return out({ file: f, appended: append })
    }
    return console.log(existsSync(f) ? readFileSync(f, 'utf8') : '(no rules.md yet)')
  }

  if (cmd === 'campaign') {
    const sub = (argv[1] || 'list').toLowerCase()
    const name = argv[2]
    if (sub === 'list') return out({ active: activeCampaign(), campaigns: listCampaigns() })
    if (!name) die('Need a campaign name: node onboard.mjs campaign new <name>')
    if (sub === 'new') {
      const dir = join(HOME, 'campaigns', name)
      mkdirSync(dir, { recursive: true })
      setActiveCampaign(name)
      return out({
        created: dir, active: name,
        note: 'A campaign holds only its overrides. Anything it does not set falls back to your base profile.json, targeting.json and rules.md, and its rules.md is appended to your standing rules rather than replacing them.'
      })
    }
    if (sub === 'use') {
      if (!listCampaigns().includes(name)) die(`No campaign "${name}". Have: ${listCampaigns().join(', ') || 'none'}`)
      setActiveCampaign(name)
      return out({ active: name, validation: validateConfig(loadConfig(name)) })
    }
    if (sub === 'base') return out({ active: setActiveCampaign(null) })
    die(`Unknown: campaign ${sub}. One of: list, new, use, base.`)
  }

  die(`Unknown command "${cmd}". One of: init, scaffold, show, set, rules, campaign.`)
}

const isMain = (url) => { try { return realpathSync(fileURLToPath(url)) === realpathSync(process.argv[1] || '') } catch { return false } }
if (isMain(import.meta.url)) { try { main() } catch (e) { die(e.message) } }
