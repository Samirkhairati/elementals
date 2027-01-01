#!/usr/bin/env node
// Builds the Script Lab (the level scene project/scenes/maps/demo-scripts.json): what TypeScript in project/scripts can do, one
// station per piece, each with a sign (docs/game-runtime.md "Scripts", docs/scripting-v2-guide.md).
//
//   Small games made of scripts (project/scripts/demo): an elevator with floors, a surf ability on a pond, a boulder puzzle, a clock
//     autoload read by a sign, a quest board that reads a resource table.
//   One piece each (project/scripts/demo2): signals with data (Bell), typed Call Script (Abacus), scenes at runtime (Summoning
//     circle, and the Stage door that does it with a graph), Save / Load Game, the camera from a script (Telescope), plugin hooks
//     (Breeder), script packs (Pedometer), menus and screen effects (Juke box).
//
//   node scripts/demos/scripts.mjs          writes the map, the sprites and the species it needs, and the Pokécentre's pads
//   node scripts/demos/scripts.mjs --check  only says whether they are up to date
//
// Run it with no editor open on project/ (the editor autosaves the maps it has open). It rewrites the whole map (edits made to it in
// the editor are lost). Then `node scripts/export-maps.mjs --write --only demo-scripts --force` and `npm run assets:sync` copy it to
// the game (`?map=demo-scripts`).

import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { PROJECT, SOLID_BOX, T, callScript, demoKit, emote, flagOn, hubOutput, json, levelOutput, minus, movement, nodeVar, outline, padArea, rect, say, setFlag, sprite, writeOutputs } from './kit.mjs'

const MAP_ID = 'demo-scripts'
const W = 36
const H = 26
const kit = demoKit('script-lab')
const { idOf, state, choiceState, entity, sign, wayOut, tileLayer, collisionLayer } = kit

/** A chest that says something when opened. */
const chest = (seed, name, col, row, text) =>
  entity(seed, name, col, row, {
    Sprite: sprite('objects/chest'),
    Collider: SOLID_BOX,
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
const panel = (floor) =>
  entity(`lift/panel${floor}`, `Floor panel ${floor}`, LIFT_COL - 1, floorRow(floor), {
    Sprite: sprite('objects/sign'),
    Collider: SOLID_BOX,
    Area: padArea(),
    Event: { states: [choiceState(`lift/panel${floor}`, 'Panel', FLOOR_NAMES.slice(0, FLOORS).map((label, i) => [label, callScript('goTo', { target: LIFT, args: [i] })]))] },
  })

/** A call button on a landing: Call Script sends the lift to this floor (and waits until it got there). */
const callButton = (floor, col) =>
  entity(`lift/call${floor}`, `Call button ${floor}`, col, floorRow(floor), {
    Sprite: sprite('objects/sign'),
    Collider: SOLID_BOX,
    Area: padArea(),
    Event: { states: [state(`lift/call${floor}`, 'Call', [['onInteract', { face: false }, callScript('goTo', { target: LIFT, args: [floor] })]])] },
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
      Collider: SOLID_BOX,
      Area: padArea(),
      Movement: movement({ controller: 'none', speed: 120 }),
      Script: { script: 'demo/boulder', props: {} },
      Event: { states: [state(`boulders/rock${n}`, 'Rock', [['onSignal', { signal: 'bumped', from: 'self', blocks: false, priority: 0 }, ['script.demo/boulder.slide', {}]]])] },
    }, { groups: ['boulders'] })
  e.push(rock(1, 25, 6), rock(2, 25, 10))
  const plate = (n, col, row) => entity(`boulders/plate${n}`, `Plate ${n}`, col, row, { Sprite: sprite('objects/plate') }, { groups: ['switches'] }, 3)
  e.push(plate(1, 29, 6), plate(2, 29, 10))
  e.push(entity('boulders/board', 'Switchboard', 23, 3, { Script: { script: 'demo/switchboard', props: { boulders: 'boulders', switches: 'switches' } } }, { id: BOARD }))
  const hears = (signal, key) => ['onSignal', { signal, from: BOARD, blocks: false, priority: 0 }, setFlag('A', key)]
  e.push(entity('boulders/door', 'Door', 31, 8, {
    Sprite: sprite('objects/door'),
    Collider: SOLID_BOX,
    Area: padArea(),
    Event: { states: [
      state('boulders/door/closed', 'Closed', [hears('solved', true), ['onInteract', { face: false }, say('The door is shut tight. Something in this room controls it.', 'Door')]]),
      state('boulders/door/open', 'Open', [hears('unsolved', false)], { conditions: [flagOn('A')], solid: false, appearance: { visible: false } }),
    ] },
  }))
  e.push(chest('boulders/chest', 'Vault chest', 33, 8, 'The door opened because every plate had a boulder on it (the switchboard sent "solved").'))
  return e
}

// ── one piece each ──────────────────────────────────────────────────────────────────────────────

const BELL = idOf('bell/bell')

function bellStation() {
  const bell = entity('bell/bell', 'Bell', 11, 4, {
    Sprite: sprite('objects/lift'),
    Collider: SOLID_BOX,
    Area: padArea(),
    Script: { script: 'demo2/bell', props: {} },
    Event: { states: [state('bell/bell', 'Ring', [['onInteract', { face: false }, callScript('ring')]])] },
  })
  // The lamp has no script: its On Signal hears the bell, and its commands read the signal's data.
  const lamp = entity(
    'bell/lamp',
    'Lamp',
    13,
    4,
    {
      Sprite: sprite('objects/item-ball'),
      Collider: SOLID_BOX,
      Event: {
        states: [
          state('bell/lamp', 'Listen', [
            [
              'onSignal',
              { signal: 'rang', from: BELL, blocks: true, priority: 0 },
              ['setVar', { ref: nodeVar('rings'), op: 'set', operand: 'const', value: { $signal: 'count' } }],
              emote('!', 'self', { ms: 600 }),
              ['showText', { speaker: { $signal: 'who' }, text: { $signal: 'message' } }],
            ],
          ]),
        ],
      },
    },
    { vars: [{ name: 'rings', type: 'number', initial: 0 }] },
  )
  return [
    bell,
    lamp,
    sign('bell', 12, 6, 'Signals with data', [
      'The bell has the script demo2/bell: signals: { rang: { count, who, message } }, and ring() sends them: this.node.emit("rang", { count, ... }).',
      'The lamp has no script. Its On Signal hears "rang" from the bell; Set Variable takes its value from the signal\'s data (count), Show Text its speaker (who) and its text (message).',
      'In the editor: the {} button beside a field picks where its value comes from: a value, a variable, or the signal\'s data. Ring the bell!',
    ]),
  ]
}

function abacusStation() {
  const abacus = entity(
    'abacus/abacus',
    'Abacus',
    16,
    4,
    {
      Sprite: sprite('objects/chest'),
      Collider: SOLID_BOX,
      Area: padArea(),
      Script: { script: 'demo2/abacus', props: {} },
      Event: {
        states: [
          state('abacus/abacus', 'Count', [
            [
              'onInteract',
              { face: false },
              callScript('add', { values: { a: 2, b: 40 }, result: nodeVar('sum') }),
              callScript('tell', { values: { sum: { $var: nodeVar('sum') } } }),
            ],
          ]),
        ],
      },
    },
    { vars: [{ name: 'sum', type: 'number', initial: 0 }] },
  )
  return [
    abacus,
    sign('abacus', 16, 6, 'Typed Call Script', [
      'demo2/abacus declares add with params a and b (methods: { add: { params: [...], run(values) { ... } } }): Call Script shows a field for each.',
      'Its graph: Call Script add (a 2, b 40), the result stored in the Node variable "sum"; then Call Script tell, whose value sum comes from that variable ({ $var }).',
      'tell speaks through the event commands from the script: await this.game.run("showText", { ... }).',
    ]),
  ]
}

function summonStation() {
  const circle = entity('summon/circle', 'Summoning circle', 13, 10, {
    Collider: SOLID_BOX,
    Area: padArea(),
    Sprite: sprite('objects/plate'),
    Script: { script: 'demo2/summoner', props: { scene: 'demo/villager', max: 3 } },
    Event: { states: [choiceState('summon/circle', 'Circle', [['Summon a villager', callScript('summon')], ['Send them back', callScript('dismiss')]])] },
  })
  return [
    circle,
    sign('summon', 13, 13, 'Scenes at runtime', [
      'demo2/summoner: summon() puts a copy of the scene demo/villager on a tile around the circle (await this.game.spawn("demo/villager", { col, row })), three at most.',
      'dismiss() takes them away again (node.destroy()). The stage door on the right does it with a graph.',
    ]),
  ]
}

/** Scenes at runtime with a graph: Spawn Scene remembers what it made in a Node variable, Destroy Node takes it away. */
function stageDoor() {
  const guest = nodeVar('guest', 'node')
  return [
    entity('stage/door', 'Stage door', 18, 10, {
      Sprite: sprite('objects/door'),
      Collider: SOLID_BOX,
      Area: padArea(),
      Event: {
        states: [
          state('stage/empty', 'Nobody here', [[
            'onInteract', { face: false },
            say('Guard, please!', 'Stage door'),
            ['spawnScene', { scene: 'demo/guard', at: 'position', x: 20, y: 12, free: false, target: 'self', store: guest }],
            setFlag('here', true),
          ]]),
          state('stage/full', 'Guard here', [[
            'onInteract', { face: false },
            say('Thank you, that is all.', 'Stage door'),
            ['destroyNode', { target: { $var: guest } }],
            setFlag('here', false),
          ]], { conditions: [flagOn('here')] }),
        ],
      },
    }, { vars: [{ name: 'guest', type: 'node', initial: '' }] }),
    sign('stage', 18, 13, 'Scenes from a graph', [
      'Knock on the door: Spawn Scene puts a copy of the scene demo/guard on the map and remembers it in the Node variable "guest"; knock again and Destroy Node takes the node in that variable away.',
    ]),
  ]
}

function saveStation() {
  const crystal = entity('save/crystal', 'Save crystal', 19, 4, {
    Sprite: sprite('objects/pokeball'),
    Collider: SOLID_BOX,
    Area: padArea(),
    Event: {
      states: [
        choiceState('save/crystal', 'Crystal', [
          ['Save the game', ['saveGame', { slot: 'lab2' }], say('Saved in slot "lab2".', 'Save crystal')],
          ['Load the last save', ['loadGame', { slot: 'lab2' }]],
        ]),
      ],
    },
  })
  return [
    crystal,
    sign('save', 19, 6, 'Save and load', [
      'Save Game keeps the map, where you stand, every variable, the plugins (your party) and the scripts that keep state (persist: true, or save() / load()). The bell keeps its count.',
      'Ring the bell, save, ring again, then load: the bell counts from where it was saved. Scripts call this.game.save("lab2") / this.game.load("lab2").',
    ]),
  ]
}

function telescopeStation() {
  const scope = entity('scope/scope', 'Telescope', 22, 19, {
    Sprite: sprite('objects/sign'),
    Collider: SOLID_BOX,
    Area: padArea(),
    Script: { script: 'demo2/telescope', props: { target: 'Statue', zoom: 2 } },
    Event: { states: [state('scope/scope', 'Look', [['onInteract', { face: false }, callScript('look')]])] },
  })
  const statue = entity('scope/statue', 'Statue', 20, 2, { Sprite: sprite('objects/boulder'), Collider: SOLID_BOX })
  return [
    scope,
    statue,
    sign('scope', 22, 21, 'The camera from a script', [
      'demo2/telescope: look() pans the camera to the Statue (this.game.camera.panTo(node, 900)), zooms in (zoomTo(2)), waits and resets.',
      'Graphs have the same moves as commands: Camera Follow, Camera Pan, Camera Zoom, Camera Reset. The Behaviour Park shows them, with the Camera component.',
    ]),
  ]
}

function breederStation() {
  const breeder = entity('breeder/breeder', 'Breeder', 26, 19, {
    Sprite: sprite('characters/npc-green', { facing: 'down' }),
    Collider: SOLID_BOX,
    Area: padArea(),
    Script: { script: 'demo2/breeder', props: { species: 'sproutle', bonus: 10 } },
    Event: { states: [state('breeder/breeder', 'Gift', [['onInteract', { face: true }, say('A Sproutle for you. Creatures given around me grow 10 levels!', 'Breeder'), callScript('gift')]])] },
  })
  return [
    breeder,
    sign('breeder', 26, 21, 'Plugin hooks', [
      'The Creatures plugin declares hooks; scripts answer them. demo2/breeder has hooks: { "creatures.giveLevel"(input) { return input.level + 10 }, "creatures.creatureGiven"(...) { toast } }.',
      'Its gift() runs the plugin\'s command from the script (game.run("creatures.giveCreature", ...)): the plugin asks the hook for the level (5 + 10) and tells every listener (the toast).',
      'game.plugin("creatures") gives scripts the party, the storage, give and heal. A Level rule setting of the plugin can pick one script to decide levels everywhere.',
    ]),
  ]
}

function jukeStation() {
  const juke = entity('juke/juke', 'Juke box', 13, 19, {
    Sprite: sprite('objects/sign'),
    Collider: SOLID_BOX,
    Area: padArea(),
    Script: { script: 'demo2/quickmenu', props: {} },
    Event: { states: [state('juke/juke', 'Open', [['onInteract', { face: false }, callScript('open')]])] },
  })
  return [
    juke,
    sign('juke', 13, 21, 'Menus and effects', [
      'demo2/quickmenu: this.game.ui.menu(rows, options) opens a menu in the theme of the game\'s windows; its result is the row picked. The hotbar has keys: false, so you walk on with it in view and click its slots.',
      'this.game.screen covers, flashes and shakes the whole screen, windows included, and lets sparks fly above them. Graphs have Fade Screen (Style) and Shake Screen (Windows too).',
    ]),
  ]
}

function pedometerStation() {
  const meter = entity('steps/meter', 'Pedometer', 30, 19, {
    Sprite: sprite('objects/item-ball'),
    Collider: SOLID_BOX,
    Area: padArea(),
    Script: { script: 'demo2/pedometer', props: {} },
    Event: { states: [state('steps/meter', 'Read', [['onInteract', { face: false }, callScript('read')]])] },
  })
  return [
    meter,
    sign('steps', 30, 21, 'Script packs', [
      'project/scripts/stepcounter is a script pack (pack.ts, definePack): the Scripts page switches it on and sets its goal; its autoload "steps" counts your steps.',
      'demo2/pedometer reads it: this.game.pack<typeof StepCounter>("stepcounter").settings.goal and this.game.autoload<typeof Counter>("steps").count(), typed by their scripts.',
    ]),
  ]
}

function middle() {
  return [
    sign('welcome', 16, 15, 'Script Lab', [
      'Every station here uses a script of project/scripts (open them on the Scripts page). Left: an elevator and a pond to surf. Right: a boulder puzzle. Top: a bell, an abacus, a save crystal, a summoning circle. Bottom right: a telescope, a breeder, a pedometer. Bottom middle: a juke box.',
      'Each sign says how its station is made. The debug HUD (?debug=1) lists what the scripts log and how long they take; npm run scripts:test runs their tests.',
    ]),
    entity('clock', 'Clock sign', 15, 18, {
      Sprite: sprite('objects/sign'),
      Collider: SOLID_BOX,
      Area: padArea(),
      Script: { script: 'demo/clocksign', props: { clock: 'clock' } },
      Event: { states: [state('clock', 'Read', [['onInteract', { face: false },
        say('The clock is an autoload: a script (autoload/clock) that lives for the whole game, listed in project/autoloads.json, with no node. This sign\'s script asks it with game.autoload("clock").time().', 'Clock'),
        ['script.demo/clocksign.readTime', {}]]])] },
    }),
    entity('board', 'Quest board', 19, 18, {
      Sprite: sprite('objects/sign'),
      Collider: SOLID_BOX,
      Area: padArea(),
      Script: { script: 'demo/questboard', props: { table: 'demo.quests' } },
      Event: { states: [state('board', 'Read', [['onInteract', { face: false },
        say('The board reads the resource table demo.quests (Database > Quests; the table is declared by demo/resources.ts) with game.resources("demo.quests").', 'Quest board'),
        ['script.demo/questboard.readQuests', {}]]])] },
    }),
    wayOut(MAP_ID, 17, 24),
  ]
}

// ── the map ─────────────────────────────────────────────────────────────────────────────────────

const at = (cells, t) => cells.map(([c, r]) => [c, r, t])

function labMap() {
  const border = outline(0, 0, W - 1, H - 1)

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
  const yards = [...rect(11, 3, 20, 7), ...rect(11, 9, 20, 14), ...rect(21, 18, 31, 22)]
  // The shaft shows through the cliff: its cells keep the dark void tile, only blocked by the collision layer.
  const stones = [...border, ...minus(cliff, shaft), ...roomWalls]
  // Terrain: the pond is "water" (the Terrain node names the tiles; the surf script reads the kind).
  const terrain = tileLayer('terrain', 'Terrain', at(pond, T.water), W)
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
          tileLayer('ground', 'ground', at(rect(0, 0, W - 1, H - 1), T.grass), W),
          tileLayer('sand', 'sand', at([...path, ...yards, ...balconies, ...roomFloor, [5, 14]], T.sand), W),
          tileLayer('water', 'water', at(pond, T.water), W),
          tileLayer('shaft', 'shaft', at(shaft, T.void), W),
          tileLayer('mats', 'mats', at([[17, 24], [13, 10]], T.mat), W),
          tileLayer('stones', 'stones', at(stones, T.stone), W),
        ],
      },
      { id: idOf('terrain'), type: 'terrain', name: 'Terrain', data: terrain.data, kinds: { 'outside.png:6,2': 'water' } },
      {
        id: idOf('stations'),
        type: 'group',
        name: 'Stations',
        children: [...middle(), ...elevator(), ...surfStation(), ...boulderRoom(), ...bellStation(), ...abacusStation(), ...summonStation(), ...stageDoor(), ...saveStation(), ...telescopeStation(), ...breederStation(), ...pedometerStation(), ...jukeStation()],
      },
      collisionLayer('collision', [...border, ...cliff, ...shaft, ...pond, ...roomWalls], W),
    ],
  }
}

// ── the demo species (Creatures › Species), added when the project has none of that id ──────────────

function withSproutle(raw) {
  const file = raw && typeof raw === 'object' ? raw : { version: 1, records: [] }
  const records = Array.isArray(file.records) ? file.records : []
  if (records.some((r) => r && r.id === 'sproutle')) return null
  const sproutle = {
    id: 'sproutle',
    name: 'Sproutle',
    description: 'A demo creature: the breeder of the Script Lab gives it.',
    elements: [],
    sprite: '',
    hp: 45,
    attack: 49,
    defense: 49,
    speed: 45,
    catchRate: 45,
    learnset: [],
    evolvesInto: '',
    evolveLevel: 16,
  }
  return { ...file, version: file.version ?? 1, records: [...records, sproutle] }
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

const outputs = [levelOutput(MAP_ID, labMap()), hubOutput()]
// Written once: a picture or definition the author changed is left alone.
for (const [id, name, paint] of [['boulder', 'Boulder', boulderPixel], ['plate', 'Pressure plate', platePixel]]) {
  outputs.push([path.join(PROJECT, 'graphics', 'sprites', 'objects', id, 'sheet.png'), png32(paint), { once: true }])
  outputs.push([path.join(PROJECT, 'database', 'characters', 'objects', `${id}.json`), json(characterDef(name, `sprites/objects/${id}/sheet.png`)), { once: true }])
}
const speciesFile = path.join(PROJECT, 'plugins', 'creatures', 'species.json')
const species = withSproutle(fs.existsSync(speciesFile) ? JSON.parse(fs.readFileSync(speciesFile, 'utf8')) : null)
if (species) outputs.push([speciesFile, json(species)])
writeOutputs(outputs)
