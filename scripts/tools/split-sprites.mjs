#!/usr/bin/env node
// Splits a PNG with a transparent background into one PNG per separate (disconnected) item.
//
//   node scripts/tools/split-sprites.mjs "custom-assets/pokemon buildings.png" [outDir] [options]
//
// Options:
//   --alpha N       a pixel is "solid" when alpha > N (0-255, default 0)
//   --min-area N    drop items with fewer than N solid pixels (default 16: stray specks)
//   --merge-gap N   merge items whose bounding boxes are within N px of each other (default 0 = off);
//                   use it when one building is made of pieces with a thin gap between them
//   --padding N     transparent pixels added around each crop (default 0)
//   --four          4-connectivity (default 8: diagonal neighbours count as connected)
//
// Output: <outDir>/<name>-01.png, -02.png ... ordered top to bottom, left to right, plus a printed list of the boxes.
// Dependency free (own PNG reader/writer for 8-bit, non-interlaced images).

import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { atomicWriteFile } from '../lib/atomicWrite.mjs'

// ---------- PNG ----------

const SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
const CHANNELS = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }

function crc32(buf) {
  let c = ~0
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i]
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1
  }
  return ~c >>> 0
}

function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length)
  out.writeUInt32BE(data.length, 0)
  out.write(type, 4, 'latin1')
  data.copy(out, 8)
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length)
  return out
}

/** Decodes to { width, height, rgba: Uint8Array } (always RGBA, 8 bit). */
export function decodePng(bytes) {
  const buf = Buffer.from(bytes)
  if (!buf.subarray(0, 8).equals(SIG)) throw new Error('not a PNG file')
  let pos = 8
  let ihdr = null
  let palette = null
  let trns = null
  const idat = []
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos)
    const type = buf.toString('latin1', pos + 4, pos + 8)
    const data = buf.subarray(pos + 8, pos + 8 + len)
    pos += 12 + len
    if (type === 'IHDR') ihdr = data
    else if (type === 'PLTE') palette = data
    else if (type === 'tRNS') trns = data
    else if (type === 'IDAT') idat.push(data)
    else if (type === 'IEND') break
  }
  if (!ihdr) throw new Error('PNG has no header')
  const width = ihdr.readUInt32BE(0)
  const height = ihdr.readUInt32BE(4)
  const depth = ihdr[8]
  const colorType = ihdr[9]
  if (depth !== 8) throw new Error(`only 8-bit PNGs are supported (this one is ${depth}-bit)`)
  if (ihdr[12] !== 0) throw new Error('interlaced PNGs are not supported')
  const ch = CHANNELS[colorType]
  if (!ch) throw new Error(`unsupported PNG colour type ${colorType}`)

  const raw = zlib.inflateSync(Buffer.concat(idat))
  const stride = width * ch
  const px = Buffer.alloc(height * stride)
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]
    const src = y * (stride + 1) + 1
    const dst = y * stride
    for (let x = 0; x < stride; x++) {
      const a = x >= ch ? px[dst + x - ch] : 0
      const b = y > 0 ? px[dst - stride + x] : 0
      const c = x >= ch && y > 0 ? px[dst - stride + x - ch] : 0
      let v = raw[src + x]
      if (filter === 1) v += a
      else if (filter === 2) v += b
      else if (filter === 3) v += (a + b) >> 1
      else if (filter === 4) {
        const p = a + b - c
        const pa = Math.abs(p - a)
        const pb = Math.abs(p - b)
        const pc = Math.abs(p - c)
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c
      } else if (filter !== 0) throw new Error(`bad PNG filter ${filter}`)
      px[dst + x] = v & 255
    }
  }

  const rgba = new Uint8Array(width * height * 4)
  for (let i = 0; i < width * height; i++) {
    const s = i * ch
    const d = i * 4
    if (colorType === 6) {
      rgba.set(px.subarray(s, s + 4), d)
    } else if (colorType === 2) {
      rgba[d] = px[s]; rgba[d + 1] = px[s + 1]; rgba[d + 2] = px[s + 2]; rgba[d + 3] = 255
    } else if (colorType === 0) {
      rgba[d] = rgba[d + 1] = rgba[d + 2] = px[s]; rgba[d + 3] = 255
    } else if (colorType === 4) {
      rgba[d] = rgba[d + 1] = rgba[d + 2] = px[s]; rgba[d + 3] = px[s + 1]
    } else {
      const idx = px[s]
      if (!palette) throw new Error('palette PNG without a palette')
      rgba[d] = palette[idx * 3]; rgba[d + 1] = palette[idx * 3 + 1]; rgba[d + 2] = palette[idx * 3 + 2]
      rgba[d + 3] = trns && idx < trns.length ? trns[idx] : 255
    }
  }
  return { width, height, rgba }
}

export function encodePng({ width, height, rgba }) {
  const stride = width * 4
  const raw = Buffer.alloc(height * (stride + 1))
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0
    Buffer.from(rgba.buffer, rgba.byteOffset + y * stride, stride).copy(raw, y * (stride + 1) + 1)
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8
  ihdr[9] = 6
  return Buffer.concat([SIG, chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))])
}

// ---------- splitting ----------

/**
 * Finds the separate items of an RGBA image: [{ x, y, w, h, area, labels: Set<number> }] plus the label map.
 * `mergeGap` joins items whose boxes are closer than that many pixels.
 */
export function findItems({ width, height, rgba }, { alpha = 0, minArea = 16, mergeGap = 0, eight = true } = {}) {
  const label = new Int32Array(width * height) // 0 = empty, else component id
  const comps = [null] // 1-based
  const stack = []
  for (let start = 0; start < width * height; start++) {
    if (label[start] || rgba[start * 4 + 3] <= alpha) continue
    const id = comps.length
    const c = { x0: width, y0: height, x1: -1, y1: -1, area: 0 }
    comps.push(c)
    label[start] = id
    stack.push(start)
    while (stack.length) {
      const p = stack.pop()
      const px = p % width
      const py = (p - px) / width
      c.area++
      if (px < c.x0) c.x0 = px
      if (px > c.x1) c.x1 = px
      if (py < c.y0) c.y0 = py
      if (py > c.y1) c.y1 = py
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if ((dx === 0 && dy === 0) || (!eight && dx !== 0 && dy !== 0)) continue
          const nx = px + dx
          const ny = py + dy
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue
          const q = ny * width + nx
          if (label[q] || rgba[q * 4 + 3] <= alpha) continue
          label[q] = id
          stack.push(q)
        }
      }
    }
  }

  // Groups: each starts as one component; boxes closer than mergeGap are unioned.
  let groups = comps.slice(1).map((c, i) => ({ ...c, labels: new Set([i + 1]) }))
  if (mergeGap > 0) {
    let changed = true
    while (changed) {
      changed = false
      outer: for (let i = 0; i < groups.length; i++) {
        for (let j = i + 1; j < groups.length; j++) {
          const a = groups[i]
          const b = groups[j]
          if (a.x0 - mergeGap > b.x1 || b.x0 - mergeGap > a.x1 || a.y0 - mergeGap > b.y1 || b.y0 - mergeGap > a.y1) continue
          a.x0 = Math.min(a.x0, b.x0); a.y0 = Math.min(a.y0, b.y0)
          a.x1 = Math.max(a.x1, b.x1); a.y1 = Math.max(a.y1, b.y1)
          a.area += b.area
          for (const l of b.labels) a.labels.add(l)
          groups.splice(j, 1)
          changed = true
          break outer
        }
      }
    }
  }
  const items = groups
    .filter((g) => g.area >= minArea)
    .map((g) => ({ x: g.x0, y: g.y0, w: g.x1 - g.x0 + 1, h: g.y1 - g.y0 + 1, area: g.area, labels: g.labels }))
  // Reading order: rows of roughly the same height first, then left to right.
  items.sort((a, b) => a.y - b.y || a.x - b.x)
  const rows = []
  for (const it of items) {
    const row = rows.find((r) => Math.min(r.y1, it.y + it.h) - Math.max(r.y0, it.y) > Math.min(r.y1 - r.y0, it.h) / 2)
    if (row) {
      row.items.push(it)
      row.y0 = Math.min(row.y0, it.y)
      row.y1 = Math.max(row.y1, it.y + it.h)
    } else rows.push({ y0: it.y, y1: it.y + it.h, items: [it] })
  }
  const ordered = rows.flatMap((r) => r.items.sort((a, b) => a.x - b.x))
  return { items: ordered, label }
}

/** Crops one item: only its own pixels are kept (a neighbour inside the box stays transparent). */
export function cropItem({ width, rgba }, label, item, padding = 0) {
  const w = item.w + padding * 2
  const h = item.h + padding * 2
  const out = new Uint8Array(w * h * 4)
  for (let y = 0; y < item.h; y++) {
    for (let x = 0; x < item.w; x++) {
      const p = (item.y + y) * width + item.x + x
      if (!item.labels.has(label[p])) continue
      out.set(rgba.subarray(p * 4, p * 4 + 4), ((y + padding) * w + x + padding) * 4)
    }
  }
  return { width: w, height: h, rgba: out }
}

// ---------- CLI ----------

function main(argv) {
  const args = []
  const opt = { alpha: 0, minArea: 16, mergeGap: 0, padding: 0, eight: true }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    const num = () => {
      const v = Number(argv[++i])
      if (!Number.isFinite(v) || v < 0) throw new Error(`${a} needs a number`)
      return v
    }
    if (a === '--alpha') opt.alpha = num()
    else if (a === '--min-area') opt.minArea = num()
    else if (a === '--merge-gap') opt.mergeGap = num()
    else if (a === '--padding') opt.padding = num()
    else if (a === '--four') opt.eight = false
    else if (a.startsWith('--')) throw new Error(`unknown option ${a}`)
    else args.push(a)
  }
  if (!args[0]) {
    console.error('usage: node scripts/tools/split-sprites.mjs <image.png> [outDir] [--alpha N] [--min-area N] [--merge-gap N] [--padding N] [--four]')
    process.exit(2)
  }
  const input = path.resolve(args[0])
  const name = path.basename(input, path.extname(input)).replace(/\s+/g, '-')
  const outDir = path.resolve(args[1] ?? path.join(path.dirname(input), `${name}-split`))

  const img = decodePng(fs.readFileSync(input))
  const { items, label } = findItems(img, opt)
  if (!items.length) {
    console.log('no items found (is the background really transparent?)')
    return
  }
  const pad = String(items.length).length < 2 ? 2 : String(items.length).length
  items.forEach((item, i) => {
    const file = path.join(outDir, `${name}-${String(i + 1).padStart(pad, '0')}.png`)
    atomicWriteFile(file, encodePng(cropItem(img, label, item, opt.padding)))
    console.log(`${path.basename(file)}  ${item.w}x${item.h}  at (${item.x}, ${item.y})`)
  })
  console.log(`\n${items.length} items -> ${outDir}`)
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    main(process.argv.slice(2))
  } catch (e) {
    console.error(e.message)
    process.exit(1)
  }
}
