#!/usr/bin/env node
// Builds the Behaviour Park (the level scene project/scenes/maps/demo-behaviours.json): how characters move and see, and the cameras
// that watch them, one station per piece, each with a sign:
//
//   * trainers with a Sight (line and cone) that spot the player, "!" and walk up; a guard who patrols a garden; a kid who follows a
//     teacher; an Area that touches another Area; a jogger who bumps into you; terrain kinds (tall grass, ice you slide on); a raft
//     that ferries you over a river; an elevator; a movement mode;
//   * cameras (docs/engine-design.md "Camera"): the guard carries one, shown by a monitor; a lookout with a Camera that is not current;
//     a patch that zooms; a director who pans and makes another Camera the current one.
//
//   node scripts/demos/behaviours.mjs          writes the map, the character with a movement mode and the Pokécentre's pads
//   node scripts/demos/behaviours.mjs --check  only says whether they are up to date
//
// Run it with no editor open on project/ (the editor autosaves the maps it has open). It rewrites the whole map (edits made to it in
// the editor are lost). Then `node scripts/export-maps.mjs --write --only demo-behaviours --force` and `npm run assets:sync` copy it
// to the game (`?map=demo-behaviours`).

import fs from 'node:fs'
import path from 'node:path'
import { PROJECT, SOLID_BOX, T as TILES, demoKit, emote, flagOn, hubOf, hubOutput, json, levelOutput, movement, outline, padArea, rect, say, setFlag, sprite, wait, writeOutputs } from './kit.mjs'
import { kindsOf, seeded, tallGrass } from './terrain.mjs'

const MAP_ID = 'demo-behaviours'
const W = 42
const H = 22
const { arrival: ARRIVAL } = hubOf(MAP_ID)
const RUNNER = 'characters/npc-runner'
const kit = demoKit('behaviour-park')
const { idOf, state, choiceState, entity, sign, wayOut, tileLayer, collisionLayer } = kit
const T = { ...TILES, ice: { tilesetId: 'outside.png', x: 7, y: 1 } }

const camera = (props) => ({ current: false, offsetX: 0, offsetY: -24, zoom: 1, ownLag: false, lag: 0.08, limit: 'map', limitX: 0, limitY: 0, limitW: 0, limitH: 0, ...props })
const quiet = { who: 'player', blocks: false }

// ── moving and seeing ───────────────────────────────────────────────────────────────────────────

/** A trainer: spots the player with its Sight, "!", walks up and talks; beaten (their variable A) they only talk. */
function trainer(seed, name, col, row, facing, sight, asset, lines) {
  const challenge = [emote('!'), ['approach', { target: 'self', other: 'other' }], say(lines.challenge, name), say(lines.beaten, name), setFlag('A', true)]
  return entity(seed, name, col, row, {
    Sprite: sprite(asset, { facing }),
    Collider: SOLID_BOX,
    Area: padArea(),
    Movement: movement({ controller: 'none', speed: 120 }),
    Sight: sight,
    Event: { states: [
      state(`${seed}/ready`, 'Ready', [['onSpotted', { when: 'spotted', blocks: true }, ...challenge], ['onInteract', { face: true }, ...challenge.slice(2)]]),
      state(`${seed}/beaten`, 'Beaten', [['onInteract', { face: true }, say(lines.after, name)]], { conditions: [flagOn('A')] }),
    ] },
  }, { groups: ['npc', 'trainers'] })
}

function stations() {
  const e = []

  // ── the welcome sign by the arrival tile ──
  e.push(sign('welcome', 16, 8, 'Behaviour Park', ['Welcome to the Behaviour Park! Each station shows one behaviour: Sight, Patrol, Follow, Platform, Area against Area, terrain kinds; and, on the right, cameras.', 'Read the sign beside a station to see what to try. The mat at the bottom of the park takes you back to the Pokécentre.']))

  // ── trainer alley (top left): Sight (line and cone), On Spotted, Emote, Approach ──
  e.push(sign('alley', 2, 8, 'Trainer alley', ['Two trainers wait up here. Each has a Sight node: the top one sees 4 tiles straight down (a line), the right one 3 tiles to its left in a cone.', 'Walk into their view: On Spotted fires, they show "!" (Emote), walk up to you (Approach) and talk. Beaten (their variable A) they only chat.']))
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
    Collider: SOLID_BOX,
    Area: padArea(),
    Movement: movement({ controller: 'patrol', speed: 80, path: [{ x: 5, y: 0 }, { x: 5, y: 5 }, { x: 0, y: 5 }], pathMode: 'loop', pathWait: 400, duringEvents: true }),
    Camera: camera({ zoom: 2.5, limit: 'box', limitX: 13, limitY: 1, limitW: 10, limitH: 8 }),
    Sight: { range: 2, shape: 'cone' },
    Event: { states: [state('garden/guard', 'Guard', [
      ['onSpotted', { when: 'spotted', blocks: true }, emote('!'), ['faceTowards', { target: 'self', other: 'player' }], say('Hey! Keep off the garden!', 'Garden guard'), ['warp', { map: MAP_ID, x: ARRIVAL.x, y: ARRIVAL.y, facing: 'down', fade: true }]],
      ['onInteract', { face: true }, say('I walk this loop all day. Do not let me see you in the garden.', 'Garden guard')],
    ])] },
  }, { groups: ['npc', 'guards'] }))
  e.push(entity('garden/chest', 'Garden chest', 18, 5, {
    Sprite: sprite('objects/chest'),
    Collider: SOLID_BOX,
    Area: padArea(),
    Event: { states: [state('garden/chest', 'Chest', [['onInteract', { face: false }, emote('♥', 'player', { wait: false }), say('You reached the chest without being seen!', 'Chest')]])] },
  }))

  // ── follow the leader (top right): Patrol + Follow ──
  e.push(sign('follow', 27, 8, 'Follow', ['The teacher walks a square (Patrol). The kid has a Follow node: it keeps 1 tile behind the node it follows, finding its way around what is in the way.', 'Follow with no node set follows the player.']))
  const teacherId = idOf('follow/teacher')
  e.push(entity('follow/teacher', 'Teacher', 28, 3, {
    Sprite: sprite('characters/npc-blue'),
    Collider: SOLID_BOX,
    Area: padArea(),
    Movement: movement({ controller: 'patrol', speed: 70, path: [{ x: 4, y: 0 }, { x: 4, y: 3 }, { x: 0, y: 3 }], pathMode: 'loop', pathWait: 600 }),
    Event: { states: [state('follow/teacher', 'Teach', [['onInteract', { face: true }, say('Stay close, little one!', 'Teacher')]])] },
  }, { groups: ['npc'] }))
  e.push(entity('follow/kid', 'Kid', 27, 3, {
    Sprite: sprite('characters/npc-red'),
    Collider: SOLID_BOX,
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
    Collider: SOLID_BOX,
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
    Collider: SOLID_BOX,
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
  e.push(sign('lift', 27, 19, 'Platform: elevator', ['The lift is a Platform with Moves by itself off: only a Move Route moves it.', 'Step on it from the bottom: its On Enter rides you up the shaft and turns its variable A on. Step on it at the top to ride down again.']))
  e.push(entity('lift', 'Lift', 29, 17, {
    Sprite: sprite('objects/lift'),
    Area: padArea(),
    Movement: movement({ controller: 'platform', speed: 70, path: [], platformAuto: false, opensTiles: true }),
    Event: { states: [
      state('lift/down', 'At the bottom', [['onEnter', { who: 'player', blocks: true }, ['wait', { ms: 300 }], ['moveRoute', { target: 'self', steps: Array.from({ length: 5 }, () => ({ type: 'up' })), wait: true }], setFlag('A', true)]]),
      state('lift/up', 'At the top', [['onEnter', { who: 'player', blocks: true }, ['wait', { ms: 300 }], ['moveRoute', { target: 'self', steps: Array.from({ length: 5 }, () => ({ type: 'down' })), wait: true }], setFlag('A', false)]], { conditions: [flagOn('A')] }),
    ] },
  }, {}, 5))

  return e
}

// ── cameras ─────────────────────────────────────────────────────────────────────────────────────

const LOOKOUT = idOf('lookout/rock')
const GUARD = idOf('garden/guard')

/** The garden guard carries a Camera (its limits are the garden); the monitor by the path follows it for a while. */
function monitor() {
  return [
    entity('monitor', 'Monitor', 23, 8, {
      Sprite: sprite('objects/item-ball'), Collider: SOLID_BOX, Area: padArea(),
      Event: { states: [state('monitor', 'Watch', [['onInteract', { face: false },
        say('The monitor shows what the garden guard\'s camera sees.', 'Monitor'),
        ['cameraFollow', { target: { entity: GUARD }, ms: 800, wait: true }], wait(3500), ['cameraReset', { ms: 800, wait: true }]]])] },
    }),
    sign('monitor', 24, 8, 'A Camera that travels', [
      'The garden guard has a Camera component of his own: zoom 2.5, Limits: a box of tiles (the garden). Followed, the view stays inside that box.',
      'NPCs stand still while an event locks the player; his Movement has "Moves during events" on, so he keeps walking while the monitor shows him.',
      'The monitor: Camera Follow (the guard), Wait 3.5 s, Camera Reset. A script does the same with this.game.camera.follow(node) and reset().',
    ]),
  ]
}

function lookout() {
  return [
    entity('lookout/rock', 'Lookout', 37, 3, { Sprite: sprite('objects/boulder'), Collider: SOLID_BOX, Camera: camera({ zoom: 0.5, offsetY: 160 }) }),
    entity('lookout/step', 'Lookout step', 37, 5, {
      Area: padArea(3, 1),
      Event: { states: [state('lookout/step', 'Look', [
        ['onEnter', quiet, ['cameraFollow', { target: { entity: LOOKOUT }, ms: 700, wait: false }]],
        ['onExit', quiet, ['cameraReset', { ms: 700, wait: false }]],
      ])] },
    }),
    sign('lookout', 35, 8, 'A Camera that is not current', [
      'The Lookout rock has a Camera component: zoom 0.5, offset 160 px down, Current off. Off, it waits: the game follows the player (or the first current Camera of the map).',
      'Stand on the step below it: its On Enter runs Camera Follow on the rock, which takes the rock\'s Camera with its zoom; On Exit runs Camera Reset.',
    ]),
  ]
}

function zoomPatch() {
  return [
    entity('zoom/patch', 'Zoom patch', 37, 13, {
      Area: padArea(5, 3),
      Event: { states: [state('zoom/patch', 'Zoom', [
        ['onEnter', quiet, ['cameraZoom', { zoom: 2, ms: 600, wait: false }]],
        ['onExit', quiet, ['cameraReset', { ms: 600, wait: false }]],
      ])] },
    }),
    sign('zoom', 34, 10, 'Camera Zoom', [
      'Walk onto the sand: the patch\'s On Enter runs Camera Zoom (2x, 0.6 s, without waiting, so you keep walking); On Exit runs Camera Reset.',
    ]),
  ]
}

function director() {
  return [
    entity('director', 'Director', 38, 17, {
      Sprite: sprite('characters/npc-blue', { facing: 'down' }), Collider: SOLID_BOX, Area: padArea(),
      Event: { states: [choiceState('director', 'Shots', [
        ['Show me the river', ['cameraPan', { x: 23, y: 15, free: false, ms: 1200, wait: true }], wait(1500), ['cameraReset', { ms: 900, wait: true }]],
        ['Use the lookout\'s camera', ['cameraMakeCurrent', { target: { entity: LOOKOUT }, ms: 900, wait: true }]],
        ['Back to me', ['cameraMakeCurrent', { target: 'player', ms: 900, wait: true }]],
      ])] },
    }),
    sign('director', 36, 17, 'Pan and Make Current', [
      'Camera Pan glides to a tile and stays there until Camera Reset (the river, in the director\'s first shot).',
      'Set Current Camera makes another Camera the one the game goes by, until you choose again: Camera Reset comes back to it. "Back to me" picks the player\'s own.',
    ]),
  ]
}

/** A character whose picture has a second way of moving: Set Movement Mode switches the clips it walks with. */
function runner() {
  const mode = (m) => ['setMovementMode', { target: 'self', mode: m }]
  return [
    entity('mode', 'Runner', 33, 20, {
      Sprite: sprite(RUNNER), Collider: SOLID_BOX, Area: padArea(),
      Movement: movement({ controller: 'patrol', speed: 70, path: [{ x: 6, y: 0 }], pathMode: 'pingpong', pathWait: 500 }),
      Event: { states: [
        state('mode/walk', 'Walking', [['onInteract', { face: true }, say('Time to hurry!', 'Runner'), mode('hurry'), ['setMoveSpeed', { target: 'self', speed: 150 }], setFlag('hurry', true)]]),
        state('mode/hurry', 'Hurrying', [['onInteract', { face: true }, say('Phew. Slowly now.', 'Runner'), mode('normal'), ['setMoveSpeed', { target: 'self', speed: 70 }], setFlag('hurry', false)]], { conditions: [flagOn('hurry')] }),
      ] },
    }),
    sign('mode', 32, 19, 'Movement mode', [
      'Talk to the runner: Set Movement Mode "hurry" makes him walk with other clips, and Set Move Speed makes him faster. Talk again to calm him down.',
      'The modes are bindings of the character (Database › Characters › npc-runner: "hurry.walk"). A "swim" mode for a surfing player works the same way.',
    ]),
  ]
}

/** The runner: the green character with one more movement mode. */
function runnerDef() {
  const file = path.join(PROJECT, 'database', 'characters', 'characters', 'npc-green.json')
  const def = JSON.parse(fs.readFileSync(file, 'utf8'))
  return { ...def, name: 'NPC Runner', bindings: { ...def.bindings, 'hurry.idle': 'idle', 'hurry.walk': 'run' } }
}

// ── the map ─────────────────────────────────────────────────────────────────────────────────────

const at = (cells, t) => cells.map(([c, r]) => [c, r, t])

function parkMap() {
  // the path across the park, the river banks, the landings of the lift, the zoom patch
  const sand = [...rect(1, 9, W - 2, 9), ...rect(21, 10, 21, 20), ...rect(26, 10, 26, 20), [29, 18], [29, 11], ...rect(35, 11, 39, 13)]
  const water = rect(22, 10, 25, 20)
  const shaft = rect(29, 12, 29, 17)
  const border = outline(0, 0, W - 1, H - 1)
  const shaftWalls = [...rect(28, 12, 28, 17), ...rect(30, 12, 30, 17)]
  // Terrain: tall grass and an ice rink, named on the node so On Terrain knows them.
  const tall = tallGrass(rect(2, 12, 6, 15), seeded(20261226))
  const terrain = tileLayer('terrain', 'Terrain', [...tall, ...at(rect(8, 12, 11, 16), T.ice)], W)
  return {
    name: 'Behaviour Park',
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
          tileLayer('sand', 'sand', at(sand, T.sand), W),
          tileLayer('water', 'water', at(water, T.water), W),
          tileLayer('shaft', 'shaft', at(shaft, T.void), W),
          tileLayer('mats', 'mats', at([[17, 20], ...rect(36, 5, 38, 5)], T.mat), W),
          tileLayer('stones', 'stones', at([...border, ...shaftWalls], T.stone), W),
        ],
      },
      { id: idOf('terrain'), type: 'terrain', name: 'Terrain', data: terrain.data, kinds: { ...kindsOf(tall, 'tall grass'), 'outside.png:7,1': 'ice' } },
      { id: idOf('stations'), type: 'group', name: 'Stations', children: [...stations(), ...runner(), wayOut(MAP_ID, 17, 20)] },
      { id: idOf('cameras'), type: 'group', name: 'Cameras', children: [...monitor(), ...lookout(), ...zoomPatch(), ...director()] },
      collisionLayer('collision', [...border, ...water, ...shaft, ...shaftWalls], W),
    ],
  }
}

writeOutputs([
  levelOutput(MAP_ID, parkMap()),
  [path.join(PROJECT, 'database', 'characters', `${RUNNER}.json`), json(runnerDef()), { once: true }],
  hubOutput(),
])
