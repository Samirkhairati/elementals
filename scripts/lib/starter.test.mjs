import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { isLeftover, placedScenes, planStarter, reachableMaps, startMapOf, starterReadme, warpTargets, writeStarter } from './starter.mjs'

const warp = (map) => ({ type: 'warp', params: { map, x: 1, y: 1 } })

/** A small fake project: town warps to shop and (through a placed scene) to cave; cave warps to a map that is not there. */
function fakeProject() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'starter-'))
  const write = (rel, value) => {
    const file = path.join(dir, rel)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value))
  }
  write('maps/Town.json', { nodes: [{ type: 'entity', components: { Event: { states: [{ graph: { nodes: [warp('shop')] } }] } } }, { type: 'instance', scene: 'doors/cave-door' }] })
  write('maps/shop.json', { nodes: [warp('town')] })
  write('maps/cave.json', { nodes: [warp('lost-woods'), warp('garden')] })
  write('scenes/rooms/Garden.json', { map: { width: 4, height: 4 }, root: { type: 'group', children: [warp('shop')] } })
  write('maps/test-room.json', { nodes: [] })
  write('maps/town.json.bak', '{}')
  write('scenes/doors/cave-door.json', { root: { type: 'instance', scene: 'doors/inner' } })
  write('scenes/doors/inner.json', { nodes: [warp('cave')] })
  write('database.json', { switches: [] })
  write('graphics/a.png', 'png')
  write('graphics/.DS_Store', 'x')
  write('backups/old.json', '{}')
  return dir
}

test('leftovers, warps and placed scenes', () => {
  for (const name of ['a.bak', 'b.json.orig', 'c~', '.DS_Store', 'backups', '.~lock']) assert.ok(isLeftover(name), name)
  assert.ok(!isLeftover('map.json'))
  assert.deepEqual([...warpTargets({ a: [warp('x'), { b: warp('y') }], c: { type: 'warp', params: { map: '' } } })], ['x', 'y'])
  assert.deepEqual([...placedScenes([{ type: 'instance', scene: 's/a' }, { children: [{ type: 'instance', scene: 's/b' }] }])], ['s/a', 's/b'])
})

test('the maps reachable from the start map follow warps in events and in scenes placed (also inside scenes)', () => {
  const dir = fakeProject()
  assert.equal(startMapOf(dir), 'cave')
  assert.equal(startMapOf(dir, 'town'), 'town')
  const reach = reachableMaps(dir, 'town')
  assert.deepEqual(reach.maps.map((m) => m.id), ['town', 'cave', 'shop'])
  assert.deepEqual(reach.scenes, ['garden'])
  assert.deepEqual(reach.missing, ['lost-woods'])
  assert.deepEqual(reach.left, ['test-room'])
})

test('the copy holds the reachable maps, the rest of the data, no leftovers, and a README', () => {
  const dir = fakeProject()
  const plan = planStarter(dir, { start: 'town' })
  assert.deepEqual(plan.files, ['database.json', 'graphics/a.png', 'maps/Town.json', 'maps/cave.json', 'maps/shop.json', 'scenes/doors/cave-door.json', 'scenes/doors/inner.json', 'scenes/rooms/Garden.json'])
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'starter-out-')), 'copy')
  assert.deepEqual(writeStarter(dir, out, plan), { written: 9 })
  assert.ok(fs.existsSync(path.join(out, 'maps/cave.json')))
  assert.ok(!fs.existsSync(path.join(out, 'maps/test-room.json')))
  assert.ok(!fs.existsSync(path.join(out, 'backups')))
  const readme = fs.readFileSync(path.join(out, 'README.md'), 'utf8')
  assert.match(readme, /ELEMENTALS_PROJECT_DIR=/)
  assert.ok(readme.includes('--only town --only cave --only shop --maps-dir'))
  assert.ok(readme.includes('- `shop` (maps/shop.json)'))
  assert.equal(starterReadme(plan), readme)
  // the project itself is untouched
  assert.ok(fs.existsSync(path.join(dir, 'maps/test-room.json')))
})

test('it refuses a non-empty folder or one inside the project', () => {
  const dir = fakeProject()
  const plan = planStarter(dir, { start: 'town' })
  assert.throws(() => writeStarter(dir, path.join(dir, 'maps'), plan), /not empty/)
  assert.throws(() => writeStarter(dir, path.join(dir, 'copy'), plan), /inside the project/)
})
