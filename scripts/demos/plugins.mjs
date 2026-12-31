#!/usr/bin/env node
// Builds the Plugin Grove (the level scene project/scenes/maps/demo-plugins.json): what the Creatures plugin adds
// (docs/plugins.md), each station with a sign that says how it is made.
//
//   1. Ranger: the Creatures plugin's Trainer prefab, its Trainer Team (a trainer of the database) and Start Battle.
//   2. Keeper: Give Creature and Heal Party (a partner to battle with; healing sets where a lost battle sends you).
//   3. Meadow: encounter ground: a terrain kind ("grove grass") that an Encounter table names.
//      Glade: the same ground from a Vegetation node (docs/vegetation.md): what grows there names it.
//   4. Thicket: the Encounters map layer the Creatures plugin adds, painted cells that an Encounter table names.
//   5. Reeds: an Area with the Wild Encounters component and its own On Wild Encounter (the species from its data).
//
//   node scripts/demos/plugins.mjs          writes the map, the demo records and the Pokécentre's pads
//   node scripts/demos/plugins.mjs --check  only says whether they are up to date
//
// The records (elements, moves, species, a trainer, encounter tables) are added only when the project has none of that
// id; existing records are left as they are. Run it with no editor open on project/. Then
// `node scripts/export-maps.mjs --write --only demo-plugins --force` and `npm run assets:sync` copy it to the game
// (`?map=demo-plugins`).

import fs from 'node:fs'
import path from 'node:path'
import { demoKit, hubOutput, levelOutput, PROJECT, T, SOLID_BOX, json, outline, padArea, rect, say, sprite, writeOutputs } from './kit.mjs'
import { kindsOf, seeded, tallGrass } from './terrain.mjs'
import { PREFAB_KIT } from '../../shared/prefabs.ts'
import { creaturesManifest } from '../../shared/plugins/creatures/manifest.ts'

const MAP_ID = 'demo-plugins'
const W = 30
const H = 20
const ROW = 8
const kit = demoKit('plugin-grove')
const { idOf, state, choiceState, entity, sign, wayOut, tileLayer, collisionLayer, vegetation } = kit

/** The terrain kind of the meadow's tufts: only this map has it, so no other demo meets wild creatures. */
const GROVE_GRASS = 'grove grass'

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

/** Grass worked out from a recipe, whose ground is the meadow's: the same Encounter table finds it. */
function glade() {
  const plant = (name, weight) => ({ id: name, graphicId: `plants/${name}.png`, weight })
  return [
    vegetation('glade', 'Glade', rect(10, 14, 13, 17), W, {
      plants: [plant('undergrowth', 100), plant('grass-tall', 30), plant('grass-wide', 40), plant('grass-short', 30)],
      spacingX: 14,
      spacingY: 6,
      contact: { cover: 0.1, bend: 0.7, reach: 22, leaves: '#8fa36c' },
      ground: GROVE_GRASS,
    }),
    sign('glade', 9, 17, 'Encounters in Vegetation', [
      'The grass to the right is a Vegetation node. Its Ground (Properties > Walking through) is "grove grass" too, so the same Encounter table, Grove meadow, finds it: wild creatures without a layer of their own.',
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
      'Everything here comes from the Creatures plugin (Plugins page): a trainer, a partner to battle with and wild encounters. Each sign says how its station is made.',
      'docs/plugins.md tells how to write a plugin; docs/node-reference.md lists what each one adds.',
    ]),
    wayOut(MAP_ID, 15, 18),
  ]
}

// ── the map ─────────────────────────────────────────────────────────────────────────────────────

function groveMap() {
  const border = outline(0, 0, W - 1, H - 1)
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
          tileLayer('stones', 'stones', border.map(([c, r]) => [c, r, T.stone]), W),
        ],
      },
      { ...tileLayer('encounters', 'Encounters', patch, W), type: 'pluginLayer', kind: 'creatures.encounters' },
      { id: idOf('terrain'), type: 'terrain', name: 'Terrain', data: tileLayer('terrain', 'Terrain', tufts, W).data, kinds: kindsOf(tufts, GROVE_GRASS) },
      {
        id: idOf('stations'),
        type: 'group',
        name: 'Stations',
        children: [...middle(), ...ranger(), ...keeper(), ...encounterSigns(), ...glade(), reeds()],
      },
      collisionLayer('collision', [...border, ...water], W),
    ],
  }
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
}

/** The records file with the demo records it lacks (by id), or null when it has them all. */
function withRecords(raw, records) {
  const file = raw && typeof raw === 'object' ? raw : { version: 1, records: [] }
  const have = Array.isArray(file.records) ? file.records : []
  const missing = records.filter((r) => !have.some((h) => h && h.id === r.id))
  return missing.length === 0 ? null : { ...file, version: file.version ?? 1, records: [...have, ...missing] }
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
writeOutputs(outputs)
