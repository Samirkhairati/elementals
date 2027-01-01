// What the demo map builders share (scripts/demos/*.mjs): ids, event graphs from short lists, entities from component bags, tile
// and collision layers, the Pokécentre's pads, the levels (a demo map is written as its level scene, project/scenes/maps/<id>.json)
// and writing the outputs (or checking them with --check). One builder per demo map, and one map per kind of feature
// (docs/demo-maps.md); `HUB` lists them.

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { entityWithComponents } from '../../shared/sceneEntity.ts'
import { createGraphNode } from '../../shared/engine/graph.ts'
import { createDefaultComponent } from '../../shared/engine/components.ts'
import { deterministicId } from '../../shared/engine/ids.ts'
import { migrateMap } from '../../shared/engine/migrate.ts'
import { cellKey } from '../../shared/cellKeys.ts'
import { mapOfScene, sceneOfMap } from '../../shared/mapScene.ts'
import { LEVELS_FOLDER } from '../../shared/levelConvert.ts'
import { cleanSceneFile } from '../../shared/scenes.ts'
import { normalizeMapGroups } from '../../shared/mapGroups.ts'
import { cleanRecipe } from '../../shared/scatter/recipe.ts'
import { atomicWriteFile } from '../lib/atomicWrite.mjs'

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
export const PROJECT = path.join(ROOT, 'project')
/** Where the levels are: a map is the level scene `maps/<id>` (docs/scenes-and-maps-plan.md phase 5), its game id the file name. */
export const LEVELS = path.join(PROJECT, 'scenes', LEVELS_FOLDER)

const TILE = 32
/** The anchor of a tile: the bottom-centre, where an entity's feet stand. */
export const anchor = (col, row) => ({ x: col * TILE + TILE / 2, y: (row + 1) * TILE })

/** The tools of one demo: ids are stable from run to run (`<prefix>/<seed>`), so rebuilding a map changes nothing that stayed. */
export function demoKit(prefix) {
  const idOf = (seed) => deterministicId(`${prefix}/${seed}`)

  /** One event state: `entries` are [event node type, params, ...commands]; each event node starts its own chain. */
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

  /** A state whose On Interact shows choices; each option runs its own commands (the last option, Never mind, runs none). */
  function choiceState(seed, name, options, extra = {}) {
    const when = createGraphNode('onInteract', { params: { face: false }, x: 0, y: 0, id: idOf(`${seed}/when`) })
    const list = [...options.map(([label], i) => ({ id: `o${i}`, label })), { id: 'none', label: 'Never mind' }]
    const choices = createGraphNode('showChoices', { params: { options: list, cancel: 'last' }, x: 280, y: 0, id: idOf(`${seed}/choices`) })
    when.out = { next: choices.id }
    const nodes = [when, choices]
    const branches = {}
    options.forEach(([, ...commands], i) => {
      const chain = commands.map(([type, params], j) => createGraphNode(type, { params, x: 600 + j * 280, y: i * 160, id: idOf(`${seed}/o${i}/${j}`) }))
      for (let j = 0; j + 1 < chain.length; j++) chain[j].out = { next: chain[j + 1].id }
      if (chain.length > 0) branches[`o${i}`] = chain[0].id
      nodes.push(...chain)
    })
    choices.out = branches
    return { id: idOf(`${seed}/state`), name, conditions: [], graph: { nodes, frames: [] }, solid: null, appearance: {}, ...extra }
  }

  /**
   * Nodes from `spec`: { key: [type, params, out, x, y] }, `out` maps a port to the key of the next node. `pin(key, out)` in a param
   * is a data wire from that node's output (`out` left out = its first output).
   */
  function graphOf(seed, build) {
    const id = (key) => idOf(`${seed}/${key}`)
    const pin = (key, out) => ({ $pin: id(key), ...(out ? { out } : {}) })
    return Object.entries(build(pin)).map(([key, [type, params = {}, out = {}, x = 0, y = 0]]) => {
      const node = createGraphNode(type, { params, x, y, id: id(key) })
      node.out = Object.fromEntries(Object.entries(out).map(([port, to]) => [port, id(to)]))
      return node
    })
  }

  /** One event state whose graph has data wires (`graphOf`). */
  const graphState = (seed, name, build, extra = {}) => ({ id: idOf(`${seed}/state`), name, conditions: [], graph: { nodes: graphOf(seed, build), frames: [] }, solid: null, appearance: {}, ...extra })

  // Where the stations being built stand: `placed` moves what `entity`, `sign` and `instance` make by whole tiles, so a station
  // keeps its own small coordinates and a map lays its stations out side by side.
  let origin = { col: 0, row: 0 }
  function placed(col, row, build) {
    const before = origin
    origin = { col: before.col + col, row: before.row + row }
    try {
      return build()
    } finally {
      origin = before
    }
  }

  /** An entity node from a component bag, like the editor builds it. */
  function entity(seed, name, col, row, bag, extra = {}, depth = 20) {
    const { x, y } = anchor(origin.col + col, origin.row + row)
    const base = { id: idOf(seed), type: 'entity', name, x, y, components: {}, children: [], ...extra }
    return entityWithComponents(base, { Transform: { x, y, depth }, ...bag })
  }

  /** A readable sign: talk to it to learn what the station next to it shows. */
  function sign(seed, col, row, title, lines) {
    return entity(`${seed}/sign`, `Sign: ${title}`, col, row, {
      Sprite: sprite('objects/sign'),
      Collider: SOLID_BOX,
      Area: padArea(),
      Event: { states: [state(`${seed}/sign`, 'Read', [['onInteract', { face: false }, ...lines.map((l) => say(l, title))]])] },
    })
  }

  /** An Instance of a scene (`extra.overrides`: scene node id -> patch). */
  const instance = (seed, name, scene, col, row, extra = {}) => ({ id: idOf(seed), type: 'instance', name, scene, ...anchor(origin.col + col, origin.row + row), ...extra })

  /** The mat back to the Pokécentre, to the tile below this map's pad: whoever still holds Down does not step on the pad again. `before`: commands to run first. */
  function wayOut(mapId, col, row, before = []) {
    const { pad } = hubOf(mapId)
    return entity('way-out', 'Way out', col, row, {
      Area: padArea(),
      Event: { states: [state('way-out', 'Leave', [['onEnter', { who: 'player' }, ...before, ['warp', { map: 'pokecentre', x: pad.x, y: pad.y + 1, facing: 'down', fade: true }]]])] },
    })
  }

  /** A tile layer of a `width` tiles wide map from [col, row, tile] cells. */
  function tileLayer(seed, name, cells, width, extra = {}) {
    const data = {}
    for (const [col, row, t] of cells) data[String(row * width + col)] = t
    return { id: idOf(`layer/${seed}`), type: 'tile', name, data, ...extra }
  }

  /** The map's StaticBody: the cells that block, as one Tiles item. */
  function collisionLayer(seed, cells, width) {
    const group = idOf(`${seed}/tiles`)
    const data = {}
    for (const [col, row] of cells) data[String(row * width + col)] = { tilesetId: '__collision__', x: 0, y: 0, group }
    return { id: idOf(seed), type: 'collision', name: 'collision', data, children: [{ id: group, type: 'collisionTiles', name: 'Tiles' }] }
  }

  /** A Scatter node: `cells` it is painted on, `recipe` what grows there (its plants get ids), `shapes` closed outlines in map pixels. */
  function scatterNode(seed, name, cells, width, recipe, { shapes = [], ...extra } = {}) {
    const data = {}
    for (const [col, row] of cells) data[String(row * width + col)] = { tilesetId: '__collision__', x: 0, y: 0 }
    const plants = recipe.plants.map((p, i) => ({ id: idOf(`${seed}/plant/${i}`), ...p }))
    const children = shapes.map((points, i) => ({ id: idOf(`${seed}/shape/${i}`), type: 'collisionShape', name: 'Shape', points, closed: true }))
    return { id: idOf(`vegetation/${seed}`), type: 'scatter', name, data, ...extra, recipe: cleanRecipe({ ...recipe, plants }), children }
  }

  return { idOf, state, choiceState, graphOf, graphState, placed, entity, sign, instance, wayOut, tileLayer, collisionLayer, scatterNode }
}

// ── commands ────────────────────────────────────────────────────────────────────────────────────

export const say = (text, speaker = '') => ['showText', { speaker, text }]
export const emote = (emoteName, target = 'self', extra = {}) => ['emote', { target, emote: emoteName, text: '', ms: 800, wait: true, ...extra }]
export const wait = (ms) => ['wait', { ms }]
/** Call Script: a method of the script on `target` (an entity id; default this node) or of an autoload, with typed `values`. */
export const callScript = (method, { target = 'self', autoload = '', values = {}, args = [], result = null } = {}) => [
  'callScript',
  { target: target === 'self' || target === 'player' ? target : { entity: target }, autoload, method, values, args: args.map((value) => ({ value: String(value) })), wait: true, result },
]
export const nodeVar = (name, type = 'number') => ({ scope: 'node', type, name })
export const gameVar = (name, type = 'bool') => ({ scope: 'game', type, name })
export const setVar = (ref, value, op = 'set') => ['setVar', { ref, op, operand: 'const', value }]
/** A condition on a variable: `ref` `op` `value`. */
export const varIs = (ref, value = true, op = '==') => ({ kind: 'var', ref, op, value })
/** An on / off variable of the node itself, and the condition that it is on (what one state sets and the next one asks). */
export const setFlag = (name, value) => setVar(nodeVar(name, 'bool'), value)
export const flagOn = (name) => varIs(nodeVar(name, 'bool'))

// ── components ──────────────────────────────────────────────────────────────────────────────────

export const sprite = (asset, extra = {}) => createDefaultComponent('Sprite', { asset, ...extra })
export const movement = (props) => createDefaultComponent('Movement', props)
export const SOLID_BOX = { width: 32, height: 32, offsetX: 0, offsetY: 0, isSolid: true }
/** An Area of `w` x `h` tiles whose bottom-centre is the anchor. */
export const padArea = (w = 1, h = 1, offsetX = 0) => ({ width: w * 32, height: h * 32, offsetX, offsetY: 0 })

// ── tiles ───────────────────────────────────────────────────────────────────────────────────────

const outside = (x, y) => ({ tilesetId: 'outside.png', x, y })
export const T = { grass: outside(6, 1), sand: outside(6, 0), water: outside(6, 2), void: outside(7, 2), mat: outside(7, 0), stone: outside(0, 1) }

export function rect(c0, r0, c1, r1) {
  const out = []
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) out.push([c, r])
  return out
}
export const outline = (c0, r0, c1, r1) => rect(c0, r0, c1, r1).filter(([c, r]) => c === c0 || c === c1 || r === r0 || r === r1)
const key = ([c, r]) => `${c},${r}`
export function minus(cells, gone) {
  const drop = new Set(gone.map(key))
  return cells.filter((c) => !drop.has(key(c)))
}

// ── the Pokécentre's pads ───────────────────────────────────────────────────────────────────────

/**
 * The demo maps: the Pokécentre tile of each one's pad, and where the pad puts the player. The Pokécentre is the hub: every builder
 * writes the same pads.
 */
export const HUB = [
  { map: 'demo-events', name: 'To the Event Lab', pad: { x: 0, y: 8 }, arrival: { x: 16, y: 28 } },
  { map: 'demo-behaviours', name: 'To the Behaviour Park', pad: { x: 2, y: 8 }, arrival: { x: 17, y: 9 } },
  { map: 'demo-scripts', name: 'To the Script Lab', pad: { x: 1, y: 6 }, arrival: { x: 17, y: 16 } },
  { map: 'demo-plugins', name: 'To the Plugin Grove', pad: { x: 7, y: 8 }, arrival: { x: 15, y: 13 } },
  { map: 'demo-tiles', name: 'To Tile Valley', pad: { x: 9, y: 8 }, arrival: { x: 2, y: 17 } },
  { map: 'demo-scenes', name: 'To the Scene Village', pad: { x: 11, y: 8 }, arrival: { x: 18, y: 18 } },
  { map: 'demo-audio', name: 'To the Sound Garden', pad: { x: 10, y: 6 }, arrival: { x: 19, y: 12 } },
]
export function hubOf(mapId) {
  const entry = HUB.find((h) => h.map === mapId)
  if (!entry) throw new Error(`${mapId} is not in HUB (scripts/demos/kit.mjs)`)
  return entry
}

/** Where an entity's event warps to, when all it does is warp (a pad); null for anything else. */
const warpOf = (node) => (node.components?.Event?.states ?? []).flatMap((s) => s.graph?.nodes ?? []).find((n) => n.type === 'warp')?.params?.map ?? null

/** The Pokécentre with a pad (an Area that warps on enter, on a carpet tile) per demo map, in place of the demo pads it had. */
export function withHubPads(pokecentre) {
  const map = migrateMap(pokecentre).value
  const kit = demoKit('demo-hub')
  const isPad = (node) => node.type === 'entity' && !!warpOf(node)?.startsWith('demo-')
  const pads = HUB.map(({ map: target, name, pad, arrival }) =>
    kit.entity(target, name, pad.x, pad.y, {
      Area: padArea(),
      Event: { states: [kit.state(target, 'Teleport', [['onEnter', { who: 'player' }, ['warp', { map: target, x: arrival.x, y: arrival.y, facing: 'down', fade: true }]]])] },
    }),
  )
  const CARPET = { tilesetId: 'interior.png', x: 3, y: 9 }
  const nodes = map.nodes.map((n) => {
    if (n.type === 'group' && n.name === 'Entities') return { ...n, children: [...(n.children ?? []).filter((c) => !isPad(c)), ...pads] }
    if (n.type === 'group' && n.name === 'room') {
      const old = (map.nodes.find((g) => g.type === 'group' && g.name === 'Entities')?.children ?? []).filter(isPad)
      const carpets = (layer) => {
        const data = { ...layer.data }
        const at = (col, row) => cellKey(layer, col, row, map.width) ?? String(row * map.width + col)
        for (const p of old) delete data[at((p.x - TILE / 2) / TILE, p.y / TILE - 1)]
        for (const { pad } of HUB) data[at(pad.x, pad.y)] = CARPET
        return { ...layer, data }
      }
      return { ...n, children: (n.children ?? []).map((c) => (c.type === 'tile' && c.name === 'furniture' ? carpets(c) : c)) }
    }
    return n
  })
  return { ...map, nodes }
}

// ── levels ──────────────────────────────────────────────────────────────────────────────────────

/** The level scene file of the game map `mapId`. */
export const levelFile = (mapId) => path.join(LEVELS, `${mapId}.json`)

/** The level `mapId` as the map it is (what the builders change), or null when there is none. */
export function readLevel(mapId) {
  const file = levelFile(mapId)
  if (!fs.existsSync(file)) return null
  const scene = cleanSceneFile(JSON.parse(fs.readFileSync(file, 'utf8')))
  return scene ? mapOfScene(`${LEVELS_FOLDER}/${mapId}`, scene) : null
}

/** A built map as an output: its level scene, the way Convert maps to scenes writes it (the game id is `mapId`, the file name). */
export const levelOutput = (mapId, map) => [levelFile(mapId), json(sceneOfMap(migrateMap(map).value, { icon: 'map' }))]

/** The Pokécentre with the demo maps' pads, as an output. */
export function hubOutput() {
  const pokecentre = readLevel('pokecentre')
  if (!pokecentre) throw new Error(`no Pokécentre level at ${path.relative(ROOT, levelFile('pokecentre'))}`)
  return levelOutput('pokecentre', withHubPads(pokecentre))
}

// ── the connected maps ──────────────────────────────────────────────────────────────────────────

const GROUP = { id: 'demo-valley', name: 'Tile Valley and the Scene Village' }
/** The two demo maps that touch (docs/maps.md "Map groups and connections"): their size and place in the group, in tiles. */
export const NEIGHBOURS = {
  'demo-tiles': { x: 0, y: 0, w: 60, h: 66 },
  'demo-scenes': { x: 60, y: 7, w: 36, h: 22 },
}
/** The music of both (docs/audio.md "Music and ambience"): walking from one into the other, it plays on. */
export const VALLEY_AUDIO = { music: 'music/village', profiles: { night: { music: 'music/night', ambience: 'ambience/night' } } }
/** The `group` of a connected map. */
export const groupOf = (mapId) => ({ id: GROUP.id, x: NEIGHBOURS[mapId].x, y: NEIGHBOURS[mapId].y })
/** project/map-groups.json with the demo maps' group (the others kept as they are), as an output. */
export function groupsOutput() {
  const file = path.join(PROJECT, 'map-groups.json')
  const { groups } = normalizeMapGroups(fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null)
  const next = groups.some((g) => g.id === GROUP.id) ? groups.map((g) => (g.id === GROUP.id ? { ...GROUP } : g)) : [...groups, { ...GROUP }]
  return [file, json({ version: 1, groups: next })]
}

// ── writing ─────────────────────────────────────────────────────────────────────────────────────

/** JSON the way the editor writes it (no trailing newline: its next save changes nothing). */
export const json = (v) => JSON.stringify(v, null, 2)

/**
 * Writes `outputs` ([file, string | Buffer, { once }]) that differ from what is on disk, or with `--check` only says which do.
 * `once`: written only when the file is missing (a picture or record the author may have changed).
 */
export function writeOutputs(outputs, argv = process.argv) {
  const check = argv.includes('--check')
  let stale = 0
  for (const [file, content, opts] of outputs) {
    if (opts?.once && fs.existsSync(file)) continue
    const same = fs.existsSync(file) && (typeof content === 'string' ? fs.readFileSync(file, 'utf8') === content : fs.readFileSync(file).equals(content))
    if (same) continue
    stale++
    if (check) console.log(`out of date: ${path.relative(ROOT, file)}`)
    else {
      fs.mkdirSync(path.dirname(file), { recursive: true })
      if (typeof content === 'string') atomicWriteFile(file, content)
      else fs.writeFileSync(file, content)
      console.log(`wrote ${path.relative(ROOT, file)}`)
    }
  }
  if (stale === 0) console.log('up to date')
  process.exitCode = check && stale > 0 ? 1 : 0
}
