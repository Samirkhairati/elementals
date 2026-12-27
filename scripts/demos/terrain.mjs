// Painting terrains from a builder (scripts/demos/tiles.mjs, scenes.mjs): the editor's own solver on [col, row, tile] cells.

import fs from 'node:fs'
import path from 'node:path'
import { cleanAutotileSets, paintAutotile } from '../../shared/autotile.ts'
import { PROJECT } from './kit.mjs'

/** mulberry32: the same map every run. */
export function seeded(seed) {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const key = ([c, r]) => `${c},${r}`

/** The terrain sets of a tileset of project/tilesets/Outside. */
export const terrainSets = (tileset) => cleanAutotileSets(JSON.parse(fs.readFileSync(path.join(PROJECT, 'tilesets', 'Outside', `${tileset}.json`), 'utf8')).autotiles)

/** Cells painted through the terrain solver, the way the editor's brush does it. */
export function painter(set, tilesetId, random) {
  const cells = new Map()
  const paint = (list, terrain, extra = {}) => {
    const writes = paintAutotile({ set, tilesetId, read: (x, y) => cells.get(key([x, y])), cells: list.map(([x, y]) => ({ x, y })), terrain, random, ...extra })
    for (const w of writes) {
      if (w.tile) cells.set(key([w.x, w.y]), w.tile)
      else cells.delete(key([w.x, w.y]))
    }
  }
  return {
    cells,
    paint,
    /** A stroke of Path painting: each step joins the one before, like a drag of the brush. */
    path(list, terrain) {
      list.forEach((cell, i) => paint([cell], terrain, { path: true, prev: i > 0 ? { x: list[i - 1][0], y: list[i - 1][1] } : null }))
    },
    list: () => [...cells].map(([k, t]) => [...k.split(',').map(Number), t]),
  }
}

/** The first terrain of a tileset painted on `list`, as [col, row, tile] cells. */
export function paintTerrain(tileset, list, random) {
  const [set] = terrainSets(tileset)
  const p = painter(set, `${tileset}.png`, random)
  p.paint(list, set.terrains[0].id)
  return p.list()
}

/** A patch of the meadow tileset's tall grass, with its edges. */
export function tallGrass(cells, random) {
  const set = terrainSets('meadow').find((s) => s.terrains.some((t) => t.id === 'tall'))
  const p = painter(set, 'meadow.png', random)
  p.paint(cells, 'tall')
  return p.list()
}

/** The `kinds` of a Terrain node that give every tile of `cells` the kind `kind`. */
export const kindsOf = (cells, kind) => Object.fromEntries(cells.map(([, , t]) => [`${t.tilesetId}:${t.x},${t.y}`, kind]))
