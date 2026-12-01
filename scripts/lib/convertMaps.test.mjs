import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { applyPlan, planProject, runCli } from './convertMaps.mjs'

const map = (name) => ({ name, width: 2, height: 1, schemaVersion: 12, nodes: [{ id: 't', type: 'tile', name: 'floor', data: { '1': { tilesetId: 'a.png', x: 0, y: 0 } }, children: [] }] })

function project() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'convert-maps-'))
  const write = (rel, v) => {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true })
    fs.writeFileSync(path.join(dir, rel), JSON.stringify(v))
  }
  write('maps/town.json', map('Town'))
  write('maps/caves/Deep Cave.json', map('Deep'))
  write('maps/taken.json', map('Taken'))
  write('scenes/maps/taken.json', { kind: 'node', root: { id: 'r', type: 'group', name: 'R', children: [] } })
  return dir
}

test('a dry run plans and writes nothing', () => {
  const dir = project()
  const lines = []
  assert.equal(runCli(['--project', dir], { log: (l) => lines.push(l) }), 0)
  assert.ok(lines.some((l) => l.includes('maps/caves/Deep Cave.json  ->  scenes/maps/caves/Deep Cave.json  (game id deep-cave)')))
  assert.ok(lines.some((l) => l.startsWith('skip') && l.includes('taken.json') && l.includes('already exists')))
  assert.ok(lines.some((l) => l.startsWith('Dry run')))
  assert.ok(fs.existsSync(path.join(dir, 'maps/town.json')))
  assert.ok(!fs.existsSync(path.join(dir, 'scenes/maps/town.json')))
})

test('--write writes the level scenes, removes the maps and the folders they leave empty, keeps what it skipped', () => {
  const dir = project()
  runCli(['--project', dir, '--write'], { log: () => {} })
  const town = JSON.parse(fs.readFileSync(path.join(dir, 'scenes/maps/town.json'), 'utf8'))
  assert.deepEqual(town.level, { width: 2, height: 1 })
  assert.equal(town.root.name, 'Town')
  assert.ok(fs.existsSync(path.join(dir, 'scenes/maps/caves/Deep Cave.json')))
  assert.ok(!fs.existsSync(path.join(dir, 'maps/town.json')))
  assert.ok(!fs.existsSync(path.join(dir, 'maps/caves')))
  // the one whose scene exists stays a map
  assert.ok(fs.existsSync(path.join(dir, 'maps/taken.json')))
  assert.equal(planProject(dir).length, 1)
})

test('--only converts one map, by game id', () => {
  const dir = project()
  runCli(['--project', dir, '--write', '--only', 'deep-cave'], { log: () => {} })
  assert.ok(fs.existsSync(path.join(dir, 'maps/town.json')))
  assert.ok(!fs.existsSync(path.join(dir, 'maps/caves/Deep Cave.json')))
  assert.deepEqual(applyPlan(dir, []), [])
})
