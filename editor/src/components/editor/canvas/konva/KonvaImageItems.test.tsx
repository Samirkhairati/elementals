/* eslint-disable @typescript-eslint/no-explicit-any -- tests record react-konva nodes */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render } from '@testing-library/react'

// react-konva needs a real canvas; here its nodes are recorded and rendered as plain elements.
const recorded: { kind: string; props: Record<string, any> }[] = []
vi.mock('react-konva', () => {
  const make = (kind: string) =>
    function Node({ children, ...props }: any) {
      recorded.push({ kind, props })
      return <div data-kind={kind}>{children}</div>
    }
  return { Group: make('Group'), Rect: make('Rect'), Shape: make('Shape'), Line: make('Line') }
})

import { KonvaImageItems } from './KonvaImageItems'
import { makeImageLayer, makePicture } from '@/test/helpers'
import { sceneIndex } from '@/lib/sceneIndex'

/** An image layer node with pictures (`images` in the old shape: id, x, y, z...). */
const imageLayer = (id: string, over: Record<string, any> = {}): any => {
  const { images = [{ id: `${id}-1`, x: 32, y: 32, z: 0 }], ...rest } = over
  return makeImageLayer(id, images.map((i: any) => makePicture(i.id, { assetId: undefined, ...i })), { name: id, ...rest })
}

const handles = () => recorded.filter((r) => r.kind === 'Group' && r.props.name === 'image-handle')
const down = (handle: { props: Record<string, any> }, evt: Record<string, any> = {}) => {
  const e = { cancelBubble: false, evt: { button: 0, shiftKey: false, ...evt } }
  handle.props.onMouseDown(e)
  return e
}

function renderItems(over: Record<string, any> = {}) {
  recorded.length = 0
  const props = { selectedImageId: null, selectImage: vi.fn(), moveImage: vi.fn(), snapToGrid: true, activateLayer: vi.fn(), ...over }
  // The scene tree of the layers handed in (a locked / hidden flag is read from it, with the groups above).
  const index = sceneIndex([...(over.otherLayers ?? []), ...(over.layer ? [over.layer] : [])])
  render(<KonvaImageItems index={index} {...(props as any)} />)
  return props
}

beforeEach(() => (recorded.length = 0))

describe('KonvaImageItems', () => {
  it('only the active image layer has handles unless other layers are handed in', () => {
    renderItems({ layer: imageLayer('A'), otherLayers: [] })
    expect(handles()).toHaveLength(1)
    renderItems({ layer: imageLayer('A'), otherLayers: [imageLayer('B'), imageLayer('C')] })
    expect(handles()).toHaveLength(3)
  })

  it('leaves out hidden and locked layers among the others, and stacks the active layer last (on top)', () => {
    const at = (id: string, x: number, over: Record<string, any> = {}) => imageLayer(id, { images: [{ id: `${id}-1`, x, y: 32, z: 0 }], ...over })
    renderItems({ layer: at('A', 1), otherLayers: [at('B', 2, { visible: false }), at('C', 3, { locked: true }), at('D', 4)] })
    expect(handles().map((h) => h.props.x)).toEqual([4, 1])
  })

  it('a locked sprite does not listen, and a Node that picks as one only holds its sprites together', () => {
    const pic = (id: string, over: Record<string, any> = {}) => makePicture(id, { assetId: undefined, x: 32, y: 32, ...over })
    const group = { id: 'g', type: 'group', name: 'g', pickAsOne: true, children: [pic('m1')] }
    const layer = makeImageLayer('A', [pic('own', { locked: true }), group as any, pic('free')])
    renderItems({ layer, otherLayers: [] })
    const byId = Object.fromEntries(handles().map((h) => [h.props.imageId, h.props.listening]))
    expect(byId).toEqual({ own: false, m1: true, free: true })
  })

  it('picking an image of another layer selects it (its layer becomes the active one with it)', () => {
    const props = renderItems({ layer: imageLayer('A'), otherLayers: [imageLayer('B')] })
    const e = down(handles()[0]) // B's handle is first
    expect(props.selectImage).toHaveBeenCalledWith('B', 'B-1', 'replace')
    expect(e.cancelBubble).toBe(true)
  })

  it('picking an image of the active layer does not re-activate it', () => {
    const props = renderItems({ layer: imageLayer('A'), otherLayers: [imageLayer('B')] })
    down(handles()[1])
    expect(props.activateLayer).not.toHaveBeenCalled()
    expect(props.selectImage).toHaveBeenCalledWith('A', 'A-1', 'replace')
  })

  it('the selection frame shows on the active layer only, even if another layer reuses the id', () => {
    renderItems({ layer: imageLayer('A'), otherLayers: [imageLayer('B', { images: [{ id: 'A-1', x: 0, y: 0, z: 0 }] })], selectedImageId: 'A-1' })
    const frames = recorded.filter((r) => r.kind === 'Rect' && r.props.dash)
    expect(frames).toHaveLength(1)
  })

  it('Shift + left is left to the canvas (secondary click), and handles do not listen while placing', () => {
    const props = renderItems({ layer: imageLayer('A'), otherLayers: [] })
    const e = down(handles()[0], { shiftKey: true })
    expect(e.cancelBubble).toBe(false)
    expect(props.selectImage).not.toHaveBeenCalled()

    renderItems({ layer: imageLayer('A'), otherLayers: [], placing: true })
    expect(handles()[0].props.listening).toBe(false)
  })

  describe('Shift locks a drag to one axis', () => {
    const target = (x: number, y: number) => ({ _x: x, _y: y, x(v?: number) { if (v !== undefined) this._x = v; return this._x }, y(v?: number) { if (v !== undefined) this._y = v; return this._y }, getStage: () => null })
    const move = (handle: { props: Record<string, any> }, t: ReturnType<typeof target>, at: [number, number], shiftKey: boolean) => {
      t.x(at[0])
      t.y(at[1])
      act(() => handle.props.onDragMove({ cancelBubble: false, target: t, evt: { shiftKey } }))
    }
    const start = () => {
      const props = renderItems({ layer: imageLayer('A'), otherLayers: [], snapToGrid: false })
      const handle = handles()[0]
      const t = target(32, 32)
      act(() => handle.props.onDragStart({ cancelBubble: false, target: t, evt: { shiftKey: false } }))
      return { props, handle, t }
    }

    it('keeps the picture in the row or column it started from, and shows two guide lines along the edges', () => {
      const { handle, t } = start()
      move(handle, t, [100, 40], true)
      expect([t.x(), t.y()]).toEqual([100, 32])
      move(handle, t, [160, 108], true)
      expect([t.x(), t.y()]).toEqual([160, 32])
      move(handle, t, [20, 300], true)
      expect([t.x(), t.y()]).toEqual([20, 32])
      const lines = recorded.filter((r) => r.kind === 'Line')
      expect(lines.length).toBeGreaterThanOrEqual(2)
      const last = lines.slice(-2).map((l) => l.props.points)
      // horizontal lines (same y at both ends), one per top / bottom edge of the picture
      expect(last.every((p: number[]) => p[1] === p[3])).toBe(true)
      expect(last[0][1]).not.toBe(last[1][1])
    })

    it('lets go of the lock when Shift is released, and the drop lands where the last move put it', () => {
      const { props, handle, t } = start()
      move(handle, t, [100, 40], true)
      move(handle, t, [160, 108], true)
      move(handle, t, [170, 140], false)
      expect([t.x(), t.y()]).toEqual([170, 140])
      act(() => handle.props.onDragEnd({ cancelBubble: false, target: t, evt: {} }))
      expect(props.moveImage).toHaveBeenCalledWith('A', 'A-1', 170, 140)
    })
  })

  describe('dragging a picked set (a group)', () => {
    const target = (x: number, y: number) => ({ _x: x, _y: y, x(v?: number) { if (v !== undefined) this._x = v; return this._x }, y(v?: number) { if (v !== undefined) this._y = v; return this._y }, getStage: () => null })
    const layer = () => imageLayer('A', { images: [{ id: 'g1', x: 32, y: 32, z: 0 }, { id: 'g2', x: 96, y: 64, z: 1 }, { id: 'solo', x: 200, y: 200, z: 2 }] })

    it('dragging a picked picture moves every picked one by the same amount, as one move, while the rest of the group follows in the preview', () => {
      const dragRef = { current: null as any }
      const moveImages = vi.fn()
      const props = renderItems({ layer: layer(), otherLayers: [], snapToGrid: false, pickedImageIds: ['g1', 'g2'], selectedImageId: 'g1', moveImages, dragRef })
      const handle = handles().find((h) => h.props.x === 32)!
      const stage = { batchDraw: vi.fn(), container: () => null }
      const t = { ...target(32, 32), getStage: () => stage }
      act(() => handle.props.onDragStart({ cancelBubble: false, target: t, evt: {} }))
      t.x(50)
      t.y(40)
      act(() => handle.props.onDragMove({ cancelBubble: false, target: t, evt: { shiftKey: false } }))
      expect(dragRef.current).toMatchObject({ id: 'g1', x: 50, y: 40, along: { ids: ['g1', 'g2'], dx: 18, dy: 8 } })
      // the pictures are drawn on the content layer below the handles: it is redrawn so they follow the mouse
      expect(stage.batchDraw).toHaveBeenCalled()
      act(() => handle.props.onDragEnd({ cancelBubble: false, target: t, evt: {} }))
      expect(moveImages).toHaveBeenCalledWith('A', ['g1', 'g2'], 18, 8)
      expect(props.moveImage).not.toHaveBeenCalled()
      expect(dragRef.current).toBeNull()
    })

    it('a picture outside the picked set, or a single pick, moves alone', () => {
      const moveImages = vi.fn()
      const props = renderItems({ layer: layer(), otherLayers: [], snapToGrid: false, pickedImageIds: ['g1', 'g2'], selectedImageId: 'g1', moveImages })
      const solo = handles().find((h) => h.props.x === 200)!
      const t = target(200, 200)
      act(() => solo.props.onDragStart({ cancelBubble: false, target: t, evt: {} }))
      t.x(210)
      act(() => solo.props.onDragMove({ cancelBubble: false, target: t, evt: { shiftKey: false } }))
      act(() => solo.props.onDragEnd({ cancelBubble: false, target: t, evt: {} }))
      expect(props.moveImage).toHaveBeenCalledWith('A', 'solo', 210, 200)
      expect(moveImages).not.toHaveBeenCalled()
    })
  })

  describe('resize handles (Images panel › Resize)', () => {
    const asset = { id: 'graphic:a.png', meta: { version: 1, name: 'a', kind: 'object', frameWidth: 32, frameHeight: 16, margin: 0, spacing: 0, pivotX: 0.5, pivotY: 1 }, sheets: { 'a.png': '' } }
    const layer = () => imageLayer('A', { images: [{ id: 'A-1', graphicId: 'a.png', x: 100, y: 200, z: 0 }] })
    const resizeHandles = () => recorded.filter((r) => r.kind === 'Shape' && r.props.name === 'resize-handle').slice(-4)

    it('show only for the picture being resized', () => {
      renderItems({ layer: layer(), spriteAssets: { 'graphic:a.png': asset }, selectedImageId: 'A-1', resizeImage: vi.fn() })
      expect(resizeHandles()).toHaveLength(0)
      renderItems({ layer: layer(), spriteAssets: { 'graphic:a.png': asset }, selectedImageId: 'A-1', resizingImageId: 'A-1', resizeImage: vi.fn() })
      expect(resizeHandles().map((h) => [h.props.corner, h.props.x, h.props.y])).toEqual([
        ['nw', 84, 184],
        ['ne', 116, 184],
        ['sw', 84, 200],
        ['se', 116, 200],
      ])
    })

    it('dragging a corner scales the picture with the opposite corner fixed, applied once when let go', () => {
      const dragRef = { current: null as any }
      const resizeImage = vi.fn()
      renderItems({ layer: layer(), spriteAssets: { 'graphic:a.png': asset }, selectedImageId: 'A-1', resizingImageId: 'A-1', resizeImage, dragRef })
      const se = resizeHandles().find((h) => h.props.corner === 'se')!
      const stage = { batchDraw: vi.fn() }
      const t = { _x: 148, _y: 216, x() { return this._x }, y() { return this._y }, position(p: { x: number; y: number }) { this._x = p.x; this._y = p.y }, getStage: () => stage }
      act(() => se.props.onDragStart({ cancelBubble: false, target: t }))
      act(() => se.props.onDragMove({ cancelBubble: false, target: t }))
      expect(dragRef.current).toEqual({ id: 'A-1', scale: 2, x: 116, y: 216 })
      expect(stage.batchDraw).toHaveBeenCalled()
      expect(resizeImage).not.toHaveBeenCalled()
      act(() => se.props.onDragEnd({ cancelBubble: false, target: t }))
      expect(resizeImage).toHaveBeenCalledWith('A', 'A-1', { scale: 2, x: 116, y: 216 })
      expect(dragRef.current).toBeNull()
    })

    it('a mouse-down on a handle does not reach the canvas', () => {
      renderItems({ layer: layer(), spriteAssets: { 'graphic:a.png': asset }, selectedImageId: 'A-1', resizingImageId: 'A-1', resizeImage: vi.fn() })
      const e = { cancelBubble: false }
      resizeHandles()[0].props.onMouseDown(e)
      expect(e.cancelBubble).toBe(true)
    })
  })
})
