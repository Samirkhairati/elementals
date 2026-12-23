#!/usr/bin/env node
// Builds the Plugin Grove (the level scene project/scenes/maps/demo-plugins.json): one station per thing a plugin can add (docs/phase6-plan.md,
// docs/plugins.md), with the two installed plugins, each with a sign that says how it is made.
//
//   1. Night post: the Ambience plugin's command Set Night, and its day cycle (a script autoload the plugin ships) skipped by
//      Call Script on the autoload `ambience.daycycle`.
//   2. Lantern: the plugin's node script `ambience:lantern` (Script component): it pulses at night.
//   3. Fireflies: the plugin's node type (two swarms, one only at night).
//   4. Owl: the plugin's event nodes On Nightfall / On Daybreak, and its condition Is night picking the owl's state.
//   5. Rabbits: the plugin's movement controller Skittish.
//   6. Ranger: the Creatures plugin's Trainer prefab, its Trainer Team (a trainer of the database) and Start Battle.
//   7. Keeper: Give Creature and Heal Party (a partner to battle with; healing sets where a lost battle sends you).
//   8. Meadow: encounter ground: a terrain kind ("grove grass") that an Encounter table names.
//   9. Thicket: the Encounters map layer the Creatures plugin adds, painted cells that an Encounter table names.
//  10. Reeds: an Area with the Wild Encounters component and its own On Wild Encounter (the species from its data).
//
//   node scripts/demos/plugins.mjs          writes the map, the demo records, switches Ambience on and puts the Pokécentre's pads
//   node scripts/demos/plugins.mjs --check  only says whether they are up to date
//
// The records (elements, moves, species, a trainer, encounter tables, moods) are added only when the project has none of that
// id; existing records are left as they are. Run it with no editor open on project/. Then
// `node scripts/export-maps.mjs --write --only demo-plugins --force` and `npm run assets:sync` copy it to the game
// (`?map=demo-plugins`).

import fs from 'node:fs'
import path from 'node:path'
import { demoKit, hubOutput, levelOutput, PROJECT, T, SOLID_BOX, callScript, emote, json, movement, outline, padArea, rect, say, sprite, writeOutputs } from './kit.mjs'
import { kindsOf, seeded, tallGrass } from './terrain.mjs'
import { PREFAB_KIT } from '../../shared/prefabs.ts'
import { creaturesManifest } from '../../shared/plugins/creatures/manifest.ts'

const MAP_ID = 'demo-plugins'
const W = 30
const H = 20
const ROW = 8
const kit = demoKit('plugin-grove')
const { idOf, state, choiceState, entity, sign, wayOut, tileLayer, collisionLayer } = kit

/** The terrain kind of the meadow's tufts: only this map has it, so no other demo meets wild creatures. */
const GROVE_GRASS = 'grove grass'

// ── Ambience ────────────────────────────────────────────────────────────────────────────────────

function nightPost() {
  const post = entity('night/post', 'Night post', 3, ROW, {
    Sprite: sprite('objects/sign'),
    Collider: SOLID_BOX,
    Area: padArea(),
    Event: {
      states: [
        choiceState('night/post', 'Post', [
          ['Make it night', ['ambience.setNight', { night: true }]],
          ['Make it day', ['ambience.setNight', { night: false }]],
          ['Skip to the next half of the day', callScript('skip', { target: 'self', autoload: 'ambience.daycycle' })],
        ]),
      ],
    },
  })
  return [
    post,
    sign('night', 3, 11, 'Day and night', [
      'The Ambience plugin (Plugins page) ships a day cycle: the autoload ambience.daycycle runs its script ambience:daycycle, which turns day into night every half Day length (a setting of the plugin).',
      'The post uses the plugin\'s command Set Night, and Call Script on the autoload (method skip) to switch now. Night falling says a mood of the plugin\'s Moods table (Database), which the script reads as a resource.',
    ]),
  ]
}

function lantern() {
  const lamp = entity('lantern/lamp', 'Lantern', 7, ROW, {
    Sprite: sprite('objects/item-ball'),
    Collider: SOLID_BOX,
    Script: { script: 'ambience:lantern', props: { period: 1400, low: 0.3 } },
  })
  return [
    lamp,
    sign('lantern', 7, 11, 'A plugin script', [
      'The lantern has the Script component with ambience:lantern, a script the plugin ships: it is picked like the project\'s own scripts and has the same properties (Pulse, Faintest).',
      'At night it pulses softly; by day it stays dim. Make it night at the post to see it.',
    ]),
  ]
}

function fireflies() {
  const swarm = (seed, name, col, row, props) => ({ id: idOf(seed), type: 'pluginNode', kind: 'ambience.fireflies', name, x: col * 32 + 16, y: (row + 1) * 32, width: 128, height: 96, props })
  return [
    swarm('fireflies/night', 'Fireflies (night)', 10, 7, { count: 14, color: '#fde68a', speed: 18, nightOnly: true }),
    swarm('fireflies/always', 'Fireflies (always)', 13, 4, { count: 8, color: '#86efac', speed: 26, nightOnly: false }),
    sign('fireflies', 11, 11, 'A plugin node type', [
      'Fireflies is a node type of the Ambience plugin: Add Child Node lists it, its box is resized like an Area and the Properties panel edits its count, colour, speed and Only at night.',
      'The green swarm always flies; the yellow one only at night. Plugin nodes of a plugin that is off are left out of the export.',
    ]),
  ]
}

function owl() {
  const isNight = { kind: 'ambience.isNight', night: true }
  const owlNode = entity('owl/owl', 'Owl', 15, ROW, {
    Sprite: sprite('characters/npc-blue', { facing: 'down' }),
    Collider: SOLID_BOX,
    Area: padArea(),
    Event: {
      states: [
        state('owl/day', 'Day', [
          ['onInteract', { face: true }, say('Zzz... (the owl sleeps by day)', 'Owl')],
          ['ambience.onNightfall', { blocks: false, priority: 0 }, emote('!', 'self', { ms: 700, wait: false })],
        ]),
        state(
          'owl/night',
          'Night',
          [
            ['onInteract', { face: true }, say('Hoo! The night is mine. (Is night holds: this state is the one that runs.)', 'Owl')],
            ['ambience.onDaybreak', { blocks: false, priority: 0 }, emote('zZ', 'self', { ms: 700, wait: false })],
          ],
          { conditions: [isNight] },
        ),
      ],
    },
  })
  return [
    owlNode,
    sign('owl', 15, 11, 'Plugin event nodes and conditions', [
      'The owl\'s Night state has the plugin\'s condition Is night: it is the state that runs at night. Its Day state has On Nightfall (the "!" when night falls), its Night state On Daybreak.',
      'On Nightfall and On Daybreak are event nodes the plugin adds; the plugin starts them with ctx.fireEventNode when the time changes.',
    ]),
  ]
}

function rabbits() {
  const rabbit = (seed, col, row) =>
    entity(`rabbit/${seed}`, 'Rabbit', col, row, {
      Sprite: sprite('characters/npc-green', { facing: 'down' }),
      Collider: SOLID_BOX,
      Movement: movement({ controller: 'ambience.skittish', speed: 140, controllerProps: { range: 2, distance: 3, rest: 600 } }),
    })
  return [
    rabbit('a', 19, 4),
    rabbit('b', 21, 6),
    sign('rabbits', 19, 11, 'A plugin controller', [
      'The rabbits have Movement with the controller Skittish, which the Ambience plugin adds: when you come within Notices at tiles they run Runs tiles away, then rest.',
      'Walk into the meadow above and chase them; they never run towards you and stop at the fence.',
    ]),
  ]
}

// ── Creatures ───────────────────────────────────────────────────────────────────────────────────

function ranger() {
  const prefab = creaturesManifest.prefabs(PREFAB_KIT).find((p) => p.id === 'creatures.trainer')
  // The prefab's Transform stands at (0, 0): the entity's own (from its tile) is the one kept.
  const { Transform: _placedBelow, ...components } = prefab.components
  const node = entity(
    'ranger/ranger',
    'Ranger',
    25,
    4,
    {
      ...components,
      Sprite: sprite('characters/npc-red', { facing: 'down' }),
      'creatures.trainerTeam': { trainer: 'grove-ranger', team: [] },
    },
    { groups: [...(prefab.groups ?? [])] },
  )
  return [
    node,
    sign('ranger', 24, 11, 'The Trainer prefab', [
      'The ranger is the Creatures plugin\'s Trainer prefab (Add Child Node > Prefab > Trainer): Sight 4 tiles ahead, On Spotted: "!", walks up and Start Battle with its Trainer Team, which names the trainer Grove ranger of the database.',
      'Win and the ranger says its defeat text and only talks afterwards (self switch A). Lose and the ranger gloats; the game goes on. Get a partner from the keeper first.',
    ]),
  ]
}

function keeper() {
  const node = entity('keeper/keeper', 'Keeper', 27, ROW, {
    Sprite: sprite('characters/npc-green', { facing: 'down' }),
    Collider: SOLID_BOX,
    Area: padArea(),
    Event: {
      states: [
        choiceState('keeper/keeper', 'Keeper', [
          ['A partner creature, please', ['creatures.giveCreature', { species: 'sproutle', level: 8, nickname: '' }], say('Take good care of this Sproutle!', 'Keeper')],
          ['Heal my team', ['creatures.healParty', {}], say('All better. If you lose a battle you come back here.', 'Keeper')],
        ]),
      ],
    },
  })
  return [node]
}

function encounterSigns() {
  return [
    sign('meadow', 8, 15, 'Encounter ground', [
      'The tall grass to the left is the terrain kind "grove grass" (the Terrain node names its tiles). The Encounter table Grove meadow (Database > Encounter tables) has Ground "grove grass": every step in it may meet one of its creatures.',
      'Nobody listens with On Wild Encounter here, so the battle starts by itself.',
    ]),
    sign('layer', 8, 5, 'A plugin map layer', [
      'The dark patch to the left is painted on the Encounters layer, a map layer the Creatures plugin adds (Add Child Node > Encounters). The game does not draw it: the tiles you see are a TileMap below.',
      'Its cells are the ground "encounters": the Encounter table Grove thicket names it.',
    ]),
    sign('reeds', 21, 15, 'Wild Encounters component', [
      'The reeds to the right are a node with an Area and the Wild Encounters component (Properties > Add component), picking the table Grove reeds, with its own chance.',
      'The node also has On Wild Encounter: it gets the species and level as its data, says something rustles and then starts the battle itself (Start Battle, species empty = the encounter\'s).',
    ]),
  ]
}

function reeds() {
  return entity('reeds/reeds', 'Reeds', 25, 17, {
    Area: { width: 6 * 32, height: 3 * 32, offsetX: -16, offsetY: 0 },
    'creatures.wildEncounters': { table: 'grove-reeds', rate: 25, entries: [] },
    Event: {
      states: [
        state('reeds/reeds', 'Rustle', [
          [
            'creatures.onWildEncounter',
            { blocks: true, priority: 0 },
            say('Something rustles in the reeds...', ''),
            ['creatures.startBattle', { kind: 'wild', trainer: '', species: '', level: 5, sayDefeat: true, canLose: false }],
          ],
        ]),
      ],
    },
  })
}

function middle() {
  return [
    sign('welcome', 14, 13, 'Plugin Grove', [
      'Everything here comes from the two installed plugins (Plugins page): Ambience (day and night, lanterns, fireflies, rabbits) and Creatures (a trainer, wild encounters). Each sign says how its station is made.',
      'docs/plugins.md tells how to write a plugin; docs/node-reference.md lists what each one adds.',
    ]),
    wayOut(MAP_ID, 15, 18),
  ]
}

// ── the map ─────────────────────────────────────────────────────────────────────────────────────

function groveMap() {
  const border = outline(0, 0, W - 1, H - 1)
  const fence = minusCells(outline(17, 2, 23, 7), [[20, 7]])
  const path = [...rect(1, 12, W - 2, 12), ...rect(15, 13, 15, 18)]
  const yard = rect(2, 8, 28, 10)
  const meadow = rect(2, 14, 7, 17)
  const thicket = rect(2, 3, 6, 6)
  const water = rect(22, 14, 27, 14)
  const reedCells = rect(22, 15, 27, 17)
  const random = seeded(20261225)
  const tufts = tallGrass(meadow, random)
  const patch = tallGrass(thicket, random)
  return {
    name: 'Plugin Grove',
    width: W,
    height: H,
    schemaVersion: 12,
    nodes: [
      {
        id: idOf('ground'),
        type: 'group',
        name: 'Ground',
        children: [
          tileLayer('ground', 'ground', rect(0, 0, W - 1, H - 1).map(([c, r]) => [c, r, T.grass]), W),
          tileLayer('sand', 'sand', [...path, ...yard].map(([c, r]) => [c, r, T.sand]), W),
          tileLayer('water', 'water', water.map(([c, r]) => [c, r, T.water]), W),
          tileLayer('thicket', 'thicket', patch, W),
          tileLayer('reeds', 'reeds', tallGrass(reedCells, random), W),
          tileLayer('mats', 'mats', [[15, 18, T.mat]], W),
          tileLayer('stones', 'stones', [...border, ...fence].map(([c, r]) => [c, r, T.stone]), W),
        ],
      },
      { ...tileLayer('encounters', 'Encounters', patch, W), type: 'pluginLayer', kind: 'creatures.encounters' },
      { id: idOf('terrain'), type: 'terrain', name: 'Terrain', data: tileLayer('terrain', 'Terrain', tufts, W).data, kinds: kindsOf(tufts, GROVE_GRASS) },
      {
        id: idOf('stations'),
        type: 'group',
        name: 'Stations',
        children: [...middle(), ...nightPost(), ...lantern(), ...fireflies(), ...owl(), ...rabbits(), ...ranger(), ...keeper(), ...encounterSigns(), reeds()],
      },
      collisionLayer('collision', [...border, ...fence, ...water], W),
    ],
  }
}

function minusCells(cells, gone) {
  const drop = new Set(gone.map(([c, r]) => `${c},${r}`))
  return cells.filter(([c, r]) => !drop.has(`${c},${r}`))
}

// ── the demo records, added when the project has none of that id ────────────────────────────────

const rec = (id, name, fields) => ({ id, name, ...fields })
const RECORDS = {
  'creatures/elements': [
    rec('leaf', 'Leaf', { color: '#4ade80', strongAgainst: ['water'], weakAgainst: ['fire'] }),
    rec('fire', 'Fire', { color: '#f97316', strongAgainst: ['leaf'], weakAgainst: ['water'] }),
    rec('water', 'Water', { color: '#38bdf8', strongAgainst: ['fire'], weakAgainst: ['leaf'] }),
  ],
  'creatures/moves': [
    rec('tackle', 'Tackle', { element: '', category: 'physical', power: 40, accuracy: 100, uses: 30, description: 'A plain charge.' }),
    rec('vine-whip', 'Vine Whip', { element: 'leaf', category: 'physical', power: 45, accuracy: 100, uses: 25, description: 'Lashes with vines.' }),
    rec('ember', 'Ember', { element: 'fire', category: 'special', power: 40, accuracy: 100, uses: 25, description: 'A small flame.' }),
    rec('bubble', 'Bubble', { element: 'water', category: 'special', power: 40, accuracy: 100, uses: 30, description: 'A spray of bubbles.' }),
  ],
  'creatures/species': [
    rec('embercub', 'Embercub', { description: 'A demo creature of the Plugin Grove: a warm little cub.', elements: ['fire'], sprite: '', hp: 39, attack: 52, defense: 43, speed: 65, catchRate: 45, learnset: [{ move: 'tackle', level: 1 }, { move: 'ember', level: 4 }], evolvesInto: '', evolveLevel: 16 }),
    rec('puddlit', 'Puddlit', { description: 'A demo creature of the Plugin Grove: it lives in the reeds.', elements: ['water'], sprite: '', hp: 44, attack: 48, defense: 65, speed: 43, catchRate: 45, learnset: [{ move: 'tackle', level: 1 }, { move: 'bubble', level: 5 }], evolvesInto: '', evolveLevel: 16 }),
  ],
  'creatures/trainers': [rec('grove-ranger', 'Grove ranger', { sprite: '', team: [{ species: 'embercub', level: 5 }], reward: 120, defeatText: 'The grove\'s creatures like you. Well fought!' })],
  'creatures/encounter-tables': [
    rec('grove-meadow', 'Grove meadow', { ground: GROVE_GRASS, rate: 15, entries: [{ species: 'sproutle', minLevel: 3, maxLevel: 5, weight: 2 }, { species: 'embercub', minLevel: 3, maxLevel: 4, weight: 1 }] }),
    rec('grove-thicket', 'Grove thicket', { ground: 'encounters', rate: 15, entries: [{ species: 'sproutle', minLevel: 4, maxLevel: 6, weight: 1 }] }),
    rec('grove-reeds', 'Grove reeds', { ground: '', rate: 20, entries: [{ species: 'puddlit', minLevel: 4, maxLevel: 6, weight: 1 }] }),
  ],
  'ambience/moods': [
    rec('crickets', 'Crickets', { time: 'night', text: 'The crickets start up.', color: '#fde047' }),
    rec('owl-hoots', 'Owl hoots', { time: 'night', text: 'An owl hoots somewhere.', color: '#a5f3fc' }),
    rec('birdsong', 'Birdsong', { time: 'day', text: 'Birds greet the morning.', color: '#fde047' }),
  ],
}

/** The records file with the demo records it lacks (by id), or null when it has them all. */
function withRecords(raw, records) {
  const file = raw && typeof raw === 'object' ? raw : { version: 1, records: [] }
  const have = Array.isArray(file.records) ? file.records : []
  const missing = records.filter((r) => !have.some((h) => h && h.id === r.id))
  return missing.length === 0 ? null : { ...file, version: file.version ?? 1, records: [...have, ...missing] }
}

/** plugins.json with Ambience switched on (once; switching it off again is the author's choice). */
function withAmbience(raw) {
  const file = raw && typeof raw === 'object' ? raw : { version: 1, enabled: [], settings: {} }
  const enabled = Array.isArray(file.enabled) ? file.enabled : []
  if (enabled.includes('ambience')) return null
  return { ...file, enabled: [...enabled, 'ambience'] }
}

// ── write ───────────────────────────────────────────────────────────────────────────────────────

const readJson = (file) => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null)
const outputs = [levelOutput(MAP_ID, groveMap())]
outputs.push(hubOutput())
for (const [where, records] of Object.entries(RECORDS)) {
  const file = path.join(PROJECT, 'plugins', `${where}.json`)
  const next = withRecords(readJson(file), records)
  if (next) outputs.push([file, json(next)])
}
const pluginsFile = path.join(PROJECT, 'plugins.json')
const plugins = withAmbience(readJson(pluginsFile))
if (plugins) outputs.push([pluginsFile, json(plugins)])
writeOutputs(outputs)
