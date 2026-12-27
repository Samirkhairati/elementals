// Drawing a painted tile in the editor the Godot way (shared/tileset.ts, docs/tilesets.md): the tileset's atlas says where the
// tile is in its picture (16 px art is drawn scaled to the 32 px cell), its TileData how big it is (cells), where it draws
// (texture origin), its tint, its animation frame and the flips / turn of an alternative. Every place that draws tiles
// (the map canvas, previews, swatches) goes through `drawTile`.
//
// The tilesets' atlas and tile data are kept here by file name (`setTilesetLooks`, called wherever the tilesets are read), so
// the drawing code needs only a tile and its picture.

import { useSyncExternalStore } from 'react'
import {
  CELL,
  DEFAULT_ATLAS,
  alternativeOf,
  animationFrame,
  atlasRect,
  cellSeed,
  sizeOf,
  tileDrawBox,
  tileKey,
  type TileAtlas,
  type TileData,
} from '../../../shared/tileset'

export interface TilesetLook {
  atlas: TileAtlas
  tiles: Readonly<Record<string, TileData>>
  /** Some tile is animated: the canvas keeps redrawing layers that use this tileset. */
  animated: boolean
}

const PLAIN: TilesetLook = { atlas: DEFAULT_ATLAS, tiles: {}, animated: false }
let looks = new Map<string, TilesetLook>()
let version = 0
const listeners = new Set<() => void>()

/** The tilesets as read (atlas and tiles cleaned): what `drawTile` draws them with. */
export function setTilesetLooks(list: readonly { fileName: string; atlas?: TileAtlas; tiles?: Record<string, TileData> }[]): void {
  const next = new Map<string, TilesetLook>()
  for (const t of list) {
    if (!t.atlas && !t.tiles) continue
    const tiles = t.tiles ?? {}
    next.set(t.fileName, { atlas: t.atlas ?? DEFAULT_ATLAS, tiles, animated: Object.values(tiles).some((d) => !!d.animation) })
  }
  const same = next.size === looks.size && [...next].every(([k, v]) => {
    const old = looks.get(k)
    return !!old && old.atlas === v.atlas && old.tiles === v.tiles
  })
  if (same) return
  looks = next
  version++
  for (const l of listeners) l()
}

/** One tileset's atlas and tiles changed (the TileSet editor, before its change is saved): drawings follow at once. */
export function patchTilesetLook(fileName: string, atlas: TileAtlas, tiles: Record<string, TileData>): void {
  const next = new Map(looks)
  next.set(fileName, { atlas, tiles, animated: Object.values(tiles).some((d) => !!d.animation) })
  looks = next
  version++
  for (const l of listeners) l()
}

/** A tileset's atlas and tiles (plain 32 px tiles when it has none). */
export const tilesetLook = (tilesetId: string): TilesetLook => looks.get(tilesetId) ?? PLAIN

/** Whether a painted tile is an animated one. */
export const isAnimatedTile = (tile: DrawnTile): boolean => {
  const look = looks.get(tile.tilesetId)
  return !!look?.animated && !!look.tiles[tileKey(tile.x, tile.y)]?.animation
}

/** Changes each time the tilesets' looks change (so drawings redraw). */
export function useTilesetLooksVersion(): number {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => version,
    () => version,
  )
}

/** A painted tile: tileset, place in the picture, alternative. */
export interface DrawnTile {
  tilesetId: string
  x: number
  y: number
  alt?: number
}

// ── tints ─────────────────────────────────────────────────────────────────────────────────────────

const tinted = new WeakMap<CanvasImageSource, Map<string, HTMLCanvasElement>>()

/** The picture multiplied by a colour (its transparency kept), made once per picture and colour. */
export function tintedImage(img: HTMLImageElement | HTMLCanvasElement, color: string): CanvasImageSource {
  if (typeof document === 'undefined') return img
  let byColor = tinted.get(img)
  if (!byColor) tinted.set(img, (byColor = new Map()))
  const hit = byColor.get(color)
  if (hit) return hit
  const w = img instanceof HTMLImageElement ? img.naturalWidth : img.width
  const h = img instanceof HTMLImageElement ? img.naturalHeight : img.height
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const g = c.getContext('2d')
  if (!g) return img
  g.drawImage(img, 0, 0)
  g.globalCompositeOperation = 'multiply'
  g.fillStyle = color
  g.fillRect(0, 0, w, h)
  g.globalCompositeOperation = 'destination-in'
  g.drawImage(img, 0, 0)
  byColor.set(color, c)
  return c
}

// ── drawing ───────────────────────────────────────────────────────────────────────────────────────

/** Where a tile draws on the map (map pixels) and which part of its picture: what `drawTile` uses, for hit tests too. `cell`: the size of the layer's cells. */
export function tileDrawing(tile: DrawnTile, col: number, row: number, timeMs = 0, look: TilesetLook = tilesetLook(tile.tilesetId), cell = CELL) {
  const data = look.tiles[tileKey(tile.x, tile.y)]
  const frame = animationFrame(data, tile.x, tile.y, timeMs, cellSeed(col, row))
  const src = atlasRect(look.atlas, frame.x, frame.y, sizeOf(data))
  const box = tileDrawBox(data, col, row, cell)
  const alt = alternativeOf(data, tile.alt)
  const modulate = alt?.modulate ?? data?.modulate
  return { data, src, box, alt, modulate, z: alt?.z ?? data?.z ?? 0 }
}

export interface Box {
  x: number
  y: number
  w: number
  h: number
}

/**
 * A box with its edges on whole pixels of the canvas `m` draws on: tiles that share an edge then meet there. (At most zooms an edge
 * falls between two pixels, each tile covers a part of that pixel, and a line of what is behind them shows.) Null for a turned canvas.
 */
export function onPixels(m: Pick<DOMMatrix, 'a' | 'b' | 'c' | 'd' | 'e' | 'f'>): ((box: Box) => Box) | undefined {
  if (m.b !== 0 || m.c !== 0 || m.a === 0 || m.d === 0) return undefined
  const x = (v: number) => (Math.round(v * m.a + m.e) - m.e) / m.a
  const y = (v: number) => (Math.round(v * m.d + m.f) - m.f) / m.d
  return (box) => {
    const [left, top] = [x(box.x), y(box.y)]
    return { x: left, y: top, w: x(box.x + box.w) - left, h: y(box.y + box.h) - top }
  }
}

/**
 * Draws a painted tile at cell `col, row` of a layer of `cell` px cells: its picture part (the frame `timeMs` shows), scaled to its box, tinted,
 * flipped and turned. `bleed` widens plain tiles by a fraction of a pixel (thumbnails without seams); `snap` (`onPixels`) puts its edges on
 * whole pixels.
 */
export function drawTile(ctx: CanvasRenderingContext2D, img: HTMLImageElement | HTMLCanvasElement, tile: DrawnTile, col: number, row: number, timeMs = 0, bleed = 0, cell = CELL, snap?: (box: Box) => Box): void {
  const look = tilesetLook(tile.tilesetId)
  if (look === PLAIN && !tile.alt) {
    const own = { x: col * cell, y: row * cell, w: cell, h: cell }
    const at = snap ? snap(own) : own
    ctx.drawImage(img, tile.x * CELL, tile.y * CELL, CELL, CELL, at.x, at.y, at.w + bleed, at.h + bleed)
    return
  }
  const { src, box: own, alt, modulate } = tileDrawing(tile, col, row, timeMs, look, cell)
  const box = snap ? snap(own) : own
  const source = modulate ? tintedImage(img, modulate) : img
  if (!alt || (!alt.flipH && !alt.flipV && !alt.transpose)) {
    ctx.drawImage(source, src.x, src.y, src.w, src.h, box.x, box.y, box.w + bleed, box.h + bleed)
    return
  }
  // Flipped / turned inside its box: transpose swaps x and y (a mirror on the diagonal), then the flips.
  ctx.save()
  ctx.translate(box.x + box.w / 2, box.y + box.h / 2)
  ctx.scale(alt.flipH ? -1 : 1, alt.flipV ? -1 : 1)
  if (alt.transpose) ctx.transform(0, 1, 1, 0, 0, 0)
  const w = alt.transpose ? box.h : box.w
  const h = alt.transpose ? box.w : box.h
  ctx.drawImage(source, src.x, src.y, src.w, src.h, -w / 2, -h / 2, w, h)
  ctx.restore()
}

/** How often the brush picks a tile among others (Godot's probability; 1 when it has none). */
export function tileProbability(tile: DrawnTile): number {
  const look = looks.get(tile.tilesetId)
  const p = look?.tiles[tileKey(tile.x, tile.y)]?.probability
  return p === undefined ? 1 : p
}

/** Whether a tile is drawn the plain way (one cell, no tint, flip or frames): such tiles can be drawn in any order. */
export function isPlainTile(tile: DrawnTile): boolean {
  const look = looks.get(tile.tilesetId)
  if (!look) return !tile.alt
  const data = look.tiles[tileKey(tile.x, tile.y)]
  return !tile.alt && !data?.size && !data?.origin && !data?.z
}

let reachOf = { version: -1, reach: 0 }
/** How far (cells) a tile of any loaded tileset may draw outside its own cell: the margin the visible range needs. */
export function drawReach(): number {
  if (reachOf.version === version) return reachOf.reach
  let reach = 0
  for (const look of looks.values()) {
    for (const d of Object.values(look.tiles)) {
      const s = sizeOf(d)
      const o = d.origin ?? { x: 0, y: 0 }
      reach = Math.max(reach, s.w, s.h, Math.ceil(Math.abs(o.x) / CELL) + 1, Math.ceil(Math.abs(o.y) / CELL) + 1)
    }
  }
  reachOf = { version, reach }
  return reach
}
