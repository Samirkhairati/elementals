/* eslint-disable @typescript-eslint/no-explicit-any -- tests read nodes of a partial tree */
import { beforeEach, describe, expect, it } from 'vitest'
import { openByDefaultInTests, resetRememberedOpen } from '@/lib/openState'
import { act, fireEvent, screen, within } from '@testing-library/react'
import { PropertiesPanel } from './PropertiesPanel'
import { renderWithScene } from '@/test/sceneHarness'
import { makeEntity, makeGroup, makeLayer, makeMap, makePicture } from '@/test/helpers'
import { findNode, type SceneNode } from '../../../../../shared/sceneTree'
import { createDefaultEventProps } from '../../../../../shared/engine/components'
import { signalNodesOf } from '../../../../../shared/engine/signals'
import { vi } from 'vitest'
import * as eventEditor from '@/lib/openEventEditor'
import { resetPluginProjectForTests } from '@/plugins/pluginProject'
import { INSTALLED_PLUGINS } from '../../../../../shared/plugins/installed'
import { testingManifest } from '../../../../../shared/plugins/testing/manifest'
import type { PluginManifest } from '../../../../../shared/plugins/types'

// The test-only plugin (shared/plugins/testing) is installed too: it has every extension point. The test setup already loaded
// the registry, so it is added to the list instead of mocked.
;(INSTALLED_PLUGINS as PluginManifest[]).push(testingManifest)

// Cards start closed; most tests here look inside them (the last block checks the real default).
beforeEach(() => openByDefaultInTests())

/** The panel on a real scene tree, with `select` picking a node as the Scene panel would. */
function setup(nodes: SceneNode[], selected?: string) {
  const r = renderWithScene(<PropertiesPanel />, makeMap({ width: 10, height: 8, nodes }))
  const select = (id: string) => act(() => r.harness().tree.select(id))
  if (selected) select(selected)
  const node = (id: string) => findNode(r.map().nodes, id) as any
  return { ...r, select, node }
}

const commit = (label: string, value: string) => {
  const input = screen.getByLabelText(label)
  fireEvent.change(input, { target: { value } })
  fireEvent.keyDown(input, { key: 'Enter' })
}

const elder = (components: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) =>
  makeEntity('e1', { name: 'Elder', x: 80, y: 128, components: { Transform: { x: 80, y: 128, depth: 10 }, ...components }, ...extra })

describe('PropertiesPanel', () => {
  it('says what to do while nothing is selected', () => {
    setup([makeLayer('ground', { name: 'Ground' })])
    expect(screen.getByText(/Select a node in the Scene panel/)).toBeInTheDocument()
  })

  it('shows any node the same way: name, type, its fields; a TileMap has no transform', () => {
    setup([makeLayer('ground', { name: 'Ground', z: 2 })], 'ground')
    expect(screen.getByLabelText('Node name')).toHaveValue('Ground')
    // its type, and its own card (where its grid starts, what is painted)
    expect(screen.getAllByText('TileMapLayer').length).toBeGreaterThan(0)
    expect(screen.getByTestId('tilemap-card')).toBeInTheDocument()
    expect(screen.getByLabelText('Layer z-index')).toHaveValue('2')
    expect(screen.getByLabelText('TileMap opacity')).toHaveValue('1')
    expect(screen.queryByLabelText('Position X')).toBeNull()
  })

  it('renames on Enter / blur and ignores an empty name', () => {
    const { node } = setup([makeGroup('g', [], { name: 'Houses', x: 32, y: 64 })], 'g')
    const name = screen.getByLabelText('Node name')
    fireEvent.change(name, { target: { value: 'Shops' } })
    expect(node('g').name).toBe('Houses')
    fireEvent.blur(name)
    expect(node('g').name).toBe('Shops')
    fireEvent.change(screen.getByLabelText('Node name'), { target: { value: '  ' } })
    fireEvent.blur(screen.getByLabelText('Node name'))
    expect(node('g').name).toBe('Shops')
  })

  it("moving a Node carries what it holds; unlinked, only its anchor (its origin) moves", () => {
    const tree = [makeGroup('g', [makePicture('p', { x: 40, y: 70 }), elder()], { name: 'Town', x: 32, y: 64 })]
    const { node } = setup(tree, 'g')
    expect(screen.getByLabelText('Position X')).toHaveValue('32')
    commit('Position X', '42')
    expect(node('g')).toMatchObject({ x: 42, y: 64 })
    expect(node('p')).toMatchObject({ x: 50, y: 70 })
    expect(node('e1')).toMatchObject({ x: 90, y: 128 })
    expect(node('e1').components.Transform).toMatchObject({ x: 90, y: 128 })

    fireEvent.click(screen.getByRole('button', { name: 'Children follow' }))
    expect(screen.getByText('Origin')).toBeInTheDocument()
    commit('Position Y', '0')
    expect(node('g')).toMatchObject({ x: 42, y: 0 })
    expect(node('p')).toMatchObject({ x: 50, y: 70 }) // stayed
  })

  it('turns a Node and what it holds around its anchor', () => {
    const { node } = setup([makeGroup('g', [makePicture('p', { x: 32, y: 0 })], { x: 0, y: 0 })], 'g')
    commit('Rotation', '90')
    expect(node('g').rotation).toBe(90)
    expect(node('p')).toMatchObject({ x: 0, y: 32, rotation: 90 })
    expect(screen.getByRole('slider', { name: 'Rotation slider' })).toBeInTheDocument()
  })

  it("a sprite has its origin (3×3 picker and fields), flips, z and opacity here", () => {
    const { node } = setup([makeGroup('g', [makePicture('p', { name: 'Oak', x: 40, y: 70 })])], 'p')
    expect(screen.getByRole('radio', { name: 'Origin 0.5, 1' })).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(screen.getByRole('radio', { name: 'Origin 0.5, 0.5' }))
    expect(node('p').originY).toBe(0.5)
    expect(node('p').originX).toBeUndefined() // the default is not stored
    fireEvent.click(screen.getByRole('switch', { name: 'Flip horizontally' }))
    expect(node('p').flipX).toBe(true)
    commit('Sprite z-index', '4')
    expect(node('p').z).toBe(4)
    commit('Sprite opacity', '1')
    expect(node('p').opacity).toBeUndefined()
  })

  it('groups: any node can be in groups (a plain Node stays a Node); the groups of the map are offered; a chip removes one', () => {
    const { node } = setup([makeGroup('g', [], { name: 'Sign', x: 16, y: 32 }), makeGroup('h', [], { name: 'Guard post', groups: ['guards'] })], 'g')
    const input = screen.getByLabelText('Add to a group')
    fireEvent.change(input, { target: { value: ' signs ' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(node('g').type).toBe('group')
    expect(node('g').groups).toEqual(['signs'])
    // what other nodes use is suggested while typing
    fireEvent.change(input, { target: { value: 'gua' } })
    fireEvent.click(within(screen.getByRole('listbox')).getByRole('option', { name: 'guards' }))
    expect(node('g').groups).toEqual(['signs', 'guards'])
    fireEvent.click(screen.getByRole('button', { name: 'Remove from signs' }))
    expect(node('g').groups).toEqual(['guards'])
    fireEvent.click(screen.getByRole('button', { name: 'Remove from guards' }))
    expect(node('g')).not.toHaveProperty('groups')
  })

  it('an entity lists its components (not Transform: that is the fields above), its groups and its depth', () => {
    setup([{ ...elder({ Event: createDefaultEventProps(), Movement: { controller: 'wander' } }), groups: ['npc'] } as SceneNode], 'e1')
    const cards = screen.getAllByTestId(/^component-card-/).map((c) => c.dataset.testid)
    expect(cards).toEqual(['component-card-Movement', 'component-card-Event'])
    const inspector = screen.getByTestId('node-inspector')
    expect(within(inspector).getAllByText('Event').length).toBeGreaterThan(0)
    expect(within(inspector).getAllByText('wander').length).toBeGreaterThan(0)
    expect(screen.getByLabelText('Depth')).toHaveValue('10')
    expect(within(screen.getByTestId('groups-field')).getByText('npc')).toBeInTheDocument()
  })

  it('a component node shows the entity it belongs to', () => {
    const tree = [elder({ Sprite: { asset: 'characters/elder' } })]
    const { select, map } = setup(tree)
    const sprite = (map().nodes[0] as any).children.find((c: SceneNode) => c.type === 'animatedSprite')
    select(sprite.id)
    expect(screen.getByLabelText('Node name')).toHaveValue('Elder')
  })

  it('a selection that pointed at a removed component node (a stale id) shows nothing, never crashes', () => {
    const { select } = setup([elder()])
    select('e1:event')
    expect(screen.getByText(/Select a node in the Scene panel/)).toBeInTheDocument()
  })

  it('Add component lists what the entity lacks and adds it', async () => {
    const { node } = setup([elder()], 'e1')
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Add component' }), { button: 0, ctrlKey: false })
    expect(await screen.findByRole('menuitem', { name: 'Add Collider' })).toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: 'Add Transform' })).toBeNull()
    expect(screen.queryByRole('menuitem', { name: 'Add Tag' })).toBeNull()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Add Event' }))
    expect(node('e1').components.Event).toBeTruthy()
    expect(node('e1').children.some((c: SceneNode) => (c.type as string) === 'event')).toBe(false)
  })

  async function addComponent(name: string) {
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Add component' }), { button: 0, ctrlKey: false })
    fireEvent.click(await screen.findByRole('menuitem', { name }))
  }

  it('an entity gets Movement, Sight and Event in its own components, and loses them again with the remove button', async () => {
    const { node } = setup([elder()], 'e1')
    await addComponent('Add Movement')
    await addComponent('Add Sight')
    await addComponent('Add Event')
    expect(node('e1').children).toEqual([])
    expect(Object.keys(node('e1').components).sort()).toEqual(['Event', 'Movement', 'Sight', 'Transform'])
    expect(screen.getAllByTestId(/^component-card-/).map((c) => c.dataset.testid)).toEqual(['component-card-Movement', 'component-card-Sight', 'component-card-Event'])
    fireEvent.click(screen.getByRole('button', { name: 'Remove Sight' }))
    fireEvent.click(screen.getByRole('button', { name: 'Remove Movement' }))
    expect(Object.keys(node('e1').components).sort()).toEqual(['Event', 'Transform'])
    fireEvent.click(screen.getByRole('button', { name: 'Remove Event' }))
    expect(node('e1').type).toBe('entity') // taking the last one away leaves the entity as it is
    expect(Object.keys(node('e1').components)).toEqual(['Transform'])
  })

  it('a plain Node shows the Components section; giving it Movement, Sight or an Event makes it an entity, keeping its anchor and children', async () => {
    const { node } = setup([makeGroup('g', [makePicture('p')], { name: 'Guard', x: 48, y: 64, rotation: 90 })], 'g')
    expect(screen.getByTestId('components-section')).toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: 'Add Transform' })).toBeNull()
    await addComponent('Add Movement')
    expect(node('g')).toMatchObject({ type: 'entity', name: 'Guard', x: 48, y: 64, rotation: 90, components: { Movement: expect.any(Object), Transform: { x: 48, y: 64 } } })
    expect(node('g').children.map((c: SceneNode) => c.id)).toEqual(['p'])
    await addComponent('Add Sight')
    expect(node('g').components.Sight).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Remove Movement' }))
    expect(node('g').components.Movement).toBeUndefined()
  })

  it('a plain Node gets an Event the same way', async () => {
    const { node } = setup([makeGroup('g', [], { name: 'Door' })], 'g')
    await addComponent('Add Event')
    expect(node('g')).toMatchObject({ type: 'entity', components: { Event: expect.any(Object) } })
  })

  it('YSort is offered on a Node and on an entity as a card (what it does is in its info tip), and the remove button turns it off; it never makes a Node an entity', async () => {
    const { node } = setup([makeGroup('g', [makePicture('p')], { name: 'Trees' }), elder()], 'g')
    await addComponent('Add YSort')
    expect(node('g')).toMatchObject({ type: 'group', ySort: true })
    expect(node('g').children.map((c: SceneNode) => c.type)).toEqual(['picture'])
    expect(screen.getByTestId('ysort-card')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Remove YSort' })).toBeInTheDocument()
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Add component' }), { button: 0, ctrlKey: false })
    expect(screen.queryByRole('menuitem', { name: 'Add YSort' })).toBeNull() // one is enough
    fireEvent.keyDown(document.body, { key: 'Escape' })
    fireEvent.click(screen.getByRole('button', { name: 'Remove YSort' }))
    expect(node('g')).not.toHaveProperty('ySort')
    expect(screen.queryByTestId('ysort-card')).toBeNull()
  })

  it('an entity can y-sort too', async () => {
    const { node } = setup([elder()], 'e1')
    await addComponent('Add YSort')
    expect(node('e1')).toMatchObject({ type: 'entity', ySort: true })
  })

  it("a Node's drawing fields: opacity 1 is the default and is not stored, pick as one", () => {
    const { node } = setup([makeGroup('g', [makePicture('p')], { name: 'Sky' })], 'g')
    fireEvent.click(screen.getByRole('switch', { name: 'Pick sprites as one' }))
    expect(node('g').pickAsOne).toBe(true)
    commit('Node opacity', '0.5')
    expect(node('g').opacity).toBe(0.5)
    commit('Node opacity', '1')
    expect(node('g').opacity).toBeUndefined()
  })

  it('Signals: an entity with an Area sends body_entered / body_exited; Connect adds a listening state to the chosen entity', async () => {
    const open = vi.spyOn(eventEditor, 'openEventEditor').mockImplementation(() => {})
    const pad = makeEntity('pad', { name: 'Pad', x: 80, y: 128, components: { Transform: { x: 80, y: 128 }, Collider: { width: 32, height: 32, isSolid: false } } })
    const lamp = makeEntity('lamp', { name: 'Lamp', x: 16, y: 32, components: { Transform: { x: 16, y: 32 } } })
    const { node } = setup([pad, lamp], 'pad')
    const card = screen.getByTestId('signals-card')
    expect(within(card).getByTestId('signal-body_entered')).toBeInTheDocument()
    expect(within(card).getByTestId('signal-body_exited')).toBeInTheDocument()

    fireEvent.pointerDown(within(card).getByRole('button', { name: 'Connect body_entered' }), { button: 0, ctrlKey: false })
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Lamp' }))
    const event = node('lamp').components.Event as { states: any[] }
    // a new state that starts from an On Signal node listening to the pad
    expect(signalNodesOf(event.states.at(-1))[0].params).toMatchObject({ signal: 'body_entered', from: 'pad' })
    expect(open).toHaveBeenCalledWith('lamp', 60)
    // the connection is listed under the signal
    expect(within(screen.getByTestId('signal-body_entered')).getByText(/Lamp ›/)).toBeInTheDocument()
    open.mockRestore()
  })

  it('Signals: an entity without an Area or Emit Signal says how to send one', () => {
    setup([elder()], 'e1')
    expect(within(screen.getByTestId('signals-card')).getByText(/Sends no signals/)).toBeInTheDocument()
  })
})

describe('PropertiesPanel: cards start closed', () => {
  beforeEach(() => resetRememberedOpen())

  it('every card is closed with a one-line summary; opening one is remembered for every node', () => {
    const { select } = setup([elder({ Sight: { range: 4, spread: 89 } }), makeEntity('e2', { name: 'Guard', x: 32, y: 64, components: { Transform: { x: 32, y: 64, depth: 10 } } })], 'e1')
    const transform = screen.getByRole('button', { name: /Transform/ })
    expect(transform).toHaveAttribute('aria-expanded', 'false')
    expect(transform).toHaveTextContent('x 80, y 128')
    expect(screen.queryByLabelText('Position X')).toBeNull()
    expect(within(screen.getByTestId('component-card-Sight')).getAllByRole('button', { name: /Sight/ })[0]).toHaveTextContent('4 tiles · cone 89°')
    expect(screen.getByRole('button', { name: /Signals/ })).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByRole('button', { name: /Variables/ })).toHaveTextContent('none')
    fireEvent.click(transform)
    expect(screen.getByLabelText('Position X')).toBeInTheDocument()
    select('e2')
    expect(screen.getByLabelText('Position X')).toBeInTheDocument()
    expect(localStorage.getItem('elementals.open.props.card.Transform')).toBe('1')
  })
})

describe('PropertiesPanel: plugin nodes', () => {
  const flies = (extra: Record<string, unknown> = {}) => ({ id: 'ff', type: 'pluginNode', name: 'Sparks', kind: 'testing.sparks', x: 160, y: 160, width: 128, height: 96, props: {}, ...extra }) as unknown as SceneNode

  it("edits its box and its plugin's fields (stored in props); its anchor is the Transform", () => {
    const { node } = setup([flies()], 'ff')
    const card = screen.getByTestId('plugin-node-testing.sparks')
    expect(within(card).getByText(/128 × 96 px/)).toBeInTheDocument()
    commit('Width', '64')
    expect(node('ff').width).toBe(64)
    const count = within(card).getByLabelText('Count')
    fireEvent.change(count, { target: { value: '25' } })
    fireEvent.keyDown(count, { key: 'Enter' })
    expect(node('ff').props).toEqual({ count: 25 })
    expect(screen.getByLabelText('Position X')).toHaveValue('160')
  })

  it('says when its plugin is off', () => {
    resetPluginProjectForTests({ project: { version: 1, enabled: [], settings: {} } })
    setup([flies()], 'ff')
    expect(screen.getByTestId('plugin-off')).toHaveTextContent(/testing plugin is off/)
    resetPluginProjectForTests()
  })
})

describe('PropertiesPanel: help', () => {
  it("the (i) by the node's type says what it is and how it works", () => {
    setup([makeLayer('ground', { name: 'Ground' })], 'ground')
    fireEvent.click(screen.getByRole('button', { name: 'About TileMapLayer' }))
    expect(screen.getByTestId('node-type-help')).toHaveTextContent('Tiles painted from the tilesets')
    expect(screen.getByText(/Godot's TileMapLayer/)).toBeInTheDocument()
  })
})
