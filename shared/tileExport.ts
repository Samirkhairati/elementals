// What the Godot-style TileSet (shared/tileset.ts, docs/tilesets.md) becomes in an exported (Tiled) map, so the game gets
// everything the editor draws:
//   * the atlas: a tileset is written as the game sees it, 32 px tiles; a picture of other tiles is drawn bigger by the
//     game (`scaleX` / `scaleY` tileset properties: it makes a scaled copy of the texture when it loads the map);
//   * alternatives: Tiled's flip bits (H, V, diagonal = Godot's transpose); tints in the layer's `tileTints`;
//   * animations: Tiled's `tiles[].animation` (+ `animationMode`), stepped by game/src/world/animatedTiles.ts;
//   * custom data: the tileset's `tiles[].properties`; the game reads them under a cell (game/src/world/tileData.ts);
//   * big tiles, a texture origin, a z inside the layer, or a y-sorted layer: the tile is drawn as a picture object
//     (`kind=image`, property `tileset` + a crop) instead of a tile, its gid kept in the layer's `hiddenGids` for its data;
//   * collision: `full` tiles join the `collision` tile layer, polygons become a `kind=collision` object group.
// Pure; type-strippable.

import type { EditorTile, TiledObject, TiledProperty, TiledTileset, TilesetInfo } from './mapTypes.ts'
import {
  CELL,
  DEFAULT_ATLAS,
  alternativeOf,
  atlasGrid,
  atlasRect,
  atlasScale,
  sizeOf,
  tileDrawBox,
  tileKey,
  type TileData,
  type TileDataValue,
} from './tileset.ts'

/** Tiled's gid flags. */
export const FLIP_H = 0x80000000
export const FLIP_V = 0x40000000
export const FLIP_D = 0x20000000
/** The gid without its flip bits. */
export const gidOf = (raw: number): number => (raw >>> 0) & 0x1fffffff

const propType = (v: TileDataValue): TiledProperty['type'] => (typeof v === 'boolean' ? 'bool' : typeof v === 'string' ? 'string' : Number.isInteger(v) ? 'int' : 'float')

interface TiledTile {
  id: number
  animation?: { tileid: number; duration: number }[]
  properties?: TiledProperty[]
}

/** A tileset as the exported map lists it (tiles of 32 px; a picture of smaller tiles is scaled by the game). */
export function exportTileset(ts: TilesetInfo, firstgid: number): TiledTileset & { tiles?: TiledTile[]; properties?: TiledProperty[] } {
  const atlas = ts.atlas ?? DEFAULT_ATLAS
  const scale = atlasScale(atlas)
  const { cols, rows } = atlasGrid(atlas, ts.width, ts.height)
  const tiles: TiledTile[] = []
  for (const [key, data] of Object.entries(ts.tiles ?? {})) {
    const [x, y] = key.split(',').map(Number)
    if (!(x >= 0 && y >= 0 && x < cols && y < rows)) continue
    const tile: TiledTile = { id: y * cols + x }
    const a = data.animation
    if (a) {
      const fcols = a.columns > 0 ? a.columns : a.frames
      const size = sizeOf(data)
      const duration = Math.max(1, Math.round(1000 / a.fps))
      tile.animation = Array.from({ length: a.frames }, (_, i) => {
        const fx = x + (i % fcols) * size.w
        const fy = y + Math.floor(i / fcols) * size.h
        return { tileid: fy * cols + fx, duration }
      }).filter((f) => f.tileid < cols * rows)
    }
    const props: TiledProperty[] = Object.entries(data.data ?? {}).map(([name, value]) => ({ name, type: propType(value), value }))
    if (a?.mode === 'random') props.push({ name: 'animationMode', type: 'string', value: 'random' })
    if (props.length) tile.properties = props
    if (tile.animation || tile.properties) tiles.push(tile)
  }
  const scaled = scale.x !== 1 || scale.y !== 1
  return {
    columns: cols,
    firstgid,
    image: ts.fileName,
    imageheight: Math.round(ts.height * scale.y),
    imagewidth: Math.round(ts.width * scale.x),
    margin: Math.round(atlas.margin.x * scale.x),
    name: ts.name,
    spacing: Math.round(atlas.separation.x * scale.x),
    tilecount: cols * rows,
    tileheight: CELL,
    tilewidth: CELL,
    ...(tiles.length ? { tiles } : {}),
    ...(scaled ? { properties: [{ name: 'scaleX', type: 'float', value: scale.x }, { name: 'scaleY', type: 'float', value: scale.y }] } : {}),
  }
}

/** How one painted cell of a TileMap goes out. */
export interface CellExport {
  /** Its gid with flip bits (0 when it is drawn as a picture instead). */
  gid: number
  /** The plain gid (its tile data), also for a cell drawn as a picture. */
  dataGid: number
  tint?: string
  /** Drawn as a picture object (big tile, texture origin, z, y-sorted layer). */
  picture?: TiledObject
  /** Its collision: the whole cell, and / or polygons in map pixels. */
  solid: boolean
  polygons: { x: number; y: number }[][]
}

/** The object of a tile drawn as a picture (game/src/world/imageLayers.ts reads `tileset` + the crop). */
function pictureObject(ts: TilesetInfo, tile: EditorTile, data: TileData | undefined, col: number, row: number, opts: { id: number; z: number; ySort: boolean }): TiledObject {
  const atlas = ts.atlas ?? DEFAULT_ATLAS
  const scale = atlasScale(atlas)
  const alt = alternativeOf(data, tile.alt)
  const src = atlasRect(atlas, tile.x, tile.y, sizeOf(data))
  const box = tileDrawBox(data, col, row)
  // It sorts with the characters by the bottom of its cell, moved by its y-sort origin.
  const sortY = (row + 1) * CELL + (data?.ySortOrigin ?? 0)
  const properties: TiledProperty[] = [
    { name: 'tileset', type: 'string', value: ts.name },
    { name: 'cropX', type: 'int', value: Math.round(src.x * scale.x) },
    { name: 'cropY', type: 'int', value: Math.round(src.y * scale.y) },
    { name: 'cropW', type: 'int', value: Math.round(src.w * scale.x) },
    { name: 'cropH', type: 'int', value: Math.round(src.h * scale.y) },
    { name: 'originY', type: 'float', value: box.h > 0 ? (sortY - box.y) / box.h : 1 },
  ]
  if (opts.z) properties.push({ name: 'z', type: 'int', value: opts.z })
  if (opts.ySort) properties.push({ name: 'ySort', type: 'bool', value: true })
  if (alt?.flipH) properties.push({ name: 'flipX', type: 'bool', value: true })
  if (alt?.flipV) properties.push({ name: 'flipY', type: 'bool', value: true })
  const tint = alt?.modulate ?? data?.modulate
  if (tint) properties.push({ name: 'tint', type: 'string', value: tint })
  return { id: opts.id, name: `${ts.name} ${tile.x},${tile.y}`, type: 'image', x: box.x + box.w / 2, y: sortY, width: 0, height: 0, rotation: 0, visible: true, properties }
}

/**
 * One painted cell: its gid (with flips), tint, collision, or the picture it is drawn as. `ySorted`: the layer sorts its
 * tiles with the characters, so every tile is a picture. `collision`: the layer's Collision is on.
 */
export function exportCell(
  ts: TilesetInfo,
  firstgid: number,
  tile: EditorTile,
  col: number,
  row: number,
  opts: { ySorted: boolean; collision: boolean; nextObjectId: () => number },
): CellExport {
  const atlas = ts.atlas ?? DEFAULT_ATLAS
  const { cols } = atlasGrid(atlas, ts.width, ts.height)
  const data = ts.tiles?.[tileKey(tile.x, tile.y)]
  const alt = alternativeOf(data, tile.alt)
  const dataGid = firstgid + tile.y * cols + tile.x
  const size = sizeOf(data)
  const origin = data?.origin
  const z = (data?.z ?? 0) + (alt?.z ?? 0)
  const big = size.w > 1 || size.h > 1
  const asPicture = opts.ySorted || big || !!(origin && (origin.x || origin.y)) || z !== 0
  const out: CellExport = { gid: 0, dataGid, solid: false, polygons: [] }
  if (asPicture) out.picture = pictureObject(ts, tile, data, col, row, { id: opts.nextObjectId(), z, ySort: opts.ySorted })
  else {
    out.gid = (dataGid | (alt?.flipH ? FLIP_H : 0) | (alt?.flipV ? FLIP_V : 0) | (alt?.transpose ? FLIP_D : 0)) >>> 0
    const tint = alt?.modulate ?? data?.modulate
    if (tint) out.tint = tint
  }
  const c = opts.collision ? data?.collision : undefined
  if (c === 'full') {
    // The whole tile: its cell, or the box it draws in when that is not the one cell.
    if (!big && !(origin && (origin.x || origin.y))) out.solid = true
    else {
      const b = tileDrawBox(data, col, row)
      out.polygons.push([{ x: b.x, y: b.y }, { x: b.x + b.w, y: b.y }, { x: b.x + b.w, y: b.y + b.h }, { x: b.x, y: b.y + b.h }])
    }
  } else if (c) {
    const b = tileDrawBox(data, col, row)
    // Turned with the picture of an alternative: transpose (swap x and y), then the flips, inside the drawn box.
    const turn = (p: { x: number; y: number }) => {
      let { x, y } = alt?.transpose ? { x: (p.y * b.w) / b.h, y: (p.x * b.h) / b.w } : p
      if (alt?.flipH) x = b.w - x
      if (alt?.flipV) y = b.h - y
      return { x: b.x + x, y: b.y + y }
    }
    for (const poly of c.polygons) out.polygons.push(poly.map(turn))
  }
  return out
}

/** A polygon in map pixels as a Tiled collision object (x / y = its first point). */
export function polygonObject(points: { x: number; y: number }[], id: number): TiledObject {
  const [first] = points
  return { id, name: '', type: '', x: first.x, y: first.y, width: 0, height: 0, rotation: 0, visible: true, polygon: points.map((p) => ({ x: p.x - first.x, y: p.y - first.y })) }
}
