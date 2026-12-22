// Shared parts of the autotile generators: the 47-tile template, the outline of a blob tile, writing a tileset.
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { fileURLToPath } from 'node:url'
import { encodePng } from '../../../shared/pngEncode.ts'
import { cleanAutotileSets } from '../../../shared/autotile.ts'
import { cleanTilesetMeta } from '../../../shared/tileset.ts'

export const SKILL_DIR = path.dirname(fileURLToPath(import.meta.url))
export const REPO = path.resolve(SKILL_DIR, '../../..')
/** The tile size of a set unless it says otherwise (`size`: 16 for a half-grid set). */
export const S = 32
export const COLS = 12
/** The template: 47 slots of a 12 x 4 grid, each with the sides and corners it joins on (slot 9,1 is empty). */
export const TEMPLATE = JSON.parse(fs.readFileSync(path.join(SKILL_DIR, 'template.json'), 'utf8'))
export const isFull = (bits) => bits.length === 8
/** Margins of the cliff sets. An overlay using at least these sits inside the cliff's rim. */
export const CLIFF_MARGINS = { side: 6, north: 6, south: 8 }

export const hex = (h, a = 255) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)).concat(a)
export const mod = (a, n) => ((a % n) + n) % n
export function hash(x, y, salt = 0) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(salt, 1442695041)) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
/** Smooth value noise repeating every `size` px, `n` lumps across. */
export function noise(x, y, n, salt, size = S) {
  const cell = size / n
  const gx = Math.floor(mod(x, size) / cell), gy = Math.floor(mod(y, size) / cell)
  const fx = mod(x, size) / cell - gx, fy = mod(y, size) / cell - gy
  const v = (i, j) => hash(mod(i, n), mod(j, n), salt)
  const e = (t) => t * t * (3 - 2 * t)
  const a = v(gx, gy) + (v(gx + 1, gy) - v(gx, gy)) * e(fx)
  const b = v(gx, gy + 1) + (v(gx + 1, gy + 1) - v(gx, gy + 1)) * e(fx)
  return a + (b - a) * e(fy)
}

/**
 * Whether pixel (x, y) of a tile is inside the terrain. `wobH` / `wobV` (`size` offsets each) make the edges ragged; being
 * the same for every tile, neighbouring tiles meet. Coordinates outside the tile are clamped to it.
 */
export function shapeMask(bits, { side, north, south, round = 7, wobH, wobV, size = S }) {
  const last = size - 1, half = size / 2
  // the east and north edges read the wobble shifted, so they do not mirror the west and south ones
  const east = (y) => size - side - wobV[(y + Math.round(size * 0.4)) % size], up = (x) => north + wobH[(x + Math.round(size * 0.28)) % size]
  const has = (b) => bits.includes(b)
  return (x, y) => {
    x = Math.max(0, Math.min(last, x)); y = Math.max(0, Math.min(last, y))
    const px = x + 0.5, py = y + 0.5
    const l = has('w') ? -99 : side + wobV[y]
    const r = has('e') ? 99 : east(y)
    const t = has('n') ? -99 : up(x)
    const b = has('s') ? 99 : size - south + wobH[x]
    if (px < l || px > r || py < t || py > b) return false
    for (const [cx, cy, on] of [[l, t, !has('w') && !has('n')], [r, t, !has('e') && !has('n')], [l, b, !has('w') && !has('s')], [r, b, !has('e') && !has('s')]]) {
      if (!on) continue
      const ix = cx < half ? cx + round : cx - round, iy = cy < half ? cy + round : cy - round
      if ((cx < half ? px < ix : px > ix) && (cy < half ? py < iy : py > iy) && Math.hypot(px - ix, py - iy) > round) return false
    }
    for (const [d, a, c] of [['nw', 'n', 'w'], ['ne', 'n', 'e'], ['se', 's', 'e'], ['sw', 's', 'w']]) {
      if (has(d) || !has(a) || !has(c)) continue
      const west = c === 'w', isNorth = a === 'n'
      const nx = west ? side + wobV[y] : east(y)
      const ny = isNorth ? up(x) : size - south + wobH[x]
      const dx = west ? px - nx : nx - px, dy = isNorth ? py - ny : ny - py
      if (Math.hypot(Math.max(dx + 3, 0), Math.max(dy + 3, 0)) < 3) return false
    }
    return true
  }
}

export const newImage = (height = S, width = S) => Array.from({ length: height }, () => Array(width).fill(null))

export function writePng(file, width, height, rgba) {
  fs.writeFileSync(file, Buffer.from(encodePng(width, height, rgba, (d) => zlib.deflateSync(d, { level: 9 }))))
}

/**
 * Writes `project/tilesets/<folder>/<name>.png` + `.json`. `tiles`: { col, row (atlas cell, top one of a tall tile),
 * img (rows of `size` pixels, `[r,g,b,a]` or null), bits, weight?, data? (TileData) }. `size`: the tile size in the picture
 * (16 = painted on a TileMap of 16 px cells). Refuses to replace a set unless --force.
 */
export function writeTileset({ name, folder = 'Outside', terrain, tiles, size = S }) {
  const dir = path.join(REPO, 'project', 'tilesets', folder)
  const png = path.join(dir, `${name}.png`), json = path.join(dir, `${name}.json`)
  if (fs.existsSync(png) && !process.argv.includes('--force')) throw new Error(`${name} exists: pass --force to replace it (hand edits are lost)`)
  const rows = Math.max(...tiles.map((t) => t.row + t.img.length / size))
  const width = COLS * size, height = rows * size
  const rgba = new Uint8Array(width * height * 4)
  const meta = {}
  for (const t of tiles) {
    t.img.forEach((line, y) => line.forEach((p, x) => p && rgba.set(p, ((t.row * size + y) * width + t.col * size + x) * 4)))
    if (t.data && Object.keys(t.data).length) meta[`${t.col},${t.row}`] = t.data
  }
  const autotiles = cleanAutotileSets([{
    id: name, name: terrain.set, mode: 'blob', terrains: [{ id: terrain.id, name: terrain.name, color: terrain.color }],
    tiles: tiles.map((t) => ({ x: t.col, y: t.row, center: terrain.id, weight: t.weight, bits: Object.fromEntries(t.bits.map((b) => [b, terrain.id])) })),
  }])
  writePng(png, width, height, rgba)
  fs.writeFileSync(json, JSON.stringify({ name, ...cleanTilesetMeta({ ...(size === S ? {} : { atlas: { tileSize: { w: size, h: size } } }), tiles: meta }), autotiles }, null, 2) + '\n')
  console.log(`${name}: ${tiles.length} tiles, ${width} x ${height}`)
}
