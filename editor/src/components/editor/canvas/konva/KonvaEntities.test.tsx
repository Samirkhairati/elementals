/* eslint-disable @typescript-eslint/no-explicit-any -- tests build partial editor contexts and entity props */
import React from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render } from '@testing-library/react'
import type { EntityData } from '@/types/editor'
import { DEFAULT_CANVAS_VIEW, type CanvasViewSettings } from '@/hooks/editor/canvas/canvasView'

// react-konva needs a real canvas; here its nodes are recorded and rendered as plain elements.
interface Recorded {
  kind: string
  props: Record<string, any>
}
const recorded: Recorded[] = []
vi.mock('react-konva', () => {
  const make = (kind: string) =>
    function Node({ children, ...props }: any) {
      recorded.push({ kind, props })
      return <div data-kind={kind} data-name={props.name}>{children}</div>
    }
  return { Group: make('Group'), Rect: make('Rect'), Shape: make('Shape') }
})

const drawn = vi.hoisted(() => ({ footprint: vi.fn(), badge: vi.fn(), label: vi.fn(), frame: vi.fn(), anchor: vi.fn(), ring: vi.fn(), hover: vi.fn() }))
vi.mock('./entityDraw', async (orig) => ({
  ...(await orig<typeof import('./entityDraw')>()),
  drawFootprint: drawn.footprint,
  drawBadge: drawn.badge,
  drawLabel: drawn.label,
  drawSelectionFrame: drawn.frame,
  drawAnchorCross: drawn.anchor,
  drawWanderRing: drawn.ring,
  drawHoverFrame: drawn.hover,
}))

import { KonvaEntities } from './KonvaEntities'
import { makeEntityView, makeMap } from '@/test/helpers'

const fakeCtx = () => ({ _context: new Proxy({}, { get: (_t, k) => (k === 'measureText' ? () => ({ width: 10 }) : () => undefined), set: () => true }) })
const stage = (scale: number) => ({ scaleX: () => scale, x: () => 0, y: () => 0, width: () => 2000, height: () => 2000 })

function renderEntities(entities: EntityData[], over: Partial<Omit<React.ComponentProps<typeof KonvaEntities>, 'view'>> & { view?: Partial<CanvasViewSettings> } = {}) {
  recorded.length = 0
  const { view, ...rest } = over
  return render(
    <KonvaEntities
      entities={entities}
      selectedEntityId={null}
      setSelectedEntityId={vi.fn()}
      moveEntity={vi.fn()}
      activeMap={makeMap({ width: 20, height: 20 })}
      view={{ ...DEFAULT_CANVAS_VIEW, ...view }}
      {...rest}
    />,
  )
}

const entity = (id: string, x: number, y: number, components: Record<string, any> = {}, extra: Partial<EntityData> = {}) =>
  makeEntityView(id, { x, y, components: { Transform: { x, y, depth: 10 }, ...components }, ...extra })

const overlay = () => recorded.filter((r) => r.kind === 'Shape' && r.props.name === 'entity-overlays').at(-1)!
const runOverlay = (scale = 1) => overlay().props.sceneFunc(fakeCtx(), { getStage: () => stage(scale), getParent: () => null })
const nodes = () => recorded.filter((r) => r.kind === 'Group' && r.props.x !== undefined)

beforeEach(() => Object.values(drawn).forEach((f) => f.mockClear()))

describe('KonvaEntities', () => {
  it('draws entities back to front by depth, then by y', () => {
    renderEntities([
      entity('front', 48, 96, { Transform: { x: 48, y: 96, depth: 20 } }),
      entity('back', 80, 64, { Transform: { x: 80, y: 64, depth: 5 } }),
      entity('mid', 16, 32),
    ])
    expect(nodes().map((n) => n.props.x)).toEqual([80, 16, 48])
  })

  it('handles exactly the entities it is given (the canvas hands in the shown ones: hidden ones and those in hidden groups are left out upstream)', () => {
    renderEntities([entity('a', 16, 32), entity('c', 80, 32)])
    expect(nodes().map((n) => n.props.x)).toEqual([16, 80])
    renderEntities([])
    expect(nodes()).toHaveLength(0)
  })

  it('draws a box only where there is a solid collider (an Area draws itself), and the anchor of every visible entity, but nothing for hidden ones (those are not handed in)', () => {
    const entities = [entity('a', 16, 32, { Collider: { width: 32, height: 32, offsetX: 0, offsetY: 0, isSolid: true } }), entity('b', 48, 32, { Collider: { width: 16, height: 8, isSolid: false } }), entity('c', 80, 32)]
    renderEntities(entities)
    runOverlay()
    expect(drawn.footprint).toHaveBeenCalledTimes(1)
    // (ctx, x, y, w, h, rgb, scale, strong): the StaticBody's box; the 16x8 Area is drawn light blue by KonvaShapes, the Node without a collider has no box
    expect(drawn.footprint.mock.calls.map((c) => c.slice(1, 5))).toEqual([[0, 0, 32, 32]])
    // (ctx, x, y, scale, strong): a faint cross on every anchor
    expect(drawn.anchor.mock.calls.map((c) => [c[1], c[2], c[4]])).toEqual([
      [16, 32, false],
      [48, 32, false],
      [80, 32, false],
    ])
    expect(drawn.footprint.mock.calls.every((c) => c[5] === '255,255,255' && c[7] === false)).toBe(true)

    drawn.footprint.mockClear()
    // a hidden entity is not handed in at all (the draw plan leaves it out)
    renderEntities([entities[0]])
    runOverlay()
    expect(drawn.footprint).toHaveBeenCalledTimes(1)
  })

  it('shows the selected entity prominently: strong footprint, frame, anchor, and always its area', () => {
    const entities = [entity('a', 16, 32, { Collider: { width: 32, height: 32, offsetX: 0, offsetY: 0, isSolid: true } }), entity('b', 48, 32, { Collider: { width: 32, height: 32 } })]
    renderEntities(entities, { selectedEntityId: 'a' })
    runOverlay()
    expect(drawn.footprint).toHaveBeenCalledTimes(2)
    expect(drawn.footprint.mock.calls.filter((c) => c[7] === true)).toHaveLength(1) // only the selected one is strong
    expect(drawn.frame).toHaveBeenCalledTimes(1)
    expect(drawn.anchor.mock.calls.map((c) => [c[1], c[4]])).toEqual([
      [48, false],
      [16, true], // the selected one's anchor stands out
    ])
  })

  it('shows the wander ring only for the selected wandering entity', () => {
    const wanderer = entity('w', 16, 32, { Movement: { controller: 'wander', wanderRadius: 4 } })
    renderEntities([wanderer], { selectedEntityId: 'w' })
    runOverlay()
    expect(drawn.ring).toHaveBeenCalledTimes(1)
    expect(drawn.ring.mock.calls[0].slice(1, 4)).toEqual([16, 32, 4])
    drawn.ring.mockClear()
    renderEntities([wanderer], { selectedEntityId: null })
    runOverlay()
    expect(drawn.ring).not.toHaveBeenCalled()
  })

  it('badges: Event lightning for everyone with an Event, movement arrows for the selected mover, hidden with the toggle', () => {
    const entities = [entity('e', 16, 32, { Event: { states: [] } }), entity('m', 48, 32, { Movement: { controller: 'player' }, Event: { states: [] } }), entity('p', 80, 32)]
    renderEntities(entities, { selectedEntityId: 'm', view: { badges: true } })
    runOverlay()
    const icons = drawn.badge.mock.calls.map((c) => c[1])
    expect(icons.filter((i) => i === 'zap')).toHaveLength(2)
    expect(icons.filter((i) => i === 'footprints')).toHaveLength(1)

    drawn.badge.mockClear()
    renderEntities(entities, { selectedEntityId: 'm', view: { badges: false } })
    runOverlay()
    expect(drawn.badge).not.toHaveBeenCalled()
  })

  it('labels: selected always, others only when zoomed in and "Labels" is on', () => {
    const entities = [entity('a', 16, 32), entity('b', 48, 32)]
    renderEntities(entities, { selectedEntityId: 'a' })
    runOverlay(1)
    expect(drawn.label.mock.calls.map((c) => c[1])).toEqual(['a'])

    drawn.label.mockClear()
    runOverlay(2)
    expect(drawn.label.mock.calls.map((c) => c[1])).toEqual(['a', 'b'])
    expect(drawn.label.mock.calls.map((c) => c[5])).toEqual(['selected', 'plain'])

    drawn.label.mockClear()
    renderEntities(entities, { selectedEntityId: 'a', view: { labels: false } })
    runOverlay(2)
    expect(drawn.label.mock.calls.map((c) => c[1])).toEqual(['a'])
  })

  it('hover highlights and labels the hovered entity', () => {
    renderEntities([entity('a', 16, 32), entity('b', 48, 32)])
    const nodeB = nodes().find((n) => n.props.x === 48)!
    nodeB.props.onMouseEnter({ target: { getStage: () => null, getLayer: () => null } })
    runOverlay()
    expect(drawn.hover).toHaveBeenCalledTimes(1)
    expect(drawn.label.mock.calls.map((c) => [c[1], c[5]])).toEqual([['b', 'hover']])
    nodeB.props.onMouseLeave({ target: { getStage: () => null, getLayer: () => null } })
    drawn.hover.mockClear()
    runOverlay()
    expect(drawn.hover).not.toHaveBeenCalled()
  })

  it('without a sprite a Node draws nothing of its own (no icon, no square): only its anchor in the overlay', () => {
    renderEntities([entity('npc', 16, 32, { Tag: { tag: 'npc' } })])
    const calls: string[] = []
    const ctx = { _context: new Proxy({}, { get: (_t, k: string) => (k === 'save' || k === 'restore' ? () => undefined : (...a: unknown[]) => void calls.push(`${k}(${a.join(',')})`)), set: () => true }) }
    for (const s of recorded.filter((r) => r.kind === 'Shape' && r.props.name === 'entity-sprite')) s.props.sceneFunc(ctx, { getStage: () => null, getParent: () => null })
    expect(calls).toEqual([])
    runOverlay()
    expect(drawn.footprint).not.toHaveBeenCalled()
    expect(drawn.anchor).toHaveBeenCalledTimes(1)
  })

  it('a Node with neither sprite nor collider is grabbed by the small square around its anchor', () => {
    renderEntities([entity('n', 50, 61)], { part: 'hits' })
    const grab = recorded.find((r) => r.kind === 'Rect')!
    expect([grab.props.x, grab.props.y, grab.props.width, grab.props.height]).toEqual([-8, -8, 16, 16])
  })

  it('entities can be dragged and receive presses', () => {
    renderEntities([entity('a', 16, 32), entity('b', 48, 32)], { selectedEntityId: 'a' })
    expect(nodes().every((n) => n.props.draggable === true && n.props.listening === true)).toBe(true)
  })

  it('can be split into a drawing part that never listens and a hit part (for stacking above pictures) that has no sprite', () => {
    renderEntities([entity('a', 16, 32)], { part: 'sprites' })
    expect(nodes().every((n) => n.props.listening === false && n.props.draggable === false)).toBe(true)
    expect(recorded.some((r) => r.kind === 'Shape' && r.props.name === 'entity-sprite')).toBe(true)
    expect(recorded.some((r) => r.kind === 'Rect')).toBe(false)

    renderEntities([entity('a', 16, 32)], { part: 'hits' })
    expect(nodes().every((n) => n.props.listening === true && n.props.draggable === true)).toBe(true)
    expect(recorded.some((r) => r.kind === 'Shape')).toBe(false)
    expect(recorded.some((r) => r.kind === 'Rect')).toBe(true)
  })

  it('with the magnet on, a dropped one-tile entity lands on a tile anchor, once on drop', () => {
    const moveEntity = vi.fn()
    renderEntities([entity('a', 16, 32)], { moveEntity, snapToGrid: true })
    const node = nodes()[0]
    const setters: number[] = []
    node.props.onDragEnd({ cancelBubble: false, evt: { altKey: false }, target: { x: (v?: number) => (v === undefined ? 150 : setters.push(v)), y: (v?: number) => (v === undefined ? 70 : setters.push(v)), getStage: () => null } })
    expect(moveEntity).toHaveBeenCalledTimes(1)
    expect(moveEntity).toHaveBeenCalledWith('a', 144, 64, true) // what it holds moves along
  })

  it('a drag with Alt held moves only the anchor: what the node holds stays put', () => {
    const moveEntity = vi.fn()
    renderEntities([entity('a', 16, 32)], { moveEntity, snapToGrid: true })
    nodes()[0].props.onDragEnd({ cancelBubble: false, evt: { altKey: true }, target: { x: (v?: number) => (v === undefined ? 150 : undefined), y: (v?: number) => (v === undefined ? 70 : undefined), getStage: () => null } })
    expect(moveEntity).toHaveBeenCalledWith('a', 144, 64, false)
  })

  it('with the magnet on, a bigger area snaps by its own edges', () => {
    const moveEntity = vi.fn()
    renderEntities([entity('big', 16, 32, { Collider: { width: 64, height: 64, offsetX: 0, offsetY: 0, isSolid: true } })], { moveEntity, snapToGrid: true })
    nodes()[0].props.onDragEnd({ cancelBubble: false, evt: { altKey: false }, target: { x: (v?: number) => (v === undefined ? 100 : undefined), y: (v?: number) => (v === undefined ? 100 : undefined), getStage: () => null } })
    const [, x, y] = moveEntity.mock.calls[0]
    expect((x - 32) % 32).toBe(0)
    expect(y % 32).toBe(0)
  })

  it('with the magnet off, an entity is dropped on the pixel (outside the map too)', () => {
    const moveEntity = vi.fn()
    renderEntities([entity('f', 50, 61)], { moveEntity, snapToGrid: false })
    const drop = (x: number, y: number) => {
      const target = { x: (v?: number) => (v === undefined ? x : undefined), y: (v?: number) => (v === undefined ? y : undefined), getStage: () => null }
      nodes()[0].props.onDragEnd({ cancelBubble: false, evt: { altKey: false }, target })
    }
    drop(150.4, 70.6)
    expect(moveEntity).toHaveBeenLastCalledWith('f', 150, 71, true)
    drop(-30, 99999)
    expect(moveEntity).toHaveBeenLastCalledWith('f', -30, 99999, true)
  })

  it('an entity without a collider has no area drawn, wherever it stands', () => {
    renderEntities([entity('f', 50, 61)])
    runOverlay()
    expect(drawn.footprint).not.toHaveBeenCalled()
  })

  it('an entity with a collider shows exactly that box, whatever its size', () => {
    renderEntities([entity('f', 50, 61, { Collider: { width: 45, height: 13, offsetX: 3, offsetY: -2, isSolid: true } })])
    runOverlay()
    expect(drawn.footprint.mock.calls.map((c) => c.slice(1, 5))).toEqual([[30.5, 46, 45, 13]])
  })

  it('double-clicking an entity with an Event opens its event editor; others do nothing', () => {
    const onOpenEvent = vi.fn()
    renderEntities([entity('ev', 16, 32, { Event: { states: [] } }), entity('plain', 48, 32)], { onOpenEvent })
    const ev = nodes().find((n) => n.props.x === 16)!
    const plain = nodes().find((n) => n.props.x === 48)!
    ev.props.onDblClick({ cancelBubble: false, evt: { button: 0 } })
    expect(onOpenEvent).toHaveBeenCalledWith('ev')
    plain.props.onDblClick({ cancelBubble: false, evt: { button: 0 } })
    plain.props.onDblTap({ cancelBubble: false })
    expect(onOpenEvent).toHaveBeenCalledTimes(1)
  })

  it("tints each entity's area with its Tag colour (unknown or empty = white)", () => {
    const box = { Collider: { width: 32, height: 32 } }
    renderEntities([entity('a', 16, 32, { ...box, Tag: { tag: 'x', color: 'mint' } }), entity('b', 48, 32, { ...box, Tag: { tag: 'x', color: 'nope' } }), entity('c', 80, 32, box)], { selectedEntityId: 'a' })
    runOverlay()
    const byX = Object.fromEntries(drawn.footprint.mock.calls.map((c) => [c[1], c[5]]))
    expect(byX[0]).toBe('160,235,196')
    expect(byX[32]).toBe('255,255,255')
    expect(byX[64]).toBe('255,255,255')
  })

  it('only the left button selects on click; the middle button (pan) does not', () => {
    const setSelectedEntityId = vi.fn()
    renderEntities([entity('a', 16, 32)], { setSelectedEntityId })
    const n = nodes()[0]
    n.props.onClick({ cancelBubble: false, evt: { button: 1 } })
    expect(setSelectedEntityId).not.toHaveBeenCalled()
    n.props.onClick({ cancelBubble: false, evt: { button: 0 } })
    expect(setSelectedEntityId).toHaveBeenCalledWith('a')
  })
})

