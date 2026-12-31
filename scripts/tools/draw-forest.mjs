#!/usr/bin/env node
// Draws the pictures of the Golden Forest (project/graphics/forest/): trees, plants, rocks, wooden things and the ground of its map.
//
//   node scripts/tools/draw-forest.mjs [--out <dir>]
//
// Then `npm run demo:forest` builds the map and the reusable scenes from them.
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { savePicture } from './pixelPicture.mjs'
import { ramp } from './forest/art.mjs'
import { AUTUMN, bush, fern, flowers, oak, pine, reeds, tallGrass } from './forest/plants.mjs'
import { bench, bridge, fence, lamp, log, mushrooms, rock, signpost, stump } from './forest/props.mjs'
import { traveller } from './forest/traveller.mjs'
import { lilies, paintGround } from './forest/ground.mjs'

const i = process.argv.indexOf('--out')
const out = i > 0 ? path.resolve(process.argv[i + 1]) : path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../project/graphics/forest')

// from dark to light: two for the mat at the foot, the blades', the pale tips
const STRAW = ramp('#1f1d10', '#2c2814', '#42381b', '#544722', '#67572a', '#7a6833', '#a08c4c')
const OLIVE = ramp('#191f10', '#232b15', '#333c1d', '#414b24', '#50592b', '#5f6834', '#868a4c')
const { ground, water } = paintGround()
const pictures = {
  'pine-tall': pine(136, 206, 1),
  'pine-wide': pine(128, 172, 21, { lean: 1 }),
  pine: pine(100, 150, 2),
  'pine-young': pine(66, 98, 3),
  oak: oak(156, 164, 4),
  'oak-autumn': oak(150, 158, 5, AUTUMN),
  bush: bush(54, 42, 6),
  'bush-small': bush(44, 36, 7),
  'bush-berries': bush(50, 40, 16, undefined, [[150, 34, 30], [226, 84, 58]]),
  'grass-dry': tallGrass(36, 46, 3, STRAW),
  'grass-tall': tallGrass(40, 42, 10, OLIVE),
  reeds: reeds(40, 50, 9),
  fern: fern(46, 36, 10),
  'flowers-white': flowers(52, 28, 11, ramp('#8f8a78', '#cfc8ae', '#f4efd8')),
  'flowers-orange': flowers(48, 28, 12, ramp('#8c3b14', '#cf6a1e', '#f3a13a')),
  'flowers-blue': flowers(46, 28, 13, ramp('#3d4676', '#6c7db4', '#b2c1e6')),
  lilies: lilies(1),
  'rock-big': rock(66, 52, 1),
  'rock-small': rock(40, 28, 2),
  lamp: lamp(),
  bench: bench(),
  stump: stump(1),
  log: log(1),
  mushrooms: mushrooms(1),
  signpost: signpost(),
  fence: fence(1),
  bridge: bridge(),
  'bridge-rail': bridge({ front: true }),
  'ground/forest-floor': ground,
  'ground/forest-stream': water,
}
// the character's sheet is a sprite, beside the others
savePicture(path.join(out, i > 0 ? 'traveller.png' : '../sprites/characters/traveller/walk.png'), traveller())
for (const [name, picture] of Object.entries(pictures)) savePicture(path.join(out, `${name}.png`), picture)
