// Discovery adapters: the step-2 gap.
//
// The skill shipped every step of the workflow with a script except step 2, finding
// prospects, and install.sh copied only skill/, leaving the four worked adapters behind
// in the repository. A fresh install therefore could not enumerate any platform, and
// asked to "find artists on YouTube" it reported that as something it could not do,
// which reads as a capability limit rather than a missing file. These tests pin both
// halves: that an install with no adapter says so in those terms, and that an install
// with one can find and run it.
//
// Run: node --test "tests/*.test.mjs"
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)))
const SCOUTS = join(ROOT, 'skill', 'scripts', 'scouts.mjs')
const { externalDeps } = await import(SCOUTS)

const run = (args, adapters) => execFileSync('node', [SCOUTS, ...args], {
  encoding: 'utf8',
  env: { ...process.env, OUTREACH_ENGINE_ADAPTERS: adapters ?? '' }
})
const json = (s) => JSON.parse(s.slice(s.indexOf('{')))

/** A throwaway adapter: a directory with scripts/scout.mjs and a SKILL.md description. */
function makeAdapter(name, { description, deps, entryBody } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'oe-adapters-'))
  const dir = join(root, name)
  mkdirSync(join(dir, 'scripts'), { recursive: true })
  writeFileSync(join(dir, 'SKILL.md'),
    `---\nname: ${name}\ndescription: ${description ?? 'Finds things on a platform.'}\n---\n\nBody.\n`)
  writeFileSync(join(dir, 'scripts', 'scout.mjs'),
    entryBody ?? 'console.log(JSON.stringify({ ok: true, argv: process.argv.slice(2) }))\n')
  if (deps) {
    writeFileSync(join(dir, 'scripts', 'package.json'),
      JSON.stringify({ name, type: 'module', dependencies: deps }, null, 1))
  }
  return { root, dir }
}

test('with no adapter installed, it says that is a missing file and not a limit', () => {
  const o = json(run(['list']))
  assert.equal(o.count, 0)
  assert.deepEqual(o.adapters, [])
  // The wording matters more than usual here: this string is what the model repeats to
  // the user, and "I am unable to read YouTube" is a different claim from "no tool for
  // it is installed". Only the second one is true.
  assert.match(o.hint, /missing file, not a capability limit/)
  assert.match(o.hint, /--with-adapters/)
  assert.match(o.hint, /OUTREACH_ENGINE_ADAPTERS/)
  assert.match(o.hint, /discovery\.md/)
})

test('run with no adapter exits non-zero and names the three ways forward', () => {
  let code = 0, stderr = ''
  try { run(['run', 'youtube']) } catch (e) { code = e.status; stderr = String(e.stderr) }
  assert.equal(code, 1, 'it must fail rather than report success with nothing found')
  assert.match(stderr, /No adapter "youtube"/)
  assert.match(stderr, /--with-adapters/)
})

test('an adapter is found, described in its own words, and reported ready', () => {
  const { root, dir } = makeAdapter('widget-scout', { description: 'Finds widget makers with no website.' })
  const o = json(run(['list'], root))
  assert.equal(o.count, 1)
  const a = o.adapters[0]
  assert.equal(a.name, 'widget-scout')
  assert.equal(a.what, 'Finds widget makers with no website.', 'the description is the adapter\'s, not invented')
  assert.equal(a.ready, true)
  assert.equal(a.install, null)
  assert.equal(a.entry, join(dir, 'scripts', 'scout.mjs'))
  assert.deepEqual(o.ready, ['widget-scout'])
})

test('an adapter whose dependencies are missing is reported, not silently run', () => {
  const { root } = makeAdapter('needs-deps', { deps: { 'some-package': '^1.0.0' } })
  const o = json(run(['list'], root))
  assert.equal(o.adapters[0].ready, false)
  assert.deepEqual(o.adapters[0].deps, ['some-package'])
  assert.match(o.needsInstall[0].install, /npm install/)

  // Running it must refuse with the install command rather than crash on a missing import.
  let code = 0, stderr = ''
  try { run(['run', 'needs-deps'], root) } catch (e) { code = e.status; stderr = String(e.stderr) }
  assert.equal(code, 1)
  assert.match(stderr, /dependencies are not: some-package/)
  assert.match(stderr, /npm install/)
})

test('run passes the adapter its own flags through, unchanged', () => {
  const { root } = makeAdapter('echo-scout')
  const out = run(['run', 'echo-scout', '--', '--genres', 'punk,indie', '--limit', '4'], root)
  assert.deepEqual(JSON.parse(out).argv, ['--genres', 'punk,indie', '--limit', '4'])
})

test('a grouped layout works, so adapters/music/<name> is found', () => {
  const root = mkdtempSync(join(tmpdir(), 'oe-adapters-'))
  const dir = join(root, 'music', 'grouped-scout', 'scripts')
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'scout.mjs'), 'console.log("{}")\n')
  const o = json(run(['list'], root))
  assert.deepEqual(o.adapters.map((a) => a.name), ['grouped-scout'])
})

test('the installer offers --with-adapters, and says what is missing without it', () => {
  const sh = readFileSync(join(ROOT, 'install.sh'), 'utf8')
  assert.match(sh, /--with-adapters/, 'the flag must exist')
  assert.match(sh, /npm install --silent/, 'and it must install the adapters\' dependencies')
  // The help text has to explain the consequence, because the flag is the whole
  // difference between an install that can find prospects and one that cannot.
  assert.match(sh, /cannot enumerate a platform/)
})

test('step 2 of the workflow names a tool, like every other step', () => {
  const md = readFileSync(join(ROOT, 'skill', 'SKILL.md'), 'utf8')
  const step2 = md.slice(md.indexOf('2. **Find prospects'), md.indexOf('3. **Qualify'))
  assert.match(step2, /scouts\.mjs list/, 'the model must be told to check for a tool first')
  assert.match(step2, /missing file, not/, 'and how to describe the absence truthfully')
  assert.match(md, /\| `scouts\.mjs` \|/, 'and it belongs in the scripts table')
})

/* ---- the bundled adapters themselves ---- */

test('an undeclared import counts as a dependency', () => {
  // patreon-scout imported youtubei.js, declared nothing, and resolved it from a path
  // that exists only where the standalone scout skills are installed. Reading
  // package.json alone therefore reported it ready, and it then died on a missing
  // module. Readiness has to be about what the scripts import, not what they admit to.
  const root = mkdtempSync(join(tmpdir(), 'oe-adapters-'))
  const dir = join(root, 'sneaky-scout', 'scripts')
  mkdirSync(dir, { recursive: true })
  // The indirect form patreon-scout actually used. A pattern anchored on a word
  // boundary before "require" does not match inside "createRequire", and that one
  // character was the difference between catching this and shipping it.
  writeFileSync(join(dir, 'scout.mjs'),
    "import { createRequire } from 'node:module'\n" +
    "const require = createRequire(import.meta.url)\n" +
    "const x = createRequire(base)('definitely-not-installed')\nconsole.log(x)\n")
  const o = json(run(['list'], root))
  const a = o.adapters[0]
  assert.deepEqual(a.deps, ['definitely-not-installed'])
  assert.deepEqual(a.undeclared, ['definitely-not-installed'])
  assert.equal(a.ready, false, 'an adapter that cannot import what it imports is not ready')
  assert.match(a.install, /npm install/)

  // And the plain static form.
  writeFileSync(join(dir, 'scout.mjs'), "import y from 'also-not-installed'\nconsole.log(y)\n")
  const b = json(run(['list'], root)).adapters[0]
  assert.deepEqual(b.deps, ['also-not-installed'])
  assert.equal(b.ready, false)
})

test('a subpath or scoped import is attributed to its package', () => {
  const root = mkdtempSync(join(tmpdir(), 'oe-adapters-'))
  const dir = join(root, 'paths-scout', 'scripts')
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'scout.mjs'),
    "import a from 'pkg/sub/deep'\nimport b from '@scope/pkg/sub'\nconsole.log(a,b)\n")
  const deps = json(run(['list'], root)).adapters[0].deps
  assert.deepEqual(deps, ['@scope/pkg', 'pkg'])
})

test('every bundled adapter declares every package it imports', () => {
  // The repo-level invariant that patreon-scout broke. Checked against the source rather
  // than against an install, so it fails in CI on a machine where nothing is installed.
  const base = join(ROOT, 'adapters', 'music')
  const names = readdirSync(base, { withFileTypes: true })
    .filter((e) => e.isDirectory()).map((e) => e.name)
  assert.ok(names.length >= 4, 'the four worked adapters should be here')

  const offenders = []
  for (const n of names) {
    const scriptsDir = join(base, n, 'scripts')
    let files = []
    try { files = readdirSync(scriptsDir).filter((f) => f.endsWith('.mjs')) } catch { continue }
    let declared = []
    try {
      declared = Object.keys(JSON.parse(readFileSync(join(scriptsDir, 'package.json'), 'utf8')).dependencies || {})
    } catch { /* none declared */ }
    for (const f of files) {
      for (const pkg of externalDeps(readFileSync(join(scriptsDir, f), 'utf8'))) {
        if (!declared.includes(pkg)) offenders.push(`${n}/scripts/${f} imports ${pkg}`)
      }
    }
  }
  assert.deepEqual(offenders, [], `undeclared dependencies: ${offenders.join('; ')}`)
})

test('no adapter tells the user to run a tool this repo does not ship', () => {
  // x-artist-scout's NEED_LOGIN hint said "agent-reach login twitter". That command
  // exists on the machine this skill was extracted from and nowhere else, so the one
  // error a new installer is most likely to hit came with an unrunnable remedy.
  const base = join(ROOT, 'adapters', 'music')
  const bad = []
  for (const e of readdirSync(base, { withFileTypes: true })) {
    if (!e.isDirectory()) continue
    const scriptsDir = join(base, e.name, 'scripts')
    let files = []
    try { files = readdirSync(scriptsDir).filter((f) => f.endsWith('.mjs')) } catch { continue }
    for (const f of files) {
      const src = readFileSync(join(scriptsDir, f), 'utf8')
      // A bare instruction to run `agent-reach <something>`, in a string we print.
      if (/agent-reach\s+\w+/.test(src)) bad.push(`${e.name}/scripts/${f}`)
    }
  }
  assert.deepEqual(bad, [], `these tell the user to run agent-reach: ${bad.join(', ')}`)
})
