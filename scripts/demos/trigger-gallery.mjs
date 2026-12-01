#!/usr/bin/env node
// Builds the Trigger Gallery demo map (project/maps/demo-triggers.json): one station per event node of schema 10, each
// with a sign that says what to try, and a teleport pad in the Pokécentre that leads there and back.
//
//   node scripts/demos/trigger-gallery.mjs          writes the two maps (and the gallery's switch in database.json)
//   node scripts/demos/trigger-gallery.mjs --check  only says whether they are up to date
//
// Run it with no editor open on project/ (the editor autosaves the maps it has open). Then `npm run maps:export --
// --only demo-triggers --only pokecentre --force` and `npm run assets:sync` copy them to the game. It rewrites the whole
// gallery map (edits made to it in the editor are lost) and only adds or replaces the pad in the Pokécentre.
//
// `?map=demo-triggers` puts the player on the map's centre tile (15, 9), the corridor between rows B and C; the pad in
// the Pokécentre arrives at (14, 15) beside the Host.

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
const DATABASE = path.join(ROOT, 'project/database.json')
const MAP_ID = 'demo-triggers'
const W = 30
const H = 18
const TILESET = 'interior.png'
const SWITCH = { id: 'gallery_light', name: 'Gallery: light switch' }

const anchor = (col, row) => ({ x: col * 32 + 16, y: (row + 1) * 32 })
const idOf = (seed) => deterministicId(`trigger-gallery/${seed}`)

// ── event graphs ────────────────────────────────────────────────────────────────────────────────

/**
 * One state: `entries` are [event node type, params, ...commands]; each event node starts its own chain of commands
 * (laid out left to right, one row per event node).
 */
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

// ── entities ────────────────────────────────────────────────────────────────────────────────────

const sprite = (asset, extra = {}) => createDefaultComponent('Sprite', { asset, ...extra })
const solidBox = { width: 32, height: 32, offsetX: 0, offsetY: 0, isSolid: true }

/** An entity node from a component bag, like the editor builds it. */
function entity(seed, name, col, row, bag, extra = {}) {
  const { x, y } = anchor(col, row)
  const base = { id: idOf(seed), type: 'entity', name, x, y, components: {}, children: [], ...extra }
  return entityWithComponents(base, { Transform: { x, y, depth: 20 }, ...bag })
}

/** A readable sign: talk to it to learn what the station next to it shows. */
function sign(seed, col, row, title, lines) {
  return entity(`${seed}/sign`, `Sign: ${title}`, col, row, {
    Sprite: sprite('objects/sign'),
    Collider: solidBox,
    Area: { width: 32, height: 32, offsetX: 0, offsetY: 0 },
    Event: { states: [state(`${seed}/sign`, 'Read', [['onInteract', { face: false }, ...lines.map((l) => say(l, title))]])] },
  })
}

/** A pad on the floor: an Area of `w` x `h` tiles whose bottom-centre is the anchor. */
const padArea = (w = 1, h = 1, offsetX = 0) => ({ width: w * 32, height: h * 32, offsetX, offsetY: 0 })

function gallery() {
  const e = []
  const walkerGroup = 'walker'

  // ── row A: talking, sight, bumping, a timer, an animation ──
  e.push(sign('interact', 2, 4, 'On Interact', ['Talk to the man on the right: stand next to him, face him and press Action (Space, E or Z).', 'His Area is his tile. Reach, From sides and Turn to the player are settings of the On Interact node.']))
  e.push(entity('interact', 'Talker', 4, 4, {
    Sprite: sprite('characters/npc-blue'), Collider: solidBox, Area: padArea(),
    Event: { states: [state('interact', 'Talk', [['onInteract', { face: true }, say('On Interact: you pressed Action while facing me, so I turned to you first.', 'Talker')]])] },
  }, { groups: ['npc'] }))

  e.push(sign('near', 8, 4, 'On Near', ['Walk towards the guard on the right. Within 3 tiles he spots you, but only if nothing solid is in between (line of sight).', 'Like a trainer who sees you: the On Near node fires once each time you come near.']))
  e.push(entity('near', 'Guard', 12, 3, {
    Sprite: sprite('characters/npc-red'), Collider: solidBox, Area: padArea(),
    Event: { states: [state('near', 'Watch', [['onNear', { range: 3, lineOfSight: true, blocks: true }, ['faceTowards', { target: 'self', other: 'player' }], say('On Near: halt! I spotted you from up to 3 tiles away.', 'Guard')]])] },
  }, { groups: ['npc', 'guards'] }))

  e.push(sign('bump', 16, 4, 'On Bump', ['Walk into the chest on the right and keep pushing.', 'On Bump is physical collision: it comes from the StaticBody, not from an Area. It fires once per push.']))
  e.push(entity('bump', 'Heavy chest', 18, 4, {
    Sprite: sprite('objects/chest'), Collider: solidBox,
    Event: { states: [state('bump', 'Bumped', [['onBump', { who: 'player' }, say('On Bump: you walked into the chest. It does not move.', 'Chest')]])] },
  }))

  e.push(sign('timer', 22, 4, 'On Timer', ['The lookout on the right turns around every 3 seconds, on his own.', 'On Timer with Repeat on, running in the background (Lock the player off), so you can keep walking.']))
  e.push(entity('timer', 'Lookout', 24, 4, {
    Sprite: sprite('characters/npc-green'), Collider: solidBox,
    Event: { states: [state('timer', 'Look around', [['onTimer', { interval: 3, repeat: true, blocks: false },
      ['setFacing', { target: 'self', facing: 'left' }], ['wait', { ms: 600 }], ['setFacing', { target: 'self', facing: 'up' }], ['wait', { ms: 600 }],
      ['setFacing', { target: 'self', facing: 'right' }], ['wait', { ms: 600 }], ['setFacing', { target: 'self', facing: 'down' }]]])] },
  }))

  e.push(sign('anim', 26, 4, 'On Animation', ['Talk to the door on the right: it plays its "open" animation.', 'On Animation (clip open, when it finishes) then speaks and closes it again.']))
  e.push(entity('anim', 'Animated door', 28, 4, {
    Sprite: sprite('objects/centre-door', { offsetX: -2, offsetY: -8 }), Collider: solidBox, Area: padArea(),
    Event: { states: [state('anim', 'Door', [
      ['onInteract', { face: false, blocks: false }, ['playAnimation', { target: 'self', animation: 'open', speed: 1, wait: false, then: 'hold' }]],
      ['onAnimation', { clip: 'open', when: 'finished', blocks: true }, say('On Animation: the "open" animation just finished.', 'Door'), ['playAnimation', { target: 'self', animation: 'close', speed: 1, wait: true, then: 'hold' }]],
    ])] },
  }))

  // ── row B: places (enter, exit, while inside) and signals ──
  e.push(sign('enter', 2, 8, 'On Enter', ['Step onto the mat on the right.', 'On Enter fires when someone steps into one of its Areas (Who: the player here).']))
  e.push(entity('enter', 'Enter mat', 4, 8, { Area: padArea(), Event: { states: [state('enter', 'Mat', [['onEnter', { who: 'player' }, say('On Enter: you stepped onto the mat.', 'Mat')]])] } }))

  e.push(sign('exit', 7, 8, 'On Exit', ['Step onto the mat on the right, then off it again.', 'On Exit fires when someone leaves one of its Areas.']))
  e.push(entity('exit', 'Exit mat', 9, 8, { Area: padArea(), Event: { states: [state('exit', 'Mat', [['onExit', { who: 'player' }, say('On Exit: you stepped off the mat.', 'Mat')]])] } }))

  e.push(sign('inside', 12, 8, 'While Inside', ['Walk around on the big rug: the man beside it keeps turning to face you while you are on it.', 'While Inside repeats every half second in the background. On Exit turns him back.']))
  const watcherId = idOf('inside/watcher')
  e.push(entity('inside', 'Big rug', 15, 8, { Area: padArea(3, 2), Event: { states: [state('inside', 'Rug', [
    ['whileInside', { who: 'player', interval: 0.5, blocks: false }, ['faceTowards', { target: { entity: watcherId }, other: 'player' }]],
    ['onExit', { who: 'player', blocks: false }, ['setFacing', { target: { entity: watcherId }, facing: 'down' }]],
  ])] } }))
  e.push(entity('inside/watcher', 'Watcher', 18, 7, { Sprite: sprite('characters/npc-blue'), Collider: solidBox }, { groups: ['npc'] }))

  e.push(sign('signal', 21, 8, 'On Signal', ['Talk to the ball on the right: it sends the signal gallery_bell, and the bell keeper hears it.', 'The mat further right sends body_entered from its Area when you step on it: he hears that too.']))
  const leverId = idOf('signal/lever')
  const signalMatId = idOf('signal/mat')
  e.push(entity('signal/lever', 'Signal ball', 23, 8, {
    Sprite: sprite('objects/pokeball'), Collider: solidBox, Area: padArea(),
    Event: { states: [state('signal/lever', 'Ring', [['onInteract', { face: false }, ['emitSignal', { name: 'gallery_bell' }]]])] },
  }))
  e.push(entity('signal/keeper', 'Bell keeper', 25, 7, {
    Sprite: sprite('characters/npc-red'), Collider: solidBox,
    Event: { states: [state('signal/keeper', 'Listen', [
      ['onSignal', { signal: 'gallery_bell', from: leverId }, ['faceTowards', { target: 'self', other: 'player' }], say('On Signal: I heard gallery_bell, sent by the ball.', 'Bell keeper')],
      ['onSignal', { signal: 'body_entered', from: signalMatId }, ['faceTowards', { target: 'self', other: 'player' }], say('On Signal: the mat sent body_entered, its Area\'s built-in signal.', 'Bell keeper')],
    ])] },
  }))
  e.push(entity('signal/mat', 'Signal mat', 27, 8, { Area: padArea() }))

  // ── row C: game state, activation, input, groups ──
  e.push(sign('state', 2, 13, 'On Game State', ['Talk to the ball on the right to turn the switch "Gallery: light switch" on or off.', 'The man beside it has On Game State nodes: one fires when the switch turns ON, one when it turns OFF.']))
  e.push(entity('state/lever', 'Light switch', 4, 13, {
    Sprite: sprite('objects/pokeball'), Collider: solidBox, Area: padArea(),
    Event: { states: [
      state('state/lever/off', 'Off', [['onInteract', { face: false }, ['setSwitch', { id: SWITCH.id, value: true }]]]),
      state('state/lever/on', 'On', [['onInteract', { face: false }, ['setSwitch', { id: SWITCH.id, value: false }]]], { conditions: [{ kind: 'switch', id: SWITCH.id, value: true }] }),
    ] },
  }))
  e.push(entity('state/lamp', 'Lamp keeper', 6, 12, {
    Sprite: sprite('characters/npc-green'), Collider: solidBox,
    Event: { states: [state('state/lamp', 'Watch the switch', [
      ['onGameState', { conditions: [{ kind: 'switch', id: SWITCH.id, value: true }] }, say('On Game State: the light switch just turned ON.', 'Lamp keeper')],
      ['onGameState', { conditions: [{ kind: 'switch', id: SWITCH.id, value: false }] }, say('On Game State: and now it turned OFF again.', 'Lamp keeper')],
    ])] },
  }))

  e.push(sign('activated', 9, 13, 'On Activated', ['Talk to the chest on the right: it turns its self switch A on, so its second state becomes the active one.', 'That state\'s On Activated node runs once as it becomes active, then turns A off again.']))
  e.push(entity('activated', 'Two-state chest', 11, 13, {
    Sprite: sprite('objects/chest'), Collider: solidBox, Area: padArea(),
    Event: { states: [
      state('activated/1', 'Closed', [['onInteract', { face: false }, ['setSelfSwitch', { key: 'A', value: true }]]]),
      state('activated/2', 'Just opened', [['onActivated', {}, say('On Activated: my second state just became active (self switch A is on).', 'Chest'), ['setSelfSwitch', { key: 'A', value: false }]]],
        { conditions: [{ kind: 'selfSwitch', key: 'A', value: true }], appearance: { frame: 1 } }),
    ] },
  }))

  e.push(sign('input', 14, 13, 'On Input', ['Talk to the radio man on the right to make him listen, then press Cancel (Escape or Backspace) anywhere.', 'On Input reacts to the game\'s keys while the player can move. Talk to him again to stop.']))
  e.push(entity('input', 'Radio man', 16, 13, {
    Sprite: sprite('characters/npc-blue'), Collider: solidBox, Area: padArea(),
    Event: { states: [
      state('input/1', 'Idle', [['onInteract', { face: true }, say('Listening now: press Cancel (Escape) anywhere on the map.', 'Radio man'), ['setSelfSwitch', { key: 'B', value: true }]]]),
      state('input/2', 'Listening', [
        ['onInput', { input: 'cancel' }, say('On Input: you pressed Cancel.', 'Radio man')],
        ['onInteract', { face: true }, say('I stopped listening.', 'Radio man'), ['setSelfSwitch', { key: 'B', value: false }]],
      ], { conditions: [{ kind: 'selfSwitch', key: 'B', value: true }] }),
    ] },
  }, { groups: ['npc'] }))

  e.push(sign('groups', 20, 13, 'Groups and Other', ['Every few seconds the walker steps onto the rug below him (On Timer + Move Route). He is in the group "walker" (Properties › Groups).', 'The rug\'s On Enter only counts someone in that group: it turns whoever stepped on it (the target Other) to the left and shakes the screen. You are not in the group.']))
  e.push(entity('groups/walker', 'Walker', 24, 13, {
    Sprite: sprite('characters/npc-red'), Collider: solidBox,
    Event: { states: [state('groups/walker', 'Pace', [['onTimer', { interval: 3, repeat: true, blocks: false },
      ['moveRoute', { target: 'self', steps: [{ type: 'down' }, { type: 'wait', value: 900 }, { type: 'up' }, { type: 'turn', value: 'down' }], wait: true }]]])] },
  }, { groups: [walkerGroup, 'npc'] }))
  e.push(entity('groups/rug', 'Walker rug', 24, 14, { Area: padArea(3, 1), Event: { states: [state('groups/rug', 'Rug', [
    ['onEnter', { who: 'group', group: walkerGroup, blocks: false }, ['setFacing', { target: 'other', facing: 'left' }], ['shakeScreen', { power: 1, ms: 200 }]],
    ['onEnter', { who: 'player', blocks: true }, say('Nothing happens for you: this rug only reacts to the group "walker".', 'Rug')],
  ])] } }))

  // ── the way in and out ──
  e.push(entity('host', 'Host', 11, 16, {
    Sprite: sprite('characters/npc-green'), Collider: solidBox, Area: padArea(),
    Event: { states: [state('host', 'Welcome', [
      ['onMapEnter', {}, say('Welcome to the Trigger Gallery! (On Map Enter: this runs each time you arrive.)', 'Host'), say('Each station shows one event node. Read the sign on its left to see what to try.', 'Host')],
      ['onInteract', { face: true }, say('Read the signs, then try each station. The mat at the bottom of the hall takes you back to the Pokécentre.', 'Host')],
      ['onMapLeave', {}, say('Goodbye! (On Map Leave: this runs just before the warp, and the warp waits for it.)', 'Host')],
    ])] },
  }, { groups: ['npc'] }))
  e.push(entity('way-out', 'Way out', 15, 17, { Area: padArea(2, 1, -16), Event: { states: [state('way-out', 'Leave', [['onEnter', { who: 'player' }, ['warp', { map: 'pokecentre', x: 10, y: 7, facing: 'down', fade: true }]]])] } }))
  return e
}

// ── tiles ───────────────────────────────────────────────────────────────────────────────────────

const tile = (x, y) => ({ tilesetId: TILESET, x, y })
function tileLayer(seed, name, cells) {
  const data = {}
  for (const [col, row, t] of cells) data[String(row * W + col)] = t
  return { id: idOf(`layer/${seed}`), type: 'tile', name, data }
}

function galleryMap() {
  const floor = []
  for (let row = 2; row < H; row++) for (let col = 0; col < W; col++) floor.push([col, row, tile(0, 9)])
  const walls = []
  for (let col = 0; col < W; col++) walls.push([col, 0, tile(7, 7)], [col, 1, tile(0, 8)])
  // mats where the Areas are (the rug tile of the Pokécentre's exit)
  const mats = [[4, 8], [9, 8], [27, 8], [14, 7], [15, 7], [16, 7], [14, 8], [15, 8], [16, 8], [23, 14], [24, 14], [25, 14], [14, 17], [15, 17]].map(([c, r]) => [c, r, tile(3, 9)])
  const collisionData = {}
  for (let row = 0; row < 2; row++) for (let col = 0; col < W; col++) collisionData[String(row * W + col)] = { tilesetId: '__collision__', x: 0, y: 0, group: idOf('collision/tiles') }
  return {
    name: 'Trigger Gallery',
    width: W,
    height: H,
    schemaVersion: 10,
    nodes: [
      { id: idOf('room'), type: 'group', name: 'Room', children: [tileLayer('floor', 'floor', floor), tileLayer('mats', 'mats', mats), tileLayer('walls', 'walls', walls)] },
      { id: idOf('stations'), type: 'group', name: 'Stations', children: gallery() },
      { id: idOf('collision'), type: 'collision', name: 'collision', data: collisionData, children: [{ id: idOf('collision/tiles'), type: 'collisionTiles', name: 'Tiles' }] },
    ],
  }
}

// ── the Pokécentre's pad ────────────────────────────────────────────────────────────────────────

/** The pad replaced where it is, or added last: running the other demo script then leaves this pad's place alone. */
const withPad = (children, padId, pad) => (children.some((c) => c.id === padId) ? children.map((c) => (c.id === padId ? pad : c)) : [...children, pad])

function withGalleryPad(pokecentre) {
  const map = migrateMap(pokecentre).value
  const padId = idOf('pokecentre/pad')
  const pad = entity('pokecentre/pad', 'To the Trigger Gallery', 10, 8, {
    Area: padArea(),
    Event: { states: [state('pokecentre/pad', 'Teleport', [['onEnter', { who: 'player' }, ['warp', { map: MAP_ID, x: 14, y: 15, facing: 'up', fade: true }]]])] },
  })
  const nodes = map.nodes.map((n) => {
    if (n.type === 'group' && n.name === 'Entities') return { ...n, children: withPad(n.children ?? [], padId, pad) }
    if (n.type === 'group' && n.name === 'room') {
      return { ...n, children: (n.children ?? []).map((c) => (c.type === 'tile' && c.name === 'furniture' ? { ...c, data: { ...c.data, [String(8 * map.width + 10)]: tile(3, 9) } } : c)) }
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
outputs.push([path.join(MAPS, `${MAP_ID}.json`), json(galleryMap())])
const pokecentreFile = path.join(MAPS, 'pokecentre.json')
outputs.push([pokecentreFile, json(withGalleryPad(JSON.parse(fs.readFileSync(pokecentreFile, 'utf8'))))])
const db = JSON.parse(fs.readFileSync(DATABASE, 'utf8'))
if (!db.switches.some((s) => s.id === SWITCH.id)) outputs.push([DATABASE, json({ ...db, switches: [...db.switches, SWITCH] })])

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
