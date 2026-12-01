import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { describeConversion, mapFileGameId, planLevelConversion } from '../../../shared/levelConvert'
import { cleanSceneFile } from '../../../shared/scenes'
import { mapOfScene, mapSceneMapId } from '../../../shared/mapScene'
import { collectUsedTilesetIds, convertEditorMapToTiled } from '../../../shared/mapExport'
import type { EditorMap, TilesetInfo } from '../../../shared/mapTypes'

const mapsDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../project/maps')
const mapFiles = (dir: string): string[] =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? mapFiles(path.join(dir, e.name)) : e.name.endsWith('.json') ? [path.join(dir, e.name)] : []))

const small = { name: 'Cave', width: 2, height: 2, schemaVersion: 12, nodes: [{ id: 't', type: 'tile', name: 'floor', data: { '0': { tilesetId: 'a.png', x: 0, y: 0 } }, children: [] }] }

describe('planLevelConversion', () => {
  it('puts each map under maps/ of the scenes, keeping its folders and its game id', () => {
    const plan = planLevelConversion(
      [
        { path: 'town.json', map: small },
        { path: 'caves/Deep Cave.json', map: small },
      ],
      []
    )
    expect(plan.map((p) => [p.from, p.sceneId, p.gameId])).toEqual([
      ['caves/Deep Cave.json', 'maps/caves/Deep Cave', 'deep-cave'],
      ['town.json', 'maps/town', 'town'],
    ])
    for (const p of plan) expect(mapSceneMapId(p.sceneId)).toBe(p.gameId)
    expect(plan[1].file?.level).toEqual({ width: 2, height: 2 })
    expect(plan[1].file?.icon).toBe('map')
  })

  it('makes a name that cannot be a scene id file-safe (the game id stays)', () => {
    const [p] = planLevelConversion([{ path: 'Rock & Roll.json', map: small }], [])
    expect(p.sceneId).toBe('maps/rock-roll')
    expect(p.gameId).toBe(mapFileGameId('Rock & Roll.json'))
    expect(mapSceneMapId(p.sceneId)).toBe(p.gameId)
  })

  it('leaves a map alone when its scene exists, another map takes it, or it cannot be read', () => {
    const plan = planLevelConversion(
      [
        { path: 'a.json', map: small },
        { path: 'b.json', map: small },
        { path: 'B.json', map: small },
        { path: 'c.json', map: 'nope' },
      ],
      ['maps/a']
    )
    expect(plan.map((p) => [p.from, !!p.file, !!p.problem])).toEqual([
      ['a.json', false, true],
      ['b.json', true, false],
      ['B.json', true, false],
      ['c.json', false, true],
    ])
    expect(describeConversion(plan)).toBe('2 maps become level scenes, 2 maps are left as they are')
  })

  it('reports two maps that would become the same scene', () => {
    const plan = planLevelConversion(
      [
        { path: 'x/y.json', map: small },
        { path: 'x/y.JSON', map: small },
      ],
      []
    )
    expect(plan.filter((p) => p.problem)).toHaveLength(1)
  })

  // The promise of the command: the game gets the same maps. Every project map, converted, written, read back and exported,
  // gives the Tiled map the map itself gives.
  it('exports every project map the same after converting it', () => {
    const files = mapFiles(mapsDir)
    const maps = files.map((f) => ({ path: path.relative(mapsDir, f).split(path.sep).join('/'), map: JSON.parse(fs.readFileSync(f, 'utf8')) as EditorMap }))
    const plan = planLevelConversion(maps, [])
    expect(plan.every((p) => p.file)).toBe(true)
    for (const p of plan) {
      const original = maps.find((m) => m.path === p.from)!.map
      const tilesets: TilesetInfo[] = collectUsedTilesetIds(original).map((id) => ({ id, name: id, imagePath: `../tilesets/${id}`, imageWidth: 512, imageHeight: 512, columns: 16, tileCount: 256 }) as unknown as TilesetInfo)
      const read = cleanSceneFile(JSON.parse(JSON.stringify(p.file)))!
      const level = mapOfScene(p.sceneId, read)!
      expect(convertEditorMapToTiled(level as EditorMap, tilesets), p.from).toEqual(convertEditorMapToTiled(original, tilesets))
    }
  })
})
