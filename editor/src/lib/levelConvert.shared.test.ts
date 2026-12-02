import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { describeConversion, mapFileGameId, newLevel, planLevelConversion } from '../../../shared/levelConvert'
import { cleanSceneFile } from '../../../shared/scenes'
import { mapOfScene, mapSceneMapId } from '../../../shared/mapScene'
import { collectUsedTilesetIds, convertEditorMapToTiled } from '../../../shared/mapExport'
import type { EditorMap, TilesetInfo } from '../../../shared/mapTypes'

const levelsDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../project/scenes/maps')
const levelFiles = (dir: string): string[] =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? levelFiles(path.join(dir, e.name)) : e.name.endsWith('.json') ? [path.join(dir, e.name)] : []))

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

  // The promise of the command: the game gets the same maps. The project's levels were converted with it; each one, read as the
  // map it is and converted again, gives the same file back (opening and saving a level changes nothing) and the same Tiled map.
  it('gives every project level back the same, and the game the same map', () => {
    const files = fs.existsSync(levelsDir) ? levelFiles(levelsDir) : []
    for (const f of files) {
      const rel = path.relative(levelsDir, f).split(path.sep).join('/')
      const sceneId = `maps/${rel.replace(/\.json$/, '')}`
      const saved = JSON.parse(fs.readFileSync(f, 'utf8'))
      const map = mapOfScene(sceneId, cleanSceneFile(saved)!)! as EditorMap
      const [p] = planLevelConversion([{ path: rel, map }], [])
      expect(p.sceneId, rel).toBe(sceneId)
      expect(JSON.parse(JSON.stringify(p.file)), rel).toEqual(saved)
      const tilesets: TilesetInfo[] = collectUsedTilesetIds(map).map((id) => ({ id, name: id, imagePath: `../tilesets/${id}`, imageWidth: 512, imageHeight: 512, columns: 16, tileCount: 256 }) as unknown as TilesetInfo)
      const level = mapOfScene(p.sceneId, cleanSceneFile(JSON.parse(JSON.stringify(p.file)))!)!
      expect(convertEditorMapToTiled(level as EditorMap, tilesets), rel).toEqual(convertEditorMapToTiled(map, tilesets))
    }
  })
})

describe('newLevel', () => {
  it('is an empty level of the given size under maps/, with the layers and the Entities Node a new map gets', () => {
    const { id, file } = newLevel({ name: 'Deep Cave', width: 20, height: 15 }, ['maps/deep-cave'])
    expect(id).toBe('maps/deep-cave-2')
    expect(file.level).toEqual({ width: 20, height: 15 })
    expect(file.icon).toBe('map')
    expect(file.root.name).toBe('Deep Cave')
    const map = mapOfScene(id, cleanSceneFile(JSON.parse(JSON.stringify(file)))!)!
    expect(map.nodes.map((n) => [n.type, n.name])).toEqual([
      ['tile', 'ground'],
      ['tile', 'building'],
      ['tile', 'decorations'],
      ['terrain', 'terrain'],
      ['collision', 'collisions'],
      ['group', 'Entities'],
    ])
  })

  it('puts it in the folder it was made in and the folders typed before the name; keeps a resolution', () => {
    expect(newLevel({ name: 'caves/Deep Cave', width: 2, height: 2 }, [], 'world').id).toBe('maps/world/caves/deep-cave')
    const { file } = newLevel({ name: 'Title', width: 40, height: 23, pixelWidth: 1280, pixelHeight: 720 }, [])
    expect(file.level).toMatchObject({ width: 40, height: 23, pixelWidth: 1280, pixelHeight: 720 })
  })
})
