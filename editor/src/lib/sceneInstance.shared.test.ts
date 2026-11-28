/* eslint-disable @typescript-eslint/no-explicit-any -- loose node fixtures */
import { describe, expect, it } from 'vitest'
import {
  applyPatch,
  diffOverride,
  expandInstance,
  expandTree,
  makeLocal,
  overriddenPaths,
  revertOverride,
  setOverride,
  type SceneResolver,
} from '../../../shared/sceneInstance'
import { cleanSceneFile, inheritedScene, instanceOf, isValidSceneId, newSceneId, sceneFromNode, type SceneFile } from '../../../shared/scenes'
import { walk, type InstanceNode, type SceneNode } from '../../../shared/sceneTree'

const lamp = (): SceneNode => ({
  id: 'lamp',
  type: 'entity',
  name: 'Lamp',
  x: 0,
  y: 0,
  components: { Transform: { x: 0, y: 0, depth: 20 }, Movement: { controller: 'wander', speed: 1 }, Event: { target: 'lamp-sprite' } },
  children: [
    { id: 'lamp-sprite', type: 'picture', name: 'Glow', x: 0, y: 0, graphicId: 'a.png', children: [] },
    { id: 'lamp-area', type: 'area', name: 'Area', cells: { '0,0': { group: 'lamp-tiles' } }, children: [{ id: 'lamp-tiles', type: 'collisionTiles', name: 'Tiles' }] },
  ],
} as any)

const file = (root: SceneNode): SceneFile => ({ schemaVersion: 12, kind: 'node', root })
const library = (files: Record<string, SceneFile>): SceneResolver => (id) => files[id]
const inst = (id: string, scene: string, extra: Partial<InstanceNode> = {}): InstanceNode => ({ id, type: 'instance', name: id, scene, ...extra })

describe('expandInstance', () => {
  const resolve = library({ lamp: file(lamp()) })

  it('puts the scene at the anchor with prefixed ids and mapped references', () => {
    const { node, problems } = expandInstance(inst('i1', 'lamp', { x: 64, y: 96, name: 'Lamp A' }), resolve)
    expect(problems).toEqual([])
    expect(node).toMatchObject({ id: 'i1', name: 'Lamp A', x: 64, y: 96 })
    const ids = walk([node]).map((e) => e.node.id)
    expect(ids).toEqual(['i1', 'i1/lamp-sprite', 'i1/lamp-area', 'i1/lamp-tiles'])
    const e = node as any
    expect(e.components.Transform).toMatchObject({ x: 64, y: 96 })
    expect(e.components.Event.target).toBe('i1/lamp-sprite')
    expect(e.children[1].cells['0,0'].group).toBe('i1/lamp-tiles')
    expect(e.children[0]).toMatchObject({ x: 64, y: 96 })
  })

  it('keeps a Script component and maps scene ids inside its props', () => {
    const scripted: any = { ...lamp(), components: { Transform: { x: 0, y: 0, depth: 20 }, Script: { script: 'door', props: { glow: 'lamp-sprite', speed: 3 } } } }
    const { node } = expandInstance(inst('i1', 's', { x: 32, y: 32 }), library({ s: file(scripted) }))
    expect((node as any).components.Script).toEqual({ script: 'door', props: { glow: 'i1/lamp-sprite', speed: 3 } })
  })

  it('applies overrides as a sparse deep patch (null removes)', () => {
    const { node } = expandInstance(inst('i1', 'lamp', { overrides: { lamp: { components: { Movement: { speed: 3 } } }, 'lamp-sprite': { name: 'Bright', graphicId: null } } }), resolve)
    const e = node as any
    expect(e.components.Movement).toEqual({ controller: 'wander', speed: 3 })
    expect(e.children[0].name).toBe('Bright')
    expect(e.children[0].graphicId).toBeUndefined()
  })

  it('appends added nodes under the node they were added to, with their own ids', () => {
    const extra: SceneNode = { id: 'mine', type: 'picture', name: 'Extra', x: 5, y: 5, assetId: 'x', children: [] } as any
    const { node } = expandInstance(inst('i1', 'lamp', { x: 32, y: 32, added: { 'lamp-area': [extra] } }), resolve)
    const area = (node as any).children[1]
    expect(area.children.map((c: any) => c.id)).toEqual(['i1/lamp-tiles', 'mine'])
    expect(area.children[1]).toMatchObject({ x: 5, y: 5 })
  })

  it('turns the scene around its anchor', () => {
    const scene = file({ id: 'r', type: 'group', name: 'R', x: 0, y: 0, children: [{ id: 'p', type: 'picture', name: 'P', x: 10, y: 0, assetId: 'a', children: [] }] } as any)
    const { node } = expandInstance(inst('i', 's', { x: 100, y: 100, rotation: 90 }), library({ s: scene }))
    expect((node as any).children[0]).toMatchObject({ x: 100, y: 110 })
  })

  it('reports a missing scene and expands to an empty Node', () => {
    const { node, problems } = expandInstance(inst('i1', 'nope', { x: 8, y: 8 }), resolve)
    expect(problems).toEqual([expect.objectContaining({ code: 'missing-scene', nodeId: 'i1', scene: 'nope' })])
    expect(node).toMatchObject({ type: 'group', id: 'i1', children: [] })
  })

  it('nests instances: ids nest, overrides reach into the inner one', () => {
    const outer = file({ id: 'house', type: 'group', name: 'House', x: 0, y: 0, children: [inst('lamp1', 'lamp', { x: 32, y: 32 }) as any] } as any)
    const r = library({ lamp: file(lamp()), house: outer })
    const { node } = expandInstance(inst('h', 'house', { x: 320, y: 0, overrides: { 'lamp1/lamp-sprite': { name: 'Porch glow' }, lamp1: { components: { Movement: { speed: 4 } } } } }), r)
    const ids = walk([node]).map((e) => e.node.id)
    expect(ids).toEqual(['h', 'h/lamp1', 'h/lamp1/lamp-sprite', 'h/lamp1/lamp-area', 'h/lamp1/lamp-tiles'])
    expect((node as any).children[0]).toMatchObject({ name: 'lamp1', x: 352, y: 32 })
    expect((node as any).children[0].components.Movement.speed).toBe(4)
    expect((node as any).children[0].children[0].name).toBe('Porch glow')
    expect((node as any).children[0].components.Event.target).toBe('h/lamp1/lamp-sprite')
  })

  it('inherits through a chain of three scenes: each level changes only what it overrides', () => {
    const base = file(lamp())
    const mid = inheritedScene('lamp', 'mid-root', 'Red lamp')
    ;(mid.root as InstanceNode).overrides = { lamp: { components: { Movement: { speed: 2 } } } }
    const top = inheritedScene('mid', 'top-root', 'Fast red lamp')
    ;(top.root as InstanceNode).overrides = { 'mid-root/lamp-sprite': { name: 'Red glow' } }
    const r = library({ lamp: base, mid, top })
    const { node, problems } = expandInstance(inst('x', 'top', { x: 32, y: 32 }), r)
    expect(problems).toEqual([])
    expect(walk([node]).map((e) => e.node.id)).toEqual(['x', 'x/top-root/mid-root/lamp-sprite', 'x/top-root/mid-root/lamp-area', 'x/top-root/mid-root/lamp-tiles'].map((id) => id))
    expect((node as any).components.Movement.speed).toBe(2)
    expect((node as any).children[0].name).toBe('Red glow')
    expect((node as any).components.Event.target).toBe('x/top-root/mid-root/lamp-sprite')
  })

  it('refuses a scene that instances itself, directly or through another', () => {
    const a = inheritedScene('a', 'ra', 'A')
    expect(expandInstance(inst('i', 'a'), library({ a })).problems[0]).toMatchObject({ code: 'scene-cycle' })
    const b = file({ id: 'rb', type: 'group', name: 'B', children: [inst('inside', 'c') as any] } as any)
    const c = file({ id: 'rc', type: 'group', name: 'C', children: [inst('back', 'b') as any] } as any)
    const { problems, node } = expandInstance(inst('i', 'b'), library({ b, c }))
    expect(problems.map((p) => p.code)).toEqual(['scene-cycle'])
    expect(walk([node]).length).toBeGreaterThan(0)
  })

  it('caches per instance and scene, and re-expands when a scene (even a nested one) changes', () => {
    const base = file(lamp())
    const mid = inheritedScene('lamp', 'mid-root', 'M')
    const files: Record<string, SceneFile> = { lamp: base, mid }
    const i = inst('x', 'mid')
    const first = expandInstance(i, library(files))
    expect(expandInstance(i, library(files))).toBe(first)
    files.lamp = file({ ...(lamp() as any), name: 'Renamed' })
    const second = expandInstance(i, library(files))
    expect(second).not.toBe(first)
  })
})

describe('expandTree', () => {
  const resolve = library({ lamp: file(lamp()) })

  it('returns the very same tree when there is no instance, and shares what did not change', () => {
    const nodes: SceneNode[] = [{ id: 'g', type: 'group', name: 'G', children: [] } as any]
    expect(expandTree(nodes, resolve).nodes).toBe(nodes)
    const plain = { id: 'p', type: 'group', name: 'P', children: [] } as any
    const tree: SceneNode[] = [plain, { id: 'g2', type: 'group', name: 'G2', children: [inst('i', 'lamp', { x: 32, y: 32 })] } as any]
    const out = expandTree(tree, resolve)
    expect(out.nodes[0]).toBe(plain)
    expect(out.owners.get('i/lamp-sprite')).toBe('i')
    expect(out.owners.get('i')).toBe('i')
    expect(out.instances.get('i')).toBe((tree[1] as any).children[0])
    expect(expandTree(tree, resolve)).toBe(out)
  })
})

describe('overrides', () => {
  const resolve = library({ lamp: file(lamp()) })

  it('setOverride stores only what differs from the scene; restoring it removes the override', () => {
    const i = inst('i', 'lamp', { x: 32, y: 32 })
    const { node } = expandInstance(i, resolve)
    const edited = { ...(node as any), components: { ...(node as any).components, Movement: { controller: 'wander', speed: 5 } } }
    const withOverride = setOverride(i, edited, resolve)
    expect(withOverride.overrides).toEqual({ lamp: { components: { Movement: { speed: 5 } } } })
    expect(overriddenPaths(withOverride, 'i', resolve)).toEqual(['components.Movement.speed'])
    const sprite = (expandInstance(withOverride, resolve).node as any).children[0]
    const named = setOverride(withOverride, { ...sprite, name: 'Glow 2' }, resolve)
    expect(named.overrides).toMatchObject({ 'lamp-sprite': { name: 'Glow 2' } })
    const back = setOverride(withOverride, expandInstance(i, resolve).node, resolve)
    expect(back.overrides).toBeUndefined()
    expect(setOverride(i, { ...(node as any), id: 'other' }, resolve)).toBe(i)
  })

  it('revertOverride removes one property or a whole node', () => {
    const i = inst('i', 'lamp', { overrides: { lamp: { name: 'x', components: { Movement: { speed: 5 } } }, 'lamp-sprite': { name: 'y' } } })
    const one = revertOverride(i, 'i', resolve, 'components.Movement.speed')
    expect(one.overrides).toEqual({ lamp: { name: 'x' }, 'lamp-sprite': { name: 'y' } })
    expect(revertOverride(one, 'i/lamp-sprite', resolve).overrides).toEqual({ lamp: { name: 'x' } })
    expect(revertOverride(revertOverride(one, 'i', resolve), 'i/lamp-sprite', resolve).overrides).toBeUndefined()
    expect(revertOverride(i, 'i/lamp-area', resolve)).toBe(i)
  })

  it('diffOverride and applyPatch round-trip', () => {
    const a: any = { id: 'a', type: 'entity', name: 'A', x: 1, y: 2, components: { Movement: { speed: 1, controller: 'wander' } }, children: [] }
    const b: any = { ...a, x: 9, components: { Movement: { speed: 1, controller: 'none' } }, groups: ['g'] }
    const patch = diffOverride(a, b)
    expect(patch).toEqual({ x: 9, components: { Movement: { controller: 'none' } }, groups: ['g'] })
    expect(applyPatch(a, patch)).toEqual(b)
    expect(diffOverride(a, a)).toBeUndefined()
    expect(applyPatch(a, undefined)).toBe(a)
  })

  it('makeLocal bakes the expansion into plain nodes, the root keeping the instance id, the rest fresh ids and references', () => {
    let n = 0
    const local: any = makeLocal(inst('i', 'lamp', { x: 32, y: 32, name: 'Mine', overrides: { lamp: { components: { Movement: { speed: 7 } } } } }), resolve, () => `n${++n}`)
    expect(local).toMatchObject({ type: 'entity', name: 'Mine', id: 'i', x: 32, y: 32 })
    expect(local.components.Movement.speed).toBe(7)
    expect(local.components.Event.target).toBe(local.children[0].id)
    expect(walk(local.children).every((e) => e.node.type !== 'instance' && /^n\d+$/.test(e.node.id))).toBe(true)
  })
})

describe('scene files', () => {
  it('cleans a scene read from disk and refuses junk', () => {
    expect(cleanSceneFile(null)).toBeNull()
    expect(cleanSceneFile({ root: { type: 'group' } })).toBeNull()
    const f = cleanSceneFile({ kind: 'node', schemaVersion: 12, description: 'd', root: { id: 'r', type: 'group', name: 'R', children: [] } })!
    expect(f).toMatchObject({ kind: 'node', description: 'd', root: { id: 'r', type: 'group' } })
  })

  it('keeps an instance root (inherited scene) through cleaning', () => {
    const f = cleanSceneFile(inheritedScene('lamp', 'r', 'Inherited'))!
    expect(f.root).toMatchObject({ type: 'instance', scene: 'lamp' })
  })

  it('makes scene ids and a scene from a node placed at the origin', () => {
    expect(isValidSceneId('npcs/villager')).toBe(true)
    expect(isValidSceneId('../x')).toBe(false)
    expect(isValidSceneId('a//b')).toBe(false)
    expect(newSceneId('Town / NPCs', 'Old Man!', ['town/npcs/old-man'])).toBe('town/npcs/old-man-2')
    const placed: any = { id: 'n', type: 'group', name: 'N', x: 96, y: 64, locked: true, children: [{ id: 'p', type: 'picture', name: 'P', x: 100, y: 70, assetId: 'a', children: [] }] }
    const f = sceneFromNode(placed, 'Thing')
    expect(f.root).toMatchObject({ name: 'Thing', x: 0, y: 0 })
    expect((f.root as any).locked).toBeUndefined()
    expect((f.root as any).children[0]).toMatchObject({ x: 4, y: 6 })
    // An entity's Transform goes to the origin with its anchor (it would keep the map position otherwise).
    const npc: any = { id: 'e', type: 'entity', name: 'E', x: 464, y: 288, components: { Transform: { x: 464, y: 288, depth: 20 } }, children: [] }
    expect((sceneFromNode(npc, 'Npc').root as any).components.Transform).toMatchObject({ x: 0, y: 0, depth: 20 })
    expect(instanceOf('a/b', 'i', 'I', 3, 4)).toEqual({ id: 'i', type: 'instance', name: 'I', scene: 'a/b', x: 3, y: 4 })
  })
})
