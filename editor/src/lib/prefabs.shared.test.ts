/* eslint-disable @typescript-eslint/no-explicit-any -- loose node fixtures */
import { describe, expect, it } from 'vitest'
import { builtInPrefabs, cleanFolder, cleanPrefabsFile, movePrefabFolder, placePrefab, prefabFolders, prefabFromNode, prefabId, prefabTree, searchPrefabs } from '../../../shared/prefabs'
import { componentsOfEntity } from '../../../shared/sceneEntity'
import { walk, type SceneNode } from '../../../shared/sceneTree'
import { entryNodes } from '../../../shared/engine/graph'

const ids = () => {
  let n = 0
  return () => `id${++n}`
}

describe('prefabs', () => {
  it('turns the built-in prefabs into node trees with their anchor at the origin', () => {
    const list = builtInPrefabs()
    const npc = list.find((p) => p.id === 'npc')!
    expect(npc.node).toMatchObject({ type: 'entity', x: 0, y: 0 })
    expect(componentsOfEntity(npc.node as any).Sprite).toBeDefined()
    expect(new Set(list.map((p) => p.id)).size).toBe(list.length)
  })

  it('cleans a file read from disk: unusable and repeated entries are left out', () => {
    const node = { id: 'n', type: 'group', name: 'N', children: [] }
    const clean = cleanPrefabsFile({ prefabs: [{ id: 'a', name: 'A', node }, { id: 'a', name: 'again', node }, { id: 'b', node }, { name: 'no id', node }, { id: 'c', name: 'C' }, 7] })
    expect(clean.prefabs.map((p) => [p.id, p.name])).toEqual([
      ['a', 'A'],
      ['b', 'b'],
    ])
    expect(cleanPrefabsFile(null)).toEqual({ prefabs: [] })
  })

  it('makes ids from names, free among the taken ones', () => {
    expect(prefabId('Big Tree!', [])).toBe('big-tree')
    expect(prefabId('Big Tree', ['big-tree', 'big-tree-2'])).toBe('big-tree-3')
    expect(prefabId('???', [])).toBe('prefab')
  })

  it('saves a tree moved to the origin without its lock, open state or prefab link, and places it back anywhere with new ids', () => {
    const tree: SceneNode = {
      id: 'house', type: 'group', name: 'House', x: 100, y: 200, locked: true, collapsed: true, prefab: 'old',
      children: [{ id: 'door', type: 'picture', name: 'Door', x: 110, y: 200, children: [] }],
    } as any
    const prefab = prefabFromNode(tree, 'house', 'House')
    expect(prefab.node).toMatchObject({ x: 0, y: 0, name: 'House' })
    expect(prefab.node).not.toHaveProperty('locked')
    expect(prefab.node).not.toHaveProperty('collapsed')
    expect(prefab.node).not.toHaveProperty('prefab')
    expect((prefab.node as any).children[0]).toMatchObject({ x: 10, y: 0 })

    const placed = placePrefab(prefab, 32, 64, ids()) as any
    expect(placed).toMatchObject({ type: 'group', x: 32, y: 64, prefab: 'house', name: 'House' })
    expect(placed.children[0]).toMatchObject({ x: 42, y: 64 })
    expect(walk([placed]).map((e) => e.node.id)).toEqual(['id1', 'id2'])
  })
})

describe('prefab folders and search', () => {
  const p = (id: string, folder?: string, description?: string) => ({ id, name: id, ...(folder ? { folder } : {}), ...(description ? { description } : {}), node: { id, type: 'group', name: id, children: [] } as SceneNode })

  it('cleans folder paths and keeps them through the file', () => {
    expect(cleanFolder(' Buildings / /Poke/ ')).toBe('Buildings/Poke')
    expect(cleanFolder('  ')).toBeUndefined()
    expect(cleanPrefabsFile({ prefabs: [{ ...p('a'), folder: 'X/ Y' }] }).prefabs[0].folder).toBe('X/Y')
    expect(prefabFromNode(p('a').node, 'a', 'a', { folder: '/' })).not.toHaveProperty('folder')
  })

  it('builds a sorted folder tree and the list of folders', () => {
    const list = [p('mart', 'Buildings/Poke'), p('house 10', 'Buildings'), p('house 2', 'Buildings'), p('sign'), p('gym', 'Buildings/Poke')]
    const tree = prefabTree(list)
    expect(tree.prefabs.map((x) => x.id)).toEqual(['sign'])
    expect(tree.folders.map((f) => f.path)).toEqual(['Buildings'])
    expect(tree.folders[0].prefabs.map((x) => x.id)).toEqual(['house 2', 'house 10'])
    expect(tree.folders[0].folders[0]).toMatchObject({ name: 'Poke', path: 'Buildings/Poke' })
    expect(tree.folders[0].folders[0].prefabs.map((x) => x.id)).toEqual(['gym', 'mart'])
    expect(prefabFolders(list)).toEqual(['Buildings', 'Buildings/Poke'])
  })

  it('searches name, folder and description, name hits first', () => {
    const list = [p('door', 'Entities', 'a warp to a poke centre'), p('poke centre', 'Buildings/Poke'), p('gym', 'Buildings/Poke')]
    expect(searchPrefabs(list, 'poke').map((x) => x.id)).toEqual(['poke centre', 'door', 'gym'])
    expect(searchPrefabs(list, 'POKE gym').map((x) => x.id)).toEqual(['gym'])
    expect(searchPrefabs(list, '')).toHaveLength(3)
  })

  it('moves a folder with what is below it', () => {
    const list = [p('a', 'Old'), p('b', 'Old/Sub'), p('c', 'Older')]
    expect(movePrefabFolder(list, 'Old', 'New/Place').map((x) => x.folder)).toEqual(['New/Place', 'New/Place/Sub', 'Older'])
    expect(movePrefabFolder(list, 'Old', '').map((x) => x.folder)).toEqual([undefined, 'Sub', 'Older'])
  })
})

describe('the Tile Event prefab', () => {
  it('is an Area of one painted tile on the anchor, with an event the player steps on', () => {
    const te = builtInPrefabs().find((p) => p.id === 'tile-event')!
    expect(te.folder).toBe('Entities')
    const placed = placePrefab(te, 5 * 32 + 16, 4 * 32, ids()) as any
    const area = placed.children.find((c: SceneNode) => c.type === 'area')
    expect(Object.keys(area.cells)).toEqual(['0,0'])
    expect(area.children.map((c: SceneNode) => c.type)).toEqual(['collisionTiles'])
    // The cell names its tiles item by the placed (new) id.
    expect(area.cells['0,0'].group).toBe(area.children[0].id)
    const bag = componentsOfEntity(placed) as any
    expect(entryNodes(bag.Event.states[0].graph).map((n) => [n.type, n.params.who])).toEqual([['onEnter', 'player']])
    expect((bag.Area ?? bag.Collider).areas[0].cells).toEqual([[0, 0]])
  })
})

describe('the Building Door prefab', () => {
  it('is solid with an Area, and walking onto or into it plays "open" and warps', () => {
    const door = builtInPrefabs().find((p) => p.id === 'building-door')!
    const types = (door.node as any).children.map((c: SceneNode) => c.type)
    expect(types).toEqual(expect.arrayContaining(['animatedSprite', 'body', 'area', 'event']))
    const bag = componentsOfEntity(door.node as any) as any
    expect(bag.Collider.isSolid).toBe(true)
    const graph = bag.Event.states[0].graph
    expect(entryNodes(graph).map((n) => n.type).sort()).toEqual(['onBump', 'onEnter'])
    const next = (id: string) => graph.nodes.find((n: any) => n.id === id)
    const first = next(entryNodes(graph)[0].out.next)
    expect(first).toMatchObject({ type: 'playAnimation', params: { animation: 'open', wait: true } })
    expect(next(first.out.next).type).toBe('warp')
  })
})
