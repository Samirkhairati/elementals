import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import type { TilesetData } from '@/types/editor'
import type { TileAtlas, TileData, TilesetMetaPatch } from '../../../../../shared/tileset'
import { openByDefaultInTests } from '@/lib/openState'
import { getTilesetSettings, resetTilesetSettingsForTests } from '@/lib/tilesetSettings'
import { tilesetLook } from '@/lib/tileDraw'
import { TileSetEditor, type TileSetMode } from './TileSetEditor'

beforeEach(() => {
  openByDefaultInTests()
  resetTilesetSettingsForTests()
  vi.useFakeTimers()
})
afterEach(() => vi.useRealTimers())

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='
const tileset = (tiles?: Record<string, TileData>, atlas?: TileAtlas): TilesetData => ({ name: 'garden', fileName: 'garden.png', folderPath: null, dataUrl: PNG, tiles, atlas })

function setup(mode: TileSetMode, tiles?: Record<string, TileData>, atlas?: TileAtlas, size = { w: 128, h: 64 }) {
  const onSave = vi.fn((_patch: TilesetMetaPatch) => Promise.resolve({ ok: true }))
  const r = render(<TileSetEditor tileset={tileset(tiles, atlas)} width={size.w} height={size.h} mode={mode} onSave={onSave} />)
  return { onSave, ...r }
}
/** The patch saved after the editor's short delay. */
async function saved(onSave: ReturnType<typeof vi.fn>): Promise<TilesetMetaPatch> {
  await act(async () => void (await vi.advanceTimersByTimeAsync(1000)))
  return onSave.mock.calls.at(-1)?.[0] as TilesetMetaPatch
}
/** Presses on the picture at shown units (zoom 1: every tile 32 units), drags to `to` and lets go. */
function drag(from: [number, number], to: [number, number] | [number, number][] = from, button = 0) {
  const canvas = screen.getByTestId('tileset-canvas')
  fireEvent.mouseDown(canvas, { clientX: from[0], clientY: from[1], button })
  const path = (Array.isArray(to[0]) ? to : [to]) as [number, number][]
  for (const [x, y] of path) fireEvent.mouseMove(window, { clientX: x, clientY: y, button })
  fireEvent.mouseUp(window, { button })
}
function commit(label: string, value: string) {
  const input = screen.getByLabelText(label) as HTMLInputElement
  fireEvent.change(input, { target: { value } })
  fireEvent.blur(input)
}

describe('TileSetEditor › Setup', () => {
  it('sets the atlas: tile size, margins and separation; the grid follows and the drawings get it at once', async () => {
    const { onSave } = setup('setup')
    expect(screen.getByText('4×2 tiles of 32×32 px')).toBeTruthy()
    commit('Tile width', '16')
    commit('Tile height', '16')
    expect(screen.getByText('8×4 tiles of 16×16 px')).toBeTruthy()
    expect(tilesetLook('garden.png').atlas.tileSize).toEqual({ w: 16, h: 16 })
    commit('Separation x', '1')
    expect((await saved(onSave))).toEqual({ atlas: { tileSize: { w: 16, h: 16 }, margin: { x: 0, y: 0 }, separation: { x: 1, y: 0 } } })
  })

  it('picks the cell sizes the tileset is listed for; all of them takes the key out', async () => {
    const { onSave } = setup('setup')
    fireEvent.click(screen.getByRole('checkbox', { name: '32 px cells' }))
    expect((await saved(onSave))).toEqual({ cellSizes: [16, 8] })
    fireEvent.click(screen.getByRole('checkbox', { name: '32 px cells' }))
    expect((await saved(onSave))).toEqual({ cellSizes: null })
  })

  it('merges dragged cells into one big tile and splits it again; undo and redo', async () => {
    const { onSave } = setup('setup')
    drag([10, 10], [40, 40])
    expect(screen.getByTestId('setup-selection').textContent).toBe('2×2 cells from 0, 0')
    fireEvent.click(screen.getByRole('button', { name: /Merge into one tile/ }))
    expect((await saved(onSave))).toEqual({ tiles: { '0,0': { size: { w: 2, h: 2 } } } })
    expect(screen.getAllByTestId('big-tile-outline')).toHaveLength(1)
    // a click inside the big tile picks it; Split makes it single cells
    drag([40, 40])
    fireEvent.click(screen.getByRole('button', { name: /Split/ }))
    expect((await saved(onSave))).toEqual({ tiles: null })
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect((await saved(onSave))).toEqual({ tiles: { '0,0': { size: { w: 2, h: 2 } } } })
    fireEvent.click(screen.getByRole('button', { name: 'Redo' }))
    expect((await saved(onSave))).toEqual({ tiles: null })
  })

  it('adds and removes project-wide custom data layers beside the built-in ground', async () => {
    setup('setup')
    const card = screen.getByTestId('custom-data-layers')
    expect(within(card).getByText('ground')).toBeTruthy()
    fireEvent.change(within(card).getByLabelText('New data layer name'), { target: { value: 'slow' } })
    fireEvent.click(within(card).getByRole('button', { name: 'Add data layer' }))
    expect(getTilesetSettings().customData).toEqual([{ name: 'slow', type: 'string' }])
    fireEvent.click(within(card).getByRole('button', { name: 'Delete slow' }))
    fireEvent.click(within(screen.getByRole('alertdialog')).getByText('Delete'))
    expect(getTilesetSettings().customData).toEqual([])
  })
})

describe('TileSetEditor › Select', () => {
  it('shows the texture origin on the map grid: the painted cell, its anchor and a big tile\'s own cells; dragging moves it', async () => {
    const { onSave } = setup('select', { '1,0': { size: { w: 1, h: 2 } } })
    drag([40, 8])
    const view = screen.getByTestId('origin-view')
    expect(within(view).getByTestId('origin-anchor')).toBeTruthy()
    expect(within(view).getByTestId('origin-tile-cells').children).toHaveLength(1) // one line between its two cells
    expect(within(view).queryByTestId('origin-offset')).toBeNull()
    const scale = parseFloat(view.style.width) / 96 // three cells wide
    fireEvent.mouseDown(view, { clientX: 0, clientY: 0, button: 0 })
    fireEvent.mouseMove(window, { clientX: 0, clientY: 30 * scale, shiftKey: true })
    expect((screen.getByLabelText('Texture origin y') as HTMLInputElement).value).toBe('32')
    expect(within(view).getByTestId('origin-offset')).toBeTruthy()
    fireEvent.mouseUp(window, { button: 0 })
    expect((await saved(onSave)).tiles?.['1,0']).toEqual({ size: { w: 1, h: 2 }, origin: { x: 0, y: 32 } })
    // the arrow keys nudge it, the button puts it back; one drag was one undo step
    fireEvent.keyDown(view, { key: 'ArrowUp' })
    expect((await saved(onSave)).tiles?.['1,0'].origin).toEqual({ x: 0, y: 31 })
    fireEvent.click(screen.getByRole('button', { name: 'Reset texture origin' }))
    expect((await saved(onSave)).tiles?.['1,0']).toEqual({ size: { w: 1, h: 2 } })
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect((screen.getByLabelText('Texture origin y') as HTMLInputElement).value).toBe('0')
  })

  it('edits the picked tile: rendering, probability, collision, animation, custom data and alternatives', async () => {
    resetTilesetSettingsForTests({ customData: [{ name: 'slow', type: 'bool' }], patterns: [] })
    const { onSave } = setup('select')
    expect(screen.getByText('Click a tile on the picture.')).toBeTruthy()
    drag([40, 8]) // tile (1, 0)
    expect(screen.getByText('Tile 1, 0')).toBeTruthy()
    commit('Texture origin y', '32')
    commit('Tile z index', '2')
    commit('Tile probability', '0.25')
    fireEvent.click(screen.getByRole('radio', { name: 'Solid' }))
    fireEvent.click(screen.getByRole('button', { name: /Animate/ }))
    commit('Animation frames', '3')
    fireEvent.click(screen.getByRole('checkbox', { name: 'slow value' }))
    fireEvent.change(screen.getByLabelText('ground value'), { target: { value: 'sand' } })
    fireEvent.blur(screen.getByLabelText('ground value'))
    fireEvent.click(screen.getByRole('button', { name: /Flip H/ }))
    expect((await saved(onSave)).tiles).toEqual({
      '1,0': {
        origin: { x: 0, y: 32 },
        z: 2,
        probability: 0.25,
        collision: 'full',
        animation: { frames: 3, columns: 0, fps: 6, mode: 'loop' },
        data: { slow: true, ground: 'sand' },
        alternatives: [{ id: 1, flipH: true }],
      },
    })
    expect(screen.getAllByTestId('alternative-row')).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'Delete alternative 1' }))
    fireEvent.click(screen.getByRole('button', { name: /No animation/ }))
    const tile = (await saved(onSave)).tiles?.['1,0']
    expect(tile?.alternatives).toBeUndefined()
    expect(tile?.animation).toBeUndefined()
  })

  it('numbers the picked tile\'s animation frames on the picture and says which are past its edge', async () => {
    setup('select', { '0,0': { animation: { frames: 6, columns: 2, fps: 6, mode: 'loop' } } })
    drag([8, 8])
    const frames = screen.getByTestId('animation-frames').querySelectorAll('[data-frame]')
    expect([...frames].map((f) => f.textContent)).toEqual(['1', '2', '3', '4', '5', '6'])
    // frame 3 starts the second row
    const box = (i: number) => frames[i].querySelector('rect')!
    expect([box(2).getAttribute('x'), Number(box(2).getAttribute('y')) > Number(box(1).getAttribute('y'))]).toEqual(['1.5', true])
    expect(screen.getByRole('alert').textContent).toMatch(/2 frames are past/)
    // a tile without an animation: no frames, and the card stays open
    drag([40, 40])
    expect(screen.queryByTestId('animation-frames')?.childElementCount).toBe(0)
    expect(screen.getByRole('button', { name: /^Animation/ }).getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByTestId('collision-canvas')).toBeTruthy()
  })

  it('picks a big tile as one from any of its cells and gives it a polygon collision', async () => {
    const { onSave } = setup('select', { '0,0': { size: { w: 2, h: 2 } } })
    drag([40, 40])
    expect(screen.getByText('Tile 0, 0')).toBeTruthy()
    expect(screen.getByText('2×2 cells')).toBeTruthy()
    fireEvent.click(screen.getByRole('radio', { name: 'Polygon' }))
    expect((await saved(onSave)).tiles?.['0,0'].collision).toEqual({ polygons: [[{ x: 0, y: 32 }, { x: 64, y: 32 }, { x: 64, y: 64 }, { x: 0, y: 64 }]] })
  })
})

describe('TileSetEditor › Paint', () => {
  it('paints a property over many tiles with a drag (one undo step) and clears it with the right button', async () => {
    const { onSave } = setup('paint')
    expect(screen.getByLabelText('Paint property')).toBeTruthy()
    drag([8, 8], [[40, 8], [72, 8]]) // collision on tiles (0..2, 0)
    expect((await saved(onSave)).tiles).toEqual({ '0,0': { collision: 'full' }, '1,0': { collision: 'full' }, '2,0': { collision: 'full' } })
    expect(screen.getAllByTestId('collision-full')).toHaveLength(3)
    drag([40, 8], [40, 8], 2)
    expect(Object.keys((await saved(onSave)).tiles ?? {})).toEqual(['0,0', '2,0'])
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect((await saved(onSave)).tiles).toBeNull()
  })

  it('works on a 16 px atlas: every tile is 32 units on the picture', async () => {
    const { onSave } = setup('paint', undefined, { tileSize: { w: 16, h: 16 }, margin: { x: 0, y: 0 }, separation: { x: 0, y: 0 } }, { w: 64, h: 32 })
    drag([40, 40])
    expect((await saved(onSave)).tiles).toEqual({ '1,1': { collision: 'full' } })
  })
})

describe('TileSetEditor › Movement', () => {
  it('sets a tile\'s slope in Select: side, steepness and speed; None takes it out', async () => {
    const { onSave } = setup('select')
    drag([40, 8])
    fireEvent.click(screen.getByRole('radio', { name: 'Slope' }))
    fireEvent.click(screen.getByRole('radio', { name: 'Left' }))
    fireEvent.click(screen.getByRole('radio', { name: 'Gentle' }))
    commit('Walking speed', '0.8')
    expect((await saved(onSave)).tiles).toEqual({ '1,0': { movement: { kind: 'slope', up: 'left', rise: 16, speed: 0.8 } } })
    expect(screen.getByTestId('movement-slope')).toBeTruthy()
    commit('Up per tile', '24')
    expect((await saved(onSave)).tiles?.['1,0'].movement).toMatchObject({ rise: 24 })
    expect((screen.getByRole('radio', { name: 'Custom' }) as HTMLElement).getAttribute('aria-checked')).toBe('true')
    fireEvent.click(within(screen.getByTestId('tile-movement')).getByRole('radio', { name: 'None' }))
    expect(await saved(onSave)).toEqual({ tiles: null })
  })

  it('paints a movement on many tiles with one drag; right-click clears it', async () => {
    const { onSave } = setup('paint')
    fireEvent.click(screen.getByLabelText('Paint property'))
    fireEvent.click(screen.getByRole('option', { name: 'Movement' }))
    fireEvent.click(screen.getByRole('radio', { name: 'Ledge' }))
    drag([8, 8], [[40, 8], [72, 8]])
    const ledge = { movement: { kind: 'ledge', hop: 'down' } }
    expect((await saved(onSave)).tiles).toEqual({ '0,0': ledge, '1,0': ledge, '2,0': ledge })
    drag([40, 8], [40, 8], 2)
    expect((await saved(onSave)).tiles).toEqual({ '0,0': ledge, '2,0': ledge })
  })
})
