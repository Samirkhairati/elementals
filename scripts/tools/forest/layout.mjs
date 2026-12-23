// Where the forest's path and stream run (map pixels). The ground painting (ground.mjs) and the map (../../demos/forest.mjs:
// what blocks, where things stand) read the same lines.
import { noise } from './art.mjs'

export const COLS = 44
export const ROWS = 30
export const WIDTH = COLS * 32
export const HEIGHT = ROWS * 32

/** Points along a smooth line through [x, y, half width]. */
function curve(points) {
  const out = []
  for (let i = 0; i + 1 < points.length; i++) {
    const [a, b, c, d] = [points[i - 1] ?? points[i], points[i], points[i + 1], points[i + 2] ?? points[i + 1]]
    for (let s = 0; s < 14; s++) {
      const t = s / 14
      out.push([0, 1, 2].map((k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3)))
    }
  }
  return [...out, points.at(-1)]
}

export const STREAM = curve([[-60, 196, 30], [70, 210, 34], [190, 250, 28], [292, 330, 31], [350, 430, 30], [368, 520, 29], [384, 610, 32], [452, 706, 40], [560, 776, 36], [660, 850, 40], [716, 1010, 48]])
export const PATHS = [
  curve([[676, -60, 40], [680, 60, 40], [716, 170, 42], [800, 280, 46], [930, 356, 42], [1090, 396, 40], [1250, 392, 42], [1480, 372, 42]]),
  curve([[790, 290, 40], [716, 392, 38], [610, 478, 36], [500, 516, 34], [368, 522, 33], [230, 540, 34], [120, 600, 35], [30, 680, 36], [-60, 720, 36]]),
]
/** The middle of the bridge's deck. */
export const BRIDGE = { x: 368, y: 522 }

/** How far (x, y) is outside the line's band; negative = inside. Far away (more than about 60 px) it is only "far". */
const BLOCK = 32
const near = new Map()
function pointsNear(line, x, y) {
  let blocks = near.get(line)
  if (!blocks) near.set(line, (blocks = new Map()))
  const col = Math.floor(x / BLOCK), row = Math.floor(y / BLOCK), key = row * 4096 + col
  let points = blocks.get(key)
  if (!points) {
    const cx = (col + 0.5) * BLOCK, cy = (row + 0.5) * BLOCK
    points = line.filter(([px, py, half]) => Math.hypot(cx - px, cy - py) < half + 60 + BLOCK)
    blocks.set(key, points)
  }
  return points
}
function outside(line, x, y) {
  let best = 60
  for (const [px, py, half] of pointsNear(line, x, y)) {
    const d = Math.hypot(x - px, y - py) - half
    if (d < best) best = d
  }
  return best
}
const ragged = (x, y, salt) => (noise(x, y, 26, salt) - 0.5) * 15 + (noise(x, y, 8, salt + 1) - 0.5) * 6
export const streamAt = (x, y) => outside(STREAM, x, y) + ragged(x, y, 41)
export const pathAt = (x, y) => Math.min(outside(PATHS[0], x, y), outside(PATHS[1], x, y)) + ragged(x, y, 57) * 0.9
