#!/usr/bin/env node
// Builds Script Lab 2 (project/maps/demo-scripts2.json): one station per piece of scripting v2 (docs/scripting-v2-plan.md), each with
// a sign that says how it is made. The scripts are project/scripts/demo2/*.
//
//   1. Bell and lamp: the bell's script sends `rang` with data; the lamp's On Signal takes its Set Variable value, its Show Text
//      speaker and text from that data (param sources, `{ $signal }`).
//   2. Abacus: Call Script of a method with declared parameters (a = 2, b = 40), the result stored in a Node variable, handed to the
//      next Call Script from that variable (`{ $var }`); the method says it with `game.run('showText', ...)`.
//   3. Summoning circle: `game.spawn('demo/villager', tile)` and `node.destroy()` from a script, picked from choices.
//   4. Save crystal: Save Game / Load Game (slot "lab2").
//   5. Telescope: `game.camera` from a script: pan to the Statue, zoom, back.
//   6. Breeder: plugin hooks (`creatures.giveLevel`, `creatures.creatureGiven`) and `game.plugin('creatures')`; it gives a Sproutle
//      (a demo species this builder adds to Creatures › Species when the project has none of that id).
//   7. Pedometer: the Step counter pack's settings and autoload (`game.pack`, `game.autoload<typeof Counter>`).
//
//   node scripts/demos/scripts2.mjs          writes the map, the demo species and the Pokécentre's pad
//   node scripts/demos/scripts2.mjs --check  only says whether they are up to date
//
// Run it with no editor open on project/. Then `node scripts/export-maps.mjs --write --only demo-scripts2 --force` (and
// `--only pokecentre --force`) and `npm run assets:sync` copy them to the game. `?map=demo-scripts2` starts in the middle; the pad in
// the Pokécentre (1, 8) arrives at (15, 13).

import fs from 'node:fs'
import path from 'node:path'
import { demoKit, MAPS, PROJECT, T, SOLID_BOX, callScript, emote, json, nodeVar, outline, padArea, rect, say, sprite, withPokecentrePad, writeOutputs } from './kit.mjs'

const MAP_ID = 'demo-scripts2'
const W = 30
const H = 20
const ARRIVAL = { x: 15, y: 13 }
const PAD = { x: 1, y: 8 }
const kit = demoKit('script-lab-2')
const { idOf, state, choiceState, entity, sign, tileLayer, collisionLayer } = kit

// ── stations ────────────────────────────────────────────────────────────────────────────────────

const BELL = idOf('bell/bell')
const ROW = 8

function bellStation() {
  const bell = entity('bell/bell', 'Bell', 3, ROW, {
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
    5,
    ROW,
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
    sign('bell', 4, 11, 'Signals with data', [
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
    8,
    ROW,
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
    sign('abacus', 8, 11, 'Typed Call Script', [
      'demo2/abacus declares add with params a and b (methods: { add: { params: [...], run(values) { ... } } }): Call Script shows a field for each.',
      'Its graph: Call Script add (a 2, b 40), the result stored in the Node variable "sum"; then Call Script tell, whose value sum comes from that variable ({ $var }).',
      'tell speaks through the event commands from the script: await this.game.run("showText", { ... }).',
    ]),
  ]
}

function summonStation() {
  const circle = entity('summon/circle', 'Summoning circle', 12, ROW, {
    Collider: SOLID_BOX,
    Area: padArea(),
    Sprite: sprite('objects/plate'),
    Script: { script: 'demo2/summoner', props: { scene: 'demo/villager', max: 3 } },
    Event: { states: [choiceState('summon/circle', 'Circle', [['Summon a villager', callScript('summon')], ['Send them back', callScript('dismiss')]])] },
  })
  return [
    circle,
    sign('summon', 12, 11, 'Scenes at runtime', [
      'demo2/summoner: summon() puts a copy of the scene demo/villager on a tile around the circle (await this.game.spawn("demo/villager", { col, row })), three at most.',
      'dismiss() takes them away again (node.destroy()). A graph can do the same with the commands Spawn Scene (Remember it in a Node variable) and Destroy Node.',
    ]),
  ]
}

function saveStation() {
  const crystal = entity('save/crystal', 'Save crystal', 16, ROW, {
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
    sign('save', 16, 11, 'Save and load', [
      'Save Game keeps the map, where you stand, every variable, the plugins (your party) and the scripts that keep state (persist: true, or save() / load()). The bell keeps its count.',
      'Ring the bell, save, ring again, then load: the bell counts from where it was saved. Scripts call this.game.save("lab2") / this.game.load("lab2").',
    ]),
  ]
}

function telescopeStation() {
  const scope = entity('scope/scope', 'Telescope', 20, ROW, {
    Sprite: sprite('objects/sign'),
    Collider: SOLID_BOX,
    Area: padArea(),
    Script: { script: 'demo2/telescope', props: { target: 'Statue', zoom: 2 } },
    Event: { states: [state('scope/scope', 'Look', [['onInteract', { face: false }, callScript('look')]])] },
  })
  const statue = entity('scope/statue', 'Statue', 27, 2, { Sprite: sprite('objects/boulder'), Collider: SOLID_BOX })
  return [
    scope,
    statue,
    sign('scope', 20, 11, 'The camera from a script', [
      'demo2/telescope: look() pans the camera to the Statue (this.game.camera.panTo(node, 900)), zooms in (zoomTo(2)), waits and resets.',
      'Graphs have the same moves as commands: Camera Follow, Camera Pan, Camera Zoom, Camera Reset. The Camera & Player demo shows the Camera component.',
    ]),
  ]
}

function breederStation() {
  const breeder = entity('breeder/breeder', 'Breeder', 23, ROW, {
    Sprite: sprite('characters/npc-green', { facing: 'down' }),
    Collider: SOLID_BOX,
    Area: padArea(),
    Script: { script: 'demo2/breeder', props: { species: 'sproutle', bonus: 10 } },
    Event: { states: [state('breeder/breeder', 'Gift', [['onInteract', { face: true }, say('A Sproutle for you. Creatures given around me grow 10 levels!', 'Breeder'), callScript('gift')]])] },
  })
  return [
    breeder,
    sign('breeder', 24, 11, 'Plugin hooks', [
      'The Creatures plugin declares hooks; scripts answer them. demo2/breeder has hooks: { "creatures.giveLevel"(input) { return input.level + 10 }, "creatures.creatureGiven"(...) { toast } }.',
      'Its gift() runs the plugin\'s command from the script (game.run("creatures.giveCreature", ...)): the plugin asks the hook for the level (5 + 10) and tells every listener (the toast).',
      'game.plugin("creatures") gives scripts the party, the storage, give and heal. A Level rule setting of the plugin can pick one script to decide levels everywhere.',
    ]),
  ]
}

function pedometerStation() {
  const meter = entity('steps/meter', 'Pedometer', 27, ROW, {
    Sprite: sprite('objects/item-ball'),
    Collider: SOLID_BOX,
    Area: padArea(),
    Script: { script: 'demo2/pedometer', props: {} },
    Event: { states: [state('steps/meter', 'Read', [['onInteract', { face: false }, callScript('read')]])] },
  })
  return [
    meter,
    sign('steps', 27, 11, 'Script packs', [
      'project/scripts/stepcounter is a script pack (pack.ts, definePack): the Scripts page switches it on and sets its goal; its autoload "steps" counts your steps.',
      'demo2/pedometer reads it: this.game.pack<typeof StepCounter>("stepcounter").settings.goal and this.game.autoload<typeof Counter>("steps").count(), typed by their scripts.',
    ]),
  ]
}

function middle() {
  return [
    sign('welcome', 14, 13, 'Script Lab 2', [
      'Scripting v2: each station shows one piece, its sign says how it is made. The scripts are in project/scripts/demo2 (Scripts page), with tests (npm run scripts:test).',
      'Open this map in the editor to see the graphs; the debug HUD (?debug=1) lists what the scripts log and how long they take.',
    ]),
    entity('way-out', 'Way out', 15, 18, { Area: padArea(), Event: { states: [state('way-out', 'Leave', [['onEnter', { who: 'player' }, ['warp', { map: 'pokecentre', x: PAD.x, y: PAD.y - 1, facing: 'down', fade: true }]]])] } }),
  ]
}

// ── the map ─────────────────────────────────────────────────────────────────────────────────────

function labMap() {
  const border = outline(0, 0, W - 1, H - 1)
  const path = [...rect(1, 12, W - 2, 12), ...rect(15, 13, 15, 18)]
  const yard = rect(2, 5, 28, 10)
  const blocked = border
  return {
    name: 'Script Lab 2',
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
          tileLayer('mats', 'mats', [[15, 18, T.mat], [12, ROW, T.mat]], W),
          tileLayer('stones', 'stones', border.map(([c, r]) => [c, r, T.stone]), W),
        ],
      },
      {
        id: idOf('stations'),
        type: 'group',
        name: 'Stations',
        children: [...middle(), ...bellStation(), ...abacusStation(), ...summonStation(), ...saveStation(), ...telescopeStation(), ...breederStation(), ...pedometerStation()],
      },
      collisionLayer('collision', blocked, W),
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
    description: 'A demo creature: the breeder of Script Lab 2 gives it.',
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

// ── write ───────────────────────────────────────────────────────────────────────────────────────

const outputs = [[path.join(MAPS, `${MAP_ID}.json`), json(labMap())]]
const pokecentreFile = path.join(MAPS, 'pokecentre.json')
outputs.push([pokecentreFile, json(withPokecentrePad(JSON.parse(fs.readFileSync(pokecentreFile, 'utf8')), kit, { name: 'To Script Lab 2', col: PAD.x, row: PAD.y, warp: { map: MAP_ID, x: ARRIVAL.x, y: ARRIVAL.y } }))])
const speciesFile = path.join(PROJECT, 'plugins', 'creatures', 'species.json')
const species = withSproutle(fs.existsSync(speciesFile) ? JSON.parse(fs.readFileSync(speciesFile, 'utf8')) : null)
if (species) outputs.push([speciesFile, json(species)])
writeOutputs(outputs)
