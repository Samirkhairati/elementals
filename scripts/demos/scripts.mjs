#!/usr/bin/env node
// Builds the Script Lab demo map (project/maps/demo-scripts.json): one station per demo script of phase 4 of the scenes plan
// (docs/scenes-and-scripting-plan.md, project/scripts/demo/*): an elevator with floors (a Platform driven by `demo/elevator`, floor
// panels and call buttons using Call Script, `arrived` makes it show "!"), a surf station (a pond: terrain kind "water", the action key
// at the shore asks to surf, `demo/surf`), a boulder puzzle (boulders that slide when bumped, `demo/boulder`; plates and
// `demo/switchboard`; `solved` opens a door), the clock autoload read by a sign (`demo/clocksign`) and a quest board that reads the
// resource table `demo.quests` (`demo/questboard`).
//
//   node scripts/demos/scripts.mjs          writes the map, the two sprites it needs (boulder, plate) and the Pokécentre's pad
//   node scripts/demos/scripts.mjs --check  only says whether they are up to date
//
// Run it with no editor open on project/ (the editor autosaves the maps it has open). Then
// `node scripts/export-maps.mjs --write --only demo-scripts --force` (and `--only pokecentre`) and `npm run assets:sync` copy them to the
// game. It rewrites the whole map (edits made to it in the editor are lost) and only adds or replaces the pad in the Pokécentre.
//
// `?map=demo-scripts` puts the player on the map's centre tile (18, 13); the pad in the Pokécentre arrives at (17, 16), on the path
// that runs across the lab.

import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { fileURLToPath } from 'node:url'
import { entityWithComponents } from '../../shared/sceneEntity.ts'
import { createGraphNode } from '../../shared/engine/graph.ts'
import { createDefaultComponent } from '../../shared/engine/components.ts'
import { deterministicId } from '../../shared/engine/ids.ts'
import { migrateMap } from '../../shared/engine/migrate.ts'
import { atomicWriteFile } from '../lib/atomicWrite.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const PROJECT = path.join(ROOT, 'project')
const MAPS = path.join(PROJECT, 'maps')
const MAP_ID = 'demo-scripts'
const W = 36
const H = 26
const OUTSIDE = 'outside.png'
/** Where the Pokécentre's pad puts the player. */
const ARRIVAL = { x: 17, y: 16 }

const anchor = (col, row) => ({ x: col * 32 + 16, y: (row + 1) * 32 })
const idOf = (seed) => deterministicId(`script-lab/${seed}`)

// ── event graphs ────────────────────────────────────────────────────────────────────────────────

/** One state: `entries` are [event node type, params, ...commands]; each event node starts its own chain of commands. */
function state(seed, name, entries, extra = {}) {
  const nodes = []
  entries.forEach(([type, params, ...commands], row) => {
    const chain = [createGraphNode(type, { params, x: 0, y: row * 180, id: idOf(`${seed}/${row}/when`) })]
    commands.forEach(([ctype, cparams], i) => chain.push(createGraphNode(ctype, { params: cparams, x: (i + 1) * 280, y: row * 180, id: idOf(`${seed}/${row}/${i}`) })))
    for (let i = 0; i + 1 < chain.length; i++) chain[i].out = { next: chain[i + 1].id }
    nodes.push(...chain)
  })
  return { id: idOf(`${seed}/state`), name, conditions: [], graph: { nodes, frames: [] }, solid: null, appearance: {}, ...extra }
}

const say = (text, speaker = '') => ['showText', { speaker, text }]
const emote = (emoteName, target = 'self', extra = {}) => ['emote', { target, emote: emoteName, text: '', ms: 800, wait: true, ...extra }]
const selfSwitch = (key, value) => ['setSelfSwitch', { key, value }]
const isOn = (key) => ({ kind: 'selfSwitch', key, value: true })
/** Call Script: the method of the script on `target` (a node id; default: this node) with arguments, and wait for it. */
const callScript = (method, args = [], target = 'self') => ['callScript', { target: target === 'self' ? 'self' : { entity: target }, autoload: '', method, args: args.map((value) => ({ value: String(value) })), wait: true }]

// ── entities ────────────────────────────────────────────────────────────────────────────────────

const sprite = (asset, extra = {}) => createDefaultComponent('Sprite', { asset, ...extra })
const movement = (props) => createDefaultComponent('Movement', props)
const solidBox = { width: 32, height: 32, offsetX: 0, offsetY: 0, isSolid: true }
/** An Area of `w` x `h` tiles whose bottom-centre is the anchor. */
const padArea = (w = 1, h = 1, offsetX = 0) => ({ width: w * 32, height: h * 32, offsetX, offsetY: 0 })

/** An entity node from a component bag, like the editor builds it. */
function entity(seed, name, col, row, bag, extra = {}, depth = 20) {
  const { x, y } = anchor(col, row)
  const base = { id: idOf(seed), type: 'entity', name, x, y, components: {}, children: [], ...extra }
  return entityWithComponents(base, { Transform: { x, y, depth }, ...bag })
}

/** A readable sign: talk to it to learn what the station next to it shows. */
function sign(seed, col, row, title, lines) {
  return entity(`${seed}/sign`, `Sign: ${title}`, col, row, {
    Sprite: sprite('objects/sign'),
    Collider: solidBox,
    Area: padArea(),
    Event: { states: [state(`${seed}/sign`, 'Read', [['onInteract', { face: false }, ...lines.map((l) => say(l, title))]])] },
  })
}

/** A chest that says something when opened. */
const chest = (seed, name, col, row, text) =>
  entity(seed, name, col, row, {
    Sprite: sprite('objects/chest'),
    Collider: solidBox,
    Area: padArea(),
    Event: { states: [state(seed, 'Chest', [['onInteract', { face: false }, emote('♥', 'player', { wait: false }), say(text, name)]])] },
  })

// ── stations ────────────────────────────────────────────────────────────────────────────────────

const LIFT = idOf('lift/lift')
const BOARD = idOf('boulders/board')
/** The elevator: three floors, each `FLOOR_HEIGHT` tiles above the last; floor 0 is the row the lift stands on. */
const FLOORS = 3
const FLOOR_HEIGHT = 3
const LIFT_COL = 4
const LIFT_BASE_ROW = 14
const floorRow = (floor) => LIFT_BASE_ROW - floor * FLOOR_HEIGHT
const FLOOR_NAMES = ['Ground floor', 'First floor', 'Second floor']

/** The panel on the shaft wall at a landing: pick a floor, and Call Script asks the lift's script to go there. */
function panel(floor) {
  const seed = `lift/panel${floor}`
  const when = createGraphNode('onInteract', { params: { face: false }, x: 0, y: 0, id: idOf(`${seed}/when`) })
  const options = [...FLOOR_NAMES.slice(0, FLOORS).map((label, i) => ({ id: `f${i}`, label })), { id: 'none', label: 'Never mind' }]
  const choices = createGraphNode('showChoices', { params: { options, cancel: 'last' }, x: 280, y: 0, id: idOf(`${seed}/choices`) })
  when.out = { next: choices.id }
  const calls = FLOOR_NAMES.slice(0, FLOORS).map((_, i) => {
    const [type, params] = callScript('goTo', [i], LIFT)
    return createGraphNode(type, { params, x: 600, y: i * 140, id: idOf(`${seed}/go${i}`) })
  })
  choices.out = Object.fromEntries(calls.map((c, i) => [`f${i}`, c.id]))
  const graph = { nodes: [when, choices, ...calls], frames: [] }
  return entity(seed, `Floor panel ${floor}`, LIFT_COL - 1, floorRow(floor), {
    Sprite: sprite('objects/sign'),
    Collider: solidBox,
    Area: padArea(),
    Event: { states: [{ id: idOf(`${seed}/state`), name: 'Panel', conditions: [], graph, solid: null, appearance: {} }] },
  })
}

/** A call button on a landing: Call Script sends the lift to this floor (and waits until it got there). */
const callButton = (floor, col) =>
  entity(`lift/call${floor}`, `Call button ${floor}`, col, floorRow(floor), {
    Sprite: sprite('objects/sign'),
    Collider: solidBox,
    Area: padArea(),
    Event: { states: [state(`lift/call${floor}`, 'Call', [['onInteract', { face: false }, callScript('goTo', [floor], LIFT)]])] },
  })

function elevator() {
  const e = []
  e.push(sign('lift', 2, 14, 'Elevator', [
    'The lift is a Platform node with the script demo/elevator (Properties > Script: floors 3, 3 tiles apart). The script moves it with a Move Route and sends the signal "arrived".',
    'Call buttons on each landing and a panel on the shaft wall use Call Script: target = the lift, method goTo, one argument (the floor). Step onto the lift when it stands at your landing, face the panel and pick a floor. The lift answers each arrival with a "!" (On Signal arrived, from itself).',
  ]))
  e.push(entity('lift/lift', 'Lift', LIFT_COL, LIFT_BASE_ROW, {
    Sprite: sprite('objects/lift'),
    Area: padArea(),
    Movement: movement({ controller: 'platform', speed: 70, path: [], platformAuto: false, opensTiles: true }),
    Script: { script: 'demo/elevator', props: { floors: FLOORS, floorHeight: FLOOR_HEIGHT } },
    Event: { states: [state('lift/lift', 'Lift', [['onSignal', { signal: 'arrived', from: 'self', blocks: false, priority: 0 }, emote('!', 'self', { ms: 700, wait: false })]])] },
  }, { id: LIFT }, 5))
  for (let f = 0; f < FLOORS; f++) e.push(panel(f))
  e.push(callButton(0, 8), callButton(1, 8), callButton(2, 8))
  return e
}

function surfStation() {
  return [
    sign('surf', 2, 18, 'Surf', [
      'The pond is Terrain kind "water" (the map blocks it). The script demo/surf sits on the "Surf ability" node: face the water and press the action key, answer Yes, and the player may walk on tiles of that kind until they step on land again.',
      'An island with a chest is out there. Try it.',
    ]),
    entity('surf/ability', 'Surf ability', 1, 18, { Script: { script: 'demo/surf', props: { water: 'water' } } }),
    chest('surf/chest', 'Island chest', 6, 21, 'You surfed over! (the player walks on "water" while surfing; stepping on land ends it).'),
  ]
}

function boulderRoom() {
  const e = []
  e.push(sign('boulders', 25, 15, 'Boulder puzzle', [
    'Each boulder has the script demo/boulder: when someone walks into its body the game sends the built-in signal "bumped", an On Signal node hears it and runs the script command "Boulder: slide away" (Other = the one who bumped).',
    'The Switchboard node has demo/switchboard (the group "boulders" must cover the group "switches"): it sends "solved" and the door hears that. Push both boulders onto the plates. Leave and come back to put them back.',
  ]))
  const rock = (n, col, row) =>
    entity(`boulders/rock${n}`, `Boulder ${n}`, col, row, {
      Sprite: sprite('objects/boulder'),
      Collider: solidBox,
      Area: padArea(),
      Movement: movement({ controller: 'none', speed: 120 }),
      Script: { script: 'demo/boulder', props: {} },
      Event: { states: [state(`boulders/rock${n}`, 'Rock', [['onSignal', { signal: 'bumped', from: 'self', blocks: false, priority: 0 }, ['script.demo/boulder.slide', {}]]])] },
    }, { groups: ['boulders'] })
  e.push(rock(1, 25, 6), rock(2, 25, 10))
  const plate = (n, col, row) => entity(`boulders/plate${n}`, `Plate ${n}`, col, row, { Sprite: sprite('objects/plate') }, { groups: ['switches'] }, 3)
  e.push(plate(1, 29, 6), plate(2, 29, 10))
  e.push(entity('boulders/board', 'Switchboard', 23, 3, { Script: { script: 'demo/switchboard', props: { boulders: 'boulders', switches: 'switches' } } }, { id: BOARD }))
  const hears = (signal, key) => ['onSignal', { signal, from: BOARD, blocks: false, priority: 0 }, selfSwitch('A', key)]
  e.push(entity('boulders/door', 'Door', 31, 8, {
    Sprite: sprite('objects/door'),
    Collider: solidBox,
    Area: padArea(),
    Event: { states: [
      state('boulders/door/closed', 'Closed', [hears('solved', true), ['onInteract', { face: false }, say('The door is shut tight. Something in this room controls it.', 'Door')]]),
      state('boulders/door/open', 'Open', [hears('unsolved', false)], { conditions: [isOn('A')], solid: false, appearance: { visible: false } }),
    ] },
  }))
  e.push(chest('boulders/chest', 'Vault chest', 33, 8, 'The door opened because every plate had a boulder on it (the switchboard sent "solved").'))
  return e
}

function middle() {
  return [
    sign('welcome', 16, 15, 'Script Lab', [
      'Welcome to the Script Lab! Every station here uses a script of project/scripts/demo (open them on the Scripts page): an elevator, surfing, a boulder puzzle, a clock and a quest board.',
      'Elevator: top left. Surf: bottom left. Boulders: top right. The clock and the board are down the path. The mat at the bottom of the lab takes you back to the Pokécentre.',
    ]),
    entity('clock', 'Clock sign', 15, 18, {
      Sprite: sprite('objects/sign'),
      Collider: solidBox,
      Area: padArea(),
      Script: { script: 'demo/clocksign', props: { clock: 'clock' } },
      Event: { states: [state('clock', 'Read', [['onInteract', { face: false },
        say('The clock is an autoload: a script (autoload/clock) that lives for the whole game, listed in project/autoloads.json, with no node. This sign\'s script asks it with game.autoload("clock").time().', 'Clock'),
        ['script.demo/clocksign.readTime', {}]]])] },
    }),
    entity('board', 'Quest board', 19, 18, {
      Sprite: sprite('objects/sign'),
      Collider: solidBox,
      Area: padArea(),
      Script: { script: 'demo/questboard', props: { table: 'demo.quests' } },
      Event: { states: [state('board', 'Read', [['onInteract', { face: false },
        say('The board reads the resource table demo.quests (Database > Quests; the table is declared by demo/resources.ts) with game.resources("demo.quests").', 'Quest board'),
        ['script.demo/questboard.readQuests', {}]]])] },
    }),
    entity('way-out', 'Way out', 17, 24, { Area: padArea(), Event: { states: [state('way-out', 'Leave', [['onEnter', { who: 'player' }, ['warp', { map: 'pokecentre', x: 6, y: 7, facing: 'down', fade: true }]]])] } }),
  ]
}

// ── tiles ───────────────────────────────────────────────────────────────────────────────────────

const outside = (x, y) => ({ tilesetId: OUTSIDE, x, y })
const T = { grass: outside(6, 1), sand: outside(6, 0), water: outside(6, 2), void: outside(7, 2), mat: outside(7, 0), stone: outside(0, 1) }

function tileLayer(seed, name, cells) {
  const data = {}
  for (const [col, row, t] of cells) data[String(row * W + col)] = t
  return { id: idOf(`layer/${seed}`), type: 'tile', name, data }
}
const rect = (c0, r0, c1, r1) => {
  const out = []
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) out.push([c, r])
  return out
}
const key = ([c, r]) => `${c},${r}`
const minus = (cells, gone) => {
  const drop = new Set(gone.map(key))
  return cells.filter((c) => !drop.has(key(c)))
}

function labMap() {
  const border = rect(0, 0, W - 1, H - 1).filter(([c, r]) => c === 0 || r === 0 || c === W - 1 || r === H - 1)

  // The elevator: a stone cliff with the shaft (column 4, rows 7-14) cut into it and a balcony at each upper landing.
  const balconies = [...rect(5, 7, 8, 8), ...rect(5, 10, 8, 11)]
  const shaft = rect(LIFT_COL, floorRow(FLOORS - 1) - 1, LIFT_COL, LIFT_BASE_ROW)
  const cliff = minus([...rect(3, 3, 9, 13), [3, 14], [3, 15], [4, 15]], balconies)

  // The pond: water with an island, where the surf station is.
  const island = rect(5, 20, 8, 22)
  const pond = minus(rect(3, 19, 10, 23), island)

  // The boulder room: walls with a doorway at the bottom, a divider with the door's gap, plates' floor.
  const roomWalls = minus(
    [...rect(22, 2, 34, 14).filter(([c, r]) => c === 22 || c === 34 || r === 2 || r === 14), ...rect(31, 3, 31, 13)],
    [[24, 14], [31, 8]],
  )
  const roomFloor = [...rect(23, 3, 33, 13), [24, 14]]

  const path = [...rect(1, 16, 34, 16), ...rect(17, 17, 17, 23)]
  const sand = [...path, ...balconies, ...roomFloor, [5, 14]]
  const mats = [[17, 24, T.mat]]
  // The shaft shows through the cliff: its cells keep the dark void tile, only blocked by the collision layer.
  const stoneCells = [...border, ...minus(cliff, shaft), ...roomWalls].map(([c, r]) => [c, r, T.stone])

  // Terrain: the pond is "water" (the Terrain node names the tiles; the surf script reads the kind).
  const terrainData = {}
  for (const [c, r] of pond) terrainData[String(r * W + c)] = T.water

  const blocked = [...border, ...cliff, ...shaft, ...pond, ...roomWalls]
  const collisionData = {}
  for (const [c, r] of blocked) collisionData[String(r * W + c)] = { tilesetId: '__collision__', x: 0, y: 0, group: idOf('collision/tiles') }

  return {
    name: 'Script Lab',
    width: W,
    height: H,
    schemaVersion: 12,
    nodes: [
      {
        id: idOf('ground'),
        type: 'group',
        name: 'Ground',
        children: [
          tileLayer('ground', 'ground', rect(0, 0, W - 1, H - 1).map(([c, r]) => [c, r, T.grass])),
          tileLayer('sand', 'sand', sand.map(([c, r]) => [c, r, T.sand])),
          tileLayer('water', 'water', pond.map(([c, r]) => [c, r, T.water])),
          tileLayer('shaft', 'shaft', shaft.map(([c, r]) => [c, r, T.void])),
          tileLayer('mats', 'mats', mats),
          tileLayer('stones', 'stones', stoneCells),
        ],
      },
      { id: idOf('terrain'), type: 'terrain', name: 'Terrain', data: terrainData, kinds: { [`${OUTSIDE}:6,2`]: 'water' } },
      { id: idOf('stations'), type: 'group', name: 'Stations', children: [...middle(), ...elevator(), ...surfStation(), ...boulderRoom()] },
      { id: idOf('collision'), type: 'collision', name: 'collision', data: collisionData, children: [{ id: idOf('collision/tiles'), type: 'collisionTiles', name: 'Tiles' }] },
    ],
  }
}

// ── the Pokécentre's pad ────────────────────────────────────────────────────────────────────────

/** The pad replaced where it is, or added last: running the other demo scripts then leaves this pad's place alone. */
const withPad = (children, padId, pad) => (children.some((c) => c.id === padId) ? children.map((c) => (c.id === padId ? pad : c)) : [...children, pad])

function withLabPad(pokecentre) {
  const map = migrateMap(pokecentre).value
  const padId = idOf('pokecentre/pad')
  const pad = entity('pokecentre/pad', 'To the Script Lab', 6, 8, {
    Area: padArea(),
    Event: { states: [state('pokecentre/pad', 'Teleport', [['onEnter', { who: 'player' }, ['warp', { map: MAP_ID, x: ARRIVAL.x, y: ARRIVAL.y, facing: 'down', fade: true }]]])] },
  })
  const nodes = map.nodes.map((n) => {
    if (n.type === 'group' && n.name === 'Entities') return { ...n, children: withPad(n.children ?? [], padId, pad) }
    if (n.type === 'group' && n.name === 'room') {
      return { ...n, children: (n.children ?? []).map((c) => (c.type === 'tile' && c.name === 'furniture' ? { ...c, data: { ...c.data, [String(8 * map.width + 6)]: { tilesetId: 'interior.png', x: 3, y: 9 } } } : c)) }
    }
    return n
  })
  return { ...map, nodes }
}

// ── the two sprites (written when missing) ──────────────────────────────────────────────────────

function crc32(buf) {
  return zlib.crc32(buf) >>> 0
}

/** A 32 x 32 RGBA PNG from `paint(x, y) => [r, g, b, a]`. */
function png32(paint) {
  const raw = Buffer.alloc(32 * (1 + 32 * 4))
  for (let y = 0; y < 32; y++) {
    const row = y * (1 + 32 * 4)
    raw[row] = 0
    for (let x = 0; x < 32; x++) raw.set(paint(x, y), row + 1 + x * 4)
  }
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data])
    const out = Buffer.alloc(8 + data.length + 4)
    out.writeUInt32BE(data.length, 0)
    body.copy(out, 4)
    out.writeUInt32BE(crc32(body), 8 + data.length)
    return out
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(32, 0)
  header.writeUInt32BE(32, 4)
  header.set([8, 6, 0, 0, 0], 8)
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
}

const CLEAR = [0, 0, 0, 0]
/** A grey rock with a light top and a dark underside. */
const boulderPixel = (x, y) => {
  const dx = (x - 15.5) / 13
  const dy = (y - 19) / 11
  const d = dx * dx + dy * dy
  if (d > 1) return CLEAR
  if (d > 0.82) return [58, 60, 68, 255]
  const light = 150 - Math.round(dy * 40) - Math.round(dx * 14)
  const speck = (x * 7 + y * 13) % 11 === 0 ? -18 : 0
  return [light + speck, light + 3 + speck, light + 12 + speck, 255]
}
/** A flat pressure plate: a dark slab with a bright ring. */
const platePixel = (x, y) => {
  if (x < 3 || x > 28 || y < 12 || y > 29) return CLEAR
  const edge = x < 5 || x > 26 || y < 14 || y > 27
  if (edge) return [47, 54, 64, 255]
  const dx = x - 15.5
  const dy = y - 21
  const r = Math.sqrt(dx * dx + dy * dy)
  if (r > 5 && r < 8) return [226, 178, 52, 255]
  return [92, 104, 120, 255]
}

const characterDef = (name, image) => ({
  version: 2,
  name,
  tags: [],
  pivot: { x: 0.5, y: 1 },
  facing: 'none',
  sheets: { sheet: { image, frameWidth: 32, frameHeight: 32, margin: 0, spacing: 0 } },
  clips: {},
  bindings: {},
  still: { sheet: 'sheet', frame: 0 },
})

// ── write ───────────────────────────────────────────────────────────────────────────────────────

// No trailing newline: the files are written the way the editor writes them, so its next save changes nothing.
const json = (v) => JSON.stringify(v, null, 2)
const check = process.argv.includes('--check')
const outputs = []
outputs.push([path.join(MAPS, `${MAP_ID}.json`), json(labMap())])
const pokecentreFile = path.join(MAPS, 'pokecentre.json')
outputs.push([pokecentreFile, json(withLabPad(JSON.parse(fs.readFileSync(pokecentreFile, 'utf8'))))])
for (const [id, name, paint] of [['boulder', 'Boulder', boulderPixel], ['plate', 'Pressure plate', platePixel]]) {
  const picture = path.join(PROJECT, 'graphics', 'sprites', 'objects', id, 'sheet.png')
  const def = path.join(PROJECT, 'database', 'characters', 'objects', `${id}.json`)
  // Written once: a picture or definition the author changed is left alone.
  if (!fs.existsSync(picture)) outputs.push([picture, png32(paint)])
  if (!fs.existsSync(def)) outputs.push([def, json(characterDef(name, `sprites/objects/${id}/sheet.png`))])
}

let stale = 0
for (const [file, content] of outputs) {
  const same = fs.existsSync(file) && (typeof content === 'string' ? fs.readFileSync(file, 'utf8') === content : fs.readFileSync(file).equals(content))
  if (same) continue
  stale++
  if (check) console.log(`out of date: ${path.relative(ROOT, file)}`)
  else {
    fs.mkdirSync(path.dirname(file), { recursive: true })
    if (typeof content === 'string') atomicWriteFile(file, content)
    else fs.writeFileSync(file, content)
    console.log(`wrote ${path.relative(ROOT, file)}`)
  }
}
if (stale === 0) console.log('up to date')
process.exitCode = check && stale > 0 ? 1 : 0
