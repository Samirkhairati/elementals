// Labelling autotiles in the editor (docs/autotiles.md "Using it"): where each part of a tile is (to draw the labels and to
// know which part a click hits), and **Label from pixels**, which reads the colour of every part of the selected tiles,
// sorts the parts into two colours and labels them with the terrains the author gives those colours. Pure.

import { labelTile, partsOfMode, type AutotileMode, type AutotilePart, type AutotileSet, type Cell } from '../../../shared/autotile'

/** A part's square inside a tile of `size` pixels: a 3x3 grid of thirds (corners, sides, centre); `corners` sets use quarters. */
export function partRect(mode: AutotileMode, part: AutotilePart, size: number): { x: number; y: number; w: number; h: number } {
  if (mode === 'corners') {
    const h = size / 2
    const x = part === 'ne' || part === 'se' ? h : 0
    const y = part === 'sw' || part === 'se' ? h : 0
    return { x, y, w: h, h }
  }
  const t = size / 3
  const col = part === 'nw' || part === 'w' || part === 'sw' ? 0 : part === 'ne' || part === 'e' || part === 'se' ? 2 : 1
  const row = part === 'nw' || part === 'n' || part === 'ne' ? 0 : part === 'sw' || part === 's' || part === 'se' ? 2 : 1
  return { x: col * t, y: row * t, w: t, h: t }
}

const GRID: AutotilePart[][] = [
  ['nw', 'n', 'ne'],
  ['w', 'center', 'e'],
  ['sw', 's', 'se'],
]

/** The part of a tile under a point (pixels inside the tile), if the mode labels it there. */
export function partAt(mode: AutotileMode, px: number, py: number, size: number): AutotilePart | null {
  if (px < 0 || py < 0 || px >= size || py >= size) return null
  if (mode === 'corners') return py < size / 2 ? (px < size / 2 ? 'nw' : 'ne') : px < size / 2 ? 'sw' : 'se'
  const part = GRID[Math.min(2, Math.floor((py * 3) / size))][Math.min(2, Math.floor((px * 3) / size))]
  return partsOfMode(mode).includes(part) ? part : null
}

// ── Label from pixels ───────────────────────────────────────────────────────────────────────────

export interface PixelImage {
  width: number
  height: number
  /** RGBA, row by row (ImageData.data). */
  data: Uint8ClampedArray | Uint8Array
}

/** A colour as premultiplied RGB plus alpha (0..255): fully transparent pixels are all one colour. */
export type Rgba = [number, number, number, number]

export interface PartSample {
  x: number
  y: number
  part: AutotilePart
  color: Rgba
}

/**
 * Where a part's colour is read: the outer square of a corner, the middle of a side's edge, the middle of the tile (a third
 * of the tile each, so the line between two grounds, mostly in between, counts little).
 */
function sampleRect(part: AutotilePart, size: number): { x: number; y: number; w: number; h: number } {
  return partRect('blob', part, size)
}

/** The mean colour of each part of each tile (the parts the mode labels). Tiles outside the picture are skipped. */
export function sampleParts(image: PixelImage, cells: readonly Cell[], mode: AutotileMode, size: number): PartSample[] {
  const out: PartSample[] = []
  for (const cell of cells) {
    if ((cell.x + 1) * size > image.width || (cell.y + 1) * size > image.height) continue
    for (const part of partsOfMode(mode)) {
      const r = sampleRect(part, size)
      let sr = 0, sg = 0, sb = 0, sa = 0, n = 0
      for (let y = Math.floor(r.y); y < Math.floor(r.y + r.h); y++) {
        for (let x = Math.floor(r.x); x < Math.floor(r.x + r.w); x++) {
          const i = ((cell.y * size + y) * image.width + cell.x * size + x) * 4
          const a = image.data[i + 3] / 255
          sr += image.data[i] * a
          sg += image.data[i + 1] * a
          sb += image.data[i + 2] * a
          sa += image.data[i + 3]
          n++
        }
      }
      out.push({ x: cell.x, y: cell.y, part, color: n ? [sr / n, sg / n, sb / n, sa / n] : [0, 0, 0, 0] })
    }
  }
  return out
}

const dist = (a: Rgba, b: Rgba): number => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2 + (a[3] - b[3]) ** 2

/**
 * The two colours the samples fall into (2-means, started from the two samples farthest apart), and which one each sample
 * is nearest. One colour only (every part alike) gives both centres the same.
 */
export function twoColours(colors: readonly Rgba[]): { centres: [Rgba, Rgba]; cluster: number[] } {
  if (colors.length === 0) return { centres: [[0, 0, 0, 0], [0, 0, 0, 0]], cluster: [] }
  const mean = colors.reduce<Rgba>((m, c) => [m[0] + c[0] / colors.length, m[1] + c[1] / colors.length, m[2] + c[2] / colors.length, m[3] + c[3] / colors.length], [0, 0, 0, 0])
  const farthest = (from: Rgba) => colors.reduce((best, c) => (dist(c, from) > dist(best, from) ? c : best), colors[0])
  const a0 = farthest(mean)
  let centres: [Rgba, Rgba] = [a0, farthest(a0)]
  let cluster: number[] = []
  for (let round = 0; round < 20; round++) {
    const next = colors.map((c) => (dist(c, centres[0]) <= dist(c, centres[1]) ? 0 : 1))
    const sums: [Rgba, Rgba] = [[0, 0, 0, 0], [0, 0, 0, 0]]
    const counts = [0, 0]
    next.forEach((k, i) => {
      counts[k]++
      for (let j = 0; j < 4; j++) sums[k][j] += colors[i][j]
    })
    const moved: [Rgba, Rgba] = [0, 1].map((k) => (counts[k] ? (sums[k].map((v) => v / counts[k]) as Rgba) : centres[k])) as [Rgba, Rgba]
    const same = next.length === cluster.length && next.every((k, i) => k === cluster[i])
    cluster = next
    centres = moved
    if (same) break
  }
  return { centres, cluster }
}

export interface PixelLabels {
  /** The two colours found (the first is the one most tile centres have, or most parts when the mode has no centre). */
  colours: [Rgba, Rgba]
  /** Which colour each part of each tile is. */
  parts: { x: number; y: number; part: AutotilePart; colour: 0 | 1 }[]
}

/** Reads the parts of the tiles and sorts them into two colours. */
export function labelFromPixels(image: PixelImage, cells: readonly Cell[], mode: AutotileMode, size: number): PixelLabels {
  const samples = sampleParts(image, cells, mode, size)
  const { centres, cluster } = twoColours(samples.map((s) => s.color))
  // The colour of the centres (or of most parts) first: it is the tiles' own ground.
  const lead = (k: number) => samples.filter((s, i) => cluster[i] === k && (mode === 'corners' || s.part === 'center')).length
  const swap = lead(1) > lead(0)
  return {
    colours: swap ? [centres[1], centres[0]] : centres,
    parts: samples.map((s, i) => ({ x: s.x, y: s.y, part: s.part, colour: ((cluster[i] === 1) !== swap ? 1 : 0) as 0 | 1 })),
  }
}

/** Whether a colour is (mostly) see-through: its parts are best labelled "nothing". */
export const isClear = (c: Rgba): boolean => c[3] < 128

/**
 * The set with the parts labelled: colour 0 as `terrains[0]`, colour 1 as `terrains[1]` (null = nothing: the part is
 * cleared). The tiles' other labels are replaced; a tile left with no label leaves the set.
 */
export function applyPixelLabels(set: AutotileSet, labels: PixelLabels, terrains: [string | null, string | null]): AutotileSet {
  let next = set
  for (const p of labels.parts) next = labelTile(next, p.x, p.y, p.part, terrains[p.colour])
  return next
}

/** `#rrggbb` of a sampled colour (un-premultiplied; a clear one shows as its colour anyway). */
export function rgbaHex(c: Rgba): string {
  const a = c[3] / 255 || 1
  return `#${[c[0], c[1], c[2]].map((v) => Math.max(0, Math.min(255, Math.round(v / a))).toString(16).padStart(2, '0')).join('')}`
}
