#!/usr/bin/env node
// Builds the Golden Forest (the level scene project/scenes/maps/demo-forest.json) and the reusable scenes it is made of
// (project/scenes/forest/*.json): late sun, soft shadows in the shape of the trees (docs/lighting.md "Outlines"), sunbeams, mist
// and lanterns. What it shows:
//
//   * every tree, bush, rock and lamp is a scene: its sprite, what blocks, and a Shadow Body with the shape Sprite outline;
//   * the level's own light (Level › Settings… › Own light) holds the sun low in the west for this map only;
//   * the map's Look does the mood: the grade, a mask per light (lanterns), the shaders forest/sunlight, forest/mist and samples;
//   * the ground is one painting (scripts/tools/draw-forest.mjs), the water's surface a second one with the shader forest/water.
//
//   npm run demo:forest             writes the scenes and the map (`-- --check` only says whether they are up to date)
//
// Pictures: `node scripts/tools/draw-forest.mjs`. Then `node scripts/export-maps.mjs --write --only demo-forest --force` and
// `npm run assets:sync` copy it to the game (`?map=demo-forest`, or the game menu's Maps page).

import path from 'node:path'
import { createDefaultComponent } from '../../shared/engine/components.ts'
import { entityWithComponents } from '../../shared/sceneEntity.ts'
import { random } from '../tools/forest/art.mjs'
import { BRIDGE, COLS, HEIGHT, ROWS, STREAM, WIDTH, pathAt, streamAt } from '../tools/forest/layout.mjs'
import { PROJECT, demoKit, json, levelOutput, outline, padArea, say, writeOutputs } from './kit.mjs'

const MAP_ID = 'demo-forest'
const kit = demoKit('forest-demo')
const { idOf, state } = kit

// ── the scenes: name, how far the picture reaches below the foot, the box that blocks ───────────────

const THINGS = {
  'pine-tall': { name: 'Tall pine', below: 5, solid: [26, 14] },
  'pine-wide': { name: 'Wide pine', below: 5, solid: [26, 14] },
  pine: { name: 'Pine', below: 5, solid: [20, 12] },
  'pine-young': { name: 'Young pine', below: 5, solid: [14, 10] },
  oak: { name: 'Oak', below: 6, solid: [30, 16] },
  'oak-autumn': { name: 'Autumn oak', below: 6, solid: [28, 16] },
  bush: { name: 'Bush', below: 4, solid: [38, 14] },
  'bush-small': { name: 'Small bush', below: 4, solid: [30, 12] },
  'bush-berries': { name: 'Berry bush', below: 4, solid: [34, 12] },
  'grass-dry': { name: 'Dry grass', below: 4 },
  'grass-tall': { name: 'Tall grass', below: 4 },
  reeds: { name: 'Reeds', below: 3 },
  fern: { name: 'Fern', below: 4 },
  'rock-big': { name: 'Big rock', below: 5, solid: [56, 20] },
  'rock-small': { name: 'Small rock', below: 5, solid: [30, 12] },
  lamp: { name: 'Lantern post', below: 5, solid: [10, 8], origin: 15.5 / 44, light: { color: '#ffb45e', strength: 1.5, radius: 150, height: 56, offsetX: 16, flicker: 0.25, halo: 0.5, darkness: 0.7 } },
  bench: { name: 'Bench', below: 5, solid: [62, 14] },
  stump: { name: 'Stump', below: 5, solid: [28, 14] },
  log: { name: 'Fallen log', below: 6, solid: [78, 18] },
  signpost: { name: 'Signpost', below: 5, solid: [12, 8] },
  fence: { name: 'Fence', below: 5, solid: [66, 8] },
}
const FLAT = ['flowers-white', 'flowers-orange', 'flowers-blue', 'mushrooms']

const picture = (seed, name, graphic, x, y, extra = {}) => ({ id: idOf(seed), type: 'picture', name, graphicId: `forest/${graphic}.png`, x, y, children: [], ...extra })

function thingScene(key) {
  const { name, below, solid, origin, light } = THINGS[key]
  const node = entityWithComponents(
    { id: idOf(`scene/${key}`), type: 'entity', name, x: 0, y: 0, components: {}, children: [], ySort: true },
    {
      Transform: { x: 0, y: 0, depth: 20, free: true },
      ShadowBody: createDefaultComponent('ShadowBody', { shape: 'outline' }),
      ...(light ? { Light: createDefaultComponent('Light', light) } : {}),
      ...(solid ? { Collider: { width: solid[0], height: solid[1], offsetX: 0, offsetY: 0, isSolid: true } } : {}),
    },
  )
  const sprite = picture(`scene/${key}/sprite`, 'Sprite', key, 0, below, origin === undefined ? {} : { originX: origin })
  return { schemaVersion: 12, kind: 'node', root: { ...node, children: [sprite, ...(node.children ?? [])] }, icon: 'trees', description: `${name}: throws the shadow of its outline.` }
}

// ── the map ─────────────────────────────────────────────────────────────────────────────────────

const placed = []
const place = (key, x, y, extra = {}) => placed.push({ key, x, y, ...extra })
const clear = (x, y, gap) => placed.every((p) => Math.hypot(p.x - x, (p.y - y) * 1.35) > gap + (p.room ?? 0))
const dry = (x, y, gap = 12) => streamAt(x, y) > gap && pathAt(x, y) > gap

// by hand: what makes the picture
place('oak-autumn', 1010, 586, { room: 60 })
place('pine-tall', 236, 196, { room: 40 })
place('pine', 312, 232, { room: 20 })
place('pine-young', 176, 170, { room: 10 })
place('pine-wide', 560, 706, { room: 40 })
place('pine-tall', 640, 742, { room: 40 })
place('pine-young', 700, 716, { room: 10 })
place('oak', 520, 308, { room: 60 })
place('pine-tall', 1236, 300, { room: 30 })
place('pine', 1166, 264, { room: 20 })
place('lamp', 884, 262, { room: 24 })
place('lamp', 462, 470, { room: 24 })
place('lamp', 1140, 470, { room: 24 })
place('bench', 968, 286, { room: 30 })
place('signpost', 640, 372, { room: 20 })
place('log', 806, 560, { room: 40 })
place('stump', 716, 604, { room: 20 })
place('rock-big', 1240, 612, { room: 30 })
place('rock-small', 1190, 640, { room: 10 })
place('rock-big', 250, 420, { room: 20 })
place('rock-small', 470, 610, { room: 16 })
place('fence', 612, 156, { room: 24 })
place('fence', 546, 156, { room: 24 })
place('fern', 760, 596)
place('bush-berries', 880, 640, { room: 10 })

const rnd = random(77)
/** Tries `count` places in the box and keeps those `ok` with `gap` around them. */
function scatter(keys, count, gap, ok, room = 0) {
  for (let i = 0; i < count; i++) {
    const x = Math.round(rnd.between(6, WIDTH - 6)), y = Math.round(rnd.between(24, HEIGHT + 34))
    if (ok(x, y) && clear(x, y, gap)) place(rnd.pick(keys), x, y, { room })
  }
}
/** How deep in the wood around the clearing: 0 in the middle, 1 at the map's edge. */
const deep = (x, y) => 1 - Math.min(x / 190, (WIDTH - x) / 190, (y - 10) / 150, (HEIGHT + 30 - y) / 170, 1)
scatter(['pine-tall', 'pine-wide', 'pine', 'pine-tall', 'oak', 'pine'], 1600, 62, (x, y) => dry(x, y, 26) && deep(x, y) > 0.42 && y < HEIGHT + 30)
scatter(['pine-young', 'bush', 'pine-young'], 500, 44, (x, y) => dry(x, y, 16) && deep(x, y) > 0.2)
scatter(['reeds'], 2600, 26, (x, y) => { const s = streamAt(x, y); return s > 1 && s < 9 && pathAt(x, y) > 26 && y < HEIGHT })
scatter(['bush', 'bush-small', 'fern', 'fern', 'rock-small'], 130, 58, (x, y) => dry(x, y, 10))
scatter(['grass-dry', 'grass-tall', 'grass-dry', 'fern'], 260, 40, (x, y) => dry(x, y, 6))

const instances = placed
  .sort((a, b) => a.y - b.y || a.x - b.x)
  .map(({ key, x, y }, i) => ({ id: idOf(`thing/${key}/${i}`), type: 'instance', name: THINGS[key].name, scene: `forest/${key}`, x, y }))

const flowers = []
for (let i = 0; flowers.length < 46 && i < 4000; i++) {
  const x = Math.round(rnd.between(20, WIDTH - 20)), y = Math.round(rnd.between(40, HEIGHT - 10))
  if (!dry(x, y, 16) || !clear(x, y, 26) || flowers.some((f) => Math.hypot(f.x - x, f.y - y) < 60)) continue
  const kind = rnd() < 0.12 ? 'mushrooms' : FLAT[Math.floor(rnd() * 3)]
  flowers.push(picture(`flower/${flowers.length}`, kind === 'mushrooms' ? 'Mushrooms' : 'Flowers', kind, x, y, rnd() < 0.5 ? { flipX: true } : {}))
}

/** The stream as closed shapes that block, left out where the bridge crosses. */
function streamShapes() {
  const deck = [BRIDGE.y - 20, BRIDGE.y + 22]
  const inset = 7
  const runs = [[], []]
  STREAM.forEach(([x, y, half], i) => {
    const [ax, ay] = STREAM[Math.max(0, i - 1)], [bx, by] = STREAM[Math.min(STREAM.length - 1, i + 1)]
    const len = Math.hypot(bx - ax, by - ay) || 1
    const nx = -(by - ay) / len, ny = (bx - ax) / len, r = half - inset
    const run = y < deck[0] ? runs[0] : y > deck[1] ? runs[1] : null
    run?.push({ left: [x + nx * r, y + ny * r], right: [x - nx * r, y - ny * r] })
  })
  const flat = (y) => [BRIDGE.x - 24, BRIDGE.x + 24].map((x) => [x, y])
  return runs.map((run, i) => {
    const cut = flat(deck[i])
    const points = i === 0 ? [...run.map((p) => p.left), ...cut, ...run.map((p) => p.right).reverse()] : [cut[0], ...run.map((p) => p.left), ...run.map((p) => p.right).reverse(), cut[1]]
    return { id: idOf(`collision/stream/${i}`), type: 'collisionShape', name: i === 0 ? 'Stream above the bridge' : 'Stream below the bridge', points: points.map(([x, y]) => ({ x: Math.round(x), y: Math.round(y) })), closed: true }
  })
}
const rail = (seed, y) => ({ id: idOf(`collision/${seed}`), type: 'collisionShape', name: 'Bridge rail', points: [[-74, 0], [74, 0], [74, 5], [-74, 5]].map(([x, dy]) => ({ x: BRIDGE.x + x, y: y + dy })), closed: true })

function collision() {
  const edge = outline(0, 0, COLS - 1, ROWS - 1).filter(([c, r]) => pathAt(c * 32 + 16, r * 32 + 16) > 2)
  const layer = kit.collisionLayer('collision', edge, COLS)
  return { ...layer, children: [...layer.children, ...streamShapes(), rail('rail/back', BRIDGE.y - 30), rail('rail/front', BRIDGE.y + 22)] }
}

const LOOK = {
  default: {
    adjust: {
      exposure: 0.3,
      contrast: 6,
      highlights: -6,
      shadows: 16,
      temperature: 27,
      saturation: -10,
      hsl: { green: { h: -34, s: -22, l: 4 }, orange: { s: -14, l: 2 }, aqua: { h: 10, s: -22, l: -6 }, yellow: { h: -8, s: 4 }, blue: { s: -25 } },
      grading: { shadows: { hue: 34, sat: 20, lum: 2 }, highlights: { hue: 44, sat: 30 }, midtones: { hue: 42, sat: 10 }, balance: -8 },
    },
    // only where the sunbeams fall: a little warmer, with sparks drifting in them
    masks: [
      {
        id: 'sunbeams',
        name: 'In the sunbeams',
        components: [{ id: 'sunbeams-rays', type: 'rays', mode: 'add', low: 0.25, high: 1, featherLow: 0.25 }],
        adjust: { temperature: 10, saturation: 10 },
        shaders: [{ id: 'motes', shader: 'samples/fireflies', params: { density: 0.42, size: 1.1, speed: 0.7, colour: [1, 0.83, 0.5], glow: 0.75 } }],
      },
    ],
    vignette: { amount: -42, midpoint: 46, feather: 74, color: '#1a0f08' },
    shaders: [
      { id: 'mist', shader: 'forest/mist', params: { amount: 0.5 } },
      { id: 'dust', shader: 'samples/dust', params: { amount: 0.5, size: 1, discs: 0.35, discSize: 8, intensity: 0.8 } },
      { id: 'tilt', shader: 'samples/tilt-shift', params: { radius: 2.5, focus: 0.55, band: 0.6 } },
      { id: 'bloom', shader: 'samples/bloom', params: { threshold: 0.66, radius: 5, intensity: 0.7 } },
    ],
  },
}

const SUN = {
  type: 'sun',
  clock: false,
  hour: 16.5,
  darkness: 0.5,
  maxLength: 1,
  tilt: 0.45,
  softness: 1.2,
  characters: true,
  level: 0.62,
  dayColor: '#ffe6cc',
  rays: true,
  rayCount: 13,
  rayWidth: 46,
  raySoftness: 0.8,
  rayLength: 260,
  rayBrightness: 0.75,
  rayColor: '#ffdf9e',
  rayBreaks: 0.45,
  rayClouds: 0.35,
  rayPools: 0.7,
  rayHaze: 0.15,
  rayRim: 0.8,
  rayRimWidth: 2,
  rayDust: 0.6,
}

function forestMap() {
  const water = picture('ground/stream', 'Stream', 'ground/forest-stream', 0, 0, { originX: 0, originY: 0 })
  return {
    name: 'Golden Forest',
    width: COLS,
    height: ROWS,
    schemaVersion: 12,
    look: LOOK,
    nodes: [
      {
        id: idOf('ground'),
        type: 'group',
        name: 'Ground',
        locked: true,
        children: [
          picture('ground/floor', 'Forest floor', 'ground/forest-floor', 0, 0, { originX: 0, originY: 0 }),
          { ...water, children: [{ id: idOf('ground/stream/look'), type: 'look', name: 'Look', look: { default: { shaders: [{ id: 'water', shader: 'forest/water' }] } } }] },
          picture('ground/lilies/1', 'Water lilies', 'lilies', 92, 232),
          picture('ground/lilies/2', 'Water lilies', 'lilies', 456, 730, { flipX: true }),
          picture('ground/bridge', 'Bridge', 'bridge', BRIDGE.x, BRIDGE.y + 43),
        ],
      },
      { id: idOf('flowers'), type: 'group', name: 'Flowers', children: flowers },
      { id: idOf('forest'), type: 'group', name: 'Forest', ySort: true, z: 20, children: [...instances, picture('bridge/rail', 'Bridge rail', 'bridge-rail', BRIDGE.x, BRIDGE.y + 43)] },
      {
        id: idOf('nodes'),
        type: 'group',
        name: 'Events',
        children: [
          // the late sun of the map: long shadows, a dim forest and the rays that fall into it
          kit.entity('sun', 'Sun', 15, 2, { Light: createDefaultComponent('Light', SUN) }),
          // this map's player: the hooded traveller, until the map changes
          kit.entity('traveller', 'Traveller', 1, 2, { Event: { states: [state('traveller', 'Arrive', [['onMapEnter', {}, ['changeSprite', { target: 'player', asset: 'characters/traveller', persist: 'map' }]]])] } }),
          kit.entity('sign', 'Signpost: read', 20, 11, {
            Area: { width: 72, height: 56, offsetX: -16, offsetY: 24 },
            Event: { states: [state('sign', 'Read', [['onInteract', { face: false }, say('East: the old road. West: over the bridge. North: home, before the light is gone.', 'Signpost')]])] },
          }),
          // row 1: the game lets nobody stand in a map's top row
          kit.entity('way-out', 'Way out', 21, 1, {
            Area: padArea(3, 1),
            Event: { states: [state('way-out', 'Leave', [['onEnter', { who: 'player' }, ['warp', { map: 'pokecentre', x: 5, y: 8, facing: 'up', fade: true }]]])] },
          }),
        ],
      },
      collision(),
    ],
  }
}

writeOutputs([
  ...Object.keys(THINGS).map((key) => [path.join(PROJECT, 'scenes', 'forest', `${key}.json`), json(thingScene(key))]),
  levelOutput(MAP_ID, forestMap()),
])
