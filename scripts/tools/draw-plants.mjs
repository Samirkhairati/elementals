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
// Dried in the sun: a bright yellow. Young grass: a light, yellowish green.
const GOLD = ramp('#8f8442', '#aa9d4c', '#c7b85b', '#ddcf74', '#f4eaa8')
const LIGHT = ramp('#6c8a45', '#80a051', '#97b761', '#adcb76', '#cfe3a0')
const STALK = ramp('#74794d', '#949465', '#b3ae7e')
/** A third of the tuft is gaps, and never more than three blades stand side by side. */
const SPARSE = { thin: 0.34, run: 3, bent: 0.34 }
// (columns and rows of strands; a strand is two map pixels wide)
const pictures = {
  'grass-tall': meadowGrass(17, 15, 8, OLIVE),
  'grass-wide': meadowGrass(23, 12, 2, SAGE),
  'grass-short': meadowGrass(15, 9, 3, OLIVE),
  'grass-dry': meadowGrass(19, 14, 4, STRAW, { bent: 0.4 }),
  'grass-gold': meadowGrass(19, 14, 11, GOLD, { bent: 0.4 }),
  'grass-light': meadowGrass(17, 14, 21, LIGHT),
  // Low: a mown or grazed field, the edge of a path.
  'grass-stubble': meadowGrass(15, 6, 31, OLIVE, { bent: 0.2 }),
  'grass-gold-short': meadowGrass(17, 7, 14, GOLD, { bent: 0.25 }),
  'grass-light-short': meadowGrass(17, 7, 24, LIGHT, { bent: 0.25 }),
  // High: to the chest of a character, and over its head.
  'grass-high': meadowGrass(19, 23, 36, OLIVE),
  'grass-gold-high': meadowGrass(19, 27, 16, GOLD, { bent: 0.45 }),
  'grass-light-high': meadowGrass(19, 24, 23, LIGHT, { bent: 0.4 }),
  'grass-giant': meadowGrass(19, 32, 33, SAGE, { bent: 0.4 }),
  'grass-dry-giant': meadowGrass(17, 31, 41, STRAW, { bent: 0.45 }),
  // The same with more ground between the blades: for the edge of a field, a worn one, or to thin out a mix.
  'grass-tall-sparse': meadowGrass(17, 15, 8, OLIVE, SPARSE),
  'grass-short-sparse': meadowGrass(15, 9, 3, OLIVE, SPARSE),
  'grass-dry-sparse': meadowGrass(19, 14, 4, STRAW, { ...SPARSE, bent: 0.4 }),
  'grass-gold-sparse': meadowGrass(19, 14, 11, GOLD, { ...SPARSE, bent: 0.4 }),
  'grass-light-sparse': meadowGrass(17, 14, 21, LIGHT, SPARSE),
  'grass-high-sparse': meadowGrass(19, 23, 36, OLIVE, SPARSE),
  'grass-giant-sparse': meadowGrass(19, 32, 33, SAGE, { ...SPARSE, bent: 0.4 }),
  'flower-red': meadowGrass(14, 18, 5, OLIVE, { tall: 9, heads: ramp('#7d5450', '#966a63', '#ae857b'), stalk: STALK }),
  'flower-blue': meadowGrass(14, 16, 6, SAGE, { tall: 8, heads: ramp('#4d4866', '#605a7a', '#7d7799'), stalk: ramp('#566a4c', '#6f8260', '#8b9b75') }),
}
for (const [name, picture] of Object.entries(pictures)) savePicture(path.join(out, `${name}.png`), picture)
