import { describe, it, expect } from 'vitest'
import { cleanTerrainKinds, terrainKindNames, terrainTileKey, terrainTilesOf } from '../../../shared/terrain'
import { convertEditorMapToTiled } from '../../../shared/mapExport'
import type { EditorMap, TilesetInfo } from '../../../shared/mapTypes'
import type { SceneNode } from '../../../shared/sceneTree'
import { SCHEMA_VERSION } from '../../../shared/engine/types'

const TILESETS: TilesetInfo[] = [{ name: 'grass', fileName: 'grass.png', width: 64, height: 64 }]
const grass = { tilesetId: 'grass.png', x: 1, y: 0 }
const ice = { tilesetId: 'grass.png', x: 0, y: 1 }

describe('terrain kinds', () => {
  it('lists the painted tiles once each, most used first, and cleans the names', () => {
    const node = { data: { 0: grass, 1: grass, 2: ice, 5: grass } }
    expect(terrainTilesOf(node).map((t) => [t.key, t.count])).toEqual([
      ['grass.png:1,0', 3],
      ['grass.png:0,1', 1],
    ])
    expect(cleanTerrainKinds({ a: '  tall   grass ', b: '', c: 3 })).toEqual({ a: 'tall grass' })
    const nodes = [{ id: 't', type: 'terrain', name: 'terrain', kinds: { k1: 'ice', k2: 'tall grass', k3: 'ice' } }] as unknown as SceneNode[]
    expect(terrainKindNames(nodes)).toEqual(['ice', 'tall grass'])
  })

  it('exports the named kinds onto the terrain layer by gid (kind=terrain); unnamed terrain exports as before', () => {
    const terrain = { id: 't', type: 'terrain', name: 'terrain', data: { 0: grass, 1: ice, 3: grass } } as unknown as SceneNode
    const map = (node: SceneNode): EditorMap => ({ name: 'm', width: 2, height: 2, schemaVersion: SCHEMA_VERSION, nodes: [node] }) as unknown as EditorMap
    const plain = convertEditorMapToTiled(map(terrain), TILESETS).layers.find((l) => l.name === 'terrain')!
    expect(plain.properties ?? []).toEqual([])
    const named = { ...terrain, kinds: { [terrainTileKey(grass)]: 'tall grass' } } as unknown as SceneNode
    const layer = convertEditorMapToTiled(map(named), TILESETS).layers.find((l) => l.name === 'terrain')!
    const props = Object.fromEntries((layer.properties ?? []).map((p) => [p.name, p.value]))
    expect(props.kind).toBe('terrain')
    // grass (1,0) in a 2-column sheet = gid 2
    expect(JSON.parse(String(props.terrainKinds))).toEqual({ 2: 'tall grass' })
    expect(layer.data!.slice(0, 4)).toEqual([2, 3, 0, 2])
  })
})
