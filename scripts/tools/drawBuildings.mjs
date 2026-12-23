import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { savePicture } from './pixelPicture.mjs'

/** Runs a building script: draws the named buildings of the command line (default: all) into new-buildings/<folder>, or into `--out <dir>`. */
export function drawBuildings(buildings, folder) {
  const args = process.argv.slice(2), at = args.indexOf('--out')
  const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
  const out = at >= 0 ? path.resolve(args.splice(at, 2)[1]) : path.join(repo, 'project/graphics/images/city-exports/new-buildings', folder)
  for (const name of args.length ? args : Object.keys(buildings)) {
    if (!buildings[name]) throw new Error(`no building "${name}": ${Object.keys(buildings).join(', ')}`)
    savePicture(path.join(out, `${name}-clean.png`), buildings[name]())
  }
}
