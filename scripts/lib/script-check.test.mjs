// scripts/scripts-check.mjs: the project's scripts are type-checked against the SDK and kept inside the guard rails.
import { test, describe, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { checkScripts, formatProblems, guardRailProblems, loadTypeScript } from './script-check.mjs'
import { makeTmpDir } from './test-helpers.mjs'

const CLI = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'scripts-check.mjs')
const ts = loadTypeScript()

const roots = []
afterEach(() => {
  while (roots.length) fs.rmSync(roots.pop(), { recursive: true, force: true })
})

function scriptsDir(files) {
  const root = makeTmpDir('elementals-script-check-')
  roots.push(root)
  const dir = path.join(root, 'scripts')
  for (const [rel, text] of Object.entries(files)) {
    const file = path.join(dir, rel)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, text)
  }
  fs.mkdirSync(dir, { recursive: true })
  return { root, dir }
}

const GOOD = `import { defineScript, prop } from 'elementals'
import { double } from '../lib/math.ts'
export default defineScript({
  props: { n: prop.number(2) },
  methods: { twice(): number { return double(this.props.n) } },
})
`

describe('checkScripts', () => {
  test('a script and a helper it imports pass', () => {
    const { root, dir } = scriptsDir({ 'demo/a.ts': GOOD, 'lib/math.ts': 'export const double = (n: number): number => n * 2\n' })
    const result = checkScripts(dir, { ts, baseDir: root })
    assert.deepEqual(result.files, ['scripts/demo/a.ts', 'scripts/lib/math.ts'])
    assert.deepEqual(result.problems, [])
  })

  test('type errors come with file:line:col; DOM and network names do not exist', () => {
    const { root, dir } = scriptsDir({
      'demo/b.ts': `import { defineScript } from 'elementals'\nexport default defineScript({\n  ready() {\n    this.node.flyTo(3)\n    window.alert('x')\n    void fetch('http://x')\n  },\n})\n`,
    })
    const { problems } = checkScripts(dir, { ts, baseDir: root })
    const at = problems.map((p) => `${p.file}:${p.line} ${p.code}`)
    assert.ok(at.includes('scripts/demo/b.ts:4 TS2339'), at.join(', '))
    assert.ok(problems.some((p) => p.line === 5 && /window/.test(p.message)))
    assert.ok(problems.some((p) => p.line === 6 && /fetch/.test(p.message)))
    assert.match(formatProblems(problems), /^scripts\/demo\/b\.ts:4:15 {2}error TS2339/m)
  })

  test('the guard rails: eval, Function, dynamic import, require, globalThis, imports from outside', () => {
    const text = [
      "import fs from 'node:fs'",
      "import x from '../../outside.ts'",
      "import { y } from './near.ts'",
      'eval("1")',
      'new Function("return 1")',
      'void import("./near.ts")',
      'globalThis.foo = 1',
      'const o = { globalThis: 1 }',
      'void o, fs, x, y',
    ].join('\n')
    const codes = guardRailProblems(ts, '/p/scripts/a.ts', text, '/p/scripts').map((p) => `${p.line}:${p.code}`)
    assert.deepEqual(codes, ['1:guard-import', '2:guard-import', '4:guard-eval', '5:guard-function', '6:guard-dynamic-import', '7:guard-global'])
  })

  test('elementals/testing is for tests; a script may not import a test', () => {
    const text = ["import { it } from 'elementals/testing'", "import t from './a.test.ts'", 'void it, t'].join('\n')
    const inScript = guardRailProblems(ts, '/p/scripts/a.ts', text, '/p/scripts')
    assert.deepEqual(inScript.map((p) => `${p.line}:${p.code}`), ['1:guard-import', '2:guard-import'])
    assert.match(inScript[0].message, /\.test\.ts/)
    assert.deepEqual(guardRailProblems(ts, '/p/scripts/b.test.ts', text, '/p/scripts'), [])
  })

  test('a test of the scripts is type-checked with the testing contract', () => {
    const { root, dir } = scriptsDir({
      'demo/door.ts': "import { defineScript } from 'elementals'\nexport default defineScript({ methods: { open(): boolean { return true } } })\n",
      'demo/door.test.ts': [
        "import { describe, expect, it, scriptTest } from 'elementals/testing'",
        "describe('door', () => {",
        "  it('opens', async () => {",
        "    const world = await scriptTest({ nodes: [{ id: 'd', script: 'demo/door' }] })",
        "    expect(await world.call('d', 'open')).toBe(true)",
        "    world.nope()",
        '  })',
        '})',
      ].join('\n'),
    })
    const { files, problems } = checkScripts(dir, { ts, baseDir: root })
    assert.deepEqual(files, ['scripts/demo/door.test.ts', 'scripts/demo/door.ts'])
    assert.deepEqual(problems.map((p) => `${p.file}:${p.line}:${p.code}`), ['scripts/demo/door.test.ts:6:TS2339'])
  })

  test('methods-untyped: a method that uses `this` without a return type is named, only when the methods lost their types', () => {
    const untyped = `import { defineScript } from 'elementals'
export default defineScript({
  state: () => ({ n: 0 }),
  methods: {
    total() { return this.state.n },
    add: { params: [], run(v) { this.state.n += Number(v.by); return this.state.n } },
    plain(x: number) { return x * 2 },
    helper(): number { const f = function (this: unknown) { return this }; void f; return 1 },
  },
})
`
    const typed = untyped.replace('total() {', 'total(): number {').replace('run(v) {', 'run(v): number {')
    const { root, dir } = scriptsDir({ 'demo/u.ts': untyped, 'demo/t.ts': typed })
    const { problems } = checkScripts(dir, { ts, baseDir: root })
    const warned = problems.filter((p) => p.code === 'methods-untyped')
    assert.deepEqual(warned.map((p) => `${p.file}:${p.line}`), ['scripts/demo/u.ts:5', 'scripts/demo/u.ts:6'])
    assert.ok(warned.every((p) => p.severity === 'warning'))
    assert.match(warned[0].message, /Give "total" a return type/)
    assert.match(warned[1].message, /Give "add\.run" a return type/)
    assert.deepEqual(problems.filter((p) => p.file === 'scripts/demo/t.ts'), [])
  })

  test('methods-untyped: a hook before the methods that uses `this` without a return type is named', () => {
    const untyped = `import { defineScript } from 'elementals'
export default defineScript({
  state: () => ({ n: 0 }),
  hooks: {
    'creatures.giveLevel'({ level }) { return this.state.n + level },
  },
  methods: {
    count(): number { return this.state.n },
  },
})
`
    const typed = untyped.replace("({ level }) {", "({ level }): number {")
    const { root, dir } = scriptsDir({ 'demo/u.ts': untyped, 'demo/t.ts': typed })
    const { problems } = checkScripts(dir, { ts, baseDir: root })
    const warned = problems.filter((p) => p.code === 'methods-untyped')
    assert.deepEqual(warned.map((p) => `${p.file}:${p.line}`), ['scripts/demo/u.ts:5'])
    assert.match(warned[0].message, /Give "creatures\.giveLevel" a return type/)
    assert.deepEqual(problems.filter((p) => p.file === 'scripts/demo/t.ts'), [])
  })

  test('the CLI exits 1 on an error and prints the problems, 0 when clean', () => {
    const bad = scriptsDir({ 'a.ts': 'const n: number = "x"\nexport default n\n' })
    const r1 = spawnSync(process.execPath, [CLI, '--dir', bad.root], { encoding: 'utf8', cwd: bad.root })
    assert.equal(r1.status, 1, r1.stderr)
    assert.match(r1.stdout, /scripts\/a\.ts:1:7 {2}error TS2322/)
    assert.match(r1.stdout, /1 script file, 1 error, 0 warnings/)
    const good = scriptsDir({ 'a.ts': 'export const n = 1\n' })
    const r2 = spawnSync(process.execPath, [CLI, '--dir', good.root, '--json'], { encoding: 'utf8', cwd: good.root })
    assert.equal(r2.status, 0, r2.stderr)
    assert.deepEqual(JSON.parse(r2.stdout).problems, [])
  })
})

describe('the New script templates', () => {
  test('every template passes the check', async () => {
    const { SCRIPT_TEMPLATES } = await import('../../shared/script/templates.ts')
    const files = Object.fromEntries(SCRIPT_TEMPLATES.map((t) => [`templates/${t.id}${t.test ? '.test' : t.pack ? '/pack' : ''}.ts`, t.source]))
    const { root, dir } = scriptsDir(files)
    const { problems } = checkScripts(dir, { ts, baseDir: root })
    assert.deepEqual(problems, [], formatProblems(problems))
    assert.ok(SCRIPT_TEMPLATES.length >= 6)
  })
})
