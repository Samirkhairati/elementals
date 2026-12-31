#!/usr/bin/env node
// Draws the small plants of the vegetation demo (project/graphics/plants/): tufts of grass and flowers that fill a field
// (docs/vegetation.md).
//
//   node scripts/tools/draw-plants.mjs [--out <dir>]
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { savePicture } from './pixelPicture.mjs'
import { ramp } from './forest/art.mjs'
import { tuft } from './forest/plants.mjs'

const i = process.argv.indexOf('--out')
const out = i > 0 ? path.resolve(process.argv[i + 1]) : path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../project/graphics/plants')

const GRASS = ramp('#1f4a2c', '#2b6236', '#3b7d3f', '#539848', '#76b556', '#a3d06c')
const LIGHT = ramp('#2b5a30', '#3b763a', '#549245', '#74ae51', '#9cc963', '#c6e283')
const DRY = ramp('#4d4a24', '#6b6630', '#8b833d', '#aba04d', '#c9bd64', '#e3da88')
const pictures = {
  'grass-tall': tuft(22, 26, 1, GRASS),
  'grass-wide': tuft(24, 20, 2, GRASS),
  'grass-short': tuft(18, 15, 3, LIGHT),
  'grass-dry': tuft(20, 24, 4, DRY),
  'flower-red': tuft(18, 20, 5, LIGHT, ramp('#8a1f2a', '#c93a3f', '#f27a68')),
  'flower-blue': tuft(18, 20, 6, LIGHT, ramp('#35438a', '#5a78cf', '#a3c0f2')),
}
for (const [name, picture] of Object.entries(pictures)) savePicture(path.join(out, `${name}.png`), picture)
