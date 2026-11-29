// The sync of scripts, autoloads and resources (scripts/lib/assets.mjs): project/scripts/**/*.ts are copied below the game's src,
// project/autoloads.json and project/resources/*.json become data/autoloads.json, data/resources.json and data/resources/<id>.json.
import { test, describe, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { STATUS, planSync, runCli, syncAssets } from './assets.mjs'
import { makeTmpDir, writeJson } from './test-helpers.mjs'

const roots = []
afterEach(() => {
  while (roots.length) fs.rmSync(roots.pop(), { recursive: true, force: true })
})

const SCRIPT = `import { defineScript } from 'elementals'\nexport default defineScript({ signals: ['a'] })\n`
const RESOURCES = `import { defineResource } from 'elementals'
export const items = defineResource({
  id: 'demo.items',
  label: 'Items',
  fields: [{ key: 'price', label: 'Price', kind: 'number', min: 0 }, { key: 'note', label: 'Note', kind: 'text' }],
  defaults: { price: 5, note: '' },
})
`

/** <root>/project and <root>/game/{public,src}: a game package, so the scripts have somewhere to go. */
function sandbox({ gameSrc = true } = {}) {
  const root = makeTmpDir('elementals-scripts-sync-')
  roots.push(root)
  const projectDir = path.join(root, 'project')
  const publicDir = path.join(root, 'game', 'public')
  const outDir = path.join(root, 'game', 'src', 'project-scripts')
  fs.mkdirSync(projectDir, { recursive: true })
  fs.mkdirSync(publicDir, { recursive: true })
  if (gameSrc) fs.mkdirSync(path.join(root, 'game', 'src'), { recursive: true })
  writeJson(path.join(projectDir, 'database.json'), { version: 1, switches: [], variables: [] })
  const sb = {
    root,
    projectDir,
    publicDir,
    outDir,
    script(rel, text = SCRIPT) {
      const file = path.join(projectDir, 'scripts', rel)
      fs.mkdirSync(path.dirname(file), { recursive: true })
      fs.writeFileSync(file, text)
    },
    sync(opts = {}) {
      return syncAssets({ projectDir, publicDir, write: true, ...opts })
    },
    check(opts = {}) {
      return syncAssets({ projectDir, publicDir, write: false, ...opts })
    },
    read: (rel) => fs.readFileSync(path.join(root, rel), 'utf8'),
    json: (rel) => JSON.parse(fs.readFileSync(path.join(publicDir, rel), 'utf8')),
    exists: (rel) => fs.existsSync(path.join(root, rel)),
  }
  return sb
}

describe('scripts are copied below the game\'s src', () => {
  test('every .ts is mirrored with a README that says it is generated; the tsconfig is written once', () => {
    const sb = sandbox()
    sb.script('demo/elevator.ts')
    sb.script('top.ts', SCRIPT + '// top\n')
    fs.writeFileSync(path.join(sb.projectDir, 'scripts', 'notes.md'), 'not a script')
    sb.script('demo/elevator.test.ts', "import { it } from 'elementals/testing'\n")
    const { ok } = sb.sync()
    assert.equal(ok, true)
    // a test of the scripts is not a script: the game never gets it
    assert.ok(!sb.exists('game/src/project-scripts/demo/elevator.test.ts'))
    assert.equal(sb.read('game/src/project-scripts/demo/elevator.ts'), SCRIPT)
    assert.equal(sb.read('game/src/project-scripts/top.ts'), SCRIPT + '// top\n')
    assert.ok(!sb.exists('game/src/project-scripts/notes.md'))
    assert.match(sb.read('game/src/project-scripts/README.md'), /generated/)
    const tsconfig = JSON.parse(sb.read('project/scripts/tsconfig.json'))
    assert.equal(tsconfig.compilerOptions.strict, true)
    assert.equal(tsconfig.compilerOptions.noEmit, true)
    assert.deepEqual(tsconfig.compilerOptions.paths, { elementals: ['../../shared/script/index.ts'], 'elementals/testing': ['../../shared/script/testing.ts'] })
  })

  test('the tsconfig is never overwritten, and a missing one is not drift', () => {
    const sb = sandbox()
    sb.script('a.ts')
    sb.sync()
    fs.writeFileSync(path.join(sb.projectDir, 'scripts', 'tsconfig.json'), '{ "mine": true }')
    const again = sb.sync()
    assert.equal(sb.read('project/scripts/tsconfig.json'), '{ "mine": true }')
    assert.equal(again.applied.length, 0)

    fs.rmSync(path.join(sb.projectDir, 'scripts', 'tsconfig.json'))
    const checked = sb.check()
    assert.equal(checked.drift.length, 0)
    assert.equal(checked.ok, true)
    assert.ok(checked.plan.actions.some((a) => a.rel === 'project/scripts/tsconfig.json' && a.status === STATUS.CREATE))
  })

  test('--check reports drift for a missing, changed or stale copy; a sync fixes it all', () => {
    const sb = sandbox()
    sb.script('a.ts')
    sb.script('b.ts')
    assert.equal(sb.check().ok, false) // nothing copied yet
    sb.sync()
    assert.equal(sb.check().ok, true)

    sb.script('a.ts', SCRIPT + '// edited\n')
    fs.writeFileSync(path.join(sb.outDir, 'stale.ts'), 'export {}\n')
    fs.mkdirSync(path.join(sb.outDir, 'old'), { recursive: true })
    fs.writeFileSync(path.join(sb.outDir, 'old', 'gone.ts'), 'export {}\n')
    fs.rmSync(path.join(sb.outDir, 'b.ts'))
    const drift = sb.check().drift.map((a) => `${a.status} ${a.rel}`).sort()
    assert.deepEqual(drift, ['create src/project-scripts/b.ts', 'stale src/project-scripts/old/gone.ts', 'stale src/project-scripts/stale.ts', 'update src/project-scripts/a.ts'])
    sb.sync()
    assert.ok(!sb.exists('game/src/project-scripts/stale.ts'))
    assert.ok(!sb.exists('game/src/project-scripts/old'), 'the emptied folder goes too')
    assert.equal(sb.read('game/src/project-scripts/a.ts'), SCRIPT + '// edited\n')
    assert.equal(sb.check().ok, true)
  })

  test('a script deleted from the project is removed from the game; nothing outside project-scripts is touched', () => {
    const sb = sandbox()
    sb.script('a.ts')
    sb.sync()
    fs.writeFileSync(path.join(sb.root, 'game', 'src', 'main.ts'), '// the game')
    fs.rmSync(path.join(sb.projectDir, 'scripts', 'a.ts'))
    sb.sync()
    assert.ok(!sb.exists('game/src/project-scripts/a.ts'))
    assert.equal(sb.read('game/src/main.ts'), '// the game')
  })

  test('without a game package beside the public dir, or with scriptsOutDir null, scripts are left alone', () => {
    const sb = sandbox({ gameSrc: false })
    sb.script('a.ts')
    sb.sync()
    assert.ok(!sb.exists('game/src'))
    const other = sandbox()
    other.script('a.ts')
    other.sync({ scriptsOutDir: null })
    assert.ok(!other.exists('game/src/project-scripts'))
    // an explicit place works anywhere
    const target = path.join(other.root, 'elsewhere')
    other.sync({ scriptsOutDir: target })
    assert.ok(fs.existsSync(path.join(target, 'a.ts')))
  })

  test('no scripts: no copies and no tsconfig', () => {
    const sb = sandbox()
    sb.sync()
    assert.ok(!sb.exists('project/scripts'))
    assert.ok(sb.exists('game/src/project-scripts/README.md'))
  })

  test('the CLI --scripts-out-dir names the place; --out-dir alone does not copy scripts', () => {
    const sb = sandbox()
    sb.script('a.ts')
    const args = ['--project-dir', sb.projectDir, '--game-dir', path.join(sb.root, 'game')]
    const io = { stdout: () => {}, stderr: () => {} }
    assert.equal(runCli([...args, '--write', '--out-dir', path.join(sb.root, 'out'), '--scripts-out-dir', path.join(sb.root, 'scripts-out')], io), 0)
    assert.ok(fs.existsSync(path.join(sb.root, 'scripts-out', 'a.ts')))
    assert.equal(runCli([...args, '--write', '--out-dir', path.join(sb.root, 'out2')], io), 0)
    assert.ok(!sb.exists('game/src/project-scripts'))
    assert.equal(runCli([...args, '--check'], io), 1) // the real public dir has nothing yet
    assert.equal(runCli([...args, '--write'], io), 0)
    assert.equal(runCli([...args, '--check'], io), 0)
  })
})

describe('autoloads', () => {
  test('autoloads.json is cleaned into data/autoloads.json; none = an empty list', () => {
    const sb = sandbox()
    sb.script('autoload/clock.ts')
    sb.sync()
    assert.deepEqual(sb.json('data/autoloads.json'), { version: 1, autoloads: [] })
    writeJson(path.join(sb.projectDir, 'autoloads.json'), {
      autoloads: [{ name: ' clock ', script: 'autoload/clock', extra: 1 }, { name: 'clock', script: 'other' }, { name: '', script: 'x' }, { script: 'y' }, { name: 'ghost', script: 'nope' }],
    })
    const result = sb.sync()
    assert.deepEqual(sb.json('data/autoloads.json'), { version: 1, autoloads: [{ name: 'clock', script: 'autoload/clock' }, { name: 'ghost', script: 'nope' }] })
    const warnings = result.plan.warnings.join('\n')
    assert.match(warnings, /listed twice/)
    assert.match(warnings, /needs a name and a script/)
    assert.match(warnings, /no script "nope"/)
  })

  test('a broken autoloads.json is an error', () => {
    const sb = sandbox()
    fs.writeFileSync(path.join(sb.projectDir, 'autoloads.json'), '{ nope')
    assert.match(planSync({ projectDir: sb.projectDir, publicDir: sb.publicDir }).errors.join('\n'), /autoloads\.json: not valid JSON/)
  })
})

describe('script packs', () => {
  const PACK = `import { definePack, prop } from 'elementals'
export default definePack({
  name: 'Weather',
  settings: { rain: prop.number(0.2, { min: 0, max: 1 }) },
  autoloads: [{ name: 'sky', script: 'sky' }, { name: 'clock', script: 'clock' }, { name: 'ghost', script: 'gone' }],
})
`

  test('a folder with a pack.ts is a pack: data/packs.json has it with its settings, its autoloads follow the project\'s', () => {
    const sb = sandbox()
    sb.script('weather/pack.ts', PACK)
    sb.script('weather/sky.ts')
    sb.script('weather/clock.ts')
    sb.script('autoload/clock.ts')
    writeJson(path.join(sb.projectDir, 'autoloads.json'), { autoloads: [{ name: 'clock', script: 'autoload/clock' }] })
    writeJson(path.join(sb.projectDir, 'packs.json'), { version: 1, packs: { weather: { enabled: true, settings: { rain: 7, junk: 1 } } } })
    const result = sb.sync()
    assert.equal(result.ok, true)
    assert.deepEqual(sb.json('data/packs.json'), {
      version: 1,
      packs: [{ id: 'weather', name: 'Weather', enabled: true, settings: { rain: 1 }, autoloads: [{ name: 'sky', script: 'weather/sky' }, { name: 'clock', script: 'weather/clock' }, { name: 'ghost', script: 'weather/gone' }] }],
    })
    assert.deepEqual(sb.json('data/autoloads.json').autoloads, [
      { name: 'clock', script: 'autoload/clock' },
      { name: 'sky', script: 'weather/sky' },
      { name: 'ghost', script: 'weather/gone' },
    ])
    const warnings = result.plan.warnings.join('\n')
    assert.match(warnings, /pack "weather": the autoload name "clock" is taken/)
    assert.match(warnings, /pack "weather": autoload "ghost": there is no script "weather\/gone"/)
    // the pack.ts goes to the game like any script
    assert.ok(sb.exists('game/src/project-scripts/weather/pack.ts'))

    // switched off: listed as off, its autoloads do not run
    writeJson(path.join(sb.projectDir, 'packs.json'), { version: 1, packs: { weather: { enabled: false } } })
    sb.sync()
    assert.equal(sb.json('data/packs.json').packs[0].enabled, false)
    assert.deepEqual(sb.json('data/packs.json').packs[0].settings, { rain: 0.2 })
    assert.deepEqual(sb.json('data/autoloads.json').autoloads, [{ name: 'clock', script: 'autoload/clock' }])
  })

  test('no packs: an empty list; a pack.ts that is no definePack is warned about; a broken packs.json is an error', () => {
    const sb = sandbox()
    sb.script('a.ts')
    sb.sync()
    assert.deepEqual(sb.json('data/packs.json'), { version: 1, packs: [] })
    sb.script('odd/pack.ts')
    assert.match(sb.sync().plan.warnings.join('\n'), /scripts\/odd\/pack\.ts: a pack\.ts whose default export is not definePack/)
    fs.writeFileSync(path.join(sb.projectDir, 'packs.json'), '{ nope')
    assert.match(planSync({ projectDir: sb.projectDir, publicDir: sb.publicDir }).errors.join('\n'), /packs\.json: not valid JSON/)
  })
})

describe('resources', () => {
  const records = (extra = {}) => ({ version: 1, records: [{ id: 'sword', name: 'Sword', price: 30, junk: true, ...extra }, { id: 'potion' }, { name: 'no id' }, { id: 'sword', name: 'twice' }] })

  test('records are cleaned against the definition the scripts declare, and listed in data/resources.json', () => {
    const sb = sandbox()
    sb.script('res.ts', RESOURCES)
    writeJson(path.join(sb.projectDir, 'resources', 'demo.items.json'), records({ price: -4 }))
    const result = sb.sync()
    assert.equal(result.ok, true)
    assert.deepEqual(sb.json('data/resources.json'), { version: 1, resources: ['demo.items'] })
    const out = sb.json('data/resources/demo.items.json')
    assert.equal(out.version, 1)
    // the unknown field is dropped, a number is held to its minimum, a missing one takes the default, names default to the id,
    // records without an id are dropped and the first of a repeated id wins
    assert.deepEqual(out.records.map((r) => [r.id, r.name, r.price, r.note, 'junk' in r]), [
      ['sword', 'Sword', 0, '', false],
      ['potion', 'potion', 5, '', false],
    ])
    assert.equal(sb.check().ok, true)
  })

  test('a table nobody declares is copied as it is, with a warning; a table that is gone is removed', () => {
    const sb = sandbox()
    sb.script('a.ts')
    writeJson(path.join(sb.projectDir, 'resources', 'other.json'), { version: 1, records: [{ id: 'x', name: 'X', anything: 1 }, { nope: 1 }] })
    const result = sb.sync()
    assert.deepEqual(sb.json('data/resources/other.json').records, [{ id: 'x', name: 'X', anything: 1 }])
    assert.match(result.plan.warnings.join('\n'), /resources\/other\.json: no script declares the resource "other"/)

    fs.rmSync(path.join(sb.projectDir, 'resources', 'other.json'))
    const drift = sb.check().drift.map((a) => `${a.status} ${a.rel}`)
    assert.deepEqual(drift.sort(), ['stale data/resources/other.json', 'update data/resources.json'])
    sb.sync()
    assert.ok(!sb.exists('game/public/data/resources/other.json'))
    assert.deepEqual(sb.json('data/resources.json'), { version: 1, resources: [] })
  })

  test('scripts that cannot be read are warned about, and the records are copied as they are', () => {
    const sb = sandbox()
    sb.script('res.ts', RESOURCES)
    sb.script('broken.ts', 'export enum E { A }\n')
    writeJson(path.join(sb.projectDir, 'resources', 'demo.items.json'), records())
    const result = sb.sync()
    assert.match(result.plan.warnings.join('\n'), /scripts\/broken\.ts: .*enum/i)
    // the other script still declares the table, so it is cleaned
    assert.equal(sb.json('data/resources/demo.items.json').records[0].price, 30)
  })

  test('without scripts the records are copied with a note; invalid JSON is an error', () => {
    const sb = sandbox()
    writeJson(path.join(sb.projectDir, 'resources', 'free.json'), { records: [{ id: 'a', name: 'A' }] })
    const result = sb.sync()
    assert.match(result.plan.warnings.join('\n'), /there are no scripts that declare resources/)
    assert.equal(sb.json('data/resources/free.json').records.length, 1)
    fs.writeFileSync(path.join(sb.projectDir, 'resources', 'bad.json'), '{')
    assert.match(planSync({ projectDir: sb.projectDir, publicDir: sb.publicDir }).errors.join('\n'), /resources\/bad\.json: not valid JSON/)
  })
})
