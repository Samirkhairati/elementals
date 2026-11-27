#!/usr/bin/env node
// Builds the Behaviour Park demo map (project/maps/demo-behaviours.json): one station per behaviour of phase 2 of the
// scenes plan (docs/scenes-and-scripting-plan.md): trainers with a Sight (line and cone) that spot the player, "!" and walk
// up, a guard who patrols a garden, a kid who follows a teacher, an Area that touches another Area, a jogger who bumps
// into you, terrain kinds (tall grass, ice you slide on), a raft that ferries you over a river and an elevator.
//
//   node scripts/demos/behaviours.mjs          writes the map (and the Pokécentre's pad that leads there)
//   node scripts/demos/behaviours.mjs --check  only says whether they are up to date
//
// Run it with no editor open on project/ (the editor autosaves the maps it has open). Then `npm run maps:export --
// --only demo-behaviours --only pokecentre --force` and `npm run assets:sync` copy them to the game. It rewrites the whole
// park map (edits made to it in the editor are lost) and only adds or replaces the pad in the Pokécentre.
//
// `?map=demo-behaviours` puts the player on the map's centre tile (17, 11); the pad in the Pokécentre arrives at (17, 9),
// on the path that runs across the park.

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { entityWithComponents } from '../../shared/sceneEntity.ts'
import { createGraphNode } from '../../shared/engine/graph.ts'
import { createDefaultComponent } from '../../shared/engine/components.ts'
import { deterministicId } from '../../shared/engine/ids.ts'
import { migrateMap } from '../../shared/engine/migrate.ts'
import { atomicWriteFile } from '../lib/atomicWrite.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const MAPS = path.join(ROOT, 'project/maps')
const MAP_ID = 'demo-behaviours'
const W = 34
const H = 22
const OUTSIDE = 'outside.png'
const GRASS = 'grass.png'
/** Where the Pokécentre's pad puts the player, and where the guard sends them back to. */
const ARRIVAL = { x: 17, y: 9 }

const anchor = (col, row) => ({ x: col * 32 + 16, y: (row + 1) * 32 })
const idOf = (seed) => deterministicId(`behaviour-park/${seed}`)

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

/** A trainer: spots the player with its Sight, "!", walks up and talks; beaten (self switch A) they only talk. */
function trainer(seed, name, col, row, facing, sight, asset, lines) {
  const challenge = [emote('!'), ['approach', { target: 'self', other: 'other' }], say(lines.challenge, name), say(lines.beaten, name), selfSwitch('A', true)]
  return entity(seed, name, col, row, {
    Sprite: sprite(asset, { facing }),
    Collider: solidBox,
    Area: padArea(),
    Movement: movement({ controller: 'none', speed: 120 }),
    Sight: sight,
    Event: { states: [
      state(`${seed}/ready`, 'Ready', [['onSpotted', { when: 'spotted', blocks: true }, ...challenge], ['onInteract', { face: true }, ...challenge.slice(2)]]),
      state(`${seed}/beaten`, 'Beaten', [['onInteract', { face: true }, say(lines.after, name)]], { conditions: [isOn('A')] }),
    ] },
  }, { groups: ['npc', 'trainers'] })
}

function stations() {
  const e = []

  // ── the welcome sign by the arrival tile ──
  e.push(sign('welcome', 16, 8, 'Behaviour Park', ['Welcome to the Behaviour Park! Each station shows one behaviour node: Sight, Patrol, Follow, Platform, Area against Area, terrain kinds.', 'Read the sign beside a station to see what to try. The mat at the bottom of the park takes you back to the Pokécentre.']))

  // ── trainer alley (top left): Sight (line and cone), On Spotted, Emote, Approach ──
  e.push(sign('alley', 2, 8, 'Trainer alley', ['Two trainers wait up here. Each has a Sight node: the top one sees 4 tiles straight down (a line), the right one 3 tiles to its left in a cone.', 'Walk into their view: On Spotted fires, they show "!" (Emote), walk up to you (Approach) and talk. Beaten (self switch A) they only chat.']))
  e.push(trainer('alley/line', 'Lookout Lea', 5, 2, 'down', { range: 4, shape: 'line' }, 'characters/npc-red', {
    challenge: 'You walked right into my line of sight! Straight ahead, 4 tiles: that is my Sight node.',
    beaten: 'Fine, you win. I will let you pass from now on.',
    after: 'I only see straight down. Try my friend on the right: her Sight is a cone.',
  }))
  e.push(trainer('alley/cone', 'Watcher Wen', 11, 5, 'left', { range: 3, shape: 'cone' }, 'characters/npc-blue', {
    challenge: 'Spotted! My Sight is a cone: one tile wider on each side for every tile further away.',
    beaten: 'You are good. Off you go.',
    after: 'Walls and bodies block my view, so you can sneak behind something.',
  }))

  // ── the guarded garden (top middle): Patrol loop + cone Sight + On Spotted sends you back ──
  e.push(sign('garden', 14, 8, 'Patrol', ['A guard walks a loop around the garden (a Patrol node: 3 points from where he starts, then back to the start). He sees 2 tiles ahead in a cone.', 'Reach the chest in the middle without being seen. If he spots you, On Spotted sends you back to the path (a Warp on the same map).']))
  e.push(entity('garden/guard', 'Garden guard', 15, 2, {
    Sprite: sprite('characters/npc-green'),
    Collider: solidBox,
    Area: padArea(),
    Movement: movement({ controller: 'patrol', speed: 80, path: [{ x: 5, y: 0 }, { x: 5, y: 5 }, { x: 0, y: 5 }], pathMode: 'loop', pathWait: 400 }),
    Sight: { range: 2, shape: 'cone' },
    Event: { states: [state('garden/guard', 'Guard', [
      ['onSpotted', { when: 'spotted', blocks: true }, emote('!'), ['faceTowards', { target: 'self', other: 'player' }], say('Hey! Keep off the garden!', 'Garden guard'), ['warp', { map: MAP_ID, x: ARRIVAL.x, y: ARRIVAL.y, facing: 'down', fade: true }]],
      ['onInteract', { face: true }, say('I walk this loop all day. Do not let me see you in the garden.', 'Garden guard')],
    ])] },
  }, { groups: ['npc', 'guards'] }))
  e.push(entity('garden/chest', 'Garden chest', 18, 5, {
    Sprite: sprite('objects/chest'),
    Collider: solidBox,
    Area: padArea(),
    Event: { states: [state('garden/chest', 'Chest', [['onInteract', { face: false }, emote('♥', 'player', { wait: false }), say('You reached the chest without being seen!', 'Chest')]])] },
  }))

  // ── follow the leader (top right): Patrol + Follow ──
  e.push(sign('follow', 27, 8, 'Follow', ['The teacher walks a square (Patrol). The kid has a Follow node: it keeps 1 tile behind the node it follows, finding its way around what is in the way.', 'Follow with no node set follows the player.']))
  const teacherId = idOf('follow/teacher')
  e.push(entity('follow/teacher', 'Teacher', 28, 3, {
    Sprite: sprite('characters/npc-blue'),
    Collider: solidBox,
    Area: padArea(),
    Movement: movement({ controller: 'patrol', speed: 70, path: [{ x: 4, y: 0 }, { x: 4, y: 3 }, { x: 0, y: 3 }], pathMode: 'loop', pathWait: 600 }),
    Event: { states: [state('follow/teacher', 'Teach', [['onInteract', { face: true }, say('Stay close, little one!', 'Teacher')]])] },
  }, { groups: ['npc'] }))
  e.push(entity('follow/kid', 'Kid', 27, 3, {
    Sprite: sprite('characters/npc-red'),
    Collider: solidBox,
    Area: padArea(),
    Movement: movement({ controller: 'follow', speed: 90, followTarget: teacherId, followDistance: 1 }),
    Event: { states: [state('follow/kid', 'Tag along', [['onInteract', { face: true }, say('I follow the teacher everywhere! (Follow node, 1 tile behind.)', 'Kid')]])] },
  }, { groups: ['npc'] }))

  // ── Area against Area (bottom middle): a rolling spark's Area touches the dummy's Area ──
  e.push(sign('areas', 13, 10, 'Area against Area', ['The ball rolls back and forth (Patrol, ping-pong). It has an Area and is in the group "spark"; it has no body, so it passes through.', 'The man below has a tall Area (3 tiles up from his feet). On Area Entered (group spark) fires when the two Areas touch, On Area Exited when they part.']))
  e.push(entity('areas/spark', 'Spark', 13, 12, {
    Sprite: sprite('objects/pokeball'),
    Area: padArea(),
    Movement: movement({ controller: 'patrol', speed: 90, path: [{ x: 6, y: 0 }], pathMode: 'pingpong', pathWait: 600 }),
  }, { groups: ['spark'] }))
  e.push(entity('areas/dummy', 'Target', 16, 14, {
    Sprite: sprite('characters/npc-red', { facing: 'up' }),
    Collider: solidBox,
    Area: padArea(1, 3),
    Event: { states: [state('areas/dummy', 'Dodge', [
      ['onAreaEntered', { who: 'group', group: 'spark', blocks: false }, emote('💢', 'self', { wait: false }), ['shakeScreen', { power: 1, ms: 150 }]],
      ['onAreaExited', { who: 'group', group: 'spark', blocks: false }, emote('?', 'self', { ms: 500, wait: false })],
      ['onInteract', { face: true }, say('Every time that ball rolls over my head, my Area feels it.', 'Target')],
    ])] },
  }, { groups: ['npc'] }))

  // ── the jogger (bottom middle): a body that walks into you gives On Bump too ──
  e.push(sign('jogger', 12, 17, 'Bump both ways', ['The jogger runs back and forth (Patrol). Stand in her way: she walks into you and waits, and her On Bump fires, the same as when you walk into her. After a while she runs around you.', 'On Bump comes from the bodies (StaticBody / CharacterBody), not from the Areas.']))
  e.push(entity('jogger', 'Jogger', 13, 18, {
    Sprite: sprite('characters/npc-green'),
    Collider: solidBox,
    Area: padArea(),
    Movement: movement({ controller: 'patrol', speed: 110, path: [{ x: 7, y: 0 }], pathMode: 'pingpong', pathWait: 300 }),
    Event: { states: [state('jogger', 'Jog', [
      ['onBump', { who: 'player', blocks: false }, emote('!', 'other', { wait: false }), emote('💢')],
      ['onInteract', { face: true }, say('I run this track every day. Stand in my way and I bump into you, then wait a bit and run around you.', 'Jogger')],
    ])] },
  }, { groups: ['npc'] }))

  // ── terrain (bottom left): On Terrain on a map controller node ──
  e.push(sign('terrain', 1, 10, 'Terrain kinds', ['The Terrain node names its tiles: the tufts are "tall grass", the pale tiles "ice" (Properties of the Terrain node).', 'A controller node holds On Terrain nodes: stepping into tall grass shows a note, every step on ice slides you one more tile.']))
  e.push(entity('terrain/controller', 'Terrain controller', 1, 20, {
    Event: { states: [state('terrain/controller', 'Ground', [
      ['onTerrain', { terrain: 'tall grass', when: 'enter', who: 'player', group: '', blocks: false, priority: 0 }, emote('♪', 'other', { ms: 600, wait: false })],
      ['onTerrain', { terrain: 'ice', when: 'step', who: 'player', group: '', blocks: false, priority: 0 }, ['moveRoute', { target: 'other', steps: [{ type: 'forward' }], wait: false }]],
    ])] },
  }))

  // ── the river (bottom right): a raft Platform that ferries what stands on it ──
  e.push(sign('raft', 20, 14, 'Platform: raft', ['The raft has a Platform node: it moves by itself along its path (3 tiles, ping-pong) and carries whoever stands on its Area.', 'While it is still, its tile can be walked on (Opens its tiles), so step on from the bank when it is beside you.']))
  e.push(entity('raft', 'Raft', 22, 15, {
    Sprite: sprite('objects/raft'),
    Area: padArea(),
    Movement: movement({ controller: 'platform', speed: 60, path: [{ x: 3, y: 0 }], pathMode: 'pingpong', pathWait: 1500, platformAuto: true, opensTiles: true }),
  }, {}, 5))

  // ── the elevator (bottom right): a Platform moved only by a Move Route ──
  e.push(sign('lift', 27, 19, 'Platform: elevator', ['The lift is a Platform with Moves by itself off: only a Move Route moves it.', 'Step on it from the bottom: its On Enter rides you up the shaft and turns self switch A on. Step on it at the top to ride down again.']))
  e.push(entity('lift', 'Lift', 29, 17, {
    Sprite: sprite('objects/lift'),
    Area: padArea(),
    Movement: movement({ controller: 'platform', speed: 70, path: [], platformAuto: false, opensTiles: true }),
    Event: { states: [
      state('lift/down', 'At the bottom', [['onEnter', { who: 'player', blocks: true }, ['wait', { ms: 300 }], ['moveRoute', { target: 'self', steps: Array.from({ length: 5 }, () => ({ type: 'up' })), wait: true }], selfSwitch('A', true)]]),
      state('lift/up', 'At the top', [['onEnter', { who: 'player', blocks: true }, ['wait', { ms: 300 }], ['moveRoute', { target: 'self', steps: Array.from({ length: 5 }, () => ({ type: 'down' })), wait: true }], selfSwitch('A', false)]], { conditions: [isOn('A')] }),
    ] },
  }, {}, 5))

  // ── the way out ──
  e.push(entity('way-out', 'Way out', 17, 20, { Area: padArea(), Event: { states: [state('way-out', 'Leave', [['onEnter', { who: 'player' }, ['warp', { map: 'pokecentre', x: 8, y: 7, facing: 'down', fade: true }]]])] } }))
  return e
}

// ── tiles ───────────────────────────────────────────────────────────────────────────────────────

const outside = (x, y) => ({ tilesetId: OUTSIDE, x, y })
const T = { grass: outside(6, 1), sand: outside(6, 0), water: outside(6, 2), void: outside(7, 2), mat: outside(7, 0), stone: outside(0, 1), ice: outside(7, 1), tallGrass: { tilesetId: GRASS, x: 0, y: 0 } }

function tileLayer(seed, name, cells, extra = {}) {
  const data = {}
  for (const [col, row, t] of cells) data[String(row * W + col)] = t
  return { id: idOf(`layer/${seed}`), type: 'tile', name, data, ...extra }
}
const rect = (c0, r0, c1, r1) => {
  const out = []
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) out.push([c, r])
  return out
}

function parkMap() {
  const ground = rect(0, 0, W - 1, H - 1).map(([c, r]) => [c, r, T.grass])
  // the path across the park, the river banks, the landings of the lift
  const sand = [...rect(1, 9, W - 2, 9), ...rect(21, 10, 21, 20), ...rect(26, 10, 26, 20), [29, 18], [29, 11]].map(([c, r]) => [c, r, T.sand])
  const water = rect(22, 10, 25, 20).map(([c, r]) => [c, r, T.water])
  const shaft = rect(29, 12, 29, 17).map(([c, r]) => [c, r, T.void])
  const mats = [[17, 20, T.mat]]
  const border = rect(0, 0, W - 1, H - 1).filter(([c, r]) => c === 0 || r === 0 || c === W - 1 || r === H - 1)
  const shaftWalls = [...rect(28, 12, 28, 17), ...rect(30, 12, 30, 17)]
  const stones = [...border, ...shaftWalls].map(([c, r]) => [c, r, T.stone])

  // Terrain: tall grass and an ice rink, named on the node so On Terrain knows them.
  const terrainData = {}
  for (const [c, r] of rect(2, 12, 6, 15)) terrainData[String(r * W + c)] = T.tallGrass
  for (const [c, r] of rect(8, 12, 11, 16)) terrainData[String(r * W + c)] = T.ice

  const blocked = [...border, ...water, ...shaft, ...shaftWalls].map(([c, r]) => [c, r])
  const collisionData = {}
  for (const [c, r] of blocked) collisionData[String(r * W + c)] = { tilesetId: '__collision__', x: 0, y: 0, group: idOf('collision/tiles') }

  return {
    name: 'Behaviour Park',
    width: W,
    height: H,
    schemaVersion: 10,
    nodes: [
      { id: idOf('ground'), type: 'group', name: 'Ground', children: [tileLayer('ground', 'ground', ground), tileLayer('sand', 'sand', sand), tileLayer('water', 'water', water), tileLayer('shaft', 'shaft', shaft), tileLayer('mats', 'mats', mats), tileLayer('stones', 'stones', stones)] },
      { id: idOf('terrain'), type: 'terrain', name: 'Terrain', data: terrainData, kinds: { [`${GRASS}:0,0`]: 'tall grass', [`${OUTSIDE}:7,1`]: 'ice' } },
      { id: idOf('stations'), type: 'group', name: 'Stations', children: stations() },
      { id: idOf('collision'), type: 'collision', name: 'collision', data: collisionData, children: [{ id: idOf('collision/tiles'), type: 'collisionTiles', name: 'Tiles' }] },
    ],
  }
}

// ── the Pokécentre's pad ────────────────────────────────────────────────────────────────────────

/** The pad replaced where it is, or added last: running the other demo script then leaves this pad's place alone. */
const withPad = (children, padId, pad) => (children.some((c) => c.id === padId) ? children.map((c) => (c.id === padId ? pad : c)) : [...children, pad])

function withParkPad(pokecentre) {
  const map = migrateMap(pokecentre).value
  const padId = idOf('pokecentre/pad')
  const pad = entity('pokecentre/pad', 'To the Behaviour Park', 8, 8, {
    Area: padArea(),
    Event: { states: [state('pokecentre/pad', 'Teleport', [['onEnter', { who: 'player' }, ['warp', { map: MAP_ID, x: ARRIVAL.x, y: ARRIVAL.y, facing: 'down', fade: true }]]])] },
  })
  const nodes = map.nodes.map((n) => {
    if (n.type === 'group' && n.name === 'Entities') return { ...n, children: withPad(n.children ?? [], padId, pad) }
    if (n.type === 'group' && n.name === 'room') {
      return { ...n, children: (n.children ?? []).map((c) => (c.type === 'tile' && c.name === 'furniture' ? { ...c, data: { ...c.data, [String(8 * map.width + 8)]: { tilesetId: 'interior.png', x: 3, y: 9 } } } : c)) }
    }
    return n
  })
  return { ...map, nodes }
}

// ── write ───────────────────────────────────────────────────────────────────────────────────────

// No trailing newline: the files are written the way the editor writes them, so its next save changes nothing.
const json = (v) => JSON.stringify(v, null, 2)
const check = process.argv.includes('--check')
const outputs = []
outputs.push([path.join(MAPS, `${MAP_ID}.json`), json(parkMap())])
const pokecentreFile = path.join(MAPS, 'pokecentre.json')
outputs.push([pokecentreFile, json(withParkPad(JSON.parse(fs.readFileSync(pokecentreFile, 'utf8'))))])

let stale = 0
for (const [file, text] of outputs) {
  const same = fs.existsSync(file) && fs.readFileSync(file, 'utf8') === text
  if (same) continue
  stale++
  if (check) console.log(`out of date: ${path.relative(ROOT, file)}`)
  else {
    atomicWriteFile(file, text)
    console.log(`wrote ${path.relative(ROOT, file)}`)
  }
}
if (stale === 0) console.log('up to date')
process.exitCode = check && stale > 0 ? 1 : 0
