// node .claude/skills/autotiles/check.mjs <name> [folder]  - every neighbourhood must get the tile that matches it.
import fs from 'node:fs'
import path from 'node:path'
import { ALL_BITS, BIT_OFFSET, cleanAutotileSets, paintAutotile } from '../../../shared/autotile.ts'
import { REPO } from './lib.mjs'

const [name, folder = 'Outside'] = process.argv.slice(2)
const sets = cleanAutotileSets(JSON.parse(fs.readFileSync(path.join(REPO, 'project/tilesets', folder, `${name}.json`))).autotiles)
let failed = 0
for (const set of sets) for (const terrain of set.terrains) {
  let wrong = 0
  for (let m = 0; m < 256; m++) {
    const on = ALL_BITS.filter((_, i) => (m >> i) & 1)
    const cells = [{ x: 5, y: 5 }, ...on.map((b) => ({ x: 5 + BIT_OFFSET[b].dx, y: 5 + BIT_OFFSET[b].dy }))]
    const grid = new Map()
    for (const w of paintAutotile({ set, terrain: terrain.id, cells, tilesetId: name, read: (x, y) => grid.get(`${x},${y}`) ?? null, random: () => 0.5 })) {
      grid.set(`${(w.cell ?? w).x},${(w.cell ?? w).y}`, w.tile ?? w.value ?? w.ref)
    }
    const got = grid.get('5,5')
    const tile = got && set.tiles.find((t) => t.x === got.x && t.y === got.y)
    const want = on.filter((b) => b.length === 1 || [...b].every((s) => on.includes(s)))
    if (!tile || Object.keys(tile.bits).sort().join() !== want.sort().join()) wrong++
  }
  console.log(`${name} / ${terrain.name}: ${set.tiles.length} tiles, 256 neighbourhoods, ${wrong} wrong`)
  failed += wrong
}
process.exit(failed || !sets.length ? 1 : 0)
