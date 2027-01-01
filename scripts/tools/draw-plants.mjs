#!/usr/bin/env node
// Draws the small plants of the vegetation demo (project/graphics/plants/): bands of thin upright grass and flowering stalks that fill a field
// (docs/vegetation.md).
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
const OLIVE = ramp('#566b40', '#63794a', '#708655', '#7d9361', '#b3c088')
const SAGE = ramp('#546a44', '#60774f', '#6c8359', '#798f64', '#acbb8c')
const STRAW = ramp('#6d6d3c', '#7d7b45', '#8d894f', '#9b965a', '#c9c188')
const STALK = ramp('#74794d', '#949465', '#b3ae7e')
const pictures = {
  'grass-tall': meadowGrass(34, 23, 8, OLIVE),
  'grass-wide': meadowGrass(44, 18, 2, SAGE),
  'grass-short': meadowGrass(28, 14, 3, OLIVE, { thin: 0.36 }),
  'grass-dry': meadowGrass(38, 21, 4, STRAW),
  'flower-red': meadowGrass(26, 32, 5, OLIVE, { tall: 15, heads: ramp('#7d5450', '#966a63', '#ae857b'), stalk: STALK }),
  'flower-blue': meadowGrass(26, 27, 6, SAGE, { tall: 14, heads: ramp('#4d4866', '#605a7a', '#7d7799'), stalk: ramp('#566a4c', '#6f8260', '#8b9b75') }),
}
for (const [name, picture] of Object.entries(pictures)) savePicture(path.join(out, `${name}.png`), picture)
