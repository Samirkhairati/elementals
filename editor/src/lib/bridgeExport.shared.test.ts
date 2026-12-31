import { describe, expect, it } from 'vitest'
import { convertEditorMapToTiled } from '../../../shared/mapExport'
import { validateTiledMap } from '../../../shared/mapSchema'
import type { EditorMap, TilesetInfo } from '../../../shared/mapTypes'
import { SCHEMA_VERSION } from '../../../shared/engine/types'

const deck: TilesetInfo = {
  name: 'deck',
  fileName: 'deck.png',
  width: 64,
  height: 32,
  tiles: { '1,0': { collision: 'full' }, '0,0': { movement: { kind: 'slope', up: 'right', rise: 16 } } },
}
const cells = (...at: [number, { x: number; y: number }][]) => Object.fromEntries(at.map(([i, t]) => [i, { tilesetId: 'deck.png', ...t }]))
const prop = (props: { name: string; value: unknown }[] | undefined, name: string) => props?.find((p) => p.name === name)?.value

/** A bridge at the tile (1, 1) of a 6 x 4 map, holding `children`, in a y-sorted Node. */
const mapWith = (children: unknown[], extra: unknown[] = []): EditorMap =>
  ({
    name: 'm',
    width: 6,
    height: 4,
    schemaVersion: SCHEMA_VERSION,
    nodes: [
      ...extra,
      {
        id: 'sorted', type: 'group', name: 'Sorted', ySort: true,
        children: [{ id: 'bridge', type: 'entity', name: 'Bridge', x: 48, y: 64, components: { Transform: { x: 48, y: 64 }, Bridge: { width: 96, height: 32, offsetX: 32, offsetY: 0, left: 'end', right: 'end', top: 'rail', bottom: 'drop', level: 2 } }, children }],
      },
    ],
  }) as unknown as EditorMap

describe('the export of a bridge', () => {
  const planks = { id: 'planks', type: 'tile', name: 'planks', children: [], data: cells([7, { x: 0, y: 0 }], [8, { x: 1, y: 0 }]) }

  it('says on which bridge a layer inside its node is, and does not y-sort the deck with what is around it', () => {
    const tiled = convertEditorMapToTiled(mapWith([planks]), [deck])
    const layer = tiled.layers.find((l) => l.name === 'planks')!
    expect(prop(layer.properties, 'bridge')).toBe('bridge')
    expect(layer.data!.filter(Boolean)).toHaveLength(2) // y-sorted tiles would be pictures
    expect(validateTiledMap(tiled).ok).toBe(true)
  })

  it("a solid tile of the deck blocks on the bridge only: its box from the bridge's anchor, not the ground's collision", () => {
    const tiled = convertEditorMapToTiled(mapWith([planks]), [deck])
    expect(tiled.layers.map((l) => l.name)).not.toContain('collision')
    const bridge = tiled.entities!.find((e) => e.id === 'bridge')!
    expect(bridge.components.Bridge).toMatchObject({ level: 2, bottom: 'drop', solids: [[{ x: 16, y: -32 }, { x: 48, y: -32 }, { x: 48, y: 0 }, { x: 16, y: 0 }]] })
  })

  it('a StaticBody of the map inside the node blocks on the bridge too', () => {
    const body = { id: 'body', type: 'collision', name: 'Rocks', children: [], data: { 9: { x: 0, y: 0, tilesetId: '__collision__' } } }
    const tiled = convertEditorMapToTiled(mapWith([body]), [deck])
    expect(tiled.layers.map((l) => l.name)).not.toContain('collision')
    const solids = tiled.entities!.find((e) => e.id === 'bridge')!.components.Bridge!.solids as { x: number; y: number }[][]
    expect(solids).toHaveLength(1)
    expect(Math.min(...solids[0].map((p) => p.x))).toBe(48)
  })

  it('a ground tile below the bridge keeps its collision and its movement; the deck writes no movement', () => {
    const ground = { id: 'ground', type: 'tile', name: 'ground', children: [], data: cells([8, { x: 1, y: 0 }], [13, { x: 0, y: 0 }]) }
    const tiled = convertEditorMapToTiled(mapWith([planks], [ground]), [deck])
    expect(tiled.layers.find((l) => l.name === 'collision')!.data![8]).toBeGreaterThan(0)
    expect(prop(tiled.layers.find((l) => l.name === 'ground')!.properties, 'bridge')).toBeUndefined()
    const moves = JSON.stringify(tiled)
    expect(moves).toContain('slope')
    const without = JSON.stringify(convertEditorMapToTiled(mapWith([planks]), [deck]))
    expect(without).not.toContain('slope')
  })
})
