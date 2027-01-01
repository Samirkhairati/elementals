#!/usr/bin/env node
// Builds the Scene Village (the level scene project/scenes/maps/demo-scenes.json) and the scenes it places (project/scenes/demo/*):
// what scenes can do (docs/maps.md "Scenes and instances", "Map groups and connections"), one station per piece, each with a sign:
//
//   * many copies: instances of the scene demo/villager, one of them with overrides (its name, picture and line);
//   * an inherited scene: demo/guard, whose root is an Instance of demo/villager that changes its look, movement, Sight and event;
//   * a nested instance: demo/camp, a Node holding a chest and an Instance of demo/villager;
//   * editable children: a second camp whose chest and camper are changed on the map (overrides of the scene's inner nodes);
//   * a plugin component: a guard given the Creatures plugin's Trainer Team on the map (an override that adds a component);
//   * huts: a scene with a TileMap and a StaticBody (demo/hut), whose cells are offsets from its origin;
//   * a map scene: demo/flower-garden, placed as a room, and played as its own map (`flower-garden`) through a pad;
//   * the player scene: an Instance of it that wanders; and a sign about Play (`?scene=<id>`).
//
// The left edge is connected to Tile Valley (scripts/demos/tiles.mjs, the map group in kit.mjs `NEIGHBOURS`): part of it, because two
// rows of the opening are closed by this map's own hedge.
//
//   node scripts/demos/scenes.mjs          writes the map, its scenes, the map group and the Pokécentre's pads
//   node scripts/demos/scenes.mjs --check  only says whether they are up to date
//
// Run it with no editor open on project/ (the editor autosaves the maps it has open). It rewrites the whole map and the scene files
// (edits made to them in the editor are lost). Then `node scripts/export-maps.mjs --write --only demo-scenes --force` (and
// `--only flower-garden --force`) and `npm run assets:sync` copy them to the game (`?map=demo-scenes`).

import fs from 'node:fs'
import path from 'node:path'
import { CLOCK_PROFILE } from '../../shared/timeProfiles.ts'
import { createDefaultComponent } from '../../shared/engine/components.ts'
import { sceneOfMap } from '../../shared/mapScene.ts'
import { walk } from '../../shared/sceneTree.ts'
import { NEIGHBOURS, PROJECT, SOLID_BOX, T, anchor, demoKit, emote, VALLEY_AUDIO, groupOf, groupsOutput, hubOutput, json, levelOutput, minus, movement, outline, padArea, rect, say, sprite, writeOutputs } from './kit.mjs'
import { paintTerrain, seeded } from './terrain.mjs'

const MAP_ID = 'demo-scenes'
const { w: W, h: H } = NEIGHBOURS[MAP_ID]
const SCENES = path.join(PROJECT, 'scenes')
const HUT = 'demo/hut'
const GARDEN = 'demo/flower-garden'
/** The game map the garden scene exports as (`mapSceneMapId`). */
const GARDEN_MAP = 'flower-garden'
const PLAYER_SCENE = 'player'
const kit = demoKit('scene-workshop')
const { idOf, state, entity, sign, instance, wayOut, tileLayer, collisionLayer } = kit

/** An Event that says `lines` when talked to. */
const talks = (seed, speaker, lines) => ({ states: [state(seed, 'Talk', [['onInteract', { face: true }, ...lines.map((l) => say(l, speaker))]])] })

/** An entity of a scene, its anchor at (x, y) from the scene's origin. */
function entityAt(seed, name, x, y, bag, extra = {}) {
  const node = entity(seed, name, 0, 0, bag, extra)
  return { ...node, x, y, components: { ...node.components, Transform: { ...node.components.Transform, x, y } } }
}

/** The id of an entity's AnimatedSprite node (what a picture override patches). */
const spriteNodeOf = (node) => walk([node]).find((e) => e.node.type === 'animatedSprite')?.node.id

// ── the scenes ──────────────────────────────────────────────────────────────────────────────────

const VILLAGER = 'demo/villager'
const GUARD = 'demo/guard'
const CAMP = 'demo/camp'

/** demo/villager: a wandering NPC that talks. Its root is the entity, anchor (0, 0). */
const villager = entityAt('scene/villager', 'Villager', 0, 0, {
  Sprite: sprite('characters/npc-blue'),
  Collider: SOLID_BOX,
  Area: padArea(),
  Movement: movement({ controller: 'wander', speed: 80, wanderRadius: 2 }),
  Event: talks('scene/villager', 'Villager', ['Hello! I am an instance of the scene demo/villager. Open it from the Scenes list (the SCENES panel) and change me: every villager here changes with me.']),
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
  Collider: SOLID_BOX,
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
  [VILLAGER]: sceneFile(villager, 'A wandering villager who talks (Scene Village)', 'user'),
  [GUARD]: sceneFile(guard, 'A guard: inherits demo/villager (Scene Village)', 'shield'),
  [CAMP]: sceneFile(camp, 'A chest and a camper (an Instance of demo/villager inside) (Scene Village)', 'tent'),
}

// ── stations ────────────────────────────────────────────────────────────────────────────────────

function copies() {
  return [
    sign('copies', 2, 2, 'Many copies', [
      'Each villager here is an Instance node of the scene demo/villager: it stores only where it stands and what it changes.',
      'Mira (the green one) has overrides: her name, picture and line. Select her: the changed fields have a revert arrow, and the Scene panel marks her "changed".',
    ]),
    instance('copies/1', 'Villager', VILLAGER, 4, 3),
    instance('copies/2', 'Villager', VILLAGER, 6, 5),
    instance('copies/mira', 'Mira', VILLAGER, 3, 6, {
      overrides: {
        [VILLAGER_ID]: { components: { Event: talks('copies/mira', 'Mira', ["I am Mira: the same scene as the others, but my name, picture and this line are overrides kept on the map. Revert them and I'm a plain villager again."]) } },
        [VILLAGER_SPRITE]: { props: { asset: 'characters/npc-green' } },
      },
    }),
  ]
}

function inherited() {
  return [
    sign('inherited', 9, 2, 'Inherited scene', [
      'The guards are instances of demo/guard, a scene made with New Inherited Scene… on demo/villager (right-click a scene in the Scenes list).',
      'Its root is an Instance of demo/villager with overrides: red, standing still, a Sight and its own event. Walk into their view.',
    ]),
    instance('inherited/1', 'Guard', GUARD, 11, 2),
    instance('inherited/2', 'Guard', GUARD, 14, 2),
  ]
}

function nested() {
  return [
    sign('nested', 17, 2, 'Nested instance', [
      'The camp is an Instance of demo/camp, a scene that itself holds an Instance of demo/villager (the camper). Scenes can be placed inside scenes.',
    ]),
    instance('nested/camp', 'Camp', CAMP, 20, 3),
  ]
}

function editable() {
  return [
    sign('editable', 17, 6, 'Editable children', [
      'This camp has Editable Children on (right-click it in the Scene panel): its chest and camper show in the Scene panel and can be changed here. Each change is an override of that inner node.',
      'Its camper is green and its chest says something else; the camp above is untouched.',
    ]),
    instance('editable/camp', 'Camp (edited)', CAMP, 20, 8, {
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
    sign('plugin', 9, 6, 'Plugin component', [
      'This guard has the Creatures plugin\'s Trainer Team component, added on the map as an override (Properties > Add component > Trainer Team).',
      'Plugin components sit among the entity\'s components like Sight or Event, not as nodes. Start Battle battles the team listed there: the ranger of the Plugin Grove does it.',
    ]),
    instance('plugin/trainer', 'Guard trainer', GUARD, 12, 6, {
      overrides: { [GUARD_ID]: { components: { 'creatures.trainerTeam': { trainer: '', team: [] } } } },
    }),
  ]
}

// ── huts: tiles in a scene ───────────────────────────────────────────────────────────────────

const house = (x, y) => ({ tilesetId: 'house.png', x, y })
const HUT_TILES = rect(0, 0, 3, 2)
/** A house tile (tx, ty) of the 4 x 3 picture as an offset from the hut's origin: the tile left of the door, bottom row. */
const hutOffset = (tx, ty) => `${tx - 1},${ty - 2}`

function hutScene() {
  const id = (seed) => idOf(`hut/${seed}`)
  const tiles = {}
  const walls = {}
  for (const [tx, ty] of HUT_TILES) {
    tiles[hutOffset(tx, ty)] = house(tx, ty)
    walls[hutOffset(tx, ty)] = { tilesetId: '__collision__', x: 0, y: 0, group: id('walls/tiles') }
  }
  // the door stands on the tile right of the origin (the door of the picture)
  const door = entityAt('hut/door', 'Door', 32, 0, {
    Area: padArea(),
    Event: {
      states: [
        state('hut/door', 'Knock', [
          [
            'onInteract',
            { face: false },
            say('Knock knock... nobody is home.', 'Door'),
            say('This hut is the scene demo/hut: a TileMap and a StaticBody whose cells are offsets from the scene\'s origin, and this door. Each Instance paints them where it stands.', 'Door'),
          ],
        ]),
      ],
    },
  })
  const root = {
    id: id('root'),
    type: 'group',
    name: 'Hut',
    x: 0,
    y: 0,
    children: [
      { id: id('tiles'), type: 'tile', name: 'Hut', data: tiles, cellAnchor: { x: 0, y: 0 }, children: [] },
      { id: id('walls'), type: 'collision', name: 'StaticBody', data: walls, cellAnchor: { x: 0, y: 0 }, children: [{ id: id('walls/tiles'), type: 'collisionTiles', name: 'Walls' }] },
      door,
    ],
  }
  return { schemaVersion: 12, kind: 'node', root, description: 'A hut: tiles, walls and a door that travel together (Scene Village)', icon: 'house' }
}

function hutStation() {
  return [
    instance('hut/a', 'Hut', HUT, 26, 5),
    instance('hut/b', 'Hut 2', HUT, 31, 5),
    sign('huts', 29, 7, 'Tiles in scenes', [
      'Both huts are Instances of the scene demo/hut. A scene has no map, so its TileMap and StaticBody keep their cells as offsets from its origin ("col,row").',
      'Placed, an Instance paints them where it stands: move one in the editor and its tiles and walls go with it. Save Branch as Scene turns a map\'s tiles into offsets.',
    ]),
  ]
}

// ── the flower garden: a map scene ───────────────────────────────────────────────────────────

const GW = 9
const GH = 6
const GATE = { x: 4, y: GH - 1 }
const GARDEN_AT = { x: 2, y: 14 }
const GARDEN_PAD = { x: 12, y: 16 }
const g = demoKit('camera-demo/garden')
const GARDEN_GATE = g.idOf('gate')

function gardenScene() {
  const fence = outline(0, 0, GW - 1, GH - 1).filter(([c, r]) => !(c === GATE.x && r === GATE.y))
  const flowers = [[2, 2], [6, 2], [2, 3], [6, 3], [3, 4], [5, 4]].map(([c, r], i) => g.entity(`flower/${i}`, 'Flower', c, r, { Sprite: sprite('objects/flower') }))
  const gardener = g.entity('gardener', 'Gardener', 4, 2, {
    Sprite: sprite('characters/npc-green', { facing: 'down' }),
    Collider: SOLID_BOX,
    Area: padArea(),
    Event: {
      states: [
        g.state('gardener', 'Talk', [
          [
            'onInteract',
            { face: true },
            emote('!'),
            say('Welcome to my garden! It is a map scene: project/scenes/demo/flower-garden.json, a scene file with "map" (its size and settings).', 'Gardener'),
            say('Opened in the editor it is a map; the export makes it the game map "flower-garden"; and placed into another map it is a room, without its terrain.', 'Gardener'),
          ],
        ]),
      ],
    },
  })
  const gate = g.entity('gate', 'Gate', GATE.x, GATE.y, {
    Area: padArea(),
    Event: { states: [g.state('gate', 'Leave', [['onEnter', { who: 'player' }, ['warp', { map: MAP_ID, x: GARDEN_PAD.x, y: GARDEN_PAD.y + 1, facing: 'down', fade: true }]]])] },
  })
  const map = {
    name: 'Flower Garden',
    width: GW,
    height: GH,
    schemaVersion: 12,
    nodes: [
      {
        id: g.idOf('ground'),
        type: 'group',
        name: 'Ground',
        children: [
          g.tileLayer('lawn', 'lawn', rect(0, 0, GW - 1, GH - 1).map(([c, r]) => [c, r, T.grass]), GW),
          g.tileLayer('fence', 'fence', fence.map(([c, r]) => [c, r, T.stone]), GW),
          g.tileLayer('gate', 'gate', [[GATE.x, GATE.y, T.mat]], GW),
        ],
      },
      { id: g.idOf('entities'), type: 'group', name: 'Entities', children: [...flowers, gardener, gate] },
      g.collisionLayer('fence', fence, GW),
    ],
  }
  return sceneOfMap(map, { description: 'A small garden: a map scene (Scene Village)', icon: 'map' }, g.idOf('root'))
}

/** The garden placed as a room: outside the y-sorted Node, so its lawn stays under what stands on it. */
function gardenRoom() {
  // The room copy keeps the gardener and the flowers; its gate would warp, so an override takes the gate's Event away.
  return {
    id: idOf('garden/room'),
    type: 'instance',
    name: 'Flower garden (room)',
    scene: GARDEN,
    ...anchor(GARDEN_AT.x, GARDEN_AT.y),
    overrides: { [GARDEN_GATE]: { name: 'Gate (off in this copy)', components: { Event: null } } },
  }
}

function gardenStation() {
  const pad = entity('garden/pad', 'To the Flower Garden', GARDEN_PAD.x, GARDEN_PAD.y, {
    Area: padArea(),
    Event: { states: [state('garden/pad', 'Teleport', [['onEnter', { who: 'player' }, ['warp', { map: GARDEN_MAP, x: GATE.x, y: GATE.y - 1, facing: 'up', fade: true }]]])] },
  })
  return [
    pad,
    sign('garden', 13, 17, 'Map scenes', [
      'The garden on the left is the map scene demo/flower-garden placed here as a room: its lawn, fence, flowers and gardener come along, its terrain would not.',
      'The pad beside this sign goes to the same scene played as its own map ("flower-garden"). In the editor: right-click a map > Save as Map Scene.',
      'In this copy the gate is switched off by an override (its Event removed), so walking through it does nothing here.',
    ]),
  ]
}

// ── the reflection: an Instance of the player scene ──────────────────────────────────────────

function reflectionStation(playerScene) {
  const rootId = playerScene?.root?.id
  const reflection = {
    id: idOf('reflection'),
    type: 'instance',
    name: 'Your reflection',
    scene: PLAYER_SCENE,
    ...anchor(26, 17),
  }
  if (rootId) {
    reflection.overrides = {
      [rootId]: {
        components: {
          Movement: movement({ controller: 'wander', speed: 60, wanderRadius: 2 }),
          Event: {
            states: [
              state('reflection', 'Talk', [
                ['onInteract', { face: true }, emote('?'), say('I am an Instance of the player scene (project/scenes/player.json), like you. Overrides made me wander; an added Area lets you talk to me.', 'Your reflection')],
              ]),
            ],
          },
        },
      },
    }
    const area = kit.entity('reflection/area-host', 'x', 0, 0, { Area: padArea() }).children.find((c) => c.type === 'area')
    reflection.added = { [rootId]: [{ ...area, id: idOf('reflection/area'), children: area.children.map((c) => ({ ...c, id: idOf('reflection/area-shape') })) }] }
  }
  return [
    reflection,
    sign('reflection', 23, 18, 'The player is a scene', [
      'Game Settings > Player scene picks the scene the player is made from (default: player, project/scenes/player.json). Edit that scene to change the player for every map.',
      'The node with the player controller (else the root) becomes the player; what it holds travels with it. A Camera there would be the player\'s own.',
    ]),
  ]
}

// ── play ─────────────────────────────────────────────────────────────────────────────────────

function playStation() {
  return [
    sign('play', 30, 16, 'Play a scene', [
      'The editor\'s top toolbar has Play: on a map it exports the map and opens the game on it; on a scene it opens the game with ?scene=<id>.',
      'A scene plays in the middle of a blank 20 x 15 stage with you below it; a map scene plays on itself. The asset sync writes those play maps (data/scene-maps).',
    ]),
  ]
}

// ── the edge to Tile Valley ─────────────────────────────────────────────────────────────────────

function edge() {
  return [
    entity('edge/arrive', 'Arrival', 0, 0, {
      Event: { states: [state('edge/arrive', 'Hello', [['onMapEnter', { blocks: false }, emote('!', 'player', { wait: false })]])] },
    }),
    sign('edge', 3, 9, 'Connected maps', [
      'Tile Valley, on the left, is another map. Both lie in one map group (the Map Groups view lays them out), and where their edges touch you walk across: no warp, no fade.',
      'The "!" over you was this map\'s On Map Enter: it runs on a crossing too. The people of a map stand there only while you are on it.',
    ]),
    sign('edge/closed', 2, 8, 'A closed stretch', [
      'The valley is open on this row and the one above, but this map\'s hedge stops you: a crossing asks the collision of the map you walk into.',
    ]),
  ]
}

function middle() {
  return [
    sign('welcome', 15, 18, 'Scene Village', [
      'Everyone and much of everything here is placed from a scene (project/scenes/demo): a saved branch of nodes. Change the scene and every copy changes.',
      'North: copies, an inherited scene, camps inside scenes, huts made of tiles. South: a garden that is a whole map, your reflection, and Play. The road leads west into Tile Valley.',
    ]),
    wayOut(MAP_ID, 17, 20, [['stopMusic', { fadeMs: 500 }], ['setLookProfile', { profile: CLOCK_PROFILE, ms: 0, wait: false }]]),
  ]
}

// ── the map ─────────────────────────────────────────────────────────────────────────────────────

function villageMap(playerScene) {
  const random = seeded(20261224)
  const inside = (cells) => cells.filter(([c, r]) => c >= 0 && r >= 0 && c < W && r < H)
  const terrain = (tileset, cells) => inside(paintTerrain(tileset, cells, random))
  // Tile Valley's opening is rows 7 to 14 of this edge: the first two stay closed by this hedge
  const border = minus(outline(0, 0, W - 1, H - 1), rect(0, 9, 0, 14))
  const road = [...rect(-2, 10, W - 2, 11), ...rect(17, 12, 18, 20), ...rect(26, 6, 27, 9), ...rect(31, 6, 32, 9), ...rect(11, 16, 16, 16), ...rect(11, 17, 11, 17)]
  return {
    name: 'Scene Village',
    width: W,
    height: H,
    schemaVersion: 12,
    group: groupOf(MAP_ID),
    settings: { audio: VALLEY_AUDIO },
    nodes: [
      {
        id: idOf('ground'),
        type: 'group',
        name: 'Ground',
        children: [
          tileLayer('ground', 'ground', terrain('sagegrass', rect(-2, -2, W + 1, H + 1)), W),
          tileLayer('road', 'road', terrain('cobblepath', road), W),
          tileLayer('mats', 'mats', [[17, 20, T.mat], [GARDEN_PAD.x, GARDEN_PAD.y, T.mat]], W),
          tileLayer('hedge', 'hedge', border.map(([c, r]) => [c, r, { tilesetId: 'bush.png', x: 0, y: 0 }]), W),
        ],
      },
      gardenRoom(),
      {
        id: idOf('stations'),
        type: 'group',
        name: 'Stations',
        ySort: true,
        children: [...middle(), ...edge(), ...copies(), ...inherited(), ...nested(), ...editable(), ...pluginComponent(), ...hutStation(), ...gardenStation(), ...reflectionStation(playerScene), ...playStation()],
      },
      collisionLayer('collision', border, W),
    ],
  }
}

// ── write ───────────────────────────────────────────────────────────────────────────────────────

const playerFile = path.join(SCENES, `${PLAYER_SCENE}.json`)
const playerScene = fs.existsSync(playerFile) ? JSON.parse(fs.readFileSync(playerFile, 'utf8')) : null
writeOutputs([
  levelOutput(MAP_ID, villageMap(playerScene)),
  ...Object.entries({ ...SCENE_FILES, [HUT]: hutScene(), [GARDEN]: gardenScene() }).map(([id, file]) => [path.join(SCENES, `${id}.json`), json(file)]),
  groupsOutput(),
  hubOutput(),
])
