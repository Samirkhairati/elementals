// A small pixel-drawing kit for the "isle" art set (night water, pale meadow, weathered wood).
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { fileURLToPath } from 'node:url'
import { encodePng } from '../../../shared/pngEncode.ts'
import { cleanAutotileSets } from '../../../shared/autotile.ts'
import { cleanTilesetMeta } from '../../../shared/tileset.ts'
import { hash, hex, mod } from '../../../.claude/skills/autotiles/lib.mjs'

export { hash, hex, mod }
export const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')

export const P = {
  ink: '#241a38',
  water: ['#1c2150', '#232a60', '#29316b', '#33407c', '#4a62a0', '#7e9fd2', '#cfe4f2'],
  grass: ['#5f8468', '#7b9d72', '#96b57c', '#a9c484', '#b6cf8b', '#c4da95', '#d8e6a4'],
  dry: ['#b59a66', '#cbb574', '#d8c67f', '#e4d48d'],
  earth: ['#2b1c3c', '#47283f', '#683841', '#8a4e46', '#ab684e', '#cb8e60'],
  wood: ['#35274a', '#503c58', '#6d5565', '#8b716c', '#a98e77', '#c8ac86'],
  warm: ['#4a2a3c', '#74403c', '#9e5c3e', '#c47f45', '#e0a355', '#f3c775'],
  roof: ['#261a3e', '#382652', '#4b3363', '#614272', '#7c5683'],
  wall: ['#2f3248', '#434a5c', '#59636b', '#717d77', '#8b9885'],
  blue: ['#25325f', '#31528a', '#4479ac', '#63a3c6', '#98d0da'],
  white: ['#6a6488', '#9c98b4', '#cbc8d6', '#ece9ea', '#fffdf4'],
  red: ['#571c38', '#8f2a38', '#c63f32', '#ec6534', '#ff9a52'],
  gold: ['#7a3c2c', '#b86a2e', '#eaa03a', '#ffd25a', '#fff09a', '#fffbd8'],
  skin: ['#8a4a48', '#c07560', '#e3a37c', '#f6c79a'],
}

export class Canvas {
  constructor(w, h) {
    this.w = w
    this.h = h
    this.px = Array.from({ length: h }, () => Array(w).fill(null))
  }
  set(x, y, c, a = 255) {
    x = Math.round(x); y = Math.round(y)
    if (x < 0 || y < 0 || x >= this.w || y >= this.h || !c) return
    const n = typeof c === 'string' ? hex(c, a) : c
    const old = this.px[y][x]
    if (n[3] < 255 && old) {
      const t = n[3] / 255, oa = old[3] / 255, out = t + oa * (1 - t)
      this.px[y][x] = [0, 1, 2].map((i) => Math.round((n[i] * t + old[i] * oa * (1 - t)) / out)).concat(Math.round(out * 255))
    } else this.px[y][x] = n
  }
  has(x, y) { return y >= 0 && y < this.h && x >= 0 && x < this.w && !!this.px[y][x] && this.px[y][x][3] > 120 }
  rect(x, y, w, h, c, a) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, typeof c === 'function' ? c(i, j) : c, a) }
  /** `c`: a colour, or (nx, ny, x, y) => colour with nx / ny in -1..1. */
  ellipse(cx, cy, rx, ry, c, a) {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
      const nx = (x + 0.5 - cx) / rx, ny = (y + 0.5 - cy) / ry
      if (nx * nx + ny * ny <= 1) this.set(x, y, typeof c === 'function' ? c(nx, ny, x, y) : c, a)
    }
  }
  /** A lit ball / rock: shades of `ramp` (dark to light), light from the upper left. */
  ball(cx, cy, rx, ry, ramp, { rough = 0.5, salt = 1 } = {}) {
    this.ellipse(cx, cy, rx, ry, (nx, ny, x, y) => {
      const l = (ramp.length - 1) * (0.55 - nx * 0.3 - ny * 0.42) + (hash(x >> 1, y >> 1, salt) - 0.5) * rough * 2
      return ramp[Math.max(0, Math.min(ramp.length - 1, Math.round(l)))]
    })
  }
  poly(points, c, a) {
    const ys = points.map((p) => p[1])
    for (let y = Math.floor(Math.min(...ys)); y <= Math.ceil(Math.max(...ys)); y++) {
      const xs = []
      points.forEach(([x0, y0], i) => {
        const [x1, y1] = points[(i + 1) % points.length]
        if ((y0 <= y + 0.5) !== (y1 <= y + 0.5)) xs.push(x0 + ((y + 0.5 - y0) / (y1 - y0)) * (x1 - x0))
      })
      xs.sort((m, n) => m - n)
      for (let i = 0; i + 1 < xs.length; i += 2) for (let x = Math.ceil(xs[i] - 0.5); x <= Math.floor(xs[i + 1] - 0.5); x++) this.set(x, y, typeof c === 'function' ? c(x, y) : c, a)
    }
  }
  line(x0, y0, x1, y1, c, thick = 1) {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1)
    for (let i = 0; i <= n; i++) {
      const x = Math.round(x0 + ((x1 - x0) * i) / n), y = Math.round(y0 + ((y1 - y0) * i) / n)
      this.rect(x - (thick >> 1), y - (thick >> 1), thick, thick, c)
    }
  }
  /** A dark rim around everything drawn so far. */
  outline(c = P.ink, a = 255) {
    const add = []
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      if (!this.has(x, y) && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => this.has(x + dx, y + dy))) add.push([x, y])
    }
    for (const [x, y] of add) this.px[y][x] = hex(c, a)
    return this
  }
  blit(src, ox, oy, { flip = false } = {}) {
    for (let y = 0; y < src.h; y++) for (let x = 0; x < src.w; x++) {
      const p = src.px[y][flip ? src.w - 1 - x : x]
      if (p) this.set(ox + x, oy + y, p)
    }
    return this
  }
  rows() { return this.px }
  save(file, scale = 1) {
    const rgba = new Uint8Array(this.w * scale * this.h * scale * 4)
    for (let y = 0; y < this.h * scale; y++) for (let x = 0; x < this.w * scale; x++) {
      const p = this.px[Math.floor(y / scale)][Math.floor(x / scale)]
      if (p) rgba.set(p, (y * this.w * scale + x) * 4)
    }
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, Buffer.from(encodePng(this.w * scale, this.h * scale, rgba, (d) => zlib.deflateSync(d, { level: 9 }))))
  }
}

/** Refuses to replace a file unless --force (hand edits would be lost). */
export function guard(file) {
  if (fs.existsSync(file) && !process.argv.includes('--force')) throw new Error(`${file} exists: pass --force`)
  return file
}

/** An atlas of 32 px cells: `tiles` = { col, row, img (rows of pixels, 32 wide), data? }, `sets` = terrain sets. */
export function writeAtlas(name, cols, tiles, sets = []) {
  const dir = path.join(REPO, 'project/tilesets/Isle')
  const png = guard(path.join(dir, `${name}.png`))
  const rows = Math.max(...tiles.map((t) => t.row + t.img.length / 32))
  const atlas = new Canvas(cols * 32, rows * 32)
  const meta = {}
  for (const t of tiles) {
    t.img.forEach((line, y) => line.forEach((p, x) => p && atlas.set(t.col * 32 + x, t.row * 32 + y, p)))
    if (t.data && Object.keys(t.data).length) meta[`${t.col},${t.row}`] = t.data
  }
  atlas.save(png)
  const autotiles = cleanAutotileSets(sets)
  fs.writeFileSync(path.join(dir, `${name}.json`), JSON.stringify({ name, ...cleanTilesetMeta({ tiles: meta }), ...(autotiles.length ? { autotiles } : {}) }, null, 2) + '\n')
  console.log(`${name}: ${tiles.length} tiles, ${atlas.w} x ${atlas.h}`)
}

/** A terrain set of one terrain from `tiles` = { col, row, bits, weight? }. */
export const terrainSet = (id, setName, name, color, tiles) => ({
  id, name: setName, mode: 'blob', terrains: [{ id, name, color }],
  tiles: tiles.map((t) => ({ x: t.col, y: t.row, center: id, weight: t.weight, bits: Object.fromEntries(t.bits.map((b) => [b, id])) })),
})
