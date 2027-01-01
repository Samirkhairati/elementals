// What the Godot-style TileSet (shared/tileset.ts, docs/tilesets.md) becomes in an exported (Tiled) map, so the game gets
// everything the editor draws:
//   * the atlas: a tileset is written as the game sees it, 32 px tiles; a picture of other tiles is drawn bigger by the
//     game (`scaleX` / `scaleY` tileset properties: it makes a scaled copy of the texture when it loads the map);
//   * alternatives: Tiled's flip bits (H, V, diagonal = Godot's transpose); tints in the layer's `tileTints`;
//   * animations: Tiled's `tiles[].animation` (+ `animationMode`), stepped by game/src/world/animatedTiles.ts;
//   * custom data: the tileset's `tiles[].properties`; the game reads them under a cell (game/src/world/tileData.ts);
//   * big tiles, a texture origin, a z inside the layer, or a y-sorted layer: the tile is drawn as a picture object
//     (`kind=image`, property `tileset` + a crop) instead of a tile, its gid kept in the layer's `hiddenGids` for its data;
//   * a TileMap of 16 or 8 px cells: a layer of its own size (property `cellSize`) whose tilesets are listed once more with
//     tiles of that size (`name@16`, property `texture` = the real tileset), drawn by a tilemap of its own (world/fineMaps.ts);
//   * movement (slopes, ledges, climbs): the layer's `moves` property, a value per cell the tile covers (shared/tileMovement.ts);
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
import { turnTileMovement, type TileMovement } from './tileMovement.ts'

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

/** The name a tileset has in an exported map: its own, with the cell size of the TileMaps it is listed for when that is not 32. */
export const exportedTilesetName = (name: string, cell = CELL): string => (cell === CELL ? name : `${name}@${cell}`)

/** A tileset as the exported map lists it (tiles of `cell` px; a picture of tiles of another size is scaled by the game). */
export function exportTileset(ts: TilesetInfo, firstgid: number, cell = CELL): TiledTileset & { tiles?: TiledTile[]; properties?: TiledProperty[] } {
  const atlas = ts.atlas ?? DEFAULT_ATLAS
  const scale = atlasScale(atlas, cell)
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
  const properties: TiledProperty[] = []
  if (cell !== CELL) properties.push({ name: 'texture', type: 'string', value: ts.name })
  if (scale.x !== 1 || scale.y !== 1) properties.push({ name: 'scaleX', type: 'float', value: scale.x }, { name: 'scaleY', type: 'float', value: scale.y })
  return {
    columns: cols,
    firstgid,
    image: ts.fileName,
    imageheight: Math.round(ts.height * scale.y),
    imagewidth: Math.round(ts.width * scale.x),
    margin: Math.round(atlas.margin.x * scale.x),
    name: exportedTilesetName(ts.name, cell),
    spacing: Math.round(atlas.separation.x * scale.x),
    tilecount: cols * rows,
    tileheight: cell,
    tilewidth: cell,
    ...(tiles.length ? { tiles } : {}),
    ...(properties.length ? { properties } : {}),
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
  /** How it moves who walks there, and the cells of its layer it covers. */
  movement?: { value: TileMovement; cells: { col: number; row: number }[] }
}

/** The cells (of `cell` px) whose middle a box in map pixels covers. */
function cellsUnder(box: { x: number; y: number; w: number; h: number }, cell: number): { col: number; row: number }[] {
  const out: { col: number; row: number }[] = []
  const from = (v: number) => Math.ceil(v / cell - 0.5)
  for (let row = from(box.y); (row + 0.5) * cell < box.y + box.h; row++) for (let col = from(box.x); (col + 0.5) * cell < box.x + box.w; col++) out.push({ col, row })
  return out
}

/** The object of a tile drawn as a picture (game/src/world/imageLayers.ts reads `tileset` + the crop). */
function pictureObject(ts: TilesetInfo, tile: EditorTile, data: TileData | undefined, col: number, row: number, opts: { id: number; z: number; ySort: boolean; cell: number }): TiledObject {
  const atlas = ts.atlas ?? DEFAULT_ATLAS
  const scale = atlasScale(atlas, opts.cell)
  const alt = alternativeOf(data, tile.alt)
  const src = atlasRect(atlas, tile.x, tile.y, sizeOf(data))
  const box = tileDrawBox(data, col, row, opts.cell)
  // It sorts with the characters by the bottom of its cell, moved by its y-sort origin.
  const sortY = (row + 1) * opts.cell + ((data?.ySortOrigin ?? 0) * opts.cell) / CELL
  const properties: TiledProperty[] = [
    { name: 'tileset', type: 'string', value: exportedTilesetName(ts.name, opts.cell) },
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
 * tiles with the characters, so every tile is a picture. `collision`: the layer's Collision is on. `cell`: the size of the
 * layer's cells, which `col`, `row` count.
 */
export function exportCell(
  ts: TilesetInfo,
  firstgid: number,
  tile: EditorTile,
  col: number,
  row: number,
  opts: { ySorted: boolean; collision: boolean; nextObjectId: () => number; cell?: number },
): CellExport {
  const cell = opts.cell ?? CELL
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
  if (asPicture) out.picture = pictureObject(ts, tile, data, col, row, { id: opts.nextObjectId(), z, ySort: opts.ySorted, cell })
  else {
    out.gid = (dataGid | (alt?.flipH ? FLIP_H : 0) | (alt?.flipV ? FLIP_V : 0) | (alt?.transpose ? FLIP_D : 0)) >>> 0
    const tint = alt?.modulate ?? data?.modulate
    if (tint) out.tint = tint
  }
  // A layer whose Collision is off is only drawn: its tiles do not move anyone either.
  const movement = opts.collision ? data?.movement : undefined
  if (movement) out.movement = { value: turnTileMovement(movement, alt), cells: cellsUnder(tileDrawBox(data, col, row, cell), cell) }
  // A ledge is solid by itself: only a hop gets over it.
  const c = opts.collision ? (data?.collision ?? (movement?.kind === 'ledge' ? 'full' : undefined)) : undefined
  if (c === 'full') {
    // The whole tile: its cell, or the box it draws in when that is not the one cell.
    if (!big && !(origin && (origin.x || origin.y))) out.solid = true
    else {
      const b = tileDrawBox(data, col, row, cell)
      out.polygons.push([{ x: b.x, y: b.y }, { x: b.x + b.w, y: b.y }, { x: b.x + b.w, y: b.y + b.h }, { x: b.x, y: b.y + b.h }])
    }
  } else if (c) {
    const b = tileDrawBox(data, col, row, cell)
    const k = cell / CELL
    // Turned with the picture of an alternative: transpose (swap x and y), then the flips, inside the drawn box.
    const turn = (at: { x: number; y: number }) => {
      const p = { x: at.x * k, y: at.y * k }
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

/**
 * Solid cells smaller than a tile as boxes in map pixels (the `collision` tile layer only holds whole 32 px tiles), merged into
 * as few as a simple sweep finds: runs along a row, then equal runs of the rows below. `cells`: `"col,row"` keys.
 */
export function solidCellBoxes(cells: ReadonlySet<string>, cell: number): { x: number; y: number }[][] {
  const left = new Set(cells)
  const at = [...cells].map((k) => k.split(',').map(Number) as [number, number]).sort((a, b) => a[1] - b[1] || a[0] - b[0])
  const out: { x: number; y: number }[][] = []
  for (const [col, row] of at) {
    if (!left.has(`${col},${row}`)) continue
    let w = 1
    while (left.has(`${col + w},${row}`)) w++
    let h = 1
    const full = (r: number) => Array.from({ length: w }, (_, i) => left.has(`${col + i},${r}`)).every(Boolean)
    while (full(row + h)) h++
    for (let r = row; r < row + h; r++) for (let c = col; c < col + w; c++) left.delete(`${c},${r}`)
    const [x0, y0, x1, y1] = [col * cell, row * cell, (col + w) * cell, (row + h) * cell]
    out.push([{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }])
  }
  return out
}
