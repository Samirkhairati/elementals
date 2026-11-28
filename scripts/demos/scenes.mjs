#!/usr/bin/env node
// Builds the Scene Workshop demo (project/maps/demo-scenes.json and the scenes it places, project/scenes/demo/*): phase 3 of the
// scenes plan (docs/scenes-and-scripting-plan.md, docs/maps.md "Scenes and instances"). One station per scene feature:
//   * many copies: instances of the scene demo/villager, one of them with overrides (its name, picture and line);
//   * an inherited scene: demo/guard, whose root is an Instance of demo/villager that changes its look, movement, Sight and event;
//   * a nested instance: demo/camp, a Node holding a chest and an Instance of demo/villager;
//   * editable children: a second camp whose chest and camper are changed on the map (overrides of the scene's inner nodes);
//   * a plugin component: a guard given the Creatures plugin's Trainer Team on the map (an override that adds a component).
//
//   node scripts/demos/scenes.mjs          writes the map, the three scenes and the Pokécentre's pad
//   node scripts/demos/scenes.mjs --check  only says whether they are up to date
//
// Run it with no editor open on project/ (the editor autosaves the maps it has open). Then
// `node scripts/export-maps.mjs --write --only demo-scenes --force` (and `--only pokecentre`) copies them to the game (the exporter
// flattens the instances). It rewrites the whole map and the three scene files (edits made to them in the editor are lost) and only
// adds or replaces the pad in the Pokécentre.
//
// `?map=demo-scenes` puts the player on the map's centre tile; the pad in the Pokécentre arrives at (13, 12), above the way out.

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { entityWithComponents } from '../../shared/sceneEntity.ts'
import { createGraphNode } from '../../shared/engine/graph.ts'
import { createDefaultComponent } from '../../shared/engine/components.ts'
import { deterministicId } from '../../shared/engine/ids.ts'
import { migrateMap } from '../../shared/engine/migrate.ts'
import { walk } from '../../shared/sceneTree.ts'
import { atomicWriteFile } from '../lib/atomicWrite.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const PROJECT = path.join(ROOT, 'project')
const MAPS = path.join(PROJECT, 'maps')
const SCENES = path.join(PROJECT, 'scenes')
const MAP_ID = 'demo-scenes'
const W = 26
const H = 16
const OUTSIDE = 'outside.png'
/** Where the Pokécentre's pad puts the player. */
const ARRIVAL = { x: 13, y: 12 }
/** The Pokécentre tile of the pad (the other demos' pads are at (6, 8), (8, 8) and (10, 8)). */
const PAD = { x: 3, y: 8 }

const anchor = (col, row) => ({ x: col * 32 + 16, y: (row + 1) * 32 })
const idOf = (seed) => deterministicId(`scene-workshop/${seed}`)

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
/** An Event that says `lines` when talked to. */
const talks = (seed, speaker, lines) => ({ states: [state(seed, 'Talk', [['onInteract', { face: true }, ...lines.map((l) => say(l, speaker))]])] })

// ── entities ────────────────────────────────────────────────────────────────────────────────────

const sprite = (asset, extra = {}) => createDefaultComponent('Sprite', { asset, ...extra })
const movement = (props) => createDefaultComponent('Movement', props)
const solidBox = { width: 32, height: 32, offsetX: 0, offsetY: 0, isSolid: true }
const padArea = () => ({ width: 32, height: 32, offsetX: 0, offsetY: 0 })

/** An entity node from a component bag, like the editor builds it, its anchor at (x, y). */
function entityAt(seed, name, x, y, bag, extra = {}, depth = 20) {
  const base = { id: idOf(seed), type: 'entity', name, x, y, components: {}, children: [], ...extra }
  return entityWithComponents(base, { Transform: { x, y, depth }, ...bag })
}
const entity = (seed, name, col, row, bag, extra, depth) => {
  const { x, y } = anchor(col, row)
  return entityAt(seed, name, x, y, bag, extra, depth)
}

/** The id of an entity's AnimatedSprite node (what a picture override patches). */
const spriteNodeOf = (node) => walk([node]).find((e) => e.node.type === 'animatedSprite')?.node.id

/** A readable sign: talk to it to learn what the station next to it shows. */
const sign = (seed, col, row, title, lines) =>
  entity(`${seed}/sign`, `Sign: ${title}`, col, row, {
    Sprite: sprite('objects/sign'),
    Collider: solidBox,
    Area: padArea(),
    Event: { states: [state(`${seed}/sign`, 'Read', [['onInteract', { face: false }, ...lines.map((l) => say(l, title))]])] },
  })

/** An Instance of a scene on the map (`overrides`: scene node id -> patch). */
const instance = (seed, name, scene, col, row, extra = {}) => ({ id: idOf(seed), type: 'instance', name, scene, ...anchor(col, row), ...extra })

// ── the scenes ──────────────────────────────────────────────────────────────────────────────────

const VILLAGER = 'demo/villager'
const GUARD = 'demo/guard'
const CAMP = 'demo/camp'

/** demo/villager: a wandering NPC that talks. Its root is the entity, anchor (0, 0). */
const villager = entityAt('scene/villager', 'Villager', 0, 0, {
  Sprite: sprite('characters/npc-blue'),
  Collider: solidBox,
  Area: padArea(),
  Movement: movement({ controller: 'wander', speed: 80, wanderRadius: 2 }),
  Event: talks('scene/villager', 'Villager', ['Hello! I am an instance of the scene demo/villager. Open it from the Scenes list (Maps panel) and change me: every villager here changes with me.']),
}, { groups: ['npc', 'villagers'] })
const VILLAGER_ID = villager.id
const VILLAGER_SPRITE = spriteNodeOf(villager)

/** demo/guard: inherits demo/villager (its root is an Instance of it): red, standing still, with Sight and its own event. */
const GUARD_ID = idOf('scene/guard')
const guardEvent = {
  states: [
    state('scene/guard', 'Watch', [
      ['onSpotted', { when: 'spotted', blocks: true }, emote('!'), say('Halt! I am demo/guard, an inherited scene: an Instance of demo/villager that only stores what it changes (red, standing still, Sight, this event).', 'Guard')],
      ['onInteract', { face: true }, say('Everything else comes from demo/villager: change the villager scene and I change too.', 'Guard')],
    ]),
  ],
}
const guard = {
  id: GUARD_ID,
  type: 'instance',
  name: 'Guard',
  scene: VILLAGER,
  x: 0,
  y: 0,
  overrides: {
    [VILLAGER_ID]: { components: { Movement: { controller: 'none' }, Sight: createDefaultComponent('Sight', { range: 3 }), Event: guardEvent } },
    [VILLAGER_SPRITE]: { props: { asset: 'characters/npc-red', facing: 'down' } },
  },
}

/** demo/camp: a Node with a chest and a camper (a nested Instance of demo/villager). */
const CAMPER_ID = idOf('scene/camp/camper')
const chest = entityAt('scene/camp/chest', 'Camp chest', 32, 0, {
  Sprite: sprite('objects/chest'),
  Collider: solidBox,
  Area: padArea(),
  Event: talks('scene/camp/chest', 'Camp chest', ['The camp is the scene demo/camp: a Node holding this chest and a camper, who is an Instance of demo/villager (a nested instance).']),
})
const camp = {
  id: idOf('scene/camp'),
  type: 'group',
  name: 'Camp',
  x: 0,
  y: 0,
  children: [{ id: CAMPER_ID, type: 'instance', name: 'Camper', scene: VILLAGER, x: -32, y: 0 }, chest],
}

const sceneFile = (root, description, icon) => ({ schemaVersion: 12, kind: 'node', root, description, icon })
const SCENE_FILES = {
  [VILLAGER]: sceneFile(villager, 'A wandering villager who talks (Scene Workshop demo)', 'user'),
  [GUARD]: sceneFile(guard, 'A guard: inherits demo/villager (Scene Workshop demo)', 'shield'),
  [CAMP]: sceneFile(camp, 'A chest and a camper (an Instance of demo/villager inside) (Scene Workshop demo)', 'tent'),
}

// ── stations ────────────────────────────────────────────────────────────────────────────────────

function copies() {
  return [
    sign('copies', 2, 3, 'Many copies', [
      'Each villager here is an Instance node of the scene demo/villager: it stores only where it stands and what it changes.',
      'Mira (the green one) has overrides: her name, picture and line. Select her: the changed fields have a revert arrow, and the Scene panel marks her "changed".',
    ]),
    instance('copies/1', 'Villager', VILLAGER, 4, 4),
    instance('copies/2', 'Villager', VILLAGER, 6, 6),
    instance('copies/mira', 'Mira', VILLAGER, 3, 7, {
      overrides: {
        [VILLAGER_ID]: { components: { Event: talks('copies/mira', 'Mira', ["I am Mira: the same scene as the others, but my name, picture and this line are overrides kept on the map. Revert them and I'm a plain villager again."]) } },
        [VILLAGER_SPRITE]: { props: { asset: 'characters/npc-green' } },
      },
    }),
  ]
}

function inherited() {
  return [
    sign('inherited', 9, 3, 'Inherited scene', [
      'The guards are instances of demo/guard, a scene made with New Inherited Scene… on demo/villager (right-click a scene in the Scenes list).',
      'Its root is an Instance of demo/villager with overrides: red, standing still, a Sight and its own event. Walk into their view.',
    ]),
    instance('inherited/1', 'Guard', GUARD, 11, 3),
    instance('inherited/2', 'Guard', GUARD, 14, 3),
  ]
}

function nested() {
  return [
    sign('nested', 18, 3, 'Nested instance', [
      'The camp is an Instance of demo/camp, a scene that itself holds an Instance of demo/villager (the camper). Scenes can be placed inside scenes.',
    ]),
    instance('nested/camp', 'Camp', CAMP, 21, 4),
  ]
}

function editable() {
  return [
    sign('editable', 18, 9, 'Editable children', [
      'This camp has Editable Children on (right-click it in the Scene panel): its chest and camper show in the Scene panel and can be changed here. Each change is an override of that inner node.',
      'Its camper is green and its chest says something else; the camp above is untouched.',
    ]),
    instance('editable/camp', 'Camp (edited)', CAMP, 21, 10, {
      editable: true,
      overrides: {
        [chest.id]: { components: { Event: talks('editable/chest', 'Camp chest', ['This chest belongs to the camp with Editable Children: its line is an override stored on the map, the scene demo/camp is unchanged.']) } },
        [`${CAMPER_ID}/${VILLAGER_SPRITE}`]: { props: { asset: 'characters/npc-green' } },
      },
    }),
  ]
}

function pluginComponent() {
  return [
    sign('plugin', 2, 10, 'Plugin component', [
      'This guard has the Creatures plugin\'s Trainer Team component, added on the map as an override (Properties > Add component > Trainer Team).',
      'Plugin components sit among the entity\'s components like Sight or Event, not as nodes. Start Battle (planned) battles the team listed there.',
    ]),
    instance('plugin/trainer', 'Guard trainer', GUARD, 5, 11, {
      overrides: { [GUARD_ID]: { components: { 'creatures.trainerTeam': { trainer: '', team: [] } } } },
    }),
  ]
}

function middle() {
  return [
    sign('welcome', 12, 11, 'Scene Workshop', [
      'Welcome to the Scene Workshop! Every character here is placed from a scene (project/scenes/demo): copies with overrides, an inherited scene, a nested instance, editable children and a plugin component.',
      'Read the sign by each station. The scenes open in their own tab from the Scenes list in the Maps panel. The mat at the bottom takes you back to the Pokécentre.',
    ]),
    entity('way-out', 'Way out', 13, 14, { Area: padArea(), Event: { states: [state('way-out', 'Leave', [['onEnter', { who: 'player' }, ['warp', { map: 'pokecentre', x: PAD.x, y: PAD.y - 1, facing: 'down', fade: true }]]])] } }),
  ]
}

// ── tiles ───────────────────────────────────────────────────────────────────────────────────────

const outside = (x, y) => ({ tilesetId: OUTSIDE, x, y })
const T = { grass: outside(6, 1), sand: outside(6, 0), mat: outside(7, 0), stone: outside(0, 1) }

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

function workshopMap() {
  const border = rect(0, 0, W - 1, H - 1).filter(([c, r]) => c === 0 || r === 0 || c === W - 1 || r === H - 1)
  const path = [...rect(1, 9, W - 2, 9), ...rect(13, 10, 13, 14)]
  const collisionData = {}
  for (const [c, r] of border) collisionData[String(r * W + c)] = { tilesetId: '__collision__', x: 0, y: 0, group: idOf('collision/tiles') }
  return {
    name: 'Scene Workshop',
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
          tileLayer('sand', 'sand', path.map(([c, r]) => [c, r, T.sand])),
          tileLayer('mats', 'mats', [[13, 14, T.mat]]),
          tileLayer('stones', 'stones', border.map(([c, r]) => [c, r, T.stone])),
        ],
      },
      { id: idOf('stations'), type: 'group', name: 'Stations', ySort: true, children: [...middle(), ...copies(), ...inherited(), ...nested(), ...editable(), ...pluginComponent()] },
      { id: idOf('collision'), type: 'collision', name: 'collision', data: collisionData, children: [{ id: idOf('collision/tiles'), type: 'collisionTiles', name: 'Tiles' }] },
    ],
  }
}

// ── the Pokécentre's pad ────────────────────────────────────────────────────────────────────────

/** The pad replaced where it is, or added last: running the other demo scripts then leaves this pad's place alone. */
const withPad = (children, padId, pad) => (children.some((c) => c.id === padId) ? children.map((c) => (c.id === padId ? pad : c)) : [...children, pad])

function withWorkshopPad(pokecentre) {
  const map = migrateMap(pokecentre).value
  const padId = idOf('pokecentre/pad')
  const pad = entity('pokecentre/pad', 'To the Scene Workshop', PAD.x, PAD.y, {
    Area: padArea(),
    Event: { states: [state('pokecentre/pad', 'Teleport', [['onEnter', { who: 'player' }, ['warp', { map: MAP_ID, x: ARRIVAL.x, y: ARRIVAL.y, facing: 'up', fade: true }]]])] },
  })
  const nodes = map.nodes.map((n) => {
    if (n.type === 'group' && n.name === 'Entities') return { ...n, children: withPad(n.children ?? [], padId, pad) }
    if (n.type === 'group' && n.name === 'room') {
      return { ...n, children: (n.children ?? []).map((c) => (c.type === 'tile' && c.name === 'furniture' ? { ...c, data: { ...c.data, [String(PAD.y * map.width + PAD.x)]: { tilesetId: 'interior.png', x: 3, y: 9 } } } : c)) }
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
outputs.push([path.join(MAPS, `${MAP_ID}.json`), json(workshopMap())])
for (const [id, file] of Object.entries(SCENE_FILES)) outputs.push([path.join(SCENES, `${id}.json`), json(file)])
const pokecentreFile = path.join(MAPS, 'pokecentre.json')
outputs.push([pokecentreFile, json(withWorkshopPad(JSON.parse(fs.readFileSync(pokecentreFile, 'utf8'))))])

let stale = 0
for (const [file, content] of outputs) {
  if (fs.existsSync(file) && fs.readFileSync(file, 'utf8') === content) continue
  stale++
  if (check) console.log(`out of date: ${path.relative(ROOT, file)}`)
  else {
    fs.mkdirSync(path.dirname(file), { recursive: true })
    atomicWriteFile(file, content)
    console.log(`wrote ${path.relative(ROOT, file)}`)
  }
}
if (stale === 0) console.log('up to date')
process.exitCode = check && stale > 0 ? 1 : 0
