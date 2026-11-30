/* eslint-disable @typescript-eslint/no-explicit-any -- loose fixtures on purpose */
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  LEGACY_COMPONENT_TYPES,
  listLegacyComponents,
  migrateEntity,
  migrateFlatMap,
  normalizeEventProps,
  normalizeProps,
  validateEntity,
  commandNodes,
  entryNodes,
} from '../../../shared/engine/index'
import type { EventGraph } from '../../../shared/engine/index'

// Legacy-format (schemaVersion 1) copies of project/maps/map2.json and market.json taken from git history
// (`git show HEAD:project/maps/<name>`). They are fixed on purpose: the live project maps get migrated
// and saved by the editor, so they no longer exercise the legacy path.
const FIXTURES = path.join(path.dirname(fileURLToPath(import.meta.url)), '__fixtures__')
const readMap = (name: string) => JSON.parse(fs.readFileSync(path.join(FIXTURES, name.replace(/\.json$/, '.legacy.json')), 'utf8'))

/** The event nodes a state's graph starts from (what the old trigger became, schema 10). */
const entries = (p: { graph: EventGraph }) => entryNodes(p.graph).map((n) => n.type)
const entryOf = (p: { graph: EventGraph }) => entryNodes(p.graph)[0]

const ent = (components: Record<string, any>, extra: Record<string, any> = {}): any => ({
  id: 'ent-1',
  name: 'E',
  x: 48,
  y: 96,
  components: { Transform: { x: 48, y: 96, depth: 10 }, ...components },
  ...extra,
})

const frozen = <T>(v: T): T => {
  const deepFreeze = (o: any) => {
    if (o && typeof o === 'object' && !Object.isFrozen(o)) {
      Object.freeze(o)
      Object.values(o).forEach(deepFreeze)
    }
    return o
  }
  return deepFreeze(structuredClone(v))
}

/** What a Movement holds for the Patrol and Follow nodes (unused by other controllers). */
const PATROL_FOLLOW_DEFAULTS = { path: [], pathMode: 'loop', pathWait: 1000, followTarget: '', followDistance: 1, platformAuto: true, opensTiles: true, duringEvents: false }

describe('legacy project maps (fixtures from git history)', () => {
  it('map2: the plain collider entity is untouched, the player-like entity becomes Sprite+Movement+Event', () => {
    const map = readMap('map2.json')
    const before = structuredClone(map)
    const { value, changed } = migrateFlatMap(map)
    expect(map).toEqual(before) // input never mutated
    expect(changed).toBe(true)
    expect(value.schemaVersion).toBe(5)

    const [plain, full] = value.entities
    expect(plain).toBe(map.entities[0]) // same object: nothing to migrate
    expect(plain.components).toEqual(map.entities[0].components)

    // its event is about its place (talking to it), so it gets an Area of its body's shape (schema 10)
    expect(Object.keys(full.components)).toEqual(['Transform', 'Sprite', 'Collider', 'Area', 'Movement', 'Event'])
    expect(full.components.Area).toMatchObject({ width: 16, height: 8, offsetX: 0, offsetY: 0 })
    expect(full.components.Transform).toEqual({ x: 48, y: 192, depth: 10 })
    expect(full.components.Collider).toEqual({ width: 16, height: 8, offsetX: 0, offsetY: 0, isSolid: true }) // user data kept
    expect(full.components.Sprite).toEqual({
      asset: 'characters/player', facing: 'down', animation: '', animSpeed: 1, frame: 0, offsetX: 0, offsetY: 0, scale: 1, flipX: false, tint: '', opacity: 1, visible: true,
    })
    expect(full.components.Movement).toEqual({ controller: 'player', speed: 100, canRun: true, wanderRadius: 3, wanderInterval: 4000, ...PATROL_FOLLOW_DEFAULTS })
    // empty Interactable -> an Event with one empty interact state
    expect(full.components.Event.states).toHaveLength(1)
    expect(full.components.Event.states[0]).toMatchObject({ name: 'State 1', conditions: [], solid: null, appearance: {} })
    expect(full.components.Event.states[0].graph.nodes.map((n: any) => [n.type, n.params.blocks, n.params.face])).toEqual([['onInteract', true, true]])
    expect(full).toMatchObject({ id: map.entities[1].id, name: 'New Entity1', x: 48, y: 192, visible: true, folder: null })
    for (const e of value.entities) expect(validateEntity(e)).toEqual([])
  })

  it('market: the sign becomes an interact Event with one showText', () => {
    const map = readMap('market.json')
    const { value } = migrateFlatMap(map)
    const sign = value.entities[0]
    expect(Object.keys(sign.components)).toEqual(['Transform', 'Collider', 'Area', 'Event'])
    expect(sign.components.Transform).toEqual({ x: 336, y: 128, depth: 0 })
    // the Tag became a group
    expect(sign.groups).toEqual(['sign'])
    const state = sign.components.Event.states[0]
    expect(entries(state)).toEqual(['onInteract'])
    expect(commandNodes(state.graph)).toHaveLength(1)
    expect(commandNodes(state.graph)[0]).toMatchObject({ type: 'showText', params: { speaker: '', text: 'The ancient sign is faded...' } })
    expect(validateEntity(sign)).toEqual([])
  })

  it('every legacy map is stable under a second migration and migrates deterministically', () => {
    for (const name of fs.readdirSync(FIXTURES).filter((f) => f.endsWith('.legacy.json')).map((f) => f.replace('.legacy', ''))) {
      const once = migrateFlatMap(readMap(name))
      const again = migrateFlatMap(readMap(name))
      expect(JSON.stringify(again.value)).toBe(JSON.stringify(once.value)) // same ids on every run
      const twice = migrateFlatMap(once.value)
      expect(twice.changed).toBe(false)
      expect(twice.value).toBe(once.value)
    }
  })
})

describe('Sprite (SpriteView + CharacterAnimation)', () => {
  const sprite = (components: Record<string, any>, extra?: Record<string, any>) => migrateEntity(ent(components, extra)).value.components.Sprite

  it.each([
    ['player-walk', 'characters/player'],
    ['player-run', 'characters/player'],
    ['npc_guard-walk', 'characters/npc_guard'],
    ['old-man-walk', 'characters/old-man'],
  ])('texture %s -> %s', (texture, asset) => {
    expect(sprite({ SpriteView: { texture } })!.asset).toBe(asset)
  })

  it('other textures become objects/<texture>; no texture means no asset', () => {
    expect(sprite({ SpriteView: { texture: 'tree' } })!.asset).toBe('objects/tree')
    expect(sprite({ SpriteView: { texture: '' } })!.asset).toBe('')
  })

  it('characterKey wins over the texture and supplies the facing', () => {
    const s = sprite({ SpriteView: { texture: 'player-walk' }, CharacterAnimation: { characterKey: 'guard', direction: 'left', movementType: 'run' } })!
    expect(s.asset).toBe('characters/guard')
    expect(s.facing).toBe('left')
  })

  it('CharacterAnimation alone is enough', () => {
    const s = sprite({ CharacterAnimation: { characterKey: 'nurse', direction: 'up' } })!
    expect(s).toMatchObject({ asset: 'characters/nurse', facing: 'up', frame: 0, visible: true, opacity: 1 })
  })

  it('facing falls back to the movement direction, then down', () => {
    expect(sprite({ SpriteView: { texture: 'a-walk' }, GridMovement: { direction: 'right', speed: 100 } })!.facing).toBe('right')
    expect(sprite({ SpriteView: { texture: 'a-walk' }, FreeMovement: { direction: 'up' } })!.facing).toBe('up')
    expect(sprite({ SpriteView: { texture: 'a-walk' }, CharacterAnimation: { characterKey: 'a', direction: 'bad' } })!.facing).toBe('down')
  })

  it('maps frame, flipX, alpha, tint and visible; drops origin', () => {
    const s = sprite({ SpriteView: { texture: 'x-walk', frame: 5, flipX: true, alpha: 0.5, tint: 0xff8800, visible: false, originX: 0, originY: 0 } })!
    expect(s).toMatchObject({ frame: 5, flipX: true, opacity: 0.5, tint: '#ff8800', visible: false })
    expect(s).not.toHaveProperty('originX')
    expect(s).not.toHaveProperty('alpha')
    expect(s).not.toHaveProperty('texture')
  })

  it('tint: white and invalid values mean no tint; string frames are parsed; alpha is clamped', () => {
    expect(sprite({ SpriteView: { texture: 'x-walk', tint: 0xffffff } })!.tint).toBe('')
    expect(sprite({ SpriteView: { texture: 'x-walk', tint: 'blue' } })!.tint).toBe('')
    expect(sprite({ SpriteView: { texture: 'x-walk', tint: 0x00ff00 } })!.tint).toBe('#00ff00')
    expect(sprite({ SpriteView: { texture: 'x-walk', tint: 0x0000ff } })!.tint).toBe('#0000ff')
    expect(sprite({ SpriteView: { texture: 'x-walk', frame: '3' } })!.frame).toBe(3)
    expect(sprite({ SpriteView: { texture: 'x-walk', frame: 'idle_0' } })!.frame).toBe(0)
    expect(sprite({ SpriteView: { texture: 'x-walk', alpha: 7 } })!.opacity).toBe(1)
  })

  it('an existing Sprite wins; legacy sprite components are still removed', () => {
    const existing = { asset: 'objects/chest', facing: 'down', animation: '', frame: 1, offsetX: 0, offsetY: 0, scale: 1, flipX: false, tint: '', opacity: 1, visible: true }
    const out = migrateEntity(ent({ Sprite: existing, SpriteView: { texture: 'player-walk' } })).value
    expect(out.components.Sprite).toEqual(existing)
    expect(Object.keys(out.components)).toEqual(['Transform', 'Sprite'])
  })
})

describe('Movement (Grid/Free/PlayerControl/AIWander)', () => {
  const movement = (components: Record<string, any>) => migrateEntity(ent(components)).value.components.Movement

  it('no controller components -> none, speed from Grid or Free', () => {
    expect(movement({ GridMovement: { speed: 80, direction: 'down' } })).toMatchObject({ controller: 'none', speed: 80 })
    expect(movement({ FreeMovement: { speed: 120 } })).toMatchObject({ controller: 'none', speed: 120 })
    expect(movement({ FreeMovement: { speed: 120 }, GridMovement: { speed: 90 } })).toMatchObject({ speed: 90 })
    expect(movement({ GridMovement: {} })).toMatchObject({ controller: 'none', speed: 100 })
  })

  it('PlayerControl -> player (isMovementLocked is dropped)', () => {
    const m = movement({ PlayerControl: { isMovementLocked: true }, GridMovement: { speed: 150 } })!
    expect(m).toEqual({ controller: 'player', speed: 150, canRun: true, wanderRadius: 3, wanderInterval: 4000, ...PATROL_FOLLOW_DEFAULTS })
  })

  it('AIWander -> wander with radius, interval and its own speed', () => {
    const m = movement({ GridMovement: { speed: 80 }, AIWander: { radius: 2, interval: 3000, speed: 60 } })!
    expect(m).toMatchObject({ controller: 'wander', speed: 60, wanderRadius: 2, wanderInterval: 3000 })
  })

  it('wander speed falls back to the movement speed; player beats wander', () => {
    expect(movement({ GridMovement: { speed: 80 }, AIWander: { radius: 4 } })).toMatchObject({ controller: 'wander', speed: 80, wanderRadius: 4, wanderInterval: 4000 })
    expect(movement({ PlayerControl: {}, AIWander: { speed: 30 } })).toMatchObject({ controller: 'player', speed: 100 })
  })

  it('values are normalised (clamped)', () => {
    expect(movement({ GridMovement: { speed: 1 } })).toMatchObject({ speed: 10 })
  })

  it('an existing Movement wins', () => {
    const existing = normalizeProps('Movement', { controller: 'wander', speed: 40 })
    expect(migrateEntity(ent({ Movement: existing, PlayerControl: {} })).value.components.Movement).toEqual(existing)
  })
})

describe('Interactable -> Event', () => {
  const state = (inter: Record<string, any>, id = 'ent-1') => migrateEntity(ent({ Interactable: inter }, { id })).value.components.Event!.states[0]

  it('message -> showText; on_interact -> an On Interact node', () => {
    const p = state({ type: 'on_interact', message: 'Hello' })
    expect(entries(p)).toEqual(['onInteract'])
    expect(commandNodes(p.graph).map((c: any) => [c.type, c.params])).toEqual([['showText', { speaker: '', text: 'Hello' }]])
  })

  it('on_step -> On Enter', () => {
    expect(entries(state({ type: 'on_step', eventKey: 'WARP' }))[0]).toBe('onEnter')
    expect(entries(state({ type: 'something-else', message: 'x' }))).toEqual(['onInteract'])
    expect(entries(state({ message: 'x' }))).toEqual(['onInteract'])
  })

  it('targetMap -> warp with TILE coordinates (as the old runtime/editor labels treat them)', () => {
    const p = state({ type: 'on_step', targetMap: 'city.json', targetX: 5, targetY: 7 })
    expect(commandNodes(p.graph)).toHaveLength(1)
    expect(commandNodes(p.graph)[0]).toMatchObject({ type: 'warp', params: { map: 'city', x: 5, y: 7, facing: '', fade: true } })
    expect(commandNodes(state({ targetMap: 'market', targetX: '2' }).graph)[0].params).toMatchObject({ map: 'market', x: 0, y: 0 })
  })

  it('eventKey -> emit', () => {
    expect(commandNodes(state({ eventKey: 'OPEN_CHEST_01' }).graph).map((c: any) => [c.type, c.params.event])).toEqual([['emit', 'OPEN_CHEST_01']])
  })

  it('several fields become several commands in the order showText, warp, emit', () => {
    const p = state({ type: 'on_interact', message: 'Bye', targetMap: 'town', targetX: 1, targetY: 2, eventKey: 'LEFT' })
    expect(commandNodes(p.graph).map((c: any) => c.type)).toEqual(['showText', 'warp', 'emit'])
  })

  it('nothing set -> an empty interact state (the Event component is kept)', () => {
    const p = state({ type: 'on_interact', message: '', eventKey: '', targetMap: '' })
    expect(commandNodes(p.graph)).toEqual([])
    expect(p.graph.nodes.map((n: any) => n.type)).toEqual(['onInteract'])
  })

  it('ids are deterministic per entity and unique within it; the result validates', () => {
    const a = migrateEntity(ent({ Interactable: { message: 'a', targetMap: 'm', eventKey: 'k' } })).value
    const b = migrateEntity(ent({ Interactable: { message: 'a', targetMap: 'm', eventKey: 'k' } })).value
    expect(JSON.stringify(a)).toBe(JSON.stringify(b))
    const other = migrateEntity(ent({ Interactable: { message: 'a', targetMap: 'm', eventKey: 'k' } }, { id: 'ent-2' })).value
    const ids = (e: any) => [e.components.Event.states[0].id, ...e.components.Event.states[0].graph.nodes.map((c: any) => c.id)]
    expect(new Set(ids(a)).size).toBe(5) // state, start, showText, warp, emit
    expect(ids(a)).not.toEqual(ids(other))
    expect(validateEntity(a, { mapIds: ['m'] }).filter((i) => i.severity === 'error')).toEqual([])
  })

  it('an existing Event wins over Interactable', () => {
    const event = normalizeProps('Event', { states: [{ id: 'p', commands: [] }] })
    const out = migrateEntity(ent({ Event: event, Interactable: { message: 'x' } })).value
    expect(out.components.Event).toEqual(event)
    expect(out.components).not.toHaveProperty('Interactable')
  })
})

describe('Transform, extras and bookkeeping', () => {
  it('keeps Transform and entity x/y in sync (Transform wins)', () => {
    const e = migrateEntity({ id: 'a', name: 'a', x: 1, y: 2, components: { Transform: { x: 64, y: 96, depth: 3 } } }).value
    expect(e).toMatchObject({ x: 64, y: 96 })
    expect(e.components.Transform).toEqual({ x: 64, y: 96, depth: 3 })
  })

  it('creates a missing Transform from entity x/y, and fills entity x/y from Transform', () => {
    const a = migrateEntity({ id: 'a', name: 'a', x: 16, y: 32, components: { Tag: { tag: 't' } } }).value
    expect(a.components.Transform).toEqual({ x: 16, y: 32, depth: 10 })
    expect(Object.keys(a.components)).toEqual(['Transform'])
    expect(a.groups).toEqual(['t'])
    const b = migrateEntity({ id: 'b', name: 'b', components: { Transform: { x: 8, y: 9, depth: 1 } } } as any).value
    expect(b).toMatchObject({ x: 8, y: 9 })
  })

  it('keeps unknown extra components and entity fields untouched, after the canonical ones', () => {
    const src = ent({ Zebra: { stripes: 3 }, SpriteView: { texture: 'a-walk' }, Tag: { tag: 'z' } }, { folder: 'f1', visible: false, custom: { a: 1 } })
    const out = migrateEntity(src).value as any
    expect(Object.keys(out.components)).toEqual(['Transform', 'Sprite', 'Zebra'])
    expect(out.groups).toEqual(['z'])
    expect(out.components.Zebra).toEqual({ stripes: 3 })
    expect(out).toMatchObject({ folder: 'f1', visible: false, custom: { a: 1 } })
  })

  it('removes every legacy component', () => {
    const all = Object.fromEntries(LEGACY_COMPONENT_TYPES.map((t) => [t, {}]))
    const src = ent(all)
    expect(listLegacyComponents(src).sort()).toEqual([...LEGACY_COMPONENT_TYPES].sort())
    const out = migrateEntity(src).value
    expect(listLegacyComponents(out)).toEqual([])
    // the Interactable's event is about its place: it gets a one-tile Area
    expect(Object.keys(out.components)).toEqual(['Transform', 'Sprite', 'Area', 'Movement', 'Event'])
  })

  it('is idempotent and returns the same object when nothing changes', () => {
    const src = ent({ SpriteView: { texture: 'player-walk' }, PlayerControl: {}, Interactable: { message: 'hi' } })
    const once = migrateEntity(src)
    expect(once.changed).toBe(true)
    const twice = migrateEntity(once.value)
    expect(twice.changed).toBe(false)
    expect(twice.value).toBe(once.value)
    const canonical = ent({ Collider: { width: 32, height: 32, offsetX: 0, offsetY: 0, isSolid: true } })
    const r = migrateEntity(canonical)
    expect(r.changed).toBe(false)
    expect(r.value).toBe(canonical)
  })

  it('never mutates (frozen input) and tolerates garbage', () => {
    const src = frozen(ent({ SpriteView: { texture: 'a-walk' }, Interactable: { message: 'm' }, AIWander: {} }))
    expect(() => migrateEntity(src)).not.toThrow()
    for (const bad of [null, undefined, 5, 'x', [], {}, { components: 4 }, { components: null }, { components: [] }]) {
      const r = migrateEntity(bad as any)
      expect(r.changed).toBe(false)
      expect(r.value).toBe(bad)
    }
    expect(() => migrateEntity(ent({ SpriteView: 5, Interactable: 'x', GridMovement: null, AIWander: [], CharacterAnimation: 7 }))).not.toThrow()
  })
})

// migrateFlatMap is migrateMap up to the schema 5 shape (layers + entities): it carries the entity migrations. The step to
// the node tree (schema 6) is tested in sceneTreeMigrate.shared.test.ts.
describe('migrateFlatMap', () => {
  it('stamps the current schemaVersion even without entities, once', () => {
    const map = { name: 'm', width: 1, height: 1, layers: [] }
    const r = migrateFlatMap(map)
    expect(r.changed).toBe(true)
    expect(r.value).toEqual({ ...map, schemaVersion: 5 })
    expect(map).not.toHaveProperty('schemaVersion')
    const again = migrateFlatMap(r.value)
    expect(again.changed).toBe(false)
    expect(again.value).toBe(r.value)
  })

  it('leaves newer schema versions alone but still migrates entities', () => {
    const r = migrateFlatMap({ schemaVersion: 99, entities: [ent({ Interactable: { message: 'x' } })] })
    expect(r.value.schemaVersion).toBe(99)
    expect(Object.keys(r.value.entities[0].components)).toContain('Event')
  })

  describe('Event commands -> graph (schemaVersion 4)', () => {
    const tree = () => [
      { id: 'c1', type: 'showText', params: { text: 'Hi' } },
      {
        id: 'c2',
        type: 'conditional',
        params: { conditions: [{ kind: 'switch', id: 's', value: true }] },
        branches: { then: [{ id: 'c3', type: 'wait', params: { ms: 5 } }], else: [] },
      },
      { id: 'c4', type: 'exitEvent', params: {} },
    ]
    const withTree = (extra: Record<string, unknown> = {}) => ({
      schemaVersion: 3,
      entities: [ent({ Event: { states: [{ id: 'st1', name: 'One', conditions: [], trigger: 'action', commands: tree(), faceOnInteract: true, solid: null, appearance: {}, ...extra }] } })],
    })

    it('turns the tree into a graph that keeps the command ids and drops `commands`', () => {
      const r = migrateFlatMap(withTree())
      const state = (r.value.entities[0].components as any).Event.states[0]
      expect(state).not.toHaveProperty('commands')
      expect(state.graph.frames).toEqual([])
      expect(state.graph.nodes.map((n: any) => n.id).sort()).toEqual(['c1', 'c2', 'c3', 'c4', expect.any(String)].sort())
      const byId = Object.fromEntries(state.graph.nodes.map((n: any) => [n.id, n]))
      expect(byId.c1.out).toEqual({ next: 'c2' })
      expect(byId.c2.out).toEqual({ then: 'c3', else: 'c4' })
      expect(byId.c3.out).toEqual({ next: 'c4' })
      expect(byId.c4.type).toBe('end') // exitEvent
      // the old `action` trigger is the event node the graph starts from (schema 10), in place of `start`
      expect(entryOf(state)).toMatchObject({ type: 'onInteract', out: { next: 'c1' } })
      expect(state.graph.nodes.some((n: any) => n.type === 'start')).toBe(false)
    })

    it('is deterministic (same start id) and idempotent', () => {
      const a = migrateFlatMap(withTree()).value
      const b = migrateFlatMap(withTree()).value
      expect(JSON.stringify(a)).toBe(JSON.stringify(b))
      const again = migrateFlatMap(a)
      expect(again.changed).toBe(false)
      expect(again.value).toBe(a)
    })

    it('every migrated graph validates without errors', () => {
      const e = migrateFlatMap(withTree()).value.entities[0]
      expect(validateEntity(e).filter((i) => i.severity === 'error')).toEqual([])
    })

    it('leaves states that already have a graph, and still removes nothing else', () => {
      const graph = { nodes: [{ id: 's', type: 'start', params: {}, out: {}, x: 0, y: 0 }], frames: [] }
      const r = migrateFlatMap({ schemaVersion: 3, entities: [ent({ Event: { states: [{ id: 'g', name: 'G', conditions: [], trigger: 'action', graph, faceOnInteract: true, solid: null, appearance: {} }] } })] })
      // the graph is kept; only its `start` became the On Interact node (same id and place)
      expect((r.value.entities[0].components as any).Event.states[0].graph.nodes.map((n: any) => [n.id, n.type, n.x, n.y])).toEqual([['s', 'onInteract', 0, 0]])
    })

    it('skips junk entries of the tree instead of failing', () => {
      const messy = withTree()
      ;(messy.entities[0].components as any).Event.states[0].commands = [null, 5, { type: 'wait' }, { id: 'ok', type: 'wait', params: { ms: 1 } }]
      const state = (migrateFlatMap(messy).value.entities[0].components as any).Event.states[0]
      expect(state.graph.nodes.filter((n: any) => n.type === 'wait').map((n: any) => n.id)).toEqual(['ok'])
    })

    it('does not mutate its input', () => {
      const input = withTree()
      const before = structuredClone(input)
      migrateFlatMap(input)
      expect(input).toEqual(before)
    })
  })

  describe('Event triggers -> start kind + blocks (schemaVersion 5)', () => {
    const withTrigger = (trigger: string, extra: Record<string, unknown> = {}) => ({
      schemaVersion: 4,
      entities: [ent({ Event: { states: [{ id: 's1', name: 'S', conditions: [], trigger, graph: { nodes: [{ id: 's', type: 'start', params: {}, out: {}, x: 0, y: 0 }], frames: [] }, faceOnInteract: true, solid: null, appearance: {}, ...extra }] } })],
    })
    const stateOf = (map: any) => map.value.entities[0].components.Event.states[0]

    it.each([
      ['action', 'onInteract', { blocks: true }],
      ['playerTouch', 'onEnter', { who: 'player', blocks: true }],
      ['eventTouch', 'onEnter', { who: 'character', blocks: true }],
      ['autorun', 'onActivated', { blocks: true, repeat: true }],
      ['parallel', 'onActivated', { blocks: false, repeat: true }],
    ])('%s keeps its behaviour, now as the event node %s', (old, type, params) => {
      const r = migrateFlatMap(withTrigger(old))
      expect(r.changed).toBe(true)
      expect(stateOf(r)).not.toHaveProperty('trigger')
      expect(entryOf(stateOf(r))).toMatchObject({ id: 's', type, params })
      expect(r.value.schemaVersion).toBe(5)
    })

    it('only autorun and parallel get `repeat`', () => {
      expect(entryOf(stateOf(migrateFlatMap(withTrigger('action')))).params).not.toHaveProperty('repeat')
      expect(entryOf(stateOf(migrateFlatMap(withTrigger('playerTouch')))).params).not.toHaveProperty('repeat')
    })

    it('is idempotent and returns already migrated maps by reference', () => {
      const first = migrateFlatMap(withTrigger('autorun'))
      const again = migrateFlatMap(first.value)
      expect(again.changed).toBe(false)
      expect(again.value).toBe(first.value)
    })

    it('keeps a `blocks` the state already carries, and the settings of the newer start kinds', () => {
      expect(entryOf(stateOf(migrateFlatMap(withTrigger('action', { blocks: false })))).params.blocks).toBe(false)
      const timer = migrateFlatMap({ ...withTrigger('timer', { blocks: false, interval: 2 }), schemaVersion: 5 })
      expect(entryOf(stateOf(timer))).toMatchObject({ type: 'onTimer', params: { interval: 2, blocks: false, repeat: true } })
    })

    it('normalizeEventProps upgrades old names too (data that skipped the migration)', () => {
      const props = normalizeEventProps({ states: [{ id: 'a', trigger: 'parallel' }, { id: 'b', trigger: 'nonsense' }] })
      expect(entryOf(props.states[0])).toMatchObject({ type: 'onActivated', params: { blocks: false, repeat: true } })
      expect(entryOf(props.states[1])).toMatchObject({ type: 'onInteract', params: { blocks: true } })
    })

    it('normalizeEventProps carries the start settings into the event node, clamped, and drops junk', () => {
      const s = normalizeEventProps({ states: [{ id: 'a', trigger: 'playerNear', range: 99, lineOfSight: true, interval: -3, priority: 0, mustFace: false }] }).states[0]
      expect(entryOf(s)).toMatchObject({ type: 'onNear', params: { blocks: false, range: 16, lineOfSight: true } })
      expect(entryOf(s).params).not.toHaveProperty('interval')
      expect(entryOf(s).params).not.toHaveProperty('mustFace')
      expect(s).not.toHaveProperty('trigger')
    })
  })

  describe('Event pages -> states (schemaVersion 3)', () => {
    const page = { id: 'p1', name: 'Page 1', conditions: [], trigger: 'interact', blocks: true, graph: { nodes: [{ id: 's', type: 'start', params: {}, out: {}, x: 0, y: 0 }], frames: [] }, faceOnInteract: true, solid: null, appearance: {} }

    it('renames the Event component list and leaves everything else alone', () => {
      const r = migrateFlatMap({ schemaVersion: 2, entities: [ent({ Event: { pages: [page] }, Tag: { tag: 'npc' } })] })
      expect(r.changed).toBe(true)
      expect(r.value.schemaVersion).toBe(5)
      const components = r.value.entities[0].components as Record<string, any>
      expect(Object.keys(components.Event)).toEqual(['states'])
      expect(components.Event.states[0]).toMatchObject({ id: 'p1', name: 'Page 1', conditions: [], solid: null, appearance: {} })
      expect(entries(components.Event.states[0])).toEqual(['onInteract'])
      // and the Tag became a group (schema 10)
      expect(components.Tag).toBeUndefined()
      expect((r.value.entities[0] as any).groups).toEqual(['npc'])
    })

    it('is idempotent and keeps already migrated maps by reference', () => {
      const first = migrateFlatMap({ schemaVersion: 2, entities: [ent({ Event: { pages: [page] } })] })
      const again = migrateFlatMap(first.value)
      expect(again.changed).toBe(false)
      expect(again.value).toBe(first.value)
    })

    it('prefers an existing states list and drops the stale pages key', () => {
      const r = migrateFlatMap({ schemaVersion: 2, entities: [ent({ Event: { pages: [{ ...page, id: 'old' }], states: [page] } })] })
      const ev = (r.value.entities[0].components as Record<string, any>).Event
      expect(Object.keys(ev)).toEqual(['states'])
      expect(ev.states.map((st: any) => st.id)).toEqual(['p1'])
    })

    it('normalizes un-migrated props that still use pages', () => {
      expect(normalizeEventProps({ pages: [page] }).states[0].id).toBe('p1')
    })
  })

  it('keeps unchanged entities by reference, ignores non-object entries and non-object maps', () => {
    const keep = ent({})
    const r = migrateFlatMap({ schemaVersion: 2, entities: [keep, 7, null, ent({ GridMovement: {} })] })
    expect(r.value.entities[0]).toBe(keep)
    expect(r.value.entities[1]).toBe(7)
    expect(r.value.entities[2]).toBeNull()
    expect(r.changed).toBe(true)
    expect(migrateFlatMap(null as any)).toEqual({ value: null, changed: false })
    expect(migrateFlatMap([] as any).changed).toBe(false)
  })

  it('works on frozen maps', () => {
    const map = frozen({ name: 'm', width: 1, height: 1, layers: [], entities: [ent({ SpriteView: { texture: 'a-walk' } })] })
    expect(() => migrateFlatMap(map)).not.toThrow()
  })
})

describe('Sight (phase 2)', () => {
  it('is kept by the migration (also beside legacy components that make it rewrite the bag), and migrating again changes nothing', () => {
    const once = migrateEntity(ent({ Sight: { range: 3 }, GridMovement: { speed: 80 }, Event: { states: [] } })).value
    expect(once.components.Sight).toEqual({ range: 3 })
    expect(Object.keys(once.components)).toEqual(['Transform', 'Movement', 'Sight', 'Event'])
    expect(migrateEntity(once).changed).toBe(false)
  })
})
