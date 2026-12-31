#!/usr/bin/env node
// Builds the Sound Garden (the level scene project/scenes/maps/demo-audio.json): what sound can do, one station per piece, each with a
// sign (docs/audio.md):
//
//   * sounds in the world: a campfire (a point), a river (an Area), birds (now and then), a stove behind walls with a switch, a cart
//     that carries its sound, a machine whose animation makes one;
//   * zones: a cave that echoes, a pond where everything is muffled, a shop with music of its own;
//   * footsteps on five kinds of ground; music, ambience, jingles and thunder from events; a piano played by a script.
//
//   node scripts/demos/audio.mjs          writes the map, its pictures and the Pokécentre's pads
//   node scripts/demos/audio.mjs --check  only says whether they are up to date
//
// Run it with no editor open on project/ (the editor autosaves the maps it has open). It rewrites the whole map (edits made to it in
// the editor are lost). Then `node scripts/export-maps.mjs --write --only demo-audio,pokecentre --force` and `npm run assets:sync`
// copy it to the game (`?map=demo-audio`).

import { createDefaultComponent } from '../../shared/engine/components.ts'
import { CLOCK_PROFILE } from '../../shared/timeProfiles.ts'
import { SOLID_BOX, T, callScript, demoKit, emote, flagOn, hubOutput, levelOutput, minus, movement, outline, padArea, rect, say, setFlag, sprite, writeOutputs } from './kit.mjs'
import { GARDEN } from './art/garden16.mjs'
import { soundGardenFiles } from './art/soundgarden.mjs'
import { kindsOf } from './terrain.mjs'

const MAP_ID = 'demo-audio'
const W = 46
const H = 27
const kit = demoKit('sound-garden')
const { idOf, state, choiceState, entity, sign, wayOut, tileLayer, collisionLayer } = kit

const garden = (x) => ({ tilesetId: GARDEN, x, y: 0 })
const GRASS = garden(0)
const SAND = garden(2)
const WOOD = garden(3)

const sound = (props) => createDefaultComponent('Sound', props)
const zone = (props) => createDefaultComponent('SoundZone', { echo: 'none', ...props })
const lamp = (props) => createDefaultComponent('Light', { type: 'point', ...props })
const play = (id, extra = {}) => ['playSound', { sound: id, volume: 1, pitch: 1, from: 'everywhere', target: 'self', radius: 12, wait: false, ...extra }]
const quiet = { who: 'player', blocks: false }

// ── sounds in the world (the upper half) ────────────────────────────────────────────────────────

const STOVE = idOf('stove')

function world() {
  return [
    entity('fire', 'Campfire', 5, 5, {
      Sprite: sprite('objects/campfire'),
      Collider: SOLID_BOX,
      Sound: sound({ sound: 'world/campfire', inner: 1, outer: 6 }),
      Light: lamp({ radius: 130, height: 20, color: '#ff9a3c', strength: 0.7, flicker: 0.4 }),
    }),
    sign('fire', 3, 9, 'A sound from a point', [
      'The campfire has a Sound component: full volume within 1 tile, silent 6 tiles away. Walk away from it: it comes from where you see it on the screen.',
      'In the editor, select it and drag the two circles on the map.',
    ]),

    entity('birds', 'Birds', 12, 4, {
      Sprite: sprite('objects/flower'),
      Sound: sound({ sound: 'world/bird', mode: 'repeat', wait: 2, waitVary: 4, inner: 2, outer: 8 }),
    }),
    sign('birds', 11, 9, 'Now and then', [
      'A bird sings in the flowers: Plays is set to Repeats, with a pause of 2 to 6 seconds, so it never sounds like a clock.',
    ]),

    entity('stove', 'Stove', 20, 4, {
      Sprite: sprite('objects/campfire'),
      Collider: SOLID_BOX,
      Sound: sound({ sound: 'world/campfire', volume: 1.6, inner: 2, outer: 9 }),
    }),
    entity('stove/switch', 'Switch', 23, 9, {
      Sprite: sprite('objects/plate'),
      Collider: SOLID_BOX,
      Area: padArea(),
      Event: { states: [state('stove/switch', 'Switch', [['onInteract', { face: false }, play('sfx/lever', { from: 'node' }), ['nodeSound', { target: { entity: STOVE }, mode: 'toggle' }]]])] },
    }),
    sign('stove', 17, 9, 'Walls muffle', [
      'A stove crackles in this room. Walk along the wall: it sounds dull, because the map\'s collision lies in between. In front of the door it is clear.',
      'The plate on the right stops and starts its sound (the command Node Sound).',
    ]),

    entity('river', 'River', 28, 9, {
      Area: { ...padArea(3, 9), offsetX: 0 },
      Sound: sound({ sound: 'world/river', from: 'area', inner: 0, outer: 6 }),
    }),
    sign('river', 25, 9, 'A sound from an Area', [
      'The river has one Sound that comes from its whole Area: walk along it and it stays beside you. It is shallow: hear your steps in it.',
    ]),

    entity('cave', 'Cave', 37, 9, {
      Area: { ...padArea(9, 7) },
      SoundZone: zone({ echo: 'cave', echoAmount: 0.7, ambience: 'ambience/wind' }),
    }),
    entity('cave/growl', 'Something in the dark', 37, 4, {
      Sprite: sprite('objects/boulder'),
      Collider: SOLID_BOX,
      Area: padArea(),
      Event: { states: [state('cave/growl', 'Growl', [['onInteract', { face: false }, play('voices/growl', { from: 'node', wait: true }), emote('!', 'player')]])] },
    }),
    sign('cave', 34, 11, 'A cave that echoes', [
      'The cave is a Sound Zone: a Node with an Area. Inside, steps and voices ring after. Go in and poke the boulder.',
      'Properties › Level › Sound gives a whole map its echo.',
    ]),
  ]
}

// ── zones, ground and events (the lower half) ───────────────────────────────────────────────────

const NOTES = [0, 2, 4, 5, 7, 9, 11, 12]

function garden2() {
  return [
    entity('pond', 'Pond', 5, 22, {
      Area: padArea(7, 6),
      SoundZone: zone({ muffle: 0.9, ambience: 'ambience/underwater' }),
    }),
    sign('pond', 9, 15, 'Under water', [
      'This pond is a Sound Zone with Muffled at 0.9: everything loses its high tones, the music too.',
    ]),

    entity('shop', 'Shop', 14, 22, {
      Area: padArea(5, 5),
      SoundZone: zone({ echo: 'room', echoAmount: 0.4, music: 'music/shop' }),
    }),
    entity('shop/keeper', 'Shopkeeper', 14, 19, {
      Sprite: sprite('characters/npc-blue', { facing: 'down' }),
      Collider: SOLID_BOX,
      Area: padArea(),
      Event: { states: [state('shop/keeper', 'Talk', [['onInteract', { face: true }, say('My shop has its own music: a Sound Zone again. The garden\'s goes on where it was when you leave.', 'Shopkeeper'), say('And while we talk, the music is quieter (Game Settings › Sound).', 'Shopkeeper')]])] },
    }),
    sign('shop', 17, 15, 'Music of its own', ['Step inside: the music fades over to the shop\'s. Outside, the garden\'s goes on.']),

    sign('steps', 19, 15, 'Footsteps', [
      'Grass, sand, wood, stone and water: walk over the strips. The sound is picked by the kind of the ground (Database › Audio › Footsteps), a little different each time.',
    ]),

    entity('dj', 'Conductor', 33, 18, {
      Sprite: sprite('characters/npc-green', { facing: 'down' }),
      Collider: SOLID_BOX,
      Area: padArea(),
      Event: { states: [choiceState('dj', 'Music', [
        ['Cave music', ['playMusic', { track: 'music/cave', fadeMs: 1000 }]],
        ['Rain', ['playAmbience', { sound: 'ambience/rain', fadeMs: 1500 }], ['wait', { ms: 1500 }], play('world/thunder'), ['shakeScreen', { power: 2, ms: 400 }]],
        ['Silence', ['stopMusic', { fadeMs: 1000 }], ['playAmbience', { sound: '', fadeMs: 1000 }]],
        ['Night falls', ['setLookProfile', { profile: 'night', ms: 2000, wait: false }], ['mapMusic', { fadeMs: 2000 }]],
        ['As the map has it', ['setLookProfile', { profile: CLOCK_PROFILE, ms: 1000, wait: false }], ['mapMusic', { fadeMs: 1000 }]],
      ])] },
    }),
    sign('dj', 31, 15, 'Music from events', [
      'Ask the conductor: Play Music, Play Ambience, Stop Music and Map\'s Music.',
      '"Night falls" only changes the time profile: this map has night music of its own (Properties › Level › Sound).',
    ]),

    entity('chest', 'Chest', 36, 18, {
      Sprite: sprite('objects/chest'),
      Collider: SOLID_BOX,
      Area: padArea(),
      Event: { states: [state('chest', 'Open', [['onInteract', { face: false }, play('sfx/pickup'), ['playJingle', { sound: 'jingles/item', wait: true }], say('A tune! The music waited for it and goes on where it was (Play Jingle).', 'Chest')]])] },
    }),
    entity('alarm', 'Alarm', 38, 18, {
      Sprite: sprite('objects/plate'),
      Collider: SOLID_BOX,
      Area: padArea(),
      Event: { states: [
        state('alarm/off', 'Quiet', [['onInteract', { face: false }, play('sfx/alarm', { from: 'node', volume: 0.7 }), setFlag('on', true)]]),
        state('alarm/on', 'Ringing', [['onInteract', { face: false }, ['stopSound', { sound: 'sfx/alarm', fadeMs: 200 }], setFlag('on', false)]], { conditions: [flagOn('on')] }),
      ] },
    }),
    sign('chest', 40, 18, 'Jingles and loops', [
      'The chest plays a jingle: the music stops for it, then goes on. The plate rings an alarm until you press it again (Play Sound, Stop Sound).',
    ]),

    ...NOTES.map((semitones, i) =>
      entity(`note/${i}`, `Note ${i + 1}`, 34 + i, 22, {
        Area: padArea(),
        Script: { script: 'sound/note', props: { sound: 'ui/pick', semitones } },
        Event: { states: [state(`note/${i}`, 'Play', [['onEnter', quiet, callScript('play')]])] },
      }),
    ),
    sign('note', 32, 22, 'A piano', ['Walk over the tiles: each has the script sound/note, which plays one sound higher or lower with game.audio.play.']),

    entity('cart', 'Cart', 21, 25, {
      Sprite: sprite('objects/lift'),
      Movement: movement({ controller: 'patrol', speed: 60, path: [{ x: 9, y: 0 }], pathMode: 'pingpong', pathWait: 800 }),
      Sound: sound({ sound: 'world/machine', inner: 0.5, outer: 5 }),
    }),
    sign('cart', 19, 23, 'It moves with its node', ['The cart carries its sound along: stand still and hear it pass from one side to the other.']),

    entity('machine', 'Machine', 42, 15, { Sprite: sprite('objects/machine'), Collider: SOLID_BOX }),
    sign('machine', 40, 15, 'Sounds of an animation', ['The piston thumps on the second frame of its animation (Database › Sprites › machine › Animations › Sounds).']),
  ]
}

// ── the map ─────────────────────────────────────────────────────────────────────────────────────

const at = (cells, t) => cells.map(([c, r]) => [c, r, t])

function soundMap() {
  const border = outline(0, 0, W - 1, H - 1)
  // three rooms with a door each
  const stoveRoom = minus(outline(17, 1, 23, 7), [[20, 7]])
  const caveRoom = minus(outline(32, 2, 42, 10), [[37, 10]])
  const shopRoom = minus(outline(11, 17, 17, 23), [[14, 17]])
  const walls = [...border, ...stoveRoom, ...caveRoom, ...shopRoom]
  const strip = (i) => rect(20 + i * 2, 16, 21 + i * 2, 21)
  const paths = [...rect(1, 11, W - 2, 13), ...strip(1)]
  const planks = [...rect(12, 18, 16, 22), ...strip(2)]
  const stone = [...strip(3), ...rect(33, 3, 41, 9), ...rect(18, 2, 22, 6), [37, 10], [20, 7]]
  const water = [...rect(27, 1, 29, 10), ...rect(2, 17, 8, 22), ...strip(4)]
  return {
    name: 'Sound Garden',
    width: W,
    height: H,
    schemaVersion: 12,
    settings: {
      audio: {
        music: 'music/village',
        profiles: { night: { music: 'music/night', ambience: 'ambience/night' } },
      },
    },
    nodes: [
      {
        id: idOf('ground'),
        type: 'group',
        name: 'Ground',
        children: [
          tileLayer('grass', 'grass', at(rect(0, 0, W - 1, H - 1), GRASS), W),
          tileLayer('paths', 'paths', [...at(paths, SAND), ...at(planks, WOOD)], W),
          tileLayer('mats', 'mats', at([[10, 25], ...NOTES.map((_, i) => [34 + i, 22])], T.mat), W),
          tileLayer('walls', 'walls', at(walls, T.stone), W),
        ],
      },
      (() => {
        const cells = [...at(water, T.water), ...at(stone, T.void)]
        const layer = tileLayer('terrain', 'Terrain', cells, W)
        return { id: idOf('terrain'), type: 'terrain', name: 'Terrain', data: layer.data, kinds: { ...kindsOf(at(water, T.water), 'water'), ...kindsOf(at(stone, T.void), 'stone') } }
      })(),
      {
        id: idOf('stations'),
        type: 'group',
        name: 'Stations',
        children: [
          sign('welcome', 21, 10, 'Sound Garden', [
            'Welcome to the Sound Garden! Turn your speakers on; headphones are best. The volumes are in the menu (Enter › Settings).',
            'The upper half: sounds that come from somewhere. The lower half: zones, footsteps, and music from events. Each sign says how it is made.',
          ]),
          // the music of the garden stays here: a map that says nothing about its music goes on with what it hears
          wayOut(MAP_ID, 10, 25, [['stopMusic', { fadeMs: 500 }], ['setLookProfile', { profile: CLOCK_PROFILE, ms: 0, wait: false }]]),
        ],
      },
      { id: idOf('world'), type: 'group', name: 'Sounds in the world', children: world() },
      { id: idOf('garden'), type: 'group', name: 'Zones, ground and events', children: garden2() },
      collisionLayer('collision', walls, W),
    ],
  }
}

writeOutputs([levelOutput(MAP_ID, soundMap()), ...soundGardenFiles, hubOutput()])
