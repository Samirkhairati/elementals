/* eslint-disable @typescript-eslint/no-explicit-any -- loose node fixtures */
import { describe, expect, it } from 'vitest'
import { makeInstanceLocal, onInstanceRemovalRefused, refusedRemovalText, replaceWithInstance, revertAllOverrides, routeInstanceEdits, setEditable } from './instanceEdits'
import { expandInstance } from '../../../shared/sceneInstance'
import { patchNode, renameNode } from './sceneOps'
import { setSceneResolver } from './sceneIndex'
import { findNode, removeNodes, type InstanceNode, type SceneNode } from '../../../shared/sceneTree'
import type { SceneFile } from '../../../shared/scenes'

const lamp: any = {
  id: 'lamp',
  type: 'entity',
  name: 'Lamp',
  x: 0,
  y: 0,
  components: { Transform: { x: 0, y: 0, depth: 20 }, Movement: { controller: 'wander', speed: 20 } },
  children: [{ id: 'glow', type: 'picture', name: 'Glow', x: 10, y: 0, graphicId: 'a.png', children: [] }],
}
const files: Record<string, SceneFile> = { lamp: { schemaVersion: 12, kind: 'node', root: lamp } }
const resolve = (id: string) => files[id]
const inst = (extra: Partial<InstanceNode> = {}): InstanceNode => ({ id: 'i', type: 'instance', name: 'L', scene: 'lamp', x: 100, y: 50, ...extra })

setSceneResolver(resolve)

describe('instance edits', () => {
  it('an edit of an owned child becomes an override in the scene space', () => {
    const tree: SceneNode[] = [inst({ editable: true })]
    const next = routeInstanceEdits(tree, (n) => patchNode(n, 'i/glow', { x: 130, name: 'Big glow' }), resolve)
    expect((next[0] as InstanceNode).overrides).toEqual({ glow: { name: 'Big glow', x: 30 } })
    expect(next[0]).toMatchObject({ x: 100, y: 50 })
  })

  it('an edit of the root that is not an instance field becomes an override, the anchor stays the instance', () => {
    const tree: SceneNode[] = [inst()]
    const next = routeInstanceEdits(tree, (n) => patchNode(n, 'i', { components: { Transform: { x: 100, y: 50, depth: 20 }, Movement: { controller: 'wander', speed: 40 } } }), resolve)
    const i = next[0] as InstanceNode
    expect(i.overrides).toEqual({ lamp: { components: { Movement: { speed: 40 } } } })
    expect(Object.keys(i).sort()).toEqual(['id', 'name', 'overrides', 'scene', 'type', 'x', 'y'])
  })

  it('renaming the instance row changes the instance only', () => {
    const next = routeInstanceEdits([inst()], (n) => renameNode(n, 'i', 'Porch'), resolve)
    expect(next[0]).toMatchObject({ name: 'Porch' })
    expect((next[0] as InstanceNode).overrides).toBeUndefined()
  })

  it('an edit that notes the ids it made notes the stored ones', () => {
    const tree: SceneNode[] = [inst(), { id: 'g', type: 'group', name: 'G', children: [] } as any]
    let n = 0
    let made = ''
    const next = routeInstanceEdits(tree, (nodes) => {
      made = `copy-${++n}`
      return [...nodes, { id: made, type: 'group', name: 'Copy', children: [] } as any]
    }, resolve)
    expect(next.map((x) => x.id)).toEqual(['i', 'g', made])
  })

  it('works on a tree with no instance exactly like the plain edit', () => {
    const tree: SceneNode[] = [{ id: 'g', type: 'group', name: 'G', children: [] } as any]
    const out = routeInstanceEdits(tree, (n) => renameNode(n, 'g', 'H'), resolve)
    expect((out[0] as any).name).toBe('H')
    expect(routeInstanceEdits(tree, (n) => n, resolve)).toBe(tree)
  })

  it('toggles editable, reverts all, makes local and replaces a branch by an instance', () => {
    let tree: SceneNode[] = [inst({ overrides: { lamp: { name: 'x' } } })]
    expect((setEditable(tree, 'i', true)[0] as InstanceNode).editable).toBe(true)
    expect((revertAllOverrides(tree, 'i')[0] as InstanceNode).overrides).toBeUndefined()
    let n = 0
    const local = makeInstanceLocal(tree, 'i', () => `n${++n}`, resolve)
    expect(local[0]).toMatchObject({ type: 'entity', id: 'i', prefab: 'lamp', x: 100, y: 50 })
    expect(findNode(local, 'n1')).toBeTruthy()
    tree = [{ id: 'g', type: 'group', name: 'Branch', x: 64, y: 32, children: [] } as any]
    const replaced = replaceWithInstance(tree, 'g', 'lamp', () => 'new')
    expect(replaced[0]).toMatchObject({ type: 'instance', scene: 'lamp', x: 64, y: 32, name: 'Branch' })
    expect(expandInstance(replaced[0] as InstanceNode, resolve).node).toMatchObject({ x: 64, y: 32 })
  })
})

describe('removing what an instance owns', () => {
  it('keeps the scene node and reports the refusal', () => {
    const seen: string[] = []
    const stop = onInstanceRemovalRefused((r) => seen.push(refusedRemovalText(r)))
    const tree: SceneNode[] = [inst({ editable: true })]
    const next = routeInstanceEdits(tree, (n) => removeNodes(n, ['i/glow']), resolve)
    stop()
    expect(next).toEqual(tree)
    expect(seen).toEqual(['"L" is an instance of the scene "lamp": "Glow" cannot be removed here. Change the scene, or Make Local first.'])
    // Deleting the instance itself is not a refusal.
    const gone: string[] = []
    const stop2 = onInstanceRemovalRefused((r) => gone.push(r.instance.id))
    expect(routeInstanceEdits(tree, (n) => removeNodes(n, ['i']), resolve)).toEqual([])
    stop2()
    expect(gone).toEqual([])
  })
})
