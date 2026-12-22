// Paints shapes with the editor's own terrain solver and draws them as the game would, layer over layer.
//   node .claude/skills/autotiles/preview.mjs <out.png> <tileset> [tileset...]   (each on the next layer, same test shape)
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { cleanAutotileSets, paintAutotile } from '../../../shared/autotile.ts'
import { decodePng } from '../../../scripts/tools/split-sprites.mjs'
import { REPO, S, hash, hex, writePng } from './lib.mjs'

export const TEST_SHAPE = [
  '..................', '.#####....#####...', '.#######..##.##...', '.###..########.##.', '.###..#####.......', '.##########...#...',
  '....######....###.', '.#..##.......####.', '.#..###..###..#...', '.#.......#........', '..................', '..................',
]

/** `layers`: { tileset, folder?, shape (rows of cells, '#' = painted), cell? (the layer's cells in px; default: the set's tile size) }, bottom first. */
export function preview(out, layers, { background = '#b08d6c', scale = 2 } = {}) {
  const loaded = layers.map((layer) => {
    const base = path.join(REPO, 'project/tilesets', layer.folder ?? 'Outside', layer.tileset)
    const meta = JSON.parse(fs.readFileSync(`${base}.json`))
    const size = meta.atlas?.tileSize?.w ?? S
    return { ...layer, base, meta, size, cell: layer.cell ?? size }
  })
  const w = Math.max(...loaded.map((l) => l.shape[0].length * l.cell)), h = Math.max(...loaded.map((l) => l.shape.length * l.cell))
  const pv = new Uint8Array(w * h * 4)
  for (let i = 0; i < w * h; i++) pv.set(hex(background), i * 4)
  let seed = 7
  const random = () => hash(seed++, 3, 99)
  for (const layer of loaded) {
    const { base, meta, size, cell } = layer
    // picture pixels per drawn pixel (a set drawn on cells of another size)
    const k = size / cell
    const img = decodePng(fs.readFileSync(`${base}.png`))
    const [set] = cleanAutotileSets(meta.autotiles)
    const cells = layer.shape.flatMap((row, y) => [...row].map((c, x) => c === '#' && { x, y }).filter(Boolean))
    const grid = new Map()
    for (const c of paintAutotile({ set, terrain: set.terrains[0].id, cells, tilesetId: layer.tileset, read: (x, y) => grid.get(`${x},${y}`) ?? null, random })) {
      grid.set(`${(c.cell ?? c).x},${(c.cell ?? c).y}`, c.tile ?? c.value ?? c.ref)
    }
    const placed = [...grid].filter(([, v]) => v).map(([k, v]) => {
      const [x, y] = k.split(',').map(Number)
      return { x, y, v, data: meta.tiles?.[`${v.x},${v.y}`] ?? {} }
    })
    placed.sort((a, b) => (a.data.z ?? 0) - (b.data.z ?? 0) || a.y - b.y || a.x - b.x)
    for (const { x, y, v, data } of placed) {
      const height = (data.size?.h ?? 1) * cell
      const top = (y + 1) * cell - height + ((data.origin?.y ?? 0) * cell) / S
      for (let py = 0; py < height; py++) for (let px = 0; px < cell; px++) {
        const s = ((v.y * size + Math.floor(py * k)) * img.width + v.x * size + Math.floor(px * k)) * 4
        const a = img.rgba[s + 3] / 255
        if (!a || top + py >= h || top + py < 0) continue
        const d = ((top + py) * w + x * cell + px) * 4
        for (let k = 0; k < 3; k++) pv[d + k] = Math.round(img.rgba[s + k] * a + pv[d + k] * (1 - a))
      }
    }
  }
  const big = new Uint8Array(w * scale * h * scale * 4)
  for (let y = 0; y < h * scale; y++) for (let x = 0; x < w * scale; x++) {
    const s = (Math.floor(y / scale) * w + Math.floor(x / scale)) * 4
    big.set(pv.subarray(s, s + 4), (y * w * scale + x) * 4)
  }
  writePng(out, w * scale, h * scale, big)
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [out, ...names] = process.argv.slice(2)
  preview(out, names.map((tileset) => ({ tileset, shape: TEST_SHAPE })))
}
