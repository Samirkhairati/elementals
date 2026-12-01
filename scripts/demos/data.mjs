#!/usr/bin/env node
// Builds the Data Lab (project/maps/demo-data.json): one station per piece of phase 5 (docs/phase5-plan.md), visual scripting
// data, each with a sign that says how it is made. Open the map in the editor to see the graphs: dashed wires carry values.
//
//   1. Calculator: Number Value, Math, Round and Format Text wired into Show Text.
//   2. Dice: Random into Set Variable, Get Variable and Compare, a Conditional on the stored result.
//   3. Surveyor: Node Position and Distance (in a line and in steps).
//   4. Collector: a list variable: Set Variable push / clear, List Length, List Contains, Random pick.
//   5. Lamp lever: For Each over the group "lamps" (the Item pin is the lamp an Emote shows on), Group Nodes' count.
//   6. Drum: Repeat 3 with its Index pin.
//   7. Metronome: Sequence (Then 1, Then 2, Then 3, each to its end).
//   8. Gong: Parallel (two singers at once, Done after both).
//   9. Merchant: a function: the common event datalab-tip with parameters price and percent and a Return; Call Common Event's
//      Result pin and its result variable.
//  10. Debug post: three steps to try the graph debugger on (breakpoints, Continue / Step).
//
//   node scripts/demos/data.mjs          writes the map, the common event and the Pokécentre's pad
//   node scripts/demos/data.mjs --check  only says whether they are up to date
//
// Run it with no editor open on project/. Then `node scripts/export-maps.mjs --write --only demo-data --force` (and `--only
// pokecentre --force`) and `npm run assets:sync` copy them to the game. `?map=demo-data` starts in the middle; the pad in the
// Pokécentre (11, 6) arrives at (15, 10).

import fs from 'node:fs'
import path from 'node:path'
import { createGraphNode } from '../../shared/engine/graph.ts'
import { demoKit, MAPS, PROJECT, T, SOLID_BOX, json, nodeVar, outline, padArea, rect, sprite, withPokecentrePad, writeOutputs } from './kit.mjs'

const MAP_ID = 'demo-data'
const W = 30
const H = 20
const ARRIVAL = { x: 15, y: 10 }
const PAD = { x: 11, y: 6 }
const TIP = 'datalab-tip'
const kit = demoKit('data-lab')
const { idOf, state, entity, sign, tileLayer, collisionLayer } = kit

// ── graphs with data wires ──────────────────────────────────────────────────────────────────────

/**
 * A graph from `spec`: { key: [type, params, out, x, y] }, `out` maps a port to the key of the next node. `pin(key, out)` in a
 * param is a data wire from that node's output (`out` left out = its first output).
 */
function graphOf(seed, build) {
  const id = (key) => idOf(`${seed}/${key}`)
  const pin = (key, out) => ({ $pin: id(key), ...(out ? { out } : {}) })
  const spec = build(pin, id)
  return Object.entries(spec).map(([key, [type, params = {}, out = {}, x = 0, y = 0]]) => {
    const node = createGraphNode(type, { params, x, y, id: id(key) })
    node.out = Object.fromEntries(Object.entries(out).map(([port, to]) => [port, id(to)]))
    return node
  })
}

const graphState = (seed, name, build, extra = {}) => ({ id: idOf(`${seed}/state`), name, conditions: [], graph: { nodes: graphOf(seed, build), frames: [] }, solid: null, appearance: {}, ...extra })
const talk = { face: false }
const text = (speaker, value) => ['showText', { speaker, text: value }]

// ── stations, top row ───────────────────────────────────────────────────────────────────────────

const TOP = 6
const BOTTOM = 12

function calculator() {
  const calc = entity('calc', 'Calculator', 3, TOP, {
    Sprite: sprite('objects/chest'),
    Collider: SOLID_BOX,
    Area: padArea(),
    Event: {
      states: [
        graphState('calc', 'Add up', (pin) => ({
          when: ['onInteract', talk, { next: 'say' }, 0, 0],
          a: ['numberValue', { value: 7 }, {}, 0, 200],
          b: ['numberValue', { value: 5 }, {}, 0, 300],
          sum: ['math', { op: 'add', a: pin('a'), b: pin('b') }, {}, 240, 200],
          div: ['math', { op: 'div', a: pin('a'), b: pin('b') }, {}, 240, 320],
          rnd: ['round', { op: 'round', a: pin('div') }, {}, 460, 320],
          fmt: ['formatText', { template: '{a} + {b} = {c}', a: pin('a'), b: pin('b'), c: pin('sum') }, {}, 460, 160],
          fmt2: ['formatText', { template: '{a} / {b} = {c}, rounded {d}', a: pin('a'), b: pin('b'), c: pin('div'), d: pin('rnd') }, {}, 680, 300],
          say: [...text('Calculator', pin('fmt')), { next: 'say2' }, 700, 0],
          say2: [...text('Calculator', pin('fmt2')), {}, 980, 0],
        })),
      ],
    },
  })
  return [
    calc,
    sign('calc', 3, TOP + 2, 'Values and math', [
      'Two Number Value nodes (7 and 5) are wired into a Math node (add) and a Math node (divide), the division into Round.',
      'Format Text puts them into "{a} + {b} = {c}"; its Text output is wired into the Show Text\'s text. Data nodes have no flow wires: a value is worked out when a node that runs reads it.',
      'In the editor: drag from a round output on the right of a node to a param on the left of another; or pick "A wire" in the {} menu beside a field.',
    ]),
  ]
}

function dice() {
  const die = entity(
    'dice',
    'Dice',
    7,
    TOP,
    {
      Sprite: sprite('objects/pokeball'),
      Collider: SOLID_BOX,
      Area: padArea(),
      Event: {
        states: [
          graphState('dice', 'Roll', (pin) => ({
            when: ['onInteract', talk, { next: 'set' }, 0, 0],
            r: ['random', { mode: 'int', min: 1, max: 6 }, {}, 0, 220],
            set: ['setVar', { ref: nodeVar('roll'), op: 'set', operand: 'const', value: pin('r') }, { next: 'lucky' }, 260, 0],
            gv: ['getVar', { ref: nodeVar('roll') }, {}, 260, 220],
            cmp: ['compare', { op: '>=', a: pin('gv'), b: 4 }, {}, 480, 220],
            lucky: ['setVar', { ref: nodeVar('lucky', 'bool'), op: 'set', operand: 'const', value: pin('cmp') }, { next: 'say' }, 520, 0],
            fmt: ['formatText', { template: 'You rolled {a}. Four or more: {b}.', a: pin('gv'), b: pin('cmp') }, {}, 720, 220],
            say: [...text('Dice', pin('fmt')), { next: 'cond' }, 780, 0],
            cond: ['conditional', { conditions: [{ kind: 'var', ref: nodeVar('lucky', 'bool'), op: '==', value: true }] }, { then: 'hi', else: 'lo' }, 1040, 0],
            hi: ['emote', { target: 'self', emote: '♪', ms: 800, wait: true }, {}, 1300, -60],
            lo: ['emote', { target: 'self', emote: '…', ms: 800, wait: true }, {}, 1300, 80],
          })),
        ],
      },
    },
    {
      vars: [
        { name: 'roll', type: 'number', initial: 0 },
        { name: 'lucky', type: 'bool', initial: false },
      ],
    },
  )
  return [
    die,
    sign('dice', 7, TOP + 2, 'Random and compare', [
      'Random (a whole number 1 to 6) is wired into Set Variable "roll". A data node is worked out again every time it is read, so the roll is kept in a variable and read back with Get Variable.',
      'Compare (roll >= 4) gives on / off: Set Variable "lucky" stores it, Format Text says it, and a Conditional on "lucky" picks the happy or the quiet bubble.',
    ]),
  ]
}

function surveyor() {
  const man = entity('survey', 'Surveyor', 11, TOP, {
    Sprite: sprite('characters/npc-red', { facing: 'down' }),
    Collider: SOLID_BOX,
    Area: padArea(),
    Event: {
      states: [
        graphState('survey', 'Measure', (pin) => ({
          when: ['onInteract', { face: true }, { next: 'say' }, 0, 0],
          pp: ['nodePosition', { target: 'player' }, {}, 0, 200],
          sp: ['nodePosition', { target: 'self' }, {}, 0, 340],
          d: ['distance', { between: 'nodes', a: 'self', b: 'player', metric: 'line' }, {}, 220, 200],
          ds: ['distance', { between: 'nodes', a: 'self', b: 'player', metric: 'steps' }, {}, 220, 340],
          fmt: ['formatText', { template: 'You stand at {a}, I stand at {b}: {c} tiles in a line, {d} steps.', a: pin('pp'), b: pin('sp'), c: pin('d'), d: pin('ds') }, {}, 440, 220],
          say: [...text('Surveyor', pin('fmt')), {}, 660, 0],
        })),
      ],
    },
  })
  return [
    man,
    sign('survey', 11, TOP + 2, 'Positions and distance', [
      'Node Position gives where a node stands, in tiles: a Position, and its Column and Row on their own pins. Position is also a variable type (Node and Map scope).',
      'Distance measures between two nodes (or two positions), in a line or in steps (up, down, left, right). Talk to the surveyor from different places.',
    ]),
  ]
}

function collector() {
  const bag = nodeVar('bag', 'list')
  const man = entity(
    'bag',
    'Collector',
    15,
    TOP,
    {
      Sprite: sprite('characters/npc-blue', { facing: 'down' }),
      Collider: SOLID_BOX,
      Area: padArea(),
      Event: {
        states: [
          graphState('bag', 'Collect', (pin) => ({
            when: ['onInteract', { face: true }, { next: 'ask' }, 0, 0],
            ask: [
              'showChoices',
              {
                options: [
                  { id: 'o0', label: 'Find something' },
                  { id: 'o1', label: 'Empty the bag' },
                  { id: 'none', label: 'Never mind' },
                ],
                cancel: 'last',
              },
              { o0: 'push', o1: 'clear' },
              260,
              0,
            ],
            pick: ['random', { mode: 'pick', list: ['an apple', 'a berry', 'a coin', 'a feather'] }, {}, 260, 260],
            push: ['setVar', { ref: bag, op: 'push', operand: 'const', value: pin('pick') }, { next: 'say' }, 560, -40],
            gv: ['getVar', { ref: bag }, {}, 560, 260],
            len: ['listLength', { list: pin('gv') }, {}, 780, 220],
            has: ['listContains', { list: pin('gv'), value: 'a coin' }, {}, 780, 330],
            fmt: ['formatText', { template: 'In the bag: {a}. That is {b} things; a coin among them: {c}.', a: pin('gv'), b: pin('len'), c: pin('has') }, {}, 1000, 240],
            say: [...text('Collector', pin('fmt')), {}, 1000, -40],
            clear: ['setVar', { ref: bag, op: 'clear', operand: 'const' }, { next: 'empty' }, 560, 120],
            empty: [...text('Collector', 'The bag is empty again.'), {}, 800, 120],
          })),
        ],
      },
    },
    { vars: [{ name: 'bag', type: 'list', initial: [] }] },
  )
  return [
    man,
    sign('bag', 15, TOP + 2, 'Lists', [
      'The collector has a List variable "bag" (Node scope). Set Variable "Add to the end" pushes what Random (pick one of a list) gives; "Clear" empties it.',
      'Get Variable reads the list; List Length counts it and List Contains looks for "a coin". Set Variable can also remove the item at an index or a value.',
    ]),
  ]
}

const LAMPS = [19, 21, 23]

function lampRow() {
  const lamps = LAMPS.map((col, i) => entity(`lamps/${i}`, `Lamp ${i + 1}`, col, 3, { Sprite: sprite('objects/item-ball'), Collider: SOLID_BOX }, { groups: ['lamps'] }))
  const lever = entity('lamps/lever', 'Lamp lever', 21, TOP, {
    Sprite: sprite('objects/lift'),
    Collider: SOLID_BOX,
    Area: padArea(),
    Event: {
      states: [
        graphState('lamps', 'Wake the lamps', (pin) => ({
          when: ['onInteract', talk, { next: 'each' }, 0, 0],
          each: ['forEach', { over: 'group', group: 'lamps' }, { body: 'em', done: 'say' }, 260, 0],
          em: ['emote', { target: pin('each', 'item'), emote: '♪', ms: 500, wait: true }, {}, 540, -40],
          cnt: ['groupNodes', { group: 'lamps' }, {}, 260, 220],
          fmt: ['formatText', { template: 'All {a} lamps answered, one after the other.', a: pin('cnt', 'count') }, {}, 540, 220],
          say: [...text('Lamp lever', pin('fmt')), {}, 780, 80],
        })),
      ],
    },
  })
  return [
    ...lamps,
    lever,
    sign('lamps', 22, TOP + 2, 'For Each over a group', [
      'The three lamps are in the group "lamps" (Properties › Groups). For Each runs its Body once per lamp, then Done.',
      'Its Item pin is the lamp it is at: it is wired into the Emote\'s target, so the bubble shows over each lamp in turn. Group Nodes gives the lamps and how many there are.',
    ]),
  ]
}

// ── stations, bottom row ────────────────────────────────────────────────────────────────────────

const SINGER_A = idOf('singers/a')
const SINGER_B = idOf('singers/b')

function drum() {
  const d = entity('drum', 'Drum', 4, BOTTOM, {
    Sprite: sprite('objects/plate'),
    Collider: SOLID_BOX,
    Area: padArea(),
    Event: {
      states: [
        graphState('drum', 'Beat', (pin) => ({
          when: ['onInteract', talk, { next: 'rep' }, 0, 0],
          rep: ['repeat', { count: 3 }, { body: 'say', done: 'end' }, 260, 0],
          plus: ['math', { op: 'add', a: pin('rep', 'index'), b: 1 }, {}, 260, 220],
          fmt: ['formatText', { template: 'Boom {a}!', a: pin('plus') }, {}, 480, 220],
          say: [...text('Drum', pin('fmt')), {}, 540, -40],
          end: [...text('Drum', 'The drum is quiet again.'), {}, 540, 100],
        })),
      ],
    },
  })
  return [d, sign('drum', 4, BOTTOM + 2, 'Repeat', ['Repeat runs its Body 3 times, then Done. Its Index pin counts from 0, so Math adds 1 before Format Text says "Boom 1!", "Boom 2!", "Boom 3!".'])]
}

function singers() {
  const a = entity('singers/a', 'Singer A', 10, BOTTOM, { Sprite: sprite('characters/npc-green', { facing: 'down' }), Collider: SOLID_BOX })
  const b = entity('singers/b', 'Singer B', 11, BOTTOM, { Sprite: sprite('characters/npc-red', { facing: 'down' }), Collider: SOLID_BOX })
  const at = (id) => ({ entity: id })
  const metronome = entity('seq', 'Metronome', 8, BOTTOM, {
    Sprite: sprite('objects/sign'),
    Collider: SOLID_BOX,
    Area: padArea(),
    Event: {
      states: [
        graphState('seq', 'Tick', () => ({
          when: ['onInteract', talk, { next: 'sq' }, 0, 0],
          sq: ['sequence', { count: 3 }, { then1: 'a1', then2: 'b1', then3: 't' }, 260, 0],
          a1: ['emote', { target: at(SINGER_A), emote: '♪', ms: 700, wait: true }, { next: 'a2' }, 540, -100],
          a2: ['emote', { target: at(SINGER_A), emote: '♥', ms: 500, wait: true }, {}, 800, -100],
          b1: ['emote', { target: at(SINGER_B), emote: '♪', ms: 700, wait: true }, {}, 540, 20],
          t: [...text('Metronome', 'Tick, tock: Singer A sang twice, then Singer B, then I spoke.'), {}, 540, 140],
        })),
      ],
    },
  })
  const gong = entity('par', 'Gong', 13, BOTTOM, {
    Sprite: sprite('objects/boulder'),
    Collider: SOLID_BOX,
    Area: padArea(),
    Event: {
      states: [
        graphState('par', 'Strike', () => ({
          when: ['onInteract', talk, { next: 'pa' }, 0, 0],
          pa: ['parallel', { count: 2 }, { branch1: 'a1', branch2: 'b1', done: 't' }, 260, 0],
          a1: ['emote', { target: at(SINGER_A), emote: '!', ms: 600, wait: true }, { next: 'a2' }, 540, -100],
          a2: ['emote', { target: at(SINGER_A), emote: '♪', ms: 600, wait: true }, {}, 800, -100],
          b1: ['emote', { target: at(SINGER_B), emote: '?', ms: 1200, wait: true }, {}, 540, 20],
          t: [...text('Gong', 'Both at once! Done waited until both branches had ended.'), {}, 540, 140],
        })),
      ],
    },
  })
  return [
    metronome,
    a,
    b,
    gong,
    sign('seq', 8, BOTTOM + 2, 'Sequence', ['Sequence runs Then 1 to where its wires end, then Then 2, then Then 3. Without it the same order needs one long chain; with it each step stays its own little chain.']),
    sign('par', 13, BOTTOM + 2, 'Parallel', ['Parallel starts Branch 1 and Branch 2 at the same time (each bubble waits for itself) and goes on with Done when both have ended.', 'Try it against the metronome: there the singers take turns.']),
  ]
}

function merchant() {
  const man = entity(
    'fn',
    'Merchant',
    18,
    BOTTOM,
    {
      Sprite: sprite('characters/npc-green', { facing: 'down' }),
      Collider: SOLID_BOX,
      Area: padArea(),
      Event: {
        states: [
          graphState('fn', 'Tip', (pin) => ({
            when: ['onInteract', { face: true }, { next: 'call' }, 0, 0],
            call: ['callCommonEvent', { id: TIP, args: { price: 80, percent: 15 }, result: nodeVar('tip') }, { next: 'say' }, 260, 0],
            fmt: ['formatText', { template: 'A 15% tip on 80 coins is {a} coins. My variable "tip" says {b}.', a: pin('call', 'result'), b: pin('gv') }, {}, 520, 200],
            gv: ['getVar', { ref: nodeVar('tip') }, {}, 260, 260],
            say: [...text('Merchant', pin('fmt')), {}, 560, 0],
          })),
        ],
      },
    },
    { vars: [{ name: 'tip', type: 'number', initial: 0 }] },
  )
  return [
    man,
    sign('fn', 18, BOTTOM + 2, 'Functions', [
      `The common event "${TIP}" (Database › Common events) has two parameters, price and percent, and returns a Number: it is a function.`,
      'Its On Called node has a pin per parameter (price is wired from there; percent comes from a Function Input node). Math works out price × percent / 100, and Return gives it back.',
      'Call Common Event gives a value per parameter, stores what Return gave in the Node variable "tip", and has it on its Result pin as well.',
    ]),
  ]
}

function debugPost() {
  const post = entity('dbg', 'Debug post', 23, BOTTOM, {
    Sprite: sprite('objects/lift'),
    Collider: SOLID_BOX,
    Area: padArea(),
    Event: {
      states: [
        state('dbg', 'Three steps', [
          [
            'onInteract',
            talk,
            ['showText', { speaker: 'Debug post', text: 'Step one. Now set a breakpoint on step two in the editor.' }],
            ['showText', { speaker: 'Debug post', text: 'Step two. With a breakpoint here, the run waited before this line until Continue or Step.' }],
            ['showText', { speaker: 'Debug post', text: 'Step three. The canvas lit every node as the run passed it.' }],
          ],
        ]),
      ],
    },
  })
  return [
    post,
    sign('dbg', 23, BOTTOM + 2, 'The graph debugger', [
      'Run the game from the dev server (npm run dev) and open this post\'s event in the editor: the node the game is on glows green, the ones it just passed stay lit a moment.',
      'Select "Step two" and press F9 (or right-click › Add breakpoint): talk to the post again and the game holds before it. Continue lets it go on, Step runs one node.',
      'In the game: ?debug=1 gives window.__game.debugger (breakpoints, continue(), step()).',
    ]),
  ]
}

function middle() {
  return [
    sign('welcome', 16, 9, 'Data Lab', [
      'Phase 5, visual scripting data: values travel along dashed wires between nodes. Each station shows one piece; its sign says how it is made.',
      'Open this map in the editor and edit a station\'s event to see its graph. The top row: values, random, positions, lists, For Each. The bottom row: Repeat, Sequence, Parallel, functions, the debugger.',
    ]),
    entity('way-out', 'Way out', 15, 18, { Area: padArea(), Event: { states: [state('way-out', 'Leave', [['onEnter', { who: 'player' }, ['warp', { map: 'pokecentre', x: PAD.x, y: PAD.y - 1, facing: 'down', fade: true }]]])] } }),
  ]
}

// ── the function (a common event with parameters) ───────────────────────────────────────────────

function tipFunction() {
  const nodes = graphOf('fn/common', (pin) => ({
    start: ['start', {}, { next: 'ret' }, 0, 0],
    pct: ['fnInput', { name: 'percent' }, {}, 0, 200],
    frac: ['math', { op: 'div', a: pin('pct'), b: 100 }, {}, 220, 200],
    mul: ['math', { op: 'mul', a: pin('start', 'price'), b: pin('frac') }, {}, 440, 160],
    ret: ['returnValue', { value: pin('mul') }, {}, 660, 0],
  }))
  return {
    version: 1,
    id: TIP,
    name: 'Tip (Data Lab)',
    folder: 'Data Lab',
    params: [
      { name: 'price', type: 'number' },
      { name: 'percent', type: 'number' },
    ],
    returns: 'number',
    graph: { nodes, frames: [] },
  }
}

// ── the map ─────────────────────────────────────────────────────────────────────────────────────

function labMap() {
  const border = outline(0, 0, W - 1, H - 1)
  const yard = rect(2, 2, 27, 15)
  const path = rect(15, 16, 15, 18)
  return {
    name: 'Data Lab',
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
          tileLayer('sand', 'sand', [...yard, ...path].map(([c, r]) => [c, r, T.sand]), W),
          tileLayer('mats', 'mats', [[15, 18, T.mat], [ARRIVAL.x, ARRIVAL.y, T.mat]], W),
          tileLayer('stones', 'stones', border.map(([c, r]) => [c, r, T.stone]), W),
        ],
      },
      {
        id: idOf('stations'),
        type: 'group',
        name: 'Stations',
        children: [...middle(), ...calculator(), ...dice(), ...surveyor(), ...collector(), ...lampRow(), ...drum(), ...singers(), ...merchant(), ...debugPost()],
      },
      collisionLayer('collision', border, W),
    ],
  }
}

// ── write ───────────────────────────────────────────────────────────────────────────────────────

const outputs = [
  [path.join(MAPS, `${MAP_ID}.json`), json(labMap())],
  [path.join(PROJECT, 'common', `${TIP}.json`), json(tipFunction())],
]
const pokecentreFile = path.join(MAPS, 'pokecentre.json')
outputs.push([pokecentreFile, json(withPokecentrePad(JSON.parse(fs.readFileSync(pokecentreFile, 'utf8')), kit, { name: 'To the Data Lab', col: PAD.x, row: PAD.y, warp: { map: MAP_ID, x: ARRIVAL.x, y: ARRIVAL.y } }))])
writeOutputs(outputs)
