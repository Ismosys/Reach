// Discovery adapters: find them, report why one cannot run, run one.
//
// Step 2 of the workflow is "find prospects", and it was the only step in this skill
// with no tool behind it. Every other step names a script, so a fresh install walked
// through qualification, research, copy, the guard and drafting, and then had no way to
// get a single prospect. The four worked adapters that solve exactly that live in the
// repository and are not copied in by default, because a book designer has no use for a
// music scout. The result was an install that answered "find artists on YouTube" with a
// refusal, which read as a capability limit rather than a missing file.
//
// So: this script is what step 2 points at. It answers three questions in order.
//   Is there an adapter for this platform?        scouts.mjs list
//   If not, why not, and how do I get one?        the hints in that output
//   Run it.                                       scouts.mjs run <name> -- <args>
//
// Nothing here fetches anything itself. An adapter is an ordinary Node script that the
// user installed and can read. No adapter is required: `discovery.md` covers building
// one, and a platform with no adapter is still reachable by hand.

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, resolve, basename, dirname } from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { realpathSync } from 'node:fs'
import { SKILL_DIR } from './config.mjs'

/**
 * Where an adapter may live, nearest first.
 *
 * `--with-adapters` copies them into the installed skill. A `--link` install leaves them
 * one level up, in the repository, where a linked skill still finds them.
 *
 * $OUTREACH_ENGINE_ADAPTERS **replaces** those built-in locations with its own
 * colon-separated list, rather than adding to them, so that an adapter the user keeps
 * elsewhere is not silently shadowed by a bundled one of the same name, and so that
 * setting it empty is a way to say "I have none". Prepending instead would make the
 * variable unable to express either.
 */
export function adapterRoots() {
  const env = process.env.OUTREACH_ENGINE_ADAPTERS
  const roots = env !== undefined
    ? env.split(':').filter(Boolean).map((p) => resolve(p))
    : [join(SKILL_DIR, 'adapters'), join(dirname(SKILL_DIR), 'adapters')]
  return roots.filter((p) => existsSync(p) && statSync(p).isDirectory())
}

const isDir = (p) => existsSync(p) && statSync(p).isDirectory()

/**
 * The npm packages a source file needs, by reading what it imports.
 *
 * Both forms matter. A static `from 'pkg'` is the easy one. The second is any string
 * handed to a require-ish call, which must tolerate an indirection: patreon-scout loads
 * its dependency as `createRequire(base)('youtubei.js')`, so a pattern anchored on
 * `require(` immediately followed by a quote misses it, which is how an undeclared
 * dependency passed a check written to catch exactly that. The window is bounded so the
 * search cannot wander into unrelated code, and a spec must look like a package rather
 * than a path.
 *
 * A subpath import belongs to its package: "pkg/sub" is "pkg", "@scope/pkg/sub" is
 * "@scope/pkg".
 */
export function externalDeps(src) {
  const out = new Set()
  const take = (spec) => {
    if (!spec || spec.startsWith('node:') || spec.startsWith('.') || spec.startsWith('/')) return
    const parts = spec.split('/')
    out.add(spec.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0])
  }
  for (const m of src.matchAll(/\bfrom\s*['"]([^'"]+)['"]/g)) take(m[1])
  for (const m of src.matchAll(/\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g)) take(m[1])
  // No leading \b and both cases, so `createRequire(base)('pkg')` is seen as well as
  // `require('pkg')`: a word boundary before "require" excludes the former, and that
  // single character is what let an undeclared dependency through.
  for (const m of src.matchAll(/[Rr]equire\b[\s\S]{0,40}?\(\s*['"]([^'"]+)['"]\s*\)/g)) take(m[1])
  return [...out]
}

/** An adapter is any directory holding a runnable scripts/*.mjs. */
function readAdapter(dir) {
  const scriptsDir = join(dir, 'scripts')
  if (!isDir(scriptsDir)) return null
  const mjs = readdirSync(scriptsDir).filter((f) => f.endsWith('.mjs')).sort()
  if (!mjs.length) return null
  const entry = mjs.includes('scout.mjs') ? 'scout.mjs' : mjs[0]

  // What it finds, in the adapter's own words: its SKILL.md description, else the first
  // sentence of the entry script's header comment. Never invented here.
  let what = ''
  const skillMd = join(dir, 'SKILL.md')
  if (existsSync(skillMd)) {
    const t = readFileSync(skillMd, 'utf8')
    const fm = t.match(/^---\r?\n([\s\S]*?)\r?\n---/)
    const d = fm && fm[1].match(/^description:\s*(.+)$/m)
    if (d) what = d[1].trim().replace(/^["']|["']$/g, '')
  }
  if (!what) {
    const head = readFileSync(join(scriptsDir, entry), 'utf8').slice(0, 1200)
    const m = head.match(/\/\*\*?\s*\r?\n\s*\*\s*(.+)/)
    if (m) what = m[1].trim()
  }

  let declared = []
  const pkgPath = join(scriptsDir, 'package.json')
  if (existsSync(pkgPath)) {
    try {
      const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'))
      declared = Object.keys(pkg.dependencies || {})
    } catch { /* an unreadable package.json is reported as no declared deps */ }
  }

  /*
   * What the scripts actually import, not only what they declare.
   *
   * Reading package.json alone reported patreon-scout as ready: it imported youtubei.js
   * but declared nothing, and resolved the module from a path that exists only where the
   * standalone scout skills are installed. So on a fresh machine the adapter was listed
   * as ready and then died on a missing module, which is the exact failure this script
   * exists to prevent. An undeclared import is therefore a dependency too.
   */
  const imported = new Set()
  for (const f of mjs) {
    for (const d of externalDeps(readFileSync(join(scriptsDir, f), 'utf8'))) imported.add(d)
  }
  const deps = [...new Set([...declared, ...imported])].sort()
  const undeclared = [...imported].filter((d) => !declared.includes(d)).sort()

  // Resolvable from this adapter, walking up the way Node does, so a dependency hoisted
  // to a parent node_modules still counts as present.
  const resolvable = (d) => {
    let at = scriptsDir
    for (;;) {
      if (existsSync(join(at, 'node_modules', d))) return true
      const up = dirname(at)
      if (up === at) return false
      at = up
    }
  }
  const missing = deps.filter((d) => !resolvable(d))
  const ready = missing.length === 0

  return {
    name: basename(dir),
    what: what.slice(0, 300),
    dir,
    entry: join(scriptsDir, entry),
    otherScripts: mjs.filter((f) => f !== entry),
    deps,
    undeclared,
    missing,
    depsInstalled: ready,
    ready,
    install: ready ? null : `cd ${JSON.stringify(scriptsDir)} && npm install`,
    run: `node ${JSON.stringify(join(scriptsDir, entry))} --help`
  }
}

/** Every adapter on this machine, nearest root first, de-duplicated by name. */
export function listAdapters() {
  const seen = new Set()
  const found = []
  for (const root of adapterRoots()) {
    // One level of grouping is allowed, so adapters/music/youtube-artist-scout works.
    const candidates = []
    for (const e of readdirSync(root, { withFileTypes: true })) {
      if (!e.isDirectory() || e.name.startsWith('.') || e.name === 'node_modules') continue
      const p = join(root, e.name)
      if (isDir(join(p, 'scripts'))) candidates.push(p)
      else {
        for (const e2 of readdirSync(p, { withFileTypes: true })) {
          if (e2.isDirectory() && !e2.name.startsWith('.')) candidates.push(join(p, e2.name))
        }
      }
    }
    for (const c of candidates) {
      const a = readAdapter(c)
      if (a && !seen.has(a.name)) { seen.add(a.name); found.push(a) }
    }
  }
  return found
}

export function findAdapter(name) {
  const all = listAdapters()
  const n = String(name || '').toLowerCase()
  return all.find((a) => a.name.toLowerCase() === n) ||
    all.find((a) => a.name.toLowerCase().includes(n)) || null
}

const NO_ADAPTERS = [
  'No discovery adapter is installed, so there is no script here that enumerates a platform.',
  'This is a missing file, not a capability limit. Three ways forward:',
  '  1. Install the worked adapters that ship with this skill:  ./install.sh --with-adapters',
  '     (they target independent musicians and music businesses; useful as working code',
  '      whatever your market is)',
  '  2. Point at adapters you keep elsewhere (this replaces the built-in locations):',
  '     export OUTREACH_ENGINE_ADAPTERS=/path/to/adapters',
  '  3. Build one for your own platform: references/discovery.md, then',
  '     references/platform-playbooks.md for a worked example to copy.',
  '',
  'Discovery without an adapter is still possible by hand: read references/discovery.md.'
].join('\n')

export const isMain = (url) => {
  try { return realpathSync(fileURLToPath(url)) === realpathSync(process.argv[1] || '') } catch { return false }
}

async function main() {
  const argv = process.argv.slice(2)
  const cmd = (argv[0] || 'list').toLowerCase()
  const out = (o) => console.log(JSON.stringify(o, null, 2))

  if (cmd === 'list') {
    const adapters = listAdapters()
    return out({
      roots: adapterRoots(),
      adapters,
      count: adapters.length,
      ready: adapters.filter((a) => a.ready).map((a) => a.name),
      needsInstall: adapters.filter((a) => !a.ready).map((a) => ({ name: a.name, install: a.install })),
      hint: adapters.length ? 'Run one with: scouts.mjs run <name> -- <its own flags>' : NO_ADAPTERS
    })
  }

  if (cmd === 'run') {
    const name = argv[1]
    if (!name) { console.error('Usage: node scouts.mjs run <name> -- <adapter flags>'); process.exit(1) }
    const a = findAdapter(name)
    if (!a) {
      const all = listAdapters().map((x) => x.name)
      console.error(all.length
        ? `No adapter "${name}". Installed: ${all.join(', ')}`
        : `No adapter "${name}".\n\n${NO_ADAPTERS}`)
      process.exit(1)
    }
    if (!a.ready) {
      console.error(`${a.name} is installed but its dependencies are not: ${a.deps.join(', ')}\n\n  ${a.install}`)
      process.exit(1)
    }
    const i = argv.indexOf('--')
    const rest = i >= 0 ? argv.slice(i + 1) : argv.slice(2)
    const child = spawn(process.execPath, [a.entry, ...rest], { stdio: 'inherit' })
    child.on('exit', (code) => process.exit(code ?? 1))
    return
  }

  console.error('One of: list, run')
  process.exit(1)
}

if (isMain(import.meta.url)) main()
