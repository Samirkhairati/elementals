#!/usr/bin/env node
// Draws the pictures of the Pixel UI theme (project/graphics/ui/pixel/): window frames for 9-slice, the cursor and the HP box.
//
//   node scripts/tools/draw-ui.mjs [--out <dir>]
//
// project/ui-themes.json says where each is cut. One pixel here is one pixel of the UI's font, so frames and letters fit together.
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { painter, savePicture } from './pixelPicture.mjs'

const i = process.argv.indexOf('--out')
const out = i > 0 ? path.resolve(process.argv[i + 1]) : path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../project/graphics/ui/pixel')

const picture = painter({
  ink: '#28304a',
  navy: '#34518a',
  blue: '#5784c4',
  sky: '#a3c8ee',
  white: '#fbfcff',
  mist: '#dfe6f2',
  slate: '#69738c',
  steel: '#98a3bb',
  cream: '#fff6d8',
  gold: '#e2a93b',
  brown: '#8a5a1c',
  red: '#d8473f',
  redDark: '#96262b',
})

/** A frame of `rings` (from the outside in, one pixel each) around `fill`, its corners rounded by `radius`. */
function frame(size, radius, rings, fill) {
  const g = picture(size, size, 0, 0)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const cx = Math.min(x, size - 1 - x) + 0.5
      const cy = Math.min(y, size - 1 - y) + 0.5
      const ring = cx < radius && cy < radius ? radius - Math.hypot(radius - cx, radius - cy) : Math.min(cx, cy)
      if (ring < 0) continue
      const c = rings[Math.floor(ring)] ?? fill
      if (c) g.px(x, y, c)
    }
  }
  return g
}

/** The arrow beside the picked row. */
function cursor() {
  const g = picture(7, 9, 0, 0)
  for (let y = 0; y < 9; y++) g.rect(1, y, 1 + (y < 5 ? y : 8 - y), y, 'ink')
  return g
}

/** The arrow under a text that goes on. */
function more() {
  const g = picture(9, 6, 0, 0)
  for (let y = 0; y < 5; y++) g.rect(y, y, 8 - y, y, y === 0 ? 'redDark' : 'red')
  g.rect(4, 5, 4, 5, 'redDark')
  return g
}

/** A battler's box: a whole picture, its slanted foot would not survive being stretched. */
function battler() {
  const [w, h] = [128, 40]
  const g = picture(w, h, 0, 0)
  const shape = (d, c) => g.poly([[d, 3 + d], [3 + d, d], [w - 3 - d, d], [w - d, 3 + d], [w - d, h - 14 - (d >> 1)], [w - 11 - d, h - 4 - d], [3 + d, h - 4 - d], [d, h - 7 - d]], c)
  g.poly([[4, h - 4], [w - 11, h - 4], [w - 14, h], [8, h]], 'steel')
  shape(0, 'ink')
  shape(1, 'steel')
  shape(2, 'white')
  return g
}

const pictures = {
  window: frame(24, 6, ['ink', 'sky', 'blue', 'navy', 'mist'], 'white'),
  dialogue: frame(24, 7, ['ink', 'white', 'sky', 'blue', 'blue', 'navy', 'mist'], 'white'),
  plate: frame(18, 5, ['ink', 'gold', 'gold', 'brown'], 'cream'),
  toast: frame(18, 4, ['ink', 'steel', 'slate'], 'white'),
  cursor: cursor(),
  more: more(),
  battler: battler(),
}
for (const [name, g] of Object.entries(pictures)) savePicture(path.join(out, `${name}.png`), g)
