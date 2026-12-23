#!/usr/bin/env node
// Builds the map Terrace City (project/scenes/maps/terrace-city.json) from the clean building pictures and the terrain tilesets:
// an upper street on a tall wall, a terrace half as high on the left, a plaza below them and the pipe wall along the south.
//
//   node scripts/tools/build-terrace-city.mjs           writes it, when there is none yet
//   node scripts/tools/build-terrace-city.mjs --force   writes it again: what was changed in the editor since is lost
//
// Then `node scripts/export-maps.mjs --write --only terrace-city` and `npm run assets:sync` copy it to the game (`?map=terrace-city`).

import fs from 'node:fs'
import path from 'node:path'
import { cleanAutotileSets, paintAutotile } from '../../shared/autotile.ts'
import { createDefaultComponent } from '../../shared/engine/components.ts'
import { entityWithComponents } from '../../shared/sceneEntity.ts'
import { PROJECT, demoKit, levelFile, levelOutput, minus, rect, writeOutputs } from '../demos/kit.mjs'
import { hash } from './pixelPicture.mjs'

const MAP_ID = 'terrace-city', W = 64, H = 36, T = 32
const kit = demoKit('terrace-city'), { idOf, tileLayer, collisionLayer, state } = kit
const ART = 'images/city-exports'

// ── ground ──────────────────────────────────────────────────────────────────────────────────────

let turn = 0
const random = () => hash(++turn, 7, 2026)
/**
 * A TileMap with the terrain of `tileset` painted on `cells`. It is painted past the edges of what is shown, so nothing ends at the
 * map's border: `keep` says which cells stay. `plain` = cells that get the terrain's inner tile (the head of a flight of stairs).
 * `front` picks the tile of a straight front edge by its column, so a wall's posts stand evenly.
 */
function terrain(name, tileset, cells, { keep = () => true, plain = [], front, z } = {}) {
  const [set] = cleanAutotileSets(JSON.parse(fs.readFileSync(path.join(PROJECT, 'tilesets/Outside', `${tileset}.json`), 'utf8')).autotiles)
  const done = new Map()
  for (const w of paintAutotile({ set, tilesetId: `${tileset}.png`, terrain: set.terrains[0].id, cells: cells.map(([x, y]) => ({ x, y })), read: (x, y) => done.get(`${x},${y}`), random })) if (w.tile) done.set(`${w.x},${w.y}`, w.tile)
  const inner = set.tiles.find((t) => Object.keys(t.bits).length === 8 || ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'].every((k) => t.bits[k]))
  const straight = new Set(set.tiles.filter((t) => Object.keys(t.bits).sort().join() === 'e,n,ne,nw,w').map((t) => `${t.x},${t.y}`))
  if (front) for (const [k, t] of done) if (straight.has(`${t.x},${t.y}`)) { const [x, y] = front(Number(k.split(',')[0])); done.set(k, { ...t, x, y }) }
  for (const [c, r] of plain) done.set(`${c},${r}`, { tilesetId: `${tileset}.png`, x: inner.x, y: inner.y })
  const list = [...done].map(([k, t]) => [...k.split(',').map(Number), t]).filter(([c, r]) => c >= 0 && r >= 0 && c < W && r < H && keep(c, r))
  return tileLayer(name, name, list, W, z === undefined ? {} : { z })
}
/** A patch with uneven edges: a rectangle with some of its border cells gone. */
const patch = (c0, r0, c1, r1, salt) => rect(c0, r0, c1, r1).filter(([c, r]) => {
  const edge = c === c0 || c === c1 || r === r1, corner = (c === c0 || c === c1) && (r === r0 || r === r1)
  return !corner && !(edge && hash(c >> 1, r >> 1, salt) > 0.7)
})

const UPPER = 13, TERRACE = 24, SOUTH = 31 // the rows of the three walls' copings
const LEFT = 25 // the terrace's last column
const STAIRS = { terrace: [15, 17], plaza: [42, 45], south: [36, 39], hill: [26, 29] }
/** The front of a ledge wall whose plain pieces are in `row`: a post every six columns. The pipe wall's: a girder every three, a pipe's mouth now and then. */
const ledge = (row) => (c) => [c % 6 === 0 ? 0 : 1 + Math.floor(hash(c, row, 4) * 3), row]
const girders = (c) => [(c % 6) + (Math.floor(c / 6) % 3 === 1 && c % 6 > 2 ? 3 : 0), 30]
const gap = ([a, b], r) => rect(a, r, b, r)

function ground() {
  const upper = minus(rect(-3, -3, W + 2, UPPER), [...gap(STAIRS.terrace, UPPER), ...gap(STAIRS.plaza, UPPER)])
  const heads = [...gap(STAIRS.terrace, UPPER - 1), ...gap(STAIRS.plaza, UPPER - 1)]
  return [
    terrain('plaza', 'pipewall', minus(rect(-3, UPPER, W + 2, SOUTH), gap(STAIRS.south, SOUTH)), { plain: gap(STAIRS.south, SOUTH - 1), front: girders }),
    terrain('plaza grass', 'gardengrass', [...patch(31, 16, 41, 26, 3), ...rect(32, 16, 40, 24)], { z: 1 }),
    terrain('plaza path', 'cobblepath', [...rect(35, 22, 36, 28), ...rect(34, 21, 39, 23)].filter(([, r]) => r <= 26), { z: 1 }),
    terrain('terrace', 'ledgewall-short', rect(-3, UPPER, LEFT, TERRACE), { z: 2, front: ledge(12), keep: (c, r) => r > UPPER && !(c === LEFT && r >= TERRACE - 1) }),
    terrain('terrace stones', 'pipefloor', [...rect(-3, 22, 24, 23), ...rect(15, 16, 17, 22)], { z: 3, keep: (c, r) => r > UPPER + 2 }),
    terrain('terrace grass', 'gardengrass', [...patch(19, 14, 24, 22, 5), ...rect(20, 14, 23, 21)], { z: 3, keep: (c, r) => r > UPPER + 2 }),
    terrain('terrace path', 'cobblepath', rect(21, 18, 22, 22), { z: 3 }),
    terrain('upper street', 'ledgewall-tall', upper, { z: 4, front: ledge(20), plain: heads, keep: (c) => c > LEFT }),
    terrain('upper street west', 'ledgewall-short', upper, { z: 4, front: ledge(12), plain: heads, keep: (c) => c <= LEFT }),
    terrain('street stones', 'pipefloor', [...rect(-3, 10, 28, 11), ...rect(29, 10, 53, 11), ...rect(26, 9, 29, 11), ...gap(STAIRS.terrace, 12), ...gap(STAIRS.plaza, 12)], { z: 5 }),
    terrain('hill', 'gardengrass', [...rect(-3, -3, W + 2, 8), ...rect(54, 8, W + 2, 11)], { z: 6 }),
    terrain('lookout', 'cobblepath', [...rect(54, 10, 59, 11), ...rect(57, 9, 59, 11)], { z: 6 }),
  ]
}

// ── buildings ───────────────────────────────────────────────────────────────────────────────────

/** Where each picture's doorway is ([x, y, width, height] from its top left), and the columns the building stands on. */
const HOUSE = {
  a: { door: [70, 207, 41, 42], body: [30, 132] }, b: { door: [70, 210, 25, 39], body: [15, 146] }, c: { door: [41, 209, 23, 38], body: [16, 143] }, d: { door: [85, 213, 21, 38], body: [12, 146] },
  e: { door: [58, 199, 41, 49], body: [14, 146] }, f: { door: [69, 196, 58, 58], body: [16, 144] }, g: { door: [31, 201, 26, 50], body: [9, 151] }, h: { door: [49, 201, 64, 51], body: [9, 150] },
  i: { door: [46, 202, 27, 45], body: [17, 144] }, j: { door: [38, 198, 45, 49], body: [13, 145] },
  centre: { door: [62, 205, 35, 36], body: [4, 148] }, mart: { door: [80, 207, 31, 38], body: [13, 175] }, care: { door: [80, 195, 32, 36], body: [4, 171] }, berry: { door: [67, 194, 27, 41], body: [2, 141] }, lab: { door: [65, 206, 30, 36], body: [9, 156] }, gym: { door: [79, 187, 35, 37], body: [1, 188] },
}
const WIDE = { mart: 192, care: 192, gym: 192 }
const TITLE = { centre: 'Poke Centre', mart: 'Poke Mart', care: 'Day Care', berry: 'Berry Shop', lab: 'Lab', gym: 'Gym' }

const shape = (seed, x0, y0, x1, y1) => ({ id: idOf(`${seed}/shape`), type: 'collisionShape', name: '', closed: true, points: [[x0, y1], [x1, y1], [x1, y0], [x0, y0]].map(([x, y]) => ({ x, y })) })
const body = (seed, ...boxes) => ({ id: idOf(`${seed}/collision`), type: 'collision', name: 'Collision', data: {}, cellAnchor: { x: 0, y: 0 }, children: boxes.map((b, i) => shape(`${seed}/${i}`, ...b)) })
const sprite = (seed, name, graphicId, x, y) => ({ id: idOf(seed), type: 'picture', name, graphicId, x, y })

/** A door that opens and leads inside. Like the doors of the first city, all of them lead to the Pokécentre for now. */
function door(seed, name, asset, [dx, dy, w, h], left, base) {
  const x = Math.round(left + dx + w / 2), y = base + 2, wide = Math.max(32, w)
  const s = state(seed, 'State 1', [['onEnter', { who: 'player' }, ['playAnimation', { target: 'self', animation: 'open', speed: 3, wait: true, then: 'hold' }], ['warp', { map: 'pokecentre', x: 5, y: 8, facing: 'up', fade: true }]], ['onBump', { who: 'player' }]])
  const [enter, open, , bump] = s.graph.nodes
  bump.out = { next: open.id }
  if (enter.type !== 'onEnter' || bump.type !== 'onBump') throw new Error('the door graph changed')
  const box = { width: wide, height: 32, offsetX: 0, offsetY: 0 }
  return entityWithComponents({ id: idOf(seed), type: 'entity', name, x, y, components: {}, children: [], groups: ['door'] }, {
    Transform: { x, y, depth: 20, free: true },
    Sprite: createDefaultComponent('Sprite', { asset, offsetY: dy + h - 256 - 2 }),
    Collider: { ...box, isSolid: true }, Area: box, Event: { states: [s] },
  })
}
/** A house whose picture is centred on x and stands on the line y. */
function house(name, x, y) {
  const at = HOUSE[name], poke = name.length > 1, left = x - (WIDE[name] ?? 160) / 2, title = TITLE[name] ?? `House ${name.toUpperCase()}`
  return {
    id: idOf(`house/${name}`), type: 'group', name: title, x, y, collapsed: true, ySort: true,
    children: [
      sprite(`house/${name}/picture`, name, `${ART}/new-buildings/${poke ? 'poke' : 'other'}/${name}-clean.png`, x, y),
      body(`house/${name}`, [left + at.body[0], y - 68, left + at.body[1], y - 1]),
      door(`house/${name}/door`, `${title} Door`, poke ? `objects/${name}-door` : `objects/building-${name}-door`, at.door, left, y),
    ],
  }
}
/** A picture that blocks at its foot: `half` = half the width it stands on, `deep` = how far back. */
const prop = (seed, name, file, x, y, half = 0, deep = 12) => ({ id: idOf(`prop/${seed}`), type: 'group', name, x, y, collapsed: true, ySort: true, children: [sprite(`prop/${seed}/picture`, name, `${ART}/${file}.png`, x, y), ...(half ? [body(`prop/${seed}`, [x - half, y - deep, x + half, y - 1])] : [])] })

const STREET = 320, MIDDLE = 704, PLAZA = 736
const group = (name, z, children, extra = {}) => ({ id: idOf(`group/${name}`), type: 'group', name, x: 0, y: 0, z, children, ...extra })

function stairsNodes() {
  const at = ([a, b], y, file) => sprite(`stairs/${file}/${a}`, file, `${ART}/stairs/${file}.png`, ((a + b + 1) * T) / 2, y)
  return [at(STAIRS.hill, 288, 'front-hill'), at(STAIRS.terrace, 512, 'front-short'), at(STAIRS.plaza, 576, 'front-tall'), at(STAIRS.south, H * T, 'front-tall')]
}
/** The side stairs from the terrace down to the plaza: the saved pattern, its pillar on the terrace's corner (the terrace leaves those cells out, or its rail would close the way). */
function sideStairs() {
  const { patterns } = JSON.parse(fs.readFileSync(path.join(PROJECT, 'tileset-settings.json'), 'utf8'))
  const { cells } = patterns.find((p) => p.id === 'ledge-stairs-short-right')
  return tileLayer('side stairs', 'side stairs', Object.entries(cells).map(([k, t]) => { const [c, r] = k.split(',').map(Number); return [LEFT + c, TERRACE - 1 + r, t] }), W, { z: 6 })
}

function city() {
  const upper = [
    prop('fan-house', 'Fan House', 'buildings/left/fan-house', 60, STREET, 54, 60), ...[['c', 190], ['g', 335], ['berry', 490], ['h', 632], ['i', 768]].map(([n, x]) => house(n, x, STREET)),
    ...[['mart', 1056], ['lab', 1226], ['f', 1376]].map(([n, x]) => house(n, x, STREET)), prop('shutter-shop', 'Shutter Shop', 'buildings/left/shutter-shop', 1494, STREET, 40, 60), house('j', 1610, STREET),
  ]
  const lower = [...[['e', 80], ['b', 226], ['a', 376]].map(([n, x]) => house(n, x, MIDDLE)), house('gym', 936, PLAZA), ...[['centre', 1552], ['care', 1722], ['d', 1890]].map(([n, x]) => house(n, x, PLAZA))]
  const props = [
    prop('pit', 'Pit wall', 'buildings/pit/pit-back', 1206, 592, 150, 40),
    prop('pit-fence', 'Pit fence', 'buildings/pit/orange-fence', 1206, 640, 118, 14),
    prop('crate', 'Crate', 'props/crate', 1290, 676, 15, 14), prop('cycle', 'Bicycle', 'props/cycle', 1090, 776, 24, 8), prop('cycle-hill', 'Bicycle', 'props/cycle', 1690, 352, 24, 8), prop('pump', 'Pump', 'props/pump', 1240, 800, 12, 12),
    prop('postbox', 'Postbox', 'props/postbox', 1470, 760, 8, 8), prop('postbox-terrace', 'Postbox', 'props/postbox', 612, 716, 8, 8),
    prop('pole-street', 'Power pole', 'props/left-pole', 1760, 330, 7, 8), prop('pole-low', 'Power pole', 'props/middle-pole', 250, 970, 8, 8), prop('pole-east', 'Power pole', 'props/middle-pole', 1720, 988, 8, 8),
    prop('fence-west', 'Fence', 'props/left-fence', 440, 992, 118, 8), prop('fence-east', 'Fence', 'props/down-fence', 1560, 992, 118, 8),
    prop('grass-west', 'Tall grass', 'decorations/tall-grass/front-grass', 640, 1000), prop('grass-pit', 'Tall grass', 'decorations/tall-grass/back-grass', 1206, 622), prop('grass-hill', 'Tall grass', 'decorations/tall-grass/back-grass', 1870, 300), prop('grass-terrace', 'Tall grass', 'decorations/tall-grass/front-grass', 704, 596),
  ]
  const blocked = [...rect(0, 0, W - 1, 8).filter(([c]) => c < STAIRS.hill[0] || c > STAIRS.hill[1])]
  return {
    name: 'Terrace City', width: W, height: H, schemaVersion: 12,
    nodes: [
      group('Ground', 0, ground()),
      group('Stairs', 8, stairsNodes()), group('Side stairs', 0, [sideStairs()]),
      group('Upper street', 25, upper, { ySort: true }), group('Terrace and plaza', 25, lower, { ySort: true }), group('Props', 25, props, { ySort: true }),
      { ...collisionLayer('blocked', blocked, W), name: 'Blocked' },
    ],
  }
}

if (fs.existsSync(levelFile(MAP_ID)) && !process.argv.includes('--force') && !process.argv.includes('--check')) throw new Error(`${path.relative(process.cwd(), levelFile(MAP_ID))} is there already; --force writes it again`)
writeOutputs([levelOutput(MAP_ID, city())])
