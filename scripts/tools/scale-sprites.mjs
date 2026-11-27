#!/usr/bin/env node
// Nearest-neighbour scale of every PNG in a folder, keeping the aspect ratio.
//   node scripts/tools/scale-sprites.mjs <inDir> <outDir> [factor=0.5]
import fs from 'node:fs'
import path from 'node:path'
import { decodePng, encodePng } from './split-sprites.mjs'
import { atomicWriteFile } from '../lib/atomicWrite.mjs'

const [inDir, outDir, f = '0.5'] = process.argv.slice(2)
const factor = Number(f)
if (!inDir || !outDir || !(factor > 0)) {
  console.error('usage: node scripts/tools/scale-sprites.mjs <inDir> <outDir> [factor=0.5]')
  process.exit(2)
}
for (const file of fs.readdirSync(inDir).filter((n) => n.endsWith('.png')).sort()) {
  const src = decodePng(fs.readFileSync(path.join(inDir, file)))
  const w = Math.max(1, Math.round(src.width * factor))
  const h = Math.max(1, Math.round(src.height * factor))
  const out = new Uint8Array(w * h * 4)
  for (let y = 0; y < h; y++) {
    const sy = Math.min(src.height - 1, Math.floor(((y + 0.5) * src.height) / h))
    for (let x = 0; x < w; x++) {
      const sx = Math.min(src.width - 1, Math.floor(((x + 0.5) * src.width) / w))
      out.set(src.rgba.subarray((sy * src.width + sx) * 4, (sy * src.width + sx) * 4 + 4), (y * w + x) * 4)
    }
  }
  atomicWriteFile(path.join(outDir, file), encodePng({ width: w, height: h, rgba: out }))
  console.log(`${file}  ${src.width}x${src.height} -> ${w}x${h}`)
}
