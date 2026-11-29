// scripts/script-meta.mjs: the metadata of the project's TypeScript scripts, read in Node 24 with `elementals` resolved to the SDK.
import { test, describe, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { listScriptFiles, readScriptMetadata, readScriptMetadataSync, resourceDefsOf, scriptIdOf } from './script-meta.mjs'
import { makeTmpDir, snapshot } from './test-helpers.mjs'

const CLI = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'script-meta.mjs')
const REPO = path.resolve(path.dirname(CLI), '..')

const roots = []
afterEach(() => {
  while (roots.length) fs.rmSync(roots.pop(), { recursive: true, force: true })
})

/** A project dir with `project/scripts/<file>` for each entry of `files`. */
function project(files) {
  const root = makeTmpDir('elementals-script-meta-')
  roots.push(root)
  for (const [rel, text] of Object.entries(files)) {
    const file = path.join(root, 'scripts', rel)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, text)
  }
  return root
}

const ELEVATOR = `import { defineScript, prop } from 'elementals'
export default defineScript({
  props: { floors: prop.number(3, { info: 'How many floors' }) },
  signals: ['arrived'],
  methods: { async goTo(floor: number): Promise<void> { void floor } },
  commands: { go: { label: 'Go', params: [{ key: 'floor', label: 'Floor', kind: 'number' }], run() {} } },
})
`

describe('readScriptMetadata', () => {
  test('imports every .ts below the folder and describes it; ids are paths without .ts', async () => {
    const dir = project({
      'demo/elevator.ts': ELEVATOR,
      'top.ts': `import { defineScript } from 'elementals'\nexport default defineScript({ signals: ['x'] })\n`,
      'readme.md': 'not a script',
      'types.d.ts': 'export type A = number',
      '.hidden.ts': 'throw new Error("never read")',
    })
    const { scripts } = await readScriptMetadata(path.join(dir, 'scripts'))
    assert.deepEqual(scripts.map((s) => s.id), ['demo/elevator', 'top'])
    const elevator = scripts[0].meta
    assert.equal(elevator.script, true)
    assert.deepEqual(elevator.props, [{ name: 'floors', kind: 'number', default: 3, info: 'How many floors' }])
    assert.deepEqual(elevator.signals, ['arrived'])
    assert.deepEqual(elevator.methods, [{ name: 'goTo', params: ['floor'] }])
    assert.equal(elevator.commands[0].name, 'go')
    assert.deepEqual(scripts[1].meta.signals, ['x'])
  })

  test('a file that cannot be imported is reported with its error; the others are still read', async () => {
    const dir = project({
      'ok.ts': ELEVATOR,
      'syntax.ts': 'export default defineScript({',
      'enum.ts': 'export enum Dir { Up, Down }\n',
      'missing.ts': `import { nope } from './does-not-exist.ts'\nexport default nope\n`,
      'throws.ts': `throw new Error('top-level boom')\n`,
    })
    const { scripts } = await readScriptMetadata(path.join(dir, 'scripts'))
    const byId = Object.fromEntries(scripts.map((s) => [s.id, s]))
    assert.ok(byId.ok.meta)
    for (const id of ['syntax', 'enum', 'missing', 'throws']) assert.equal(typeof byId[id].error, 'string', id)
    assert.match(byId.throws.error, /top-level boom/)
    assert.match(byId.enum.error, /enum/i)
  })

  test('a file with no default script (only resources) is described as not a script', async () => {
    const dir = project({
      'res.ts': `import { defineResource } from 'elementals'
export const quests = defineResource({ id: 'demo.quests', label: 'Quests', fields: [], defaults: {} })
export const helper = 3
`,
    })
    const { scripts } = await readScriptMetadata(path.join(dir, 'scripts'))
    assert.equal(scripts[0].meta.script, false)
    assert.deepEqual(scripts[0].meta.resources.map((r) => r.id), ['demo.quests'])
    assert.deepEqual([...resourceDefsOf({ scripts }).keys()], ['demo.quests'])
  })

  test('lists scripts in sorted order and finds ids', () => {
    const dir = project({ 'b/x.ts': '', 'a.ts': '', 'b/a.ts': '', 'b/a.test.ts': '' })
    const files = listScriptFiles(path.join(dir, 'scripts'))
    assert.deepEqual(files.map((f) => scriptIdOf(path.join(dir, 'scripts'), f)), ['a', 'b/a', 'b/x'])
    // tests only when asked for (the type check)
    assert.deepEqual(listScriptFiles(path.join(dir, 'scripts'), { tests: true }).map((f) => scriptIdOf(path.join(dir, 'scripts'), f)), ['a', 'b/a.test', 'b/a', 'b/x'])
    assert.deepEqual(listScriptFiles(path.join(dir, 'nothing')), [])
  })
})

describe('the CLI', () => {
  test('prints { scripts } as JSON for --dir, writes nothing, and keeps script logging off stdout', () => {
    const dir = project({ 'loud.ts': `console.log('hello from a script')\n${ELEVATOR}` })
    const before = snapshot(dir)
    const r = spawnSync(process.execPath, [CLI, '--dir', dir], { encoding: 'utf8' })
    assert.equal(r.status, 0, r.stderr)
    const out = JSON.parse(r.stdout)
    assert.deepEqual(out.scripts.map((s) => s.id), ['loud'])
    assert.equal(out.scripts[0].meta.script, true)
    assert.match(r.stderr, /hello from a script/)
    assert.deepEqual(snapshot(dir), before)
  })

  test('the project dir comes from ELEMENTALS_PROJECT_DIR without --dir, and --scripts-dir reads one folder', () => {
    const dir = project({ 'a.ts': ELEVATOR })
    const env = { ...process.env, ELEMENTALS_PROJECT_DIR: dir }
    const viaEnv = JSON.parse(spawnSync(process.execPath, [CLI], { encoding: 'utf8', env }).stdout)
    assert.deepEqual(viaEnv.scripts.map((s) => s.id), ['a'])
    const viaScriptsDir = JSON.parse(spawnSync(process.execPath, [CLI, '--scripts-dir', path.join(dir, 'scripts')], { encoding: 'utf8' }).stdout)
    assert.deepEqual(viaScriptsDir.scripts.map((s) => s.id), ['a'])
  })

  test('a project with no scripts gives an empty list; the repo project is readable', () => {
    const empty = makeTmpDir('elementals-script-meta-')
    roots.push(empty)
    assert.deepEqual(JSON.parse(spawnSync(process.execPath, [CLI, '--dir', empty], { encoding: 'utf8' }).stdout), { scripts: [] })
    const real = readScriptMetadataSync(path.join(REPO, 'project'))
    assert.ok(real.data, real.reason)
    assert.equal(real.data.scripts.filter((s) => s.error).length, 0)
    assert.ok(real.data.scripts.some((s) => s.id === 'demo/elevator'))
    assert.ok(resourceDefsOf(real.data).has('demo.quests'))
  })
})
