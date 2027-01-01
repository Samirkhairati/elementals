import { test, describe, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { STATUS, applyPlan, planSync, syncAssets } from './assets.mjs'
import { makeTmpDir, writeJson } from './test-helpers.mjs'

const roots = []
afterEach(() => {
  while (roots.length) fs.rmSync(roots.pop(), { recursive: true, force: true })
})

function sandbox(files, audioJson) {
  const root = makeTmpDir('elementals-audio-')
  roots.push(root)
  const projectDir = path.join(root, 'project')
  const publicDir = path.join(root, 'game', 'public')
  fs.mkdirSync(publicDir, { recursive: true })
  writeJson(path.join(projectDir, 'database.json'), { version: 1, switches: [], variables: [] })
  for (const [rel, text] of Object.entries(files)) {
    const full = path.join(projectDir, 'audio', rel)
    fs.mkdirSync(path.dirname(full), { recursive: true })
    fs.writeFileSync(full, text)
  }
  if (audioJson) writeJson(path.join(projectDir, 'audio.json'), audioJson)
  return { projectDir, publicDir }
}

describe('the sounds in the asset sync', () => {
  test('copies every sound and lists it with its settings, the best format first', () => {
    const sb = sandbox({ 'sfx/door.mp3': 'mp3!', 'sfx/door.ogg': 'ogg', 'music/town.ogg': 'town', 'notes.txt': 'no sound' }, { sounds: { 'music/town': { loopStart: 2, loopEnd: 9 } }, footsteps: { other: ['sfx/door'] } })
    const { applied } = syncAssets({ ...sb, write: true })
    const manifest = JSON.parse(fs.readFileSync(path.join(sb.publicDir, 'data/audio.json'), 'utf8'))
    assert.deepEqual(manifest.sounds.map((s) => [s.id, s.group, s.loop, s.files]), [
      ['music/town', 'music', true, ['audio/music/town.ogg']],
      ['sfx/door', 'sounds', false, ['audio/sfx/door.ogg', 'audio/sfx/door.mp3']],
    ])
    assert.deepEqual([manifest.sounds[0].loopStart, manifest.sounds[0].loopEnd, manifest.sounds[1].bytes], [2, 9, 3])
    assert.deepEqual(manifest.footsteps.other, ['sfx/door'])
    assert.equal(fs.readFileSync(path.join(sb.publicDir, 'audio/sfx/door.ogg'), 'utf8'), 'ogg')
    assert.equal(applied.some((a) => a.rel.includes('notes')), false)
    assert.equal(syncAssets(sb).drift.length, 0)
  })

  test('takes a removed sound out of the game', () => {
    const sb = sandbox({ 'sfx/door.ogg': 'a', 'sfx/bell.ogg': 'b' })
    applyPlan(planSync(sb), sb)
    fs.rmSync(path.join(sb.projectDir, 'audio/sfx/door.ogg'))
    const stale = planSync(sb).actions.filter((a) => a.status === STATUS.STALE)
    assert.deepEqual(stale.map((a) => a.rel), ['audio/sfx/door.ogg'])
    applyPlan(planSync(sb), sb)
    assert.deepEqual(fs.readdirSync(path.join(sb.publicDir, 'audio/sfx')), ['bell.ogg'])
  })

  test('reports a sound the settings name that is not there, and damaged settings', () => {
    const sb = sandbox({}, { sounds: { 'sfx/gone': { volume: 0.5 } } })
    assert.match(planSync(sb).warnings.join('\n'), /no sound "sfx\/gone"/)
    fs.writeFileSync(path.join(sb.projectDir, 'audio.json'), '{')
    assert.match(planSync(sb).errors.join('\n'), /audio\.json: not valid JSON/)
  })
})
