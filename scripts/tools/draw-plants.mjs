#!/usr/bin/env node
// Draws the small plants of the Scatter demo (project/graphics/plants/): bands of upright grass, every strand as wide as the next, and flowering stalks that fill a field
// (docs/scatter.md).
//
//   node scripts/tools/draw-plants.mjs [--out <dir>]
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { savePicture } from './pixelPicture.mjs'
import { ramp } from './forest/art.mjs'
import { meadowGrass } from './forest/plants.mjs'

const i = process.argv.indexOf('--out')
const out = i > 0 ? path.resolve(process.argv[i + 1]) : path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../project/graphics/plants')

// Muted. From dark to light: the blades', then the pale tips.
const OLIVE = ramp('#4f643c', '#5d7347', '#6f8655', '#849a66', '#a9ba80')
const SAGE = ramp('#4c6340', '#59714b', '#6b835a', '#80976c', '#a3b586')
const STRAW = ramp('#5f683c', '#737646', '#8a8852', '#a09b62', '#bdb67e')
const STALK = ramp('#74794d', '#949465', '#b3ae7e')
// (columns and rows of strands; a strand is two map pixels wide)
const pictures = {
  'grass-tall': meadowGrass(17, 15, 8, OLIVE),
  'grass-wide': meadowGrass(23, 12, 2, SAGE),
  'grass-short': meadowGrass(15, 9, 3, OLIVE),
  'grass-dry': meadowGrass(19, 14, 4, STRAW, { bent: 0.4 }),
  'flower-red': meadowGrass(14, 18, 5, OLIVE, { tall: 9, heads: ramp('#7d5450', '#966a63', '#ae857b'), stalk: STALK }),
  'flower-blue': meadowGrass(14, 16, 6, SAGE, { tall: 8, heads: ramp('#4d4866', '#605a7a', '#7d7799'), stalk: ramp('#566a4c', '#6f8260', '#8b9b75') }),
}
for (const [name, picture] of Object.entries(pictures)) savePicture(path.join(out, `${name}.png`), picture)
