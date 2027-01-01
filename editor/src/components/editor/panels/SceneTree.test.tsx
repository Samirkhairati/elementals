/* eslint-disable @typescript-eslint/no-explicit-any -- tests build loose node trees */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, createEvent, fireEvent, screen, within } from '@testing-library/react'
import { useEditorClipboard } from '@/store/editorClipboard'
import { polygonEditStore } from '@/lib/polygonEditStore'
import { canvasToolStore } from '@/lib/canvasTools'
import { makeEntity, makeGroup, makeImageLayer, makeLayer, makeMap, makePicture } from '@/test/helpers'
import { renderWithScene } from '@/test/sceneHarness'
import type { SceneNode } from '../../../../../shared/sceneTree'
import { findNode } from '../../../../../shared/sceneTree'
import { OPEN_PICTURE_PICKER_EVENT } from '@/lib/picturePickerEvent'
import { expandAll, getOpenIds, resetSceneOpen, sceneOpenKey } from '@/lib/sceneOpen'
import { SceneTree, dropWhere } from './SceneTree'
import { resetPluginProjectForTests } from '@/plugins/pluginProject'
import { INSTALLED_PLUGINS } from '../../../../../shared/plugins/installed'
import { testingManifest } from '../../../../../shared/plugins/testing/manifest'
import type { PluginManifest } from '../../../../../shared/plugins/types'

// The test-only plugin (shared/plugins/testing) is installed too: it has every extension point. The test setup already loaded
// the registry, so it is added to the list instead of mocked.
;(INSTALLED_PLUGINS as PluginManifest[]).push(testingManifest)

// Draw order (the first node draws first, at the back). The panel lists it top first: Trees, Ground, Deco... see `order`.
const town = (): SceneNode[] => [
  makeLayer('deco', { name: 'Deco', z: -1 }),
  makeLayer('ground', { name: 'Ground' }),
  makeGroup('town', [makeEntity('npc', { name: 'Elder', components: { Transform: { x: 0, y: 0 }, Event: { states: [] } } }), makeLayer('roofs', { name: 'Roofs', z: 30 })], { name: 'Town' }),
  makeImageLayer('trees', [makePicture('oak', { name: 'Oak', graphicId: 'trees/oak.png', assetId: undefined }), makePicture('pine', { name: 'Pine', crop: { x: 0, y: 0, w: 8, h: 8 } })], { name: 'Trees', z: 5 }),
]

/** Every node starts closed; most tests want to see the rows, so they open them all first (`closed: true` keeps the real default). */
function setup(nodes: SceneNode[] = town(), options: { activeLayerId?: string; extra?: Record<string, unknown>; closed?: boolean } = {}) {
  const setConfirmDialog = vi.fn((c: { action: () => void }) => c)
  const map = makeMap({ nodes })
  if (!options.closed) expandAll(sceneOpenKey(map), nodes)
  const r = renderWithScene(<SceneTree />, map, { activeLayerId: options.activeLayerId, extra: { setConfirmDialog, ...options.extra } as any })
  const tree = () => r.map().nodes
  const node = (id: string) => findNode(tree(), id) as any
  const view = () => r.harness().tree.view
  return { ...r, tree, node, view, setConfirmDialog }
}

const row = (id: string) => screen.getByTestId(`scene-row-${id}`)
const order = () => screen.getAllByTestId(/^scene-row-/).map((r) => r.dataset.testid!.replace('scene-row-', ''))
const menu = (id: string) => fireEvent.contextMenu(row(id))
const item = (name: string | RegExp) => screen.getByRole('menuitem', { name })

/** A drag from one row onto the top (`fraction` < 0.5) or bottom half of another; jsdom has no layout, so the rect is made up. */
function drag(fromId: string, toId: string, fraction: number) {
  const data: Record<string, string> = {}
  const dataTransfer = { setData: (k: string, v: string) => { data[k] = v }, getData: (k: string) => data[k], effectAllowed: '', dropEffect: '' }
  const target = row(toId)
  target.getBoundingClientRect = () => ({ top: 0, height: 20, bottom: 20, left: 0, right: 10, width: 10, x: 0, y: 0, toJSON: () => ({}) })
  fireEvent.dragStart(row(fromId), { dataTransfer })
  const over = createEvent.dragOver(target, { dataTransfer })
  Object.defineProperty(over, 'clientY', { value: fraction * 20 })
  fireEvent(target, over)
  fireEvent.drop(target, { dataTransfer })
  fireEvent.dragEnd(row(fromId), { dataTransfer })
}

afterEach(() => {
  localStorage.clear()
  resetSceneOpen()
  act(() => {
    polygonEditStore.set({ selectedShapeId: null })
    canvasToolStore.reset()
  })
  useEditorClipboard.setState({ content: null } as never)
})

describe('the search', () => {
  it('looks in closed nodes too, shows what it finds with its parents, and Enter picks the first', () => {
    const { view } = setup(town(), { closed: true })
    expect(order()).toEqual(['trees', 'town', 'ground', 'deco'])
    const field = screen.getByRole('textbox', { name: 'Search nodes' })
    fireEvent.change(field, { target: { value: 'oak' } })
    expect(order()).toEqual(['trees', 'oak'])
    fireEvent.keyDown(field, { key: 'Enter' })
    expect(view().primaryId).toBe('oak')
    fireEvent.keyDown(field, { key: 'Escape' })
    expect(field).toHaveValue('')
    expect(order()).toContain('ground')
  })
})

describe('SceneTree: what it lists', () => {
  it('lists the tree top first (the top row draws on top), a container\'s children under it, indented', () => {
    setup()
    // an entity lists only what draws or has a shape: the Elder's Event is a component in the Properties panel, no row
    expect(order()).toEqual(['trees', 'pine', 'oak', 'town', 'roofs', 'npc', 'ground', 'deco'])
    // under the map's own row: the map's nodes one step in, each level one more
    expect(row('npc').style.paddingLeft).toBe('36px')
    expect(row('pine').style.paddingLeft).toBe('36px')
    expect(row('trees').style.paddingLeft).toBe('20px')
  })

  it('the top row is the map itself: selected while nothing else is, a click on it clears the selection, a drop on it moves to the top level', () => {
    const { view, tree } = setup()
    const root = screen.getByTestId('scene-root')
    expect(root).toHaveTextContent('Test')
    expect(root.dataset.selected).toBe('true')
    fireEvent.click(row('ground'))
    expect(root.dataset.selected).toBeUndefined()
    fireEvent.click(root)
    expect(view().ids).toEqual([])
    expect(root.dataset.selected).toBe('true')
    // a drop on the map row puts the node at the top level
    const data: Record<string, string> = {}
    const dataTransfer = { setData: (k: string, v: string) => { data[k] = v }, getData: (k: string) => data[k], effectAllowed: '', dropEffect: '' }
    fireEvent.dragStart(row('roofs'), { dataTransfer })
    fireEvent.dragOver(root, { dataTransfer })
    fireEvent.drop(root, { dataTransfer })
    expect(tree().map((n) => n.id)).toContain('roofs')
  })

  it('only a node with children has an open / close button; the connector lines end at the last child', () => {
    setup()
    expect(within(row('town')).getByRole('button', { name: 'Close Town' })).toBeInTheDocument()
    expect(within(row('ground')).queryByRole('button', { name: /Close|Open/ })).toBeNull()
    expect(within(row('ground')).getByTestId('tree-guides')).toBeInTheDocument()
  })

  it('says so with no map, and with an empty map', () => {
    renderWithScene(<SceneTree />, makeMap({ nodes: [] }), { extra: { activeMap: null } as any })
    expect(screen.getByText(/Select a map/)).toBeInTheDocument()
    setup([])
    expect(screen.getByText(/Nothing in this map yet/)).toBeInTheDocument()
  })

  it('shows the z of layers and a crop badge on cropped pictures', () => {
    setup()
    expect(within(row('roofs')).getByTestId('layer-z')).toHaveTextContent('z 30')
    expect(within(row('ground')).getByTestId('layer-z')).toHaveTextContent('z 0')
    expect(within(row('trees')).getByTestId('layer-z')).toHaveTextContent('z 5')
    expect(within(row('town')).queryByTestId('layer-z')).toBeNull()
    expect(within(row('pine')).getByText('crop')).toBeInTheDocument()
    expect(within(row('oak')).queryByText('crop')).toBeNull()
  })

  it('an entity shows its badges; collision items are rows of their layer', () => {
    const shape = { id: 's', type: 'collisionShape', name: 'Fence', closed: false, points: [{ x: 0, y: 0 }, { x: 9, y: 0 }] }
    setup([{ id: 'c', type: 'collision', name: 'Walls', data: {}, children: [{ id: 'g', type: 'collisionTiles', name: 'Houses' }, shape] } as any, ...town()])
    expect(within(row('npc')).getByTitle('Has an Event')).toBeInTheDocument()
    expect(within(row('s')).getByText('2 pts')).toBeInTheDocument()
    expect(within(row('c')).getByTestId('node-count')).toHaveTextContent('2')
    // collision items have an eye and a lock like any node (hidden = not drawn in the editor; the game still collides)
    expect(within(row('g')).getByRole('button', { name: 'Hide Houses' })).toBeInTheDocument()
    expect(within(row('s')).getByRole('button', { name: 'Lock Fence' })).toBeInTheDocument()
  })

  it('a closed container hides its children; its button opens it again, without selecting it or touching the map', () => {
    const { view, map } = setup()
    const before = map()
    fireEvent.click(within(row('town')).getByRole('button', { name: 'Close Town' }))
    expect(screen.queryByTestId('scene-row-roofs')).toBeNull()
    expect(view().ids).toEqual([])
    fireEvent.click(within(row('town')).getByRole('button', { name: 'Open Town' }))
    expect(screen.getByTestId('scene-row-roofs')).toBeInTheDocument()
    expect(map()).toBe(before)
  })

  it('every node with children starts closed', () => {
    setup(town(), { closed: true })
    expect(order()).toEqual(['trees', 'town', 'ground', 'deco'])
    expect(within(row('town')).getByRole('button', { name: 'Open Town' })).toHaveAttribute('aria-expanded', 'false')
  })

  it('an old saved collapsed flag is ignored, and toggling never writes one', () => {
    const nodes = town().map((n) => (n.id === 'town' ? ({ ...n, collapsed: true } as SceneNode) : n))
    const { node } = setup(nodes)
    expect(screen.getByTestId('scene-row-roofs')).toBeInTheDocument()
    fireEvent.click(within(row('town')).getByRole('button', { name: 'Close Town' }))
    expect(node('town').collapsed).toBe(true) // the saved field is neither read nor rewritten
  })

  it('selecting a node opens what hides its row; the open nodes are remembered per map', () => {
    const r = setup(town(), { closed: true })
    expect(screen.queryByTestId('scene-row-roofs')).toBeNull()
    act(() => r.harness().tree.select('roofs'))
    expect(screen.getByTestId('scene-row-roofs')).toBeInTheDocument()
    expect(getOpenIds(sceneOpenKey(r.harness().activeMap)).has('town')).toBe(true)
    expect(localStorage.getItem('elementals.scene.open./test.json')).toContain('town')
  })

  it('Expand all and Collapse all are in the map row menu', () => {
    setup(town(), { closed: true })
    fireEvent.contextMenu(screen.getByTestId('scene-root'))
    fireEvent.click(item('Expand all'))
    expect(order()).toEqual(['trees', 'pine', 'oak', 'town', 'roofs', 'npc', 'ground', 'deco'])
    fireEvent.contextMenu(screen.getByTestId('scene-root'))
    fireEvent.click(item('Collapse all'))
    expect(order()).toEqual(['trees', 'town', 'ground', 'deco'])
  })
})

describe('SceneTree: the rows above stay in view', () => {
  it('a node with children stays at the top while they are scrolled through, inside a box that ends with the last of them', () => {
    setup()
    const sticky = (id: string) => row(id).closest('[data-sticky-row]') as HTMLElement | null
    const town = sticky('town')!
    expect(town.style.top).toContain('1 * var(--row-h)')
    // its box holds its children and nothing else
    const box = town.parentElement!
    expect([...box.querySelectorAll('[data-testid^="scene-row-"]')].map((r) => (r as HTMLElement).dataset.testid)).toEqual(['scene-row-town', 'scene-row-roofs', 'scene-row-npc'])
    expect(sticky('ground')).toBeNull()
    expect(screen.getByTestId('scene-root').closest('[data-sticky-row]')).toHaveAttribute('data-sticky-row', '0')
  })
})

describe('SceneTree: selection', () => {
  it('a click selects one node, Ctrl/Cmd+click adds, Shift+click picks the range', () => {
    const { view } = setup()
    fireEvent.click(row('ground'))
    expect(view()).toMatchObject({ primaryId: 'ground', ids: ['ground'], activeLayerId: 'ground' })
    expect(row('ground').dataset.selected).toBe('true')
    fireEvent.click(row('deco'), { ctrlKey: true })
    expect(view().ids).toEqual(['ground', 'deco'])
    expect(row('ground').dataset.multi).toBe('true')
    fireEvent.click(row('deco'), { metaKey: true })
    expect(view().ids).toEqual(['ground'])
    fireEvent.click(row('town'), { shiftKey: true })
    expect([...view().ids].sort()).toEqual(['ground', 'npc', 'roofs', 'town'].sort())
  })

  it('clicking the only selected layer again deselects it; a picture stays picked', () => {
    const { view } = setup()
    fireEvent.click(row('ground'))
    fireEvent.click(row('ground'))
    expect(view().ids).toEqual([])
    fireEvent.click(row('oak'))
    fireEvent.click(row('oak'))
    expect(view()).toMatchObject({ primaryId: 'oak', activeLayerId: 'trees', selectedImageId: 'oak' })
  })

  it('a picture or an entity selects with its own kind: the picture\'s layer becomes the active one', () => {
    const { view } = setup()
    fireEvent.click(row('pine'))
    expect(view()).toMatchObject({ selectedImageId: 'pine', activeLayerId: 'trees', selectedEntityId: null })
    fireEvent.click(row('npc'))
    expect(view()).toMatchObject({ selectedEntityId: 'npc', selectedImageId: null })
  })

  it('a collision item picks its layer and becomes the item the Collision panel works on', () => {
    setup([{ id: 'c', type: 'collision', name: 'Walls', data: {}, children: [{ id: 'g', type: 'collisionTiles', name: 'Houses' }] } as any])
    fireEvent.click(row('g'))
    expect(polygonEditStore.get()).toMatchObject({ selectedShapeId: 'g' })
    expect(row('g').dataset.selected).toBe('true')
  })

  it('picking a collision item keeps a tool that works on it and swaps one that does not for Move', () => {
    setup([{ id: 'c', type: 'collision', name: 'Walls', data: {}, children: [{ id: 'g', type: 'collisionTiles', name: 'Houses' }, { id: 's', type: 'collisionShape', name: 'Hut', points: [{ x: 0, y: 0 }, { x: 9, y: 0 }, { x: 9, y: 9 }], closed: true }] } as any])
    act(() => canvasToolStore.set('collision', 'brush'))
    fireEvent.click(row('g'))
    expect(canvasToolStore.get().collision).toBe('brush')
    fireEvent.click(row('s'))
    expect(canvasToolStore.get().collision).toBe('move')
    act(() => canvasToolStore.set('collision', 'pen'))
    fireEvent.click(row('g'))
    expect(canvasToolStore.get().collision).toBe('move')
  })
})

describe('SceneTree: eye, lock and rename', () => {
  it('the eye hides and shows a node; what is inside a hidden group dims', () => {
    const { node } = setup()
    fireEvent.click(within(row('town')).getByRole('button', { name: 'Hide Town' }))
    expect(node('town').visible).toBe(false)
    expect(row('roofs').dataset.dim).toBe('true')
    expect(node('roofs').visible).toBeUndefined()
    fireEvent.click(within(row('town')).getByRole('button', { name: 'Show Town' }))
    expect(node('town').visible).toBeUndefined()
  })

  it('the lock locks a node; what is inside shows the lock of the group above and cannot be dragged', () => {
    const { node } = setup()
    fireEvent.click(within(row('town')).getByRole('button', { name: 'Lock Town' }))
    expect(node('town').locked).toBe(true)
    expect(within(row('roofs')).getByRole('button', { name: 'Locked by a group above' })).toBeInTheDocument()
    expect(row('roofs').getAttribute('draggable')).toBe('false')
    fireEvent.click(within(row('town')).getByRole('button', { name: 'Unlock Town' }))
    expect(node('town').locked).toBeUndefined()
  })

  it('double-click renames: Enter keeps the new name, Esc keeps the old one', () => {
    const { node } = setup()
    fireEvent.doubleClick(row('ground'))
    const input = within(row('ground')).getByLabelText('TileMapLayer name')
    fireEvent.change(input, { target: { value: 'Grass' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(node('ground').name).toBe('Grass')
    fireEvent.doubleClick(row('oak'))
    const again = within(row('oak')).getByLabelText('Sprite name')
    fireEvent.change(again, { target: { value: 'Nope' } })
    fireEvent.keyDown(again, { key: 'Escape' })
    expect(node('oak').name).toBe('Oak')
  })

  it('a node that was just created opens its name for typing', async () => {
    vi.useFakeTimers()
    try {
      const { tree } = setup()
      fireEvent.contextMenu(screen.getByTestId('scene-root'))
      fireEvent.click(item(/Add Child Node/))
      fireEvent.click(item(/^Node/))
      act(() => vi.advanceTimersByTime(100))
      const input = screen.getByRole('textbox', { name: 'Node name' }) as HTMLInputElement
      expect(input.value).toBe('Node')
      fireEvent.change(input, { target: { value: 'Scenery' } })
      fireEvent.keyDown(input, { key: 'Enter' })
      expect(tree().some((n) => n.name === 'Scenery' && n.type === 'group')).toBe(true)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('SceneTree: menus', () => {
  it('Add Child Node makes the node inside the row; YSort, Movement, Sight and Event are not nodes to add (the Properties panel has them)', () => {
    const { node } = setup()
    menu('town')
    fireEvent.click(item(/Add Child Node/))
    fireEvent.click(item(/^TileMap/))
    fireEvent.click(screen.getByTestId('add-node-tile-32'))
    expect(node('town').children.map((c: SceneNode) => c.type)).toEqual(['entity', 'tile', 'tile'])
    menu('town')
    fireEvent.click(item(/Add Child Node/))
    for (const gone of [/^YSort/, /^Wander/, /^Patrol/, /^Follow/, /^Platform/, /^Mover/, /^PlayerController/, /^Sight/, /^Event/]) expect(screen.queryByRole('menuitem', { name: gone })).toBeNull()
  })

  it('Add Child Node › Light makes a Node with that light', () => {
    const { node } = setup()
    menu('town')
    fireEvent.click(item(/Add Child Node/))
    fireEvent.click(screen.getByTestId('add-light'))
    fireEvent.click(screen.getByTestId('add-light-sun'))
    const made = node('town').children.at(-1)
    expect(made).toMatchObject({ type: 'entity', name: 'Sun', components: { Light: { type: 'sun' } } })
  })

  it('Add Child Node › Sound makes a Node with a sound, or a zone with the Area it works in', () => {
    const { node } = setup()
    const add = (id: string) => {
      menu('town')
      fireEvent.click(item(/Add Child Node/))
      fireEvent.click(screen.getByTestId('add-sound'))
      fireEvent.click(screen.getByTestId(id))
      return node('town').children.at(-1) as SceneNode
    }
    expect(add('add-sound-repeat')).toMatchObject({ type: 'entity', name: 'Now and then', components: { Sound: { mode: 'repeat', from: 'point' } } })
    const zone = add('add-sound-zone')
    expect(zone).toMatchObject({ type: 'entity', name: 'Sound Zone', components: { SoundZone: { echo: 'cave' } } })
    expect(zone.type === 'entity' && zone.children?.map((c) => c.type)).toEqual(['area'])
  })

  it('a row menu holds only what acts on nodes: no old Entity submenu, Add Sprite, Hide / Lock or y-sort entries', () => {
    setup()
    menu('trees')
    for (const gone of [/^Entity$/, /Add Sprite/, /Add Sibling/, /^Hide/, /^Lock/, /Y-sort/, /Change to/, /Pick sprites as one/, /Drop shadow/, /Bring forward/, /Send backward/]) {
      expect(screen.queryByRole('menuitem', { name: gone })).toBeNull()
    }
    fireEvent.click(item(/Add Child Node/))
    expect(screen.queryByTestId('add-node-objects')).toBeNull() // old maps only
    expect(screen.getByTestId('add-node-picture')).toBeInTheDocument()
  })

  it('offers only what fits: the old Terrain node is not offered, a sprite offers only a Look, an entity its components', () => {
    setup([makeLayer('t', { type: 'terrain', name: 'Terrain' }), makeLayer('g', { name: 'Ground' })])
    fireEvent.contextMenu(screen.getByTestId('scene-root'))
    fireEvent.click(item(/Add Child Node/))
    // ground kinds are custom data of the tiles now (Database › Tilesets)
    expect(screen.queryByTestId('add-node-terrain')).toBeNull()
    expect(item(/^TileMapLayer/)).not.toHaveAttribute('data-disabled')
    expect(item(/^StaticBody/)).not.toHaveAttribute('data-disabled')
    expect(screen.queryByRole('menuitem', { name: /^Sprite/ })).toBeNull() // not at the map root
  })

  it('makes a TileMap with the cell size picked in its submenu; every TileMap row says its size', () => {
    const { node } = setup()
    expect(within(row('ground')).getByTestId('cell-size-badge')).toHaveTextContent('32 px')
    expect(within(row('town')).queryByTestId('cell-size-badge')).toBeNull()
    const add = (size: number) => {
      menu('town')
      fireEvent.click(item(/Add Child Node/))
      fireEvent.click(screen.getByTestId('add-node-tile'))
      fireEvent.click(screen.getByTestId(`add-node-tile-${size}`))
      return node('town').children.filter((c: SceneNode) => c.type === 'tile').at(-1)
    }
    const fine = add(16)
    expect(fine).toMatchObject({ type: 'tile', cellSize: 16 })
    expect(within(row(fine.id)).getByTestId('cell-size-badge')).toHaveTextContent('16 px')
    expect('cellSize' in add(32)).toBe(false)
  })

  it("lists the enabled plugins' node types and makes one with its type's box; an off plugin's are not offered", () => {
    resetPluginProjectForTests({ project: { version: 1, enabled: ['testing'], settings: {} } })
    const { node } = setup()
    menu('town')
    fireEvent.click(item(/Add Child Node/))
    fireEvent.click(screen.getByTestId('add-node-testing.sparks'))
    const made = node('town').children.find((c: SceneNode) => c.type === 'pluginNode')
    expect(made).toMatchObject({ kind: 'testing.sparks', name: 'Sparks', width: 128, height: 96, props: {} })
    resetPluginProjectForTests({ project: { version: 1, enabled: [], settings: {} } })
    menu('town')
    fireEvent.click(item(/Add Child Node/))
    expect(screen.queryByTestId('add-node-testing.sparks')).toBeNull()
    resetPluginProjectForTests()
  })

  it('a sprite\'s Add Child Node lists only a Look, and no sprite inside it', () => {
    setup()
    menu('oak')
    fireEvent.click(item(/Add Child Node/))
    expect(screen.getByTestId('add-node-look')).toBeInTheDocument()
    expect(screen.queryByTestId('add-node-picture')).toBeNull()
  })

  it('an entity\'s Add Child Node lists its shaped components and what any Node holds', () => {
    setup()
    menu('npc')
    fireEvent.click(item(/Add Child Node/))
    expect(screen.queryByTestId('add-node-event')).toBeNull()
    expect(screen.getByTestId('add-node-animatedSprite')).not.toHaveAttribute('data-disabled')
    expect(screen.getByTestId('add-node-area')).toBeInTheDocument()
    expect(screen.getByTestId('add-node-group')).toBeInTheDocument() // it is a Node
  })

  it('the empty space of the panel adds nodes at the top of the map', () => {
    const { tree } = setup([makeLayer('g', { name: 'Ground' })])
    fireEvent.contextMenu(screen.getByTestId('scene-tree'))
    fireEvent.click(item(/Add Child Node/))
    fireEvent.click(item(/^Node/))
    expect(tree().map((n) => n.type)).toEqual(['tile', 'group'])
  })

  it('Group puts the selection in one new group in its place; Ungroup puts it back', () => {
    const { tree, node } = setup()
    fireEvent.click(row('ground'))
    fireEvent.click(row('deco'), { ctrlKey: true })
    menu('ground')
    fireEvent.click(item('Group 2 nodes'))
    const group = tree()[0] as any
    expect(group.type).toBe('group')
    expect(group.children.map((c: SceneNode) => c.id)).toEqual(['deco', 'ground'])
    menu(group.id)
    fireEvent.click(item(/^Ungroup/))
    expect(tree().slice(0, 2).map((n) => n.id)).toEqual(['deco', 'ground'])
    expect(node(group.id)).toBeUndefined()
  })

  it('Copy then Paste inside a group puts a copy with new ids in it; Duplicate copies next to the node', () => {
    const { node, tree } = setup()
    menu('ground')
    fireEvent.click(item(/^Copy/))
    menu('town')
    fireEvent.click(item(/Paste inside/))
    const kids = node('town').children as SceneNode[]
    expect(kids).toHaveLength(3)
    expect(kids.filter((k) => k.type === 'tile' && k.id !== 'roofs').every((k) => k.id !== 'ground')).toBe(true)
    menu('deco')
    fireEvent.click(item(/^Duplicate/))
    expect(tree().filter((n) => n.type === 'tile').length).toBe(3)
  })

  it('Delete asks first for a layer or a group (saying what is inside), not for a picture', () => {
    const { node, setConfirmDialog } = setup()
    vi.useFakeTimers()
    try {
      menu('town')
      fireEvent.click(item(/Delete Node/))
      act(() => vi.advanceTimersByTime(10))
    } finally {
      vi.useRealTimers()
    }
    const asked = setConfirmDialog.mock.calls[0][0] as unknown as { title: string; description: string; action: () => void }
    expect(asked.title).toBe('Delete Node')
    expect(asked.description).toMatch(/the 2 nodes inside it/) // the Elder and the roofs
    expect(node('town')).toBeDefined()
    act(() => asked.action())
    expect(node('town')).toBeUndefined()

    menu('oak')
    fireEvent.click(item(/^Delete/))
    expect(node('oak')).toBeUndefined()
  })

  it('a sprite\'s menu places more copies; a Node with ySort on shows the badge on what is inside', () => {
    const placeMultiple = vi.fn()
    const sorted = town().map((n) => (n.id === 'trees' ? ({ ...n, ySort: true } as SceneNode) : n))
    setup(sorted, { extra: { placeMultiple } })
    menu('oak')
    fireEvent.click(item(/Place more copies/))
    expect(placeMultiple).toHaveBeenCalledWith('trees', 'oak')
    expect(within(row('oak')).getByTestId('ysort-badge')).toBeInTheDocument() // what is inside sorts
    expect(within(row('town')).queryByTestId('ysort-badge')).toBeNull()
  })

  it('Add Child Node › Sprite on a Node selects it and asks the Images panel for its picture browser', () => {
    vi.useFakeTimers()
    const asked = vi.fn()
    window.addEventListener(OPEN_PICTURE_PICKER_EVENT, asked)
    try {
      const { view } = setup([makeImageLayer('trees', [makeGroup('wall', [makePicture('a')], { name: 'Dam wall' }) as any], { name: 'Trees' })])
      menu('wall')
      fireEvent.click(item(/Add Child Node/))
      fireEvent.click(screen.getByTestId('add-node-picture'))
      act(() => vi.advanceTimersByTime(200))
      expect(asked).toHaveBeenCalledTimes(1)
      expect(view().activeLayerId).toBe('wall')
    } finally {
      window.removeEventListener(OPEN_PICTURE_PICKER_EVENT, asked)
      vi.useRealTimers()
    }
  })

  it('Edit event is offered only on entities with an Event', () => {
    setup([...town(), makeEntity('plain', { name: 'Plain' })])
    menu('npc')
    expect(item(/Edit event/)).toBeInTheDocument()
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' })
    menu('plain')
    expect(screen.queryByRole('menuitem', { name: /Edit event/ })).toBeNull()
  })
})

describe('SceneTree: drag and drop', () => {
  it('reads the top half of a row as above, the bottom half as below, and the lower half of a container as inside', () => {
    const leaf = makeLayer('l') // a TileMap only takes a Look: its lower half is "below"
    const group = makeGroup('g')
    expect(dropWhere(leaf, 0.2)).toBe('above')
    expect(dropWhere(leaf, 0.8)).toBe('below')
    expect(dropWhere(makeEntity('e'), 0.8)).toBe('inside')
    expect(dropWhere(group, 0.2)).toBe('above')
    expect(dropWhere(group, 0.8)).toBe('inside')
  })

  it('dropping a layer above another moves it there and changes nothing else (no z change)', () => {
    const { tree, node } = setup()
    drag('deco', 'ground', 0.2)
    expect(tree().map((n) => n.id)).toEqual(['ground', 'deco', 'town', 'trees'])
    expect(node('deco').z).toBe(-1)
  })

  it('dropping on the lower half of a group puts the node inside it, on top', () => {
    const { node, tree } = setup()
    drag('ground', 'town', 0.8)
    expect(node('town').children.map((c: SceneNode) => c.id)).toEqual(['npc', 'roofs', 'ground'])
    expect(tree().map((n) => n.id)).toEqual(['deco', 'town', 'trees'])
  })

  it('refuses places the rules do not allow: a sprite at the map root, a Node into its own child', () => {
    const { tree } = setup()
    const before = JSON.stringify(tree())
    drag('oak', 'ground', 0.2)
    drag('town', 'npc', 0.8)
    expect(JSON.stringify(tree())).toBe(before)
  })

  it('the map\'s Look is a row like the others: added at the bottom, dragged up between the rows it leaves alone and the ones it grades', () => {
    const { tree, view } = setup()
    fireEvent.contextMenu(screen.getByTestId('scene-root'))
    fireEvent.click(screen.getByTestId('add-map-look'))
    const look = tree()[0]
    expect(look.type).toBe('look')
    expect(view().primaryId).toBe(look.id)
    expect(order().at(-1)).toBe(look.id)
    drag(look.id, 'ground', 0.1)
    expect(tree().map((n) => n.id)).toEqual(['deco', 'ground', look.id, 'town', 'trees'])
    drag(look.id, 'town', 0.5)
    expect(tree().map((n) => n.id)).toEqual(['deco', 'ground', 'town', 'trees'])
    expect((tree()[2] as any).children.map((n: SceneNode) => n.id)).toEqual([look.id, 'npc', 'roofs'])
  })

  it('an entity moves between groups like any node, so it draws there', () => {
    const { node, tree } = setup()
    drag('npc', 'deco', 0.8)
    expect(node('town').children.map((c: SceneNode) => c.id)).toEqual(['roofs'])
    expect(tree().map((n) => n.id)).toEqual(['npc', 'deco', 'ground', 'town', 'trees'])
  })
})
