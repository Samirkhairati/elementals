import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import type { TileSelection, TilesetData } from '@/types/editor'
import { getTilesetSettings, resetTilesetSettingsForTests } from '@/lib/tilesetSettings'
import { PatternsPanel } from './PatternsPanel'
import { PaintSourceTabs } from './PaintSourceTabs'
import type { SceneEntry } from '../../../../../shared/scenes'

beforeEach(() => resetTilesetSettingsForTests())

const tilesets: TilesetData[] = [{ name: 'garden', fileName: 'garden.png', folderPath: null, dataUrl: 'data:,' }]
const brush: TileSelection = { width: 2, height: 1, tiles: [{ tilesetId: 'garden.png', x: 1, y: 0 }, { tilesetId: 'garden.png', x: 2, y: 0, alt: 1 }] }

describe('PatternsPanel', () => {
  it('saves the brush as a pattern, picks it, renames and deletes it', () => {
    const onPick = vi.fn()
    const { rerender } = render(<PatternsPanel tilesets={tilesets} brush={null} picked={null} onPick={onPick} />)
    expect(screen.getByText('No patterns yet.')).toBeTruthy()
    expect(screen.getByRole('button', { name: /Save brush as pattern/ })).toBeDisabled()
    rerender(<PatternsPanel tilesets={tilesets} brush={brush} picked={null} onPick={onPick} />)
    fireEvent.click(screen.getByRole('button', { name: /Save brush as pattern/ }))
    expect(getTilesetSettings().patterns).toEqual([
      { id: 'pattern-1', name: 'Pattern 1', size: { w: 2, h: 1 }, cells: { '0,0': { tilesetId: 'garden.png', x: 1, y: 0 }, '1,0': { tilesetId: 'garden.png', x: 2, y: 0, alt: 1 } } },
    ])
    expect(onPick).toHaveBeenLastCalledWith('pattern-1')
    // a new pattern opens its name for typing
    const input = screen.getByRole('textbox', { name: 'Pattern name' })
    fireEvent.change(input, { target: { value: 'Fence' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(getTilesetSettings().patterns[0].name).toBe('Fence')
    rerender(<PatternsPanel tilesets={tilesets} brush={brush} picked="pattern-1" onPick={onPick} />)
    expect(screen.getByRole('treeitem', { name: 'Fence' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText('2×1 · 2 tiles')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Delete Fence' }))
    expect(getTilesetSettings().patterns).toHaveLength(1)
    fireEvent.click(screen.getByText('Delete'))
    expect(getTilesetSettings().patterns).toEqual([])
    expect(onPick).toHaveBeenLastCalledWith(null)
  })

  it('saves the settings file a moment after a change', () => {
    vi.useFakeTimers()
    const save = vi.fn(() => Promise.resolve({ success: true }))
    ;(window as unknown as { electronAPI: unknown }).electronAPI = { saveTilesetSettings: save }
    render(<PatternsPanel tilesets={tilesets} brush={brush} picked={null} onPick={() => undefined} />)
    fireEvent.click(screen.getByRole('button', { name: /Save brush as pattern/ }))
    expect(save).not.toHaveBeenCalled()
    act(() => void vi.advanceTimersByTime(1000))
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ patterns: [expect.objectContaining({ id: 'pattern-1' })] }))
    vi.useRealTimers()
    delete (window as unknown as { electronAPI?: unknown }).electronAPI
  })
})

describe('PatternsPanel › scene tiles', () => {
  it('lists the scenes; a click starts placing one on every click, a second click stops', () => {
    const scene = { id: 'props/lamp', name: 'lamp', folder: 'props', node: { id: 'r', name: 'lamp', type: 'group', children: [] }, source: 'file', file: {} } as unknown as SceneEntry
    const onPlaceScene = vi.fn()
    const { rerender } = render(<PatternsPanel tilesets={tilesets} brush={null} picked={null} onPick={() => undefined} scenes={[scene]} onPlaceScene={onPlaceScene} />)
    fireEvent.click(screen.getByRole('button', { name: /lamp/ }))
    expect(onPlaceScene).toHaveBeenLastCalledWith(scene)
    rerender(<PatternsPanel tilesets={tilesets} brush={null} picked={null} onPick={() => undefined} scenes={[scene]} placingScene="props/lamp" onPlaceScene={onPlaceScene} />)
    expect(screen.getByRole('treeitem', { name: 'props/lamp' })).toHaveAttribute('aria-selected', 'true')
    fireEvent.click(screen.getByRole('button', { name: /lamp/ }))
    expect(onPlaceScene).toHaveBeenLastCalledWith(null)
  })
})

describe('PaintSourceTabs', () => {
  it('switches between Tiles, Patterns and Terrains', () => {
    const onChange = vi.fn()
    render(<PaintSourceTabs value="patterns" onChange={onChange} />)
    expect(screen.getByRole('radio', { name: /Patterns/ })).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(screen.getByRole('radio', { name: /Terrains/ }))
    expect(onChange).toHaveBeenCalledWith('terrains')
  })
})
