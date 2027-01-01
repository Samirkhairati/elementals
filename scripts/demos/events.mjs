#!/usr/bin/env node
// Builds the Event Lab (the level scene project/scenes/maps/demo-events.json): everything an event graph can do, one station per
// piece, each with a sign that says what to try and how it is made. Open the map in the editor to see the graphs.
//
//   Rows A to C, event nodes ("When"): On Interact, On Near, On Bump, On Timer, On Animation, On Enter, On Exit, While Inside,
//     On Signal, On Game State, On Activated, On Input, groups and Other, On Map Enter / Leave (the Host).
//   Rows D and E, data (docs/phase5-plan.md): values and math, random and compare, positions and distance, lists, For Each,
//     Repeat, Sequence, Parallel, functions (the common event datalab-tip), the graph debugger.
//   Row F: items, a loop made with a wire back and an End, enum variables and stages, changing how a character looks, animations,
//     position variables, logic.
//   The hall: dialogues of the database (Show Dialogue with choices, one line each time), a speaker with a portrait, text codes.
//
//   node scripts/demos/events.mjs          writes the map, the common event, the dialogues, the switch, the variable and the stage it uses, the Pokécentre's pads
//   node scripts/demos/events.mjs --check  only says whether they are up to date
//
// Run it with no editor open on project/ (the editor autosaves the maps it has open). It rewrites the whole map (edits made to it in
// the editor are lost). Then `node scripts/export-maps.mjs --write --only demo-events --force` and `npm run assets:sync` copy it to
// the game (`?map=demo-events`).

import fs from 'node:fs'
import path from 'node:path'
import { normalizeDialogue } from '../../shared/text/dialogues.ts'
import { decodePng, encodePng } from '../tools/split-sprites.mjs'
import { PROJECT, SOLID_BOX, demoKit, emote, flagOn, gameVar, hubOutput, json, levelOutput, nodeVar, padArea, rect, say, setFlag, setVar, sprite, varIs, wait, writeOutputs } from './kit.mjs'

const MAP_ID = 'demo-events'
const W = 30
const H = 31
const TIP = 'datalab-tip'
const SWITCH = { id: 'gallery_light', name: 'Gallery: light switch' }
const STAGE = {
  id: 'lab_door',
  name: 'Event Lab: the door',
  values: [
    { id: 'locked', name: 'Locked' },
    { id: 'unlocked', name: 'Unlocked' },
    { id: 'open', name: 'Open' },
  ],
  initial: 'locked',
}
const STORIES = { id: 'lab_stories', name: 'Event Lab: stories told', initial: 0 }
const kit = demoKit('event-lab')
const { idOf, state, choiceState, graphState, graphOf, placed, entity, sign, wayOut, tileLayer, collisionLayer } = kit

const talk = { face: false }
const text = (speaker, value) => ['showText', { speaker, text: value }]

// ── rows A to C: event nodes ────────────────────────────────────────────────────────────────────

function eventNodes() {
  const e = []
  const walkerGroup = 'walker'

  // ── row A: talking, sight, bumping, a timer, an animation ──
  e.push(sign('interact', 2, 4, 'On Interact', ['Talk to the man on the right: stand next to him, face him and press Action (Space, E or Z).', 'His Area is his tile. Reach, From sides and Turn to the player are settings of the On Interact node.']))
  e.push(entity('interact', 'Talker', 4, 4, {
    Sprite: sprite('characters/npc-blue'), Collider: SOLID_BOX, Area: padArea(),
    Event: { states: [state('interact', 'Talk', [['onInteract', { face: true }, say('On Interact: you pressed Action while facing me, so I turned to you first.', 'Talker')]])] },
  }, { groups: ['npc'] }))

  e.push(sign('near', 8, 4, 'On Near', ['Walk towards the guard on the right. Within 3 tiles he spots you, but only if nothing solid is in between (line of sight).', 'Like a trainer who sees you: the On Near node fires once each time you come near.']))
  e.push(entity('near', 'Guard', 12, 3, {
    Sprite: sprite('characters/npc-red'), Collider: SOLID_BOX, Area: padArea(),
    Event: { states: [state('near', 'Watch', [['onNear', { range: 3, lineOfSight: true, blocks: true }, ['faceTowards', { target: 'self', other: 'player' }], say('On Near: halt! I spotted you from up to 3 tiles away.', 'Guard')]])] },
  }, { groups: ['npc', 'guards'] }))

  e.push(sign('bump', 16, 4, 'On Bump', ['Walk into the chest on the right and keep pushing.', 'On Bump is physical collision: it comes from the StaticBody, not from an Area. It fires once per push.']))
  e.push(entity('bump', 'Heavy chest', 18, 4, {
    Sprite: sprite('objects/chest'), Collider: SOLID_BOX,
    Event: { states: [state('bump', 'Bumped', [['onBump', { who: 'player' }, say('On Bump: you walked into the chest. It does not move.', 'Chest')]])] },
  }))

  e.push(sign('timer', 22, 4, 'On Timer', ['The lookout on the right turns around every 3 seconds, on his own.', 'On Timer with Repeat on, running in the background (Lock the player off), so you can keep walking.']))
  e.push(entity('timer', 'Lookout', 24, 4, {
    Sprite: sprite('characters/npc-green'), Collider: SOLID_BOX,
    Event: { states: [state('timer', 'Look around', [['onTimer', { interval: 3, repeat: true, blocks: false },
      ['setFacing', { target: 'self', facing: 'left' }], ['wait', { ms: 600 }], ['setFacing', { target: 'self', facing: 'up' }], ['wait', { ms: 600 }],
      ['setFacing', { target: 'self', facing: 'right' }], ['wait', { ms: 600 }], ['setFacing', { target: 'self', facing: 'down' }]]])] },
  }))

  e.push(sign('anim', 26, 4, 'On Animation', ['Talk to the door on the right: it plays its "open" animation.', 'On Animation (clip open, when it finishes) then speaks and closes it again.']))
  e.push(entity('anim', 'Animated door', 28, 4, {
    Sprite: sprite('objects/centre-door', { offsetX: -2, offsetY: -8 }), Collider: SOLID_BOX, Area: padArea(),
    Event: { states: [state('anim', 'Door', [
      ['onInteract', { face: false, blocks: false }, ['playAnimation', { target: 'self', animation: 'open', speed: 1, wait: false, then: 'hold' }]],
      ['onAnimation', { clip: 'open', when: 'finished', blocks: true }, say('On Animation: the "open" animation just finished.', 'Door'), ['playAnimation', { target: 'self', animation: 'close', speed: 1, wait: true, then: 'hold' }]],
    ])] },
  }))

  placed(0, -1, () => {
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
    e.push(entity('inside/watcher', 'Watcher', 18, 7, { Sprite: sprite('characters/npc-blue'), Collider: SOLID_BOX }, { groups: ['npc'] }))

    e.push(sign('signal', 21, 8, 'On Signal', ['Talk to the ball on the right: it sends the signal gallery_bell, and the bell keeper hears it.', 'The mat further right sends body_entered from its Area when you step on it: he hears that too.']))
    const leverId = idOf('signal/lever')
    const signalMatId = idOf('signal/mat')
    e.push(entity('signal/lever', 'Signal ball', 23, 8, {
      Sprite: sprite('objects/pokeball'), Collider: SOLID_BOX, Area: padArea(),
      Event: { states: [state('signal/lever', 'Ring', [['onInteract', { face: false }, ['emitSignal', { name: 'gallery_bell' }]]])] },
    }))
    e.push(entity('signal/keeper', 'Bell keeper', 25, 7, {
      Sprite: sprite('characters/npc-red'), Collider: SOLID_BOX,
      Event: { states: [state('signal/keeper', 'Listen', [
        ['onSignal', { signal: 'gallery_bell', from: leverId }, ['faceTowards', { target: 'self', other: 'player' }], say('On Signal: I heard gallery_bell, sent by the ball.', 'Bell keeper')],
        ['onSignal', { signal: 'body_entered', from: signalMatId }, ['faceTowards', { target: 'self', other: 'player' }], say('On Signal: the mat sent body_entered, its Area\'s built-in signal.', 'Bell keeper')],
      ])] },
    }))
    e.push(entity('signal/mat', 'Signal mat', 27, 8, { Area: padArea() }))
  })

  placed(0, -2, () => {
    // ── row C: game state, activation, input, groups ──
    e.push(sign('state', 2, 13, 'On Game State', ['Talk to the ball on the right to turn the switch "Gallery: light switch" on or off.', 'The man beside it has On Game State nodes: one fires when the switch turns ON, one when it turns OFF.']))
    e.push(entity('state/lever', 'Light switch', 4, 13, {
      Sprite: sprite('objects/pokeball'), Collider: SOLID_BOX, Area: padArea(),
      Event: { states: [
        state('state/lever/off', 'Off', [['onInteract', { face: false }, setVar(gameVar(SWITCH.id), true)]]),
        state('state/lever/on', 'On', [['onInteract', { face: false }, setVar(gameVar(SWITCH.id), false)]], { conditions: [varIs(gameVar(SWITCH.id), true)] }),
      ] },
    }))
    e.push(entity('state/lamp', 'Lamp keeper', 6, 12, {
      Sprite: sprite('characters/npc-green'), Collider: SOLID_BOX,
      Event: { states: [state('state/lamp', 'Watch the switch', [
        ['onGameState', { conditions: [varIs(gameVar(SWITCH.id), true)] }, say('On Game State: the light switch just turned ON.', 'Lamp keeper')],
        ['onGameState', { conditions: [varIs(gameVar(SWITCH.id), false)] }, say('On Game State: and now it turned OFF again.', 'Lamp keeper')],
      ])] },
    }))

    e.push(sign('activated', 9, 13, 'On Activated', ['Talk to the chest on the right: it turns its variable A on, so its second state becomes the active one.', 'That state\'s On Activated node runs once as it becomes active, then turns A off again.']))
    e.push(entity('activated', 'Two-state chest', 11, 13, {
      Sprite: sprite('objects/chest'), Collider: SOLID_BOX, Area: padArea(),
      Event: { states: [
        state('activated/1', 'Closed', [['onInteract', { face: false }, setFlag('A', true)]]),
        state('activated/2', 'Just opened', [['onActivated', {}, say('On Activated: my second state just became active (its variable A is on).', 'Chest'), setFlag('A', false)]],
          { conditions: [flagOn('A')], appearance: { frame: 1 } }),
      ] },
    }))

    e.push(sign('input', 14, 13, 'On Input', ['Talk to the radio man on the right to make him listen, then press Cancel (Escape or Backspace) anywhere.', 'On Input reacts to the game\'s keys while the player can move. Talk to him again to stop.']))
    e.push(entity('input', 'Radio man', 16, 13, {
      Sprite: sprite('characters/npc-blue'), Collider: SOLID_BOX, Area: padArea(),
      Event: { states: [
        state('input/1', 'Idle', [['onInteract', { face: true }, say('Listening now: press Cancel (Escape) anywhere on the map.', 'Radio man'), setFlag('B', true)]]),
        state('input/2', 'Listening', [
          ['onInput', { input: 'cancel' }, say('On Input: you pressed Cancel.', 'Radio man')],
          ['onInteract', { face: true }, say('I stopped listening.', 'Radio man'), setFlag('B', false)],
        ], { conditions: [flagOn('B')] }),
      ] },
    }, { groups: ['npc'] }))

    e.push(sign('groups', 20, 13, 'Groups and Other', ['Every few seconds the walker steps onto the rug below him (On Timer + Move Route). He is in the group "walker" (Properties › Groups).', 'The rug\'s On Enter only counts someone in that group: it turns whoever stepped on it (the target Other) to the left and shakes the screen. You are not in the group.']))
    e.push(entity('groups/walker', 'Walker', 24, 13, {
      Sprite: sprite('characters/npc-red'), Collider: SOLID_BOX,
      Event: { states: [state('groups/walker', 'Pace', [['onTimer', { interval: 3, repeat: true, blocks: false },
        ['moveRoute', { target: 'self', steps: [{ type: 'down' }, { type: 'wait', value: 900 }, { type: 'up' }, { type: 'turn', value: 'down' }], wait: true }]]])] },
    }, { groups: [walkerGroup, 'npc'] }))
    e.push(entity('groups/rug', 'Walker rug', 24, 14, { Area: padArea(3, 1), Event: { states: [state('groups/rug', 'Rug', [
      ['onEnter', { who: 'group', group: walkerGroup, blocks: false }, ['setFacing', { target: 'other', facing: 'left' }], ['shakeScreen', { power: 1, ms: 200 }]],
      ['onEnter', { who: 'player', blocks: true }, say('Nothing happens for you: this rug only reacts to the group "walker".', 'Rug')],
    ])] } }))
  })
  return e
}

// ── row D: data ──────────────────────────────────────────────────────────────────────────────

const TOP = 15
const BOTTOM = 20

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
  const lamps = LAMPS.map((col, i) => entity(`lamps/${i}`, `Lamp ${i + 1}`, col, TOP - 2, { Sprite: sprite('objects/item-ball'), Collider: SOLID_BOX }, { groups: ['lamps'] }))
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

// ── row E: data, order and functions ────────────────────────────────────────────────────────────────────────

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

// ── row F: what else a graph can do ─────────────────────────────────────────────────────────────

const LAST = 25
const SIGNS = LAST + 2
const talker = (asset) => ({ Sprite: sprite(asset, { facing: 'down' }), Collider: SOLID_BOX, Area: padArea() })
const thing = (asset) => ({ Sprite: sprite(asset), Collider: SOLID_BOX, Area: padArea() })

function berryBasket() {
  return [
    entity('items', 'Berry keeper', 2, LAST, {
      ...talker('characters/npc-green'),
      Event: { states: [graphState('items', 'Trade', () => ({
        when: ['onInteract', { face: true }, { next: 'has' }, 0, 0],
        has: ['conditional', { conditions: [{ kind: 'hasItem', item: 'berry', qty: 1 }] }, { then: 'yes', else: 'no' }, 260, 0],
        yes: [...text('Berry keeper', 'You have a berry in your bag. I will take that one!'), { next: 'take' }, 540, -80],
        take: ['removeItem', { item: 'berry', qty: 1 }, {}, 800, -80],
        no: [...text('Berry keeper', 'Your bag is empty. Here, three berries. Talk to me again.'), { next: 'give' }, 540, 100],
        give: ['giveItem', { item: 'berry', qty: 3 }, {}, 800, 100],
      }))] },
    }),
    sign('items', 2, SIGNS, 'Items', ['Give Item and Remove Item change the bag; the condition Has item asks what is in it.', 'The keeper gives three berries, then takes one each time you talk to him, until you have none left.']),
  ]
}

function diceTower() {
  const tries = nodeVar('tries')
  const roll = nodeVar('roll')
  return [
    entity('loop', 'Dice tower', 6, LAST, {
      ...thing('objects/pokeball'),
      Event: { states: [graphState('loop', 'Roll until six', (pin) => ({
        when: ['onInteract', talk, { next: 'zero' }, 0, 0],
        zero: [...setVar(tries, 0), { next: 'note' }, 240, 0],
        note: ['comment', { text: 'The loop starts here: the wire from the quiet bubble comes back to this node.' }, { next: 'count' }, 480, 0],
        count: [...setVar(tries, 1, 'add'), { next: 'cast' }, 720, 0],
        rnd: ['random', { mode: 'int', min: 1, max: 6 }, {}, 720, 220],
        cast: [...setVar(roll, pin('rnd')), { next: 'six' }, 960, 0],
        six: ['conditional', { conditions: [varIs(roll, 6)] }, { then: 'won', else: 'tired' }, 1200, 0],
        got: ['getVar', { ref: tries }, {}, 1200, 260],
        fmt: ['formatText', { template: 'A six! It took {a} throws.', a: pin('got') }, {}, 1420, 260],
        won: [...text('Dice tower', pin('fmt')), {}, 1460, -80],
        tired: ['conditional', { conditions: [varIs(tries, 8, '>=')] }, { then: 'stop', else: 'again' }, 1460, 100],
        stop: [...text('Dice tower', 'Eight throws and no six. Enough!'), { next: 'end' }, 1720, 40],
        end: ['end', {}, {}, 1960, 40],
        again: ['emote', { target: 'self', emote: '…', ms: 250, wait: true }, { next: 'note' }, 1720, 200],
      }))] },
    }, { vars: [{ name: 'tries', type: 'number', initial: 0 }, { name: 'roll', type: 'number', initial: 0 }] }),
    sign('loop', 6, SIGNS, 'Loops, notes and End', ['A loop is a wire back to an earlier node. The tower throws until it gets a six, or gives up after eight throws.', 'Its graph also has a Comment (a note for yourself, the game skips it) and an End node, which stops the event right there.']),
  ]
}

function trafficLight() {
  const light = nodeVar('light', 'enum')
  const stage = gameVar(STAGE.id, 'stage')
  return [
    entity('enum', 'Traffic light', 10, LAST, {
      ...thing('objects/item-ball'),
      Event: { states: [graphState('enum', 'Next light', (pin) => ({
        when: ['onInteract', talk, { next: 'next' }, 0, 0],
        next: ['setVar', { ref: light, op: 'advance', operand: 'const', value: '' }, { next: 'say' }, 260, 0],
        gv: ['getVar', { ref: light }, {}, 260, 200],
        fmt: ['formatText', { template: 'The light is {a} now.', a: pin('gv') }, {}, 480, 200],
        say: [...text('Traffic light', pin('fmt')), {}, 540, 0],
      }))] },
    }, { vars: [{ name: 'light', type: 'enum', initial: 'red', options: ['red', 'green', 'amber'] }] }),
    entity('stage', 'Story door', 12, LAST, {
      ...thing('objects/door'),
      Event: { states: [graphState('stage', 'Story', () => ({
        when: ['onInteract', talk, { next: 'at' }, 0, 0],
        at: ['branchStage', { id: STAGE.id, cases: ['locked', 'unlocked'] }, { locked: 'l', unlocked: 'u', default: 'o' }, 260, 0],
        l: [...text('Story door', 'The stage is Locked. You turn the key...'), { next: 'on' }, 540, -140],
        u: [...text('Story door', 'The stage is Unlocked. You give it a push...'), { next: 'on' }, 540, 0],
        on: ['setVar', { ref: stage, op: 'advance', operand: 'const', value: '' }, {}, 840, -70],
        o: [...text('Story door', 'The stage is Open: the story is over. Back to the start.'), { next: 'reset' }, 540, 160],
        reset: [...setVar(stage, 'locked'), {}, 840, 160],
      }))] },
    }),
    sign('stage', 11, SIGNS, 'Enums and stages', ['The light has an Enum variable: red, green, amber. Set Variable › Advance walks through its values.', 'The door reads a Stage, an enum of the whole game (Database › Stages): Branch on Stage takes one path per value. Talk to it three times.']),
  ]
}

function actor() {
  return [
    entity('actor', 'Actor', 15, LAST, {
      ...talker('characters/npc-blue'),
      Event: { states: [state('actor', 'Perform', [[
        'onInteract', { face: true },
        say('Now you see me...', 'Actor'), ['setVisible', { target: 'self', visible: false }], wait(700),
        ['changeSprite', { target: 'self', asset: 'characters/npc-red', animation: '', persist: 'state' }], ['setVisible', { target: 'self', visible: true }], say('...and now I am red!', 'Actor'),
        ['fadeScreen', { mode: 'out', ms: 400 }], ['changeSprite', { target: 'self', asset: 'characters/npc-blue', animation: '', persist: 'state' }], ['fadeScreen', { mode: 'in', ms: 400 }],
        say('A quick change behind the curtain.', 'Actor'),
      ]])] },
    }),
    sign('actor', 15, SIGNS, 'Hide, swap and fade', ['Set Visible hides the actor and shows him again, Change Sprite gives him another character, Fade Screen draws the curtain while he changes back.']),
  ]
}

function dancer() {
  const speed = (value) => ['setAnimationSpeed', { target: 'self', value, mode: 'scale', clip: '' }]
  return [
    entity('dancer', 'Dancer', 19, LAST, {
      ...talker('characters/npc-red'),
      Event: { states: [choiceState('dancer', 'Dance', [
        ['Dance!', speed(1), ['playAnimation', { target: 'self', animation: 'walk', speed: 1, wait: false, then: 'loop' }]],
        ['Faster', speed(2.5)],
        ['Slower', speed(0.4)],
        ['Stop', speed(1), ['stopAnimation', { target: 'self' }]],
      ])] },
    }),
    sign('dancer', 19, SIGNS, 'Animations', ['Play Animation loops the dancer\'s "walk" clip, Set Animation Speed makes it faster or slower, Stop Animation gives her back to the automatic animation.']),
  ]
}

function pathfinder() {
  const last = nodeVar('last', 'position')
  return [
    entity('position', 'Pathfinder', 23, LAST, {
      ...talker('characters/npc-blue'),
      Event: { states: [graphState('position', 'Remember', (pin) => ({
        when: ['onInteract', { face: true }, { next: 'say' }, 0, 0],
        here: ['nodePosition', { target: 'player' }, {}, 0, 200],
        old: ['getVar', { ref: last }, {}, 0, 340],
        split: ['splitPosition', { position: pin('here') }, {}, 240, 200],
        plus: ['math', { op: 'add', a: pin('split', 'x'), b: 2 }, {}, 460, 200],
        make: ['makePosition', { x: pin('plus'), y: pin('split', 'y') }, {}, 680, 200],
        door: ['positionValue', { x: 15, y: H - 1 }, {}, 680, 340],
        fmt: ['formatText', { template: 'You stand at {a}; last time it was {b}. Two tiles to the right is {c}, and the way out is at {d}.', a: pin('here'), b: pin('old'), c: pin('make'), d: pin('door') }, {}, 900, 220],
        say: [...text('Pathfinder', pin('fmt')), { next: 'keep' }, 900, 0],
        keep: [...setVar(last, pin('here')), {}, 1160, 0],
      }))] },
    }, { vars: [{ name: 'last', type: 'position', initial: { x: 0, y: 0 } }] }),
    sign('position', 23, SIGNS, 'Position variables', ['The pathfinder keeps where you stood in a Position variable. Talk to him from two places.', 'Split Position takes a place apart into column and row, Make Position puts one together, Position Value is a fixed one.']),
  ]
}

function gatekeeper() {
  return [
    entity('logic', 'Weather man', 27, LAST, {
      ...talker('characters/npc-green'),
      Event: { states: [graphState('logic', 'Forecast', (pin) => ({
        when: ['onInteract', { face: true }, { next: 'say' }, 0, 0],
        coin: ['random', { mode: 'int', min: 0, max: 1 }, {}, 0, 180],
        rain: [...setVar(nodeVar('rain', 'bool'), pin('isRain')), { next: 'tell' }, 260, 0],
        isRain: ['compare', { op: '==', a: pin('coin'), b: 1 }, {}, 200, 180],
        wet: ['getVar', { ref: nodeVar('rain', 'bool') }, {}, 200, 320],
        roof: ['boolValue', { value: true }, {}, 200, 440],
        dry: ['logic', { op: 'not', a: pin('wet'), b: false }, {}, 420, 320],
        ok: ['logic', { op: 'or', a: pin('dry'), b: pin('roof') }, {}, 640, 380],
        who: ['textValue', { value: 'traveller' }, {}, 420, 520],
        hi: ['listItem', { list: ['Hello', 'Good day', 'Well met'], index: -1 }, {}, 420, 640],
        greet: ['formatText', { template: '{a}, {b}!', a: pin('hi'), b: pin('who') }, {}, 640, 560],
        fmt: ['formatText', { template: 'Rain: {a}. Dry: {b}. Dry, or under a roof as we are: {c}.', a: pin('wet'), b: pin('dry'), c: pin('ok') }, {}, 860, 340],
        say: [...text('Weather man', pin('greet')), { next: 'rain' }, 520, -120],
        tell: [...text('Weather man', pin('fmt')), {}, 860, 0],
      }))] },
    }, { vars: [{ name: 'rain', type: 'bool', initial: false }] }),
    sign('logic', 27, SIGNS, 'Logic and fixed values', ['Logic combines on / off values: not (is it dry?), or (dry, or under a roof?), and, exactly one.', 'Bool Value and Text Value are fixed values to wire in; List Item takes one item of a list (index -1 = the last).']),
  ]
}

// ── the hall: dialogues of the database ─────────────────────────────────────────────────────────

const STORYTELLER = { id: 'storyteller', name: 'Storyteller', folder: 'Event Lab', color: '#2f7d4f', portrait: 'portraits/storyteller.png' }
const dialogue = (id, name, play, lines, extra = {}) =>
  normalizeDialogue({ id, name, folder: 'Event Lab', play, lines: lines.map(([speaker, text], i) => ({ id: `l${i + 1}`, speaker, text })), choices: [], ...extra })
const DIALOGUES = [
  dialogue('lab-story-offer', 'Story: the offer', 'all', [
    ['storyteller', 'Ah, {player}! Sit down for a moment.'],
    ['storyteller', 'Shall I tell you about the {color:red}red gate{/color}?'],
  ], { choices: [{ id: 'yes', label: 'Yes, please' }, { id: 'no', label: 'Not now' }], cancel: true }),
  dialogue('lab-story', 'Story: the red gate', 'all', [
    ['storyteller', 'Long ago a gate stood here,{pause:400} and nobody knew who had built it.'],
    ['', 'He looks at the wall behind you.'],
    ['storyteller', 'They painted it red so that it would be found again.{pause:400} It never was.'],
    ['storyteller', 'Stories told so far: {var:lab_stories}.'],
  ]),
  dialogue('lab-gossip', 'Gossip', 'next', [
    ['Gossip', 'I say something else each time you talk to me.'],
    ['Gossip', 'My lines are one dialogue that plays “The next one each time”.'],
    ['Gossip', 'That was all I know. I start over now!'],
  ]),
]

function talkers() {
  return [
    entity('story', STORYTELLER.name, 24, H - 2, {
      ...talker('characters/npc-green'),
      Event: { states: [graphState('story', 'Tell', () => ({
        when: ['onInteract', { face: true }, { next: 'offer' }, 0, 0],
        offer: ['showDialogue', { dialogue: 'lab-story-offer' }, { yes: 'count', no: 'later', cancel: 'later' }, 280, 0],
        count: [...setVar(gameVar(STORIES.id, 'number'), 1, 'add'), { next: 'story' }, 600, -80],
        story: ['showDialogue', { dialogue: 'lab-story' }, {}, 880, -80],
        later: [...text(STORYTELLER.id, 'Another time, then.'), {}, 600, 140],
      }))] },
    }, { groups: ['npc'] }),
    sign('story', 22, H - 2, 'Show Dialogue', [
      'The storyteller plays dialogues of the database (Database › Dialogues): their lines, then the choices, each an output of the Show Dialogue node.',
      'The name, its colour and the portrait are his speaker\'s (Database › Speakers). {player} and the counted stories are text codes.',
    ]),
    entity('gossip', 'Gossip', 6, H - 2, {
      ...talker('characters/npc-red'),
      Event: { states: [state('gossip', 'Chat', [['onInteract', { face: true }, ['showDialogue', { dialogue: 'lab-gossip' }]]])] },
    }, { groups: ['npc'] }),
    sign('gossip', 4, H - 2, 'One line each time', [
      'One dialogue, one Show Dialogue node: the dialogue\'s “Plays” setting makes it say the next line each time.',
      'Add a language in Game Settings › Languages, then translate every text of the game in Database › Translations.',
    ]),
  ]
}

/** The storyteller's face, cut out of his walk sheet (the standing frame, looking at you). */
function portrait() {
  const sheet = decodePng(fs.readFileSync(path.join(PROJECT, 'graphics/sprites/characters/npc-green/walk.png')))
  const [size, x0, y0] = [28, 2, 7]
  const data = Buffer.alloc(size * size * 4)
  for (let y = 0; y < size; y++) data.set(sheet.rgba.subarray(((y0 + y) * sheet.width + x0) * 4, ((y0 + y) * sheet.width + x0 + size) * 4), y * size * 4)
  return encodePng({ width: size, height: size, rgba: data })
}

// ── the way in and out ──────────────────────────────────────────────────────────────────────────

function hall() {
  return [
    entity('host', 'Host', 11, H - 2, {
      ...talker('characters/npc-green'),
      Event: { states: [state('host', 'Welcome', [
        ['onMapEnter', {}, say('Welcome to the Event Lab! (On Map Enter: this runs each time you arrive.)', 'Host'), say('Each station shows one piece of an event graph. Read its sign to see what to try.', 'Host')],
        ['onInteract', { face: true }, say('The first rows from here are items, loops, stages and data. The event nodes are at the top of the hall.', 'Host')],
        ['onMapLeave', {}, say('Goodbye! (On Map Leave: this runs just before the warp, and the warp waits for it.)', 'Host')],
      ])] },
    }, { groups: ['npc'] }),
    sign('welcome', 18, H - 2, 'Event Lab', [
      'From the top: three rows of event nodes (what starts an event), two rows of data (values travel along dashed wires), and a row with items, loops, stages, looks, positions and logic.',
      'Open this map in the editor and edit a station\'s event to see its graph.',
    ]),
    wayOut(MAP_ID, 15, H - 1),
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
    name: 'Tip (Event Lab)',
    folder: 'Event Lab',
    params: [
      { name: 'price', type: 'number' },
      { name: 'percent', type: 'number' },
    ],
    returns: 'number',
    graph: { nodes, frames: [] },
  }
}

// ── the map ─────────────────────────────────────────────────────────────────────────────────────

const tile = (x, y) => ({ tilesetId: 'interior.png', x, y })
const at = (cells, t) => cells.map(([c, r]) => [c, r, t])

function labMap() {
  // mats where the Areas are (the rug tile of the Pokécentre's exit)
  const mats = [[4, 7], [9, 7], [27, 7], ...rect(14, 6, 16, 7), ...rect(23, 12, 25, 12), [15, H - 1]]
  const walls = rect(0, 0, W - 1, 1)
  return {
    name: 'Event Lab',
    width: W,
    height: H,
    schemaVersion: 12,
    nodes: [
      {
        id: idOf('room'),
        type: 'group',
        name: 'Room',
        children: [
          tileLayer('floor', 'floor', at(rect(0, 2, W - 1, H - 1), tile(0, 9)), W),
          tileLayer('mats', 'mats', at(mats, tile(3, 9)), W),
          tileLayer('walls', 'walls', walls.map(([c, r]) => [c, r, r === 0 ? tile(7, 7) : tile(0, 8)]), W),
        ],
      },
      { id: idOf('events'), type: 'group', name: 'Event nodes', children: eventNodes() },
      { id: idOf('data'), type: 'group', name: 'Data', children: [...calculator(), ...dice(), ...surveyor(), ...collector(), ...lampRow(), ...drum(), ...singers(), ...merchant(), ...debugPost()] },
      { id: idOf('more'), type: 'group', name: 'More', children: [...berryBasket(), ...diceTower(), ...trafficLight(), ...actor(), ...dancer(), ...pathfinder(), ...gatekeeper()] },
      { id: idOf('hall'), type: 'group', name: 'Hall', children: [...hall(), ...talkers()] },
      collisionLayer('collision', walls, W),
    ],
  }
}

// ── write ───────────────────────────────────────────────────────────────────────────────────────

const DATABASE = path.join(PROJECT, 'database.json')
const db = JSON.parse(fs.readFileSync(DATABASE, 'utf8'))
const SPEAKERS = path.join(PROJECT, 'speakers.json')
const speakers = fs.existsSync(SPEAKERS) ? JSON.parse(fs.readFileSync(SPEAKERS, 'utf8')).speakers : []
const withRecord = (list, record) => (list.some((r) => r.id === record.id) ? list : [...list, record])
writeOutputs([
  levelOutput(MAP_ID, labMap()),
  [path.join(PROJECT, 'common', `${TIP}.json`), json(tipFunction())],
  [DATABASE, json({ ...db, switches: withRecord(db.switches, SWITCH), variables: withRecord(db.variables, STORIES), stages: withRecord(db.stages ?? [], STAGE) })],
  ...DIALOGUES.map((d) => [path.join(PROJECT, 'dialogues', `${d.id}.json`), json(d)]),
  [SPEAKERS, json({ version: 1, speakers: withRecord(speakers, STORYTELLER) })],
  [path.join(PROJECT, 'graphics', STORYTELLER.portrait), portrait()],
  hubOutput(),
])
