import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import type { TilesetData } from '@/types/editor'
import type { AutotileSet } from '../../../../../shared/autotile'
import type { TileData } from '../../../../../shared/tileset'
import { openByDefaultInTests } from '@/lib/openState'
import { AutotileEditor } from './AutotileEditor'

beforeEach(() => {
  openByDefaultInTests()
  vi.useFakeTimers()
})
afterEach(() => vi.useRealTimers())

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='
const tileset = (autotiles?: AutotileSet[]): TilesetData => ({ name: 'meadow', fileName: 'meadow.png', folderPath: null, dataUrl: PNG, autotiles })
const grassSet: AutotileSet = { id: 'm', name: 'Meadow', mode: 'blob', terrains: [{ id: 'grass', name: 'Grass', color: '#4caf50' }], tiles: [] }

const saveTiles = vi.fn((_tiles: Record<string, TileData>) => Promise.resolve({ ok: true }))

/** Presses and lets go on the canvas at a pixel of the picture (zoom 1, the canvas at the page's corner in jsdom). */
function press(x: number, y: number, opts: { button?: number; shiftKey?: boolean } = {}) {
  fireEvent.mouseDown(screen.getByTestId('autotile-canvas'), { clientX: x, clientY: y, button: opts.button ?? 0, shiftKey: opts.shiftKey })
  fireEvent.mouseUp(window, { button: opts.button ?? 0 })
}
/** The saves after the editor's short delay. */
async function saved(onSave: ReturnType<typeof vi.fn>): Promise<AutotileSet[]> {
  await act(async () => void (await vi.advanceTimersByTimeAsync(1000)))
  return onSave.mock.calls.at(-1)?.[0] as AutotileSet[]
}

describe('AutotileEditor', () => {
  it('makes a set and a terrain, labels parts on the picture and saves', async () => {
    const onSave = vi.fn(() => Promise.resolve({ ok: true }))
    render(<AutotileEditor onSaveTiles={saveTiles} tileset={tileset()} width={64} height={64} onSave={onSave} />)
    expect(screen.getByText('Make a set with + to start.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'New terrain set' }))
    // no terrain yet: a click on the picture says what to do
    press(16, 16)
    expect(screen.getByRole('alert').textContent).toMatch(/Add a terrain/)
    fireEvent.click(screen.getByRole('button', { name: 'New terrain' }))
    expect(screen.getByTestId('label-terrain').textContent).toBe('Grass')
    press(16, 16) // the centre of tile (0, 0)
    press(40, 4) // the north-west corner of tile (1, 0)
    const [set] = (await saved(onSave))
    expect(set).toMatchObject({ name: 'Terrain set', mode: 'blob' })
    expect(set.terrains.map((t) => t.name)).toEqual(['Grass'])
    expect(set.tiles).toEqual([{ x: 0, y: 0, center: set.terrains[0].id, bits: {} }, { x: 1, y: 0, bits: { nw: set.terrains[0].id } }])
  })

  it('offers to hang tall edges below their cell, and puts them back', async () => {
    saveTiles.mockClear()
    const set: AutotileSet = { ...grassSet, tiles: [{ x: 0, y: 0, center: 'grass', bits: { n: 'grass' } }] }
    const tall = { size: { w: 1, h: 2 } }
    const at = (tiles: Record<string, TileData>) => <AutotileEditor onSaveTiles={saveTiles} tileset={{ ...tileset([set]), tiles }} width={64} height={64} onSave={vi.fn(() => Promise.resolve({ ok: true }))} />
    const { rerender } = render(at({ '0,0': tall }))
    expect(screen.getAllByTestId('wall-outline')).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: /Hang them below/ }))
    const hung = { '0,0': { ...tall, origin: { x: 0, y: 32 } } }
    expect(saveTiles).toHaveBeenLastCalledWith(hung)
    rerender(at(hung))
    expect(screen.queryByTestId('wall-outline')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Put back/ }))
    expect(saveTiles).toHaveBeenLastCalledWith({ '0,0': tall })
  })

  it('has a labelling guide behind the canvas info icon and no Label from pixels', async () => {
    render(<AutotileEditor onSaveTiles={saveTiles} tileset={tileset()} width={64} height={64} onSave={vi.fn(() => Promise.resolve({ ok: true }))} />)
    fireEvent.click(screen.getByRole('button', { name: 'New terrain set' }))
    fireEvent.click(screen.getByRole('button', { name: 'How to label tiles' }))
    expect(screen.getByTestId('label-guide').textContent).toMatch(/empty means "not this terrain"/)
    expect(screen.queryByText(/Label from pixels/)).toBeNull()
  })

  it('Shift labels a whole tile, right-click clears a part, Shift+right-click takes the tile out; undo and redo', async () => {
    const onSave = vi.fn(() => Promise.resolve({ ok: true }))
    render(<AutotileEditor onSaveTiles={saveTiles} tileset={tileset([grassSet])} width={64} height={32} onSave={onSave} />)
    press(5, 5, { shiftKey: true })
    expect((await saved(onSave))[0].tiles[0]).toEqual({ x: 0, y: 0, center: 'grass', bits: { n: 'grass', ne: 'grass', e: 'grass', se: 'grass', s: 'grass', sw: 'grass', w: 'grass', nw: 'grass' } })
    press(16, 16, { button: 2 })
    expect((await saved(onSave))[0].tiles[0].center).toBeUndefined()
    press(16, 16, { button: 2, shiftKey: true })
    expect((await saved(onSave))[0].tiles).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect((await saved(onSave))[0].tiles).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'Redo' }))
    expect((await saved(onSave))[0].tiles).toEqual([])
  })

  it('selects tiles to fill them with the terrain, weigh them and take them out', async () => {
    const onSave = vi.fn(() => Promise.resolve({ ok: true }))
    render(<AutotileEditor onSaveTiles={saveTiles} tileset={tileset([grassSet])} width={64} height={32} onSave={onSave} />)
    fireEvent.click(screen.getByRole('radio', { name: /Select/ }))
    fireEvent.mouseDown(screen.getByTestId('autotile-canvas'), { clientX: 4, clientY: 4, button: 0 })
    fireEvent.mouseMove(window, { clientX: 40, clientY: 4 })
    fireEvent.mouseUp(window, { button: 0 })
    expect(screen.getByTestId('autotile-selection').textContent).toMatch(/2 tiles selected, 0 in the set/)
    fireEvent.click(screen.getByRole('button', { name: /Fill with Grass/ }))
    expect((await saved(onSave))[0].tiles).toHaveLength(2)
    const weight = screen.getByRole('textbox', { name: 'Tile probability' }) as HTMLInputElement
    fireEvent.change(weight, { target: { value: '0.5' } })
    fireEvent.blur(weight)
    expect((await saved(onSave))[0].tiles.map((t) => t.weight)).toEqual([0.5, 0.5])
    fireEvent.click(screen.getByRole('button', { name: /Remove from set/ }))
    expect((await saved(onSave))[0].tiles).toEqual([])
  })

  it('a corners set marks its first terrain as the background and shows a failed save', async () => {
    const onSave = vi.fn(() => Promise.resolve({ ok: false, error: 'Disk full' }))
    const corners: AutotileSet = { ...grassSet, mode: 'corners', terrains: [...grassSet.terrains, { id: 'path', name: 'Path', color: '#c8a165' }] }
    render(<AutotileEditor onSaveTiles={saveTiles} tileset={tileset([corners])} width={64} height={32} onSave={onSave} />)
    expect(screen.getAllByText('background')).toHaveLength(1)
    press(4, 4)
    await act(async () => {
      vi.advanceTimersByTime(1000)
      await Promise.resolve()
    })
    expect(screen.getByRole('alert').textContent).toBe('Disk full')
  })

  it('shows the parts of the tile under the pointer as shapes, the one to label ringed', async () => {
    render(<AutotileEditor onSaveTiles={saveTiles} tileset={tileset([grassSet])} width={64} height={32} onSave={vi.fn(() => Promise.resolve({ ok: true }))} />)
    fireEvent.mouseMove(screen.getByTestId('autotile-canvas'), { clientX: 16, clientY: 16 })
    const parts = screen.getByTestId('hover-parts').querySelectorAll('path[data-part]')
    expect(parts).toHaveLength(9)
    expect(screen.getByTestId('hover-parts').querySelector('path[data-part="center"]')?.getAttribute('stroke')).toBe('#facc15')
  })

  it('lists the patterns, the missing ones in red, and labels a clicked tile as the picked pattern', async () => {
    const onSave = vi.fn(() => Promise.resolve({ ok: true }))
    const trail: AutotileSet = { id: 't', name: 'Trail', mode: 'sides', terrains: [{ id: 'trail', name: 'Trail', color: '#c8a165' }], tiles: [{ x: 0, y: 0, center: 'trail', bits: {} }] }
    render(<AutotileEditor onSaveTiles={saveTiles} tileset={tileset([trail])} width={64} height={32} onSave={onSave} />)
    expect(screen.getByTestId('patterns-summary').textContent).toBe('15 of 16 missing')
    fireEvent.click(screen.getByRole('radio', { name: 'Missing' }))
    const missing = screen.getAllByRole('button', { name: 'Missing pattern' })
    expect(missing).toHaveLength(15)
    fireEvent.click(missing[0]) // joins north only
    expect(screen.getByTestId('stamp-chip')).toBeTruthy()
    press(40, 16) // tile (1, 0)
    expect((await saved(onSave))[0].tiles[1]).toEqual({ x: 1, y: 0, center: 'trail', bits: { n: 'trail' } })
    expect(screen.getByTestId('patterns-summary').textContent).toBe('14 of 16 missing')
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByTestId('stamp-chip')).toBeNull()
  })
})
