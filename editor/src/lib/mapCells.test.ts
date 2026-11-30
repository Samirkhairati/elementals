import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import type { MapData } from '@/types/editor'
import { migrateMap } from '../../../shared/engine/migrate'
import { validateEditorMap } from '../../../shared/mapSchema'
import { cellAt, cellKey, cellPos } from '../../../shared/cellKeys'
import { usedCells } from '../../../shared/sceneCells'
import { walk, type SceneNode, type TileLayerNode } from '../../../shared/sceneTree'
import { toDiskMap, toEditorMap } from './mapCells'

const mapsDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../project/maps')
const mapFiles = (dir: string): string[] =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? mapFiles(path.join(dir, e.name)) : e.name.endsWith('.json') ? [path.join(dir, e.name)] : []))

const tile = (x: number) => ({ tilesetId: 'ts', x, y: 0 })
const layer = (data: Record<string, ReturnType<typeof tile>> | undefined): TileLayerNode => ({ id: 'L', type: 'tile', name: 'Ground', children: [], ...(data ? { data } : {}) })

describe('offset cells in the editor, map cells on disk', () => {
  it('opens map cells as offsets from the first tile and saves them back as they were', () => {
    const map: MapData = { name: 'm', fileName: 'm.json', folderPath: null, width: 4, height: 3, nodes: [layer({ 0: tile(1), 6: tile(2) })] }
    const open = toEditorMap(map)
    expect(open.nodes[0]).toMatchObject({ data: { '0,0': tile(1), '2,1': tile(2) }, cellAnchor: { x: 16, y: 32 } })
    expect(JSON.stringify(toDiskMap(open))).toBe(JSON.stringify(map))
    // Both are idempotent: the same map when there is nothing to do.
    expect(toEditorMap(open)).toBe(open)
    expect(toDiskMap(map)).toBe(map)
  })

  it('keeps a layer without data without data, and an empty one empty', () => {
    const map: MapData = { name: 'm', fileName: 'm.json', folderPath: null, width: 2, height: 2, nodes: [layer(undefined), { ...layer({}), id: 'E' }] }
    expect(JSON.stringify(toDiskMap(toEditorMap(map)))).toBe(JSON.stringify(map))
  })

  it('reads and writes a cell by column and row for both kinds of layer', () => {
    const onDisk = layer({ 6: tile(2) })
    const offsets = { ...layer({ '1,0': tile(2) }), cellAnchor: { x: 48, y: 64 } } // origin tile (1, 1)
    expect(cellAt(onDisk, 2, 1, 4)).toEqual(tile(2))
    expect(cellAt(offsets, 2, 1, 4)).toEqual(tile(2))
    expect(cellPos(offsets, '-2,-1', 4)).toEqual({ col: -1, row: 0 })
    expect(cellKey(offsets, 0, 0, 4)).toBe('-1,-1')
    expect(cellKey(onDisk, 5, 0, 4)).toBeNull()
    expect(usedCells(offsets, 4)).toEqual({ minCol: 2, minRow: 1, maxCol: 2, maxRow: 1, count: 1 })
  })

  const files = mapFiles(mapsDir)
  it('finds the project maps', () => expect(files.length).toBeGreaterThan(3))

  for (const file of files) {
    const name = path.relative(mapsDir, file)
    it(`round-trips ${name} unchanged and it still validates`, () => {
      const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as MapData
      const migrated = migrateMap(raw).value as MapData
      const open = toEditorMap(migrated)
      expect(JSON.stringify(toDiskMap(open))).toBe(JSON.stringify(migrated))
      // Every TileMap and StaticBody of the open map has offset cells.
      for (const { node } of walk(open.nodes as SceneNode[])) if (node.type === 'tile' || node.type === 'collision') expect(node.cellAnchor).toBeDefined()
      expect(validateEditorMap(open).errors).toEqual(validateEditorMap(migrated).errors)
    })
  }
})
