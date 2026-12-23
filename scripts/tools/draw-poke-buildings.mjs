// Draws the poke buildings as transparent pictures, `<name>-clean.png`.
// node scripts/tools/draw-poke-buildings.mjs [name...] [--out <dir>]   (default: all of them, into project/graphics/images/city-exports/new-buildings/poke)
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { savePicture } from './pixelPicture.mjs'
import { centre } from './poke/centre.mjs'
import { berry } from './poke/berry.mjs'
import { care } from './poke/care.mjs'
import { gym } from './poke/gym.mjs'
import { lab } from './poke/lab.mjs'
import { mart } from './poke/mart.mjs'

const BUILDINGS = { centre, mart, care, berry, lab, gym }

const args = process.argv.slice(2), at = args.indexOf('--out')
const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const out = at >= 0 ? path.resolve(args.splice(at, 2)[1]) : path.join(repo, 'project/graphics/images/city-exports/new-buildings/poke')
for (const name of args.length ? args : Object.keys(BUILDINGS)) {
  if (!BUILDINGS[name]) throw new Error(`no building "${name}": ${Object.keys(BUILDINGS).join(', ')}`)
  savePicture(path.join(out, `${name}-clean.png`), BUILDINGS[name]())
}
