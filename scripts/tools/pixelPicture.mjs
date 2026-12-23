// Small drawing kit for pictures made in code, pixel by pixel (the building scripts beside this file).
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { encodePng } from '../../shared/pngEncode.ts'

/** A repeatable random number in 0..1 for a pixel. */
export function hash(x, y, salt = 0) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(salt, 1442695041)) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

/**
 * `painter(palette)` gives `picture(width, height, ox, oy)`: a transparent picture whose drawing calls take the scene's
 * coordinates ((ox, oy) is where the scene's (0, 0) falls in it) and colours by their palette name. Rectangles include both corners.
 */
export const painter = (palette) => {
  const rgb = Object.fromEntries(Object.entries(palette).map(([k, v]) => [k, [1, 3, 5].map((i) => parseInt(v.slice(i, i + 2), 16))]))
  return (width, height, ox, oy) => makePicture(rgb, width, height, ox, oy)
}

function makePicture(rgb, width, height, ox, oy) {
  const data = new Uint8Array(width * height * 4)
  let clip = null
  const px = (x, y, c) => {
    x = Math.round(x); y = Math.round(y)
    const X = x + ox, Y = y + oy
    if (X < 0 || Y < 0 || X >= width || Y >= height || (clip && !clip(x, y))) return
    if (!rgb[c]) throw new Error(`no colour "${c}" in the palette`)
    data.set([...rgb[c], 255], (Y * width + X) * 4)
  }
  const names = new Map(Object.entries(rgb).map(([name, c]) => [c.join(), name]))
  /** The palette name of the pixel at (x, y); null where nothing is drawn. */
  const at = (x, y) => {
    const X = x + ox, Y = y + oy, i = (Y * width + X) * 4
    return X < 0 || Y < 0 || X >= width || Y >= height || !data[i + 3] ? null : names.get(data.slice(i, i + 3).join())
  }
  const rect = (x0, y0, x1, y1, c) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) px(x, y, c) }
  const dither = (x0, y0, x1, y1, c) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if ((x + y) % 2 === 0) px(x, y, c) }
  const frame = (x0, y0, x1, y1, c) => { rect(x0, y0, x1, y0, c); rect(x0, y1, x1, y1, c); rect(x0, y0, x0, y1, c); rect(x1, y0, x1, y1, c) }
  const ellipse = (cx, cy, rx, ry, c) => {
    for (let y = Math.floor(cy - ry); y <= cy + ry; y++) for (let x = Math.floor(cx - rx); x <= cx + rx; x++) if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1) px(x, y, c)
  }
  const poly = (pts, c) => {
    const ys = pts.map((p) => p[1]), xs = pts.map((p) => p[0])
    for (let y = Math.min(...ys); y <= Math.max(...ys); y++) for (let x = Math.min(...xs); x <= Math.max(...xs); x++) {
      let inside = false
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const [xi, yi] = pts[i], [xj, yj] = pts[j]
        if (yi > y + 0.5 !== yj > y + 0.5 && x + 0.5 < ((xj - xi) * (y + 0.5 - yi)) / (yj - yi) + xi) inside = !inside
      }
      if (inside) px(x, y, c)
    }
  }
  const line = (x0, y0, x1, y1, c, w = 1) => {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) || 1
    for (let i = 0; i <= n; i++) for (let k = 0; k < w; k++) px(x0 + ((x1 - x0) * i) / n + k, y0 + ((y1 - y0) * i) / n, c)
  }
  const strokes = (pts, c, w = 1) => { for (let i = 1; i < pts.length; i++) line(...pts[i - 1], ...pts[i], c, w) }
  const art = (x, y, rows, legend) => rows.forEach((row, j) => [...row].forEach((ch, i) => legend[ch] && px(x + i, y + j, legend[ch])))
  const clipped = (test, draw) => { clip = test; draw(); clip = null }
  return { width, height, ox, oy, data, at, px, rect, dither, frame, ellipse, poly, line, strokes, art, clipped }
}

/** A curved pipe through `pts`: outline, body, a lit side (up-left) and a shaded one. */
export function pipe(g, pts, { r = 2.6, body = 'blue', lit = 'blueHi', dark = 'blueDk', out = 'ink' } = {}) {
  const walk = []
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i - 1], q = pts[i], a = pts[i - 2] ?? p, b = pts[i + 1] ?? q
    for (let t = 0; t < 1; t += 0.04) {
      const s = (k) => 0.5 * (2 * p[k] + (q[k] - a[k]) * t + (2 * a[k] - 5 * p[k] + 4 * q[k] - b[k]) * t * t + (3 * p[k] - a[k] - 3 * q[k] + b[k]) * t ** 3)
      walk.push([s(0), s(1)])
    }
  }
  walk.push(pts.at(-1))
  for (const [x, y] of walk) g.ellipse(x, y, r + 1.2, r + 1.2, out)
  for (const [x, y] of walk) g.ellipse(x, y, r, r, dark)
  for (const [x, y] of walk) g.ellipse(x - 0.6, y - 0.6, r - 0.7, r - 0.7, body)
  for (const [x, y] of walk) g.px(x - r * 0.55, y - r * 0.55, lit)
}

export function savePicture(file, g) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, Buffer.from(encodePng(g.width, g.height, g.data, (d) => zlib.deflateSync(d, { level: 9 }))))
  console.log(`${path.basename(file)} ${g.width} x ${g.height}`)
}
