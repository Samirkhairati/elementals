// Draws the city's front stairs (seen from the front, climbing away from us) in the colours of the ledge walls: treads lit on their
// front edge, a dark riser under each, a coping on both sides with a post cap at its foot and its head.
// node scripts/tools/draw-city-stairs.mjs [--out <dir>]   (default: project/graphics/images/city-exports/stairs)
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { hash, painter, savePicture } from './pixelPicture.mjs'

const picture = painter({
  ink: '#38323c', post: '#454650', lipHi: '#e3e8a4', lip: '#d2d88d', lipDk: '#b3b87b', rimDk: '#6c7a6c', collarLt: '#c9caac', collar: '#b4b598', collarDk: '#92957c',
  treadHi: '#cdd29a', tread: '#abb07d', treadDk: '#8f9469', riser: '#4c5752', riserDk: '#404a46', under: '#35363d', moss: '#5d6147', mossLt: '#7b8a4c', brown: '#5c513f',
})
const STEP = 8, SIDE = 12

/** A post cap like the walls' ones, 20 px wide, its foot at y. */
function cap(g, x, y) {
  g.rect(x, y - 19, x + 19, y, 'ink'); g.rect(x + 1, y - 18, x + 18, y - 6, 'lip'); g.rect(x + 1, y - 18, x + 18, y - 17, 'lipHi'); g.rect(x + 1, y - 18, x + 2, y - 6, 'lipHi'); g.rect(x + 17, y - 16, x + 18, y - 6, 'lipDk'); g.rect(x + 1, y - 7, x + 18, y - 6, 'lipDk')
  g.rect(x + 1, y - 5, x + 18, y - 1, 'post'); g.rect(x + 3, y - 4, x + 16, y - 3, 'collarDk')
}
function stairs(w, h, headPosts) {
  const g = picture(w, h, 0, 0)
  for (let y = 0; y < h; y += STEP) {
    g.rect(0, y, w - 1, y + 4, 'tread'); g.rect(0, y, w - 1, y, 'treadDk'); g.rect(0, y + 3, w - 1, y + 4, 'treadHi'); g.rect(0, y + 5, w - 1, y + 7, 'riser'); g.rect(0, y + 5, w - 1, y + 5, 'under'); g.rect(0, y + 7, w - 1, y + 7, 'riserDk')
    for (let x = SIDE; x < w - SIDE; x++) { // worn edges, a joint here and there, moss in the corners
      const p = hash(x >> 1, y, 5)
      if (p < 0.05) g.rect(x, y + 3, x, y + 3, 'tread'); else if (p > 0.975) g.px(x, y + 1, 'treadDk')
      if (hash(x, y, 9) > 0.988) g.rect(x, y + 1, x, y + 4, 'treadDk')
      const edge = Math.min(x - SIDE, w - SIDE - 1 - x)
      if (edge < 7 && hash(x >> 1, y >> 2, 21) > 0.55 + edge * 0.05) { g.px(x, y + 5, 'moss'); g.px(x, y + 4, 'mossLt') }
    }
  }
  for (const x of [0, w - SIDE]) {
    g.rect(x, 0, x + SIDE - 1, h - 1, 'ink'); g.rect(x + 1, 0, x + SIDE - 2, h - 1, 'lip'); g.rect(x + 1, 0, x + 2, h - 1, 'lipHi'); g.rect(x + SIDE - 3, 0, x + SIDE - 2, h - 1, 'lipDk')
    for (let y = 27; y < h; y += 32) { g.rect(x + 1, y, x + SIDE - 2, y, 'rimDk'); g.rect(x + 1, y + 1, x + SIDE - 2, y + 1, 'lipHi') }
  }
  for (let y = 0; y < h; y++) g.rect(SIDE, y, SIDE + 2, y, ['ink', 'tread', 'tread', 'tread', 'tread', 'under', 'under', 'under'][y % 8] === 'tread' ? 'treadDk' : 'under') // the left coping's shadow
  for (const x of [0, w - 20]) { cap(g, x, h - 1); if (headPosts) cap(g, x, 19) }
  return g
}

const at = process.argv.indexOf('--out'), repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const out = at >= 0 ? path.resolve(process.argv[at + 1]) : path.join(repo, 'project/graphics/images/city-exports/stairs')
savePicture(path.join(out, 'front-short.png'), stairs(96, 96, true))
savePicture(path.join(out, 'front-tall.png'), stairs(128, 160, true))
savePicture(path.join(out, 'front-hill.png'), stairs(128, 288, false))
