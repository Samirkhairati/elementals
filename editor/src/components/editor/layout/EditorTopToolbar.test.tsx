/* eslint-disable @typescript-eslint/no-explicit-any -- tests build partial editor contexts and entity props */
import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen } from '@testing-library/react'
import { EditorTopToolbar } from './EditorTopToolbar'
import { renderWithEditor } from '@/test/editorContext'
import { getLookView, resetLookView, setLookView } from '@/lib/look/lookView'
import { DEFAULT_CANVAS_VIEW, getCanvasView, resetCanvasView } from '@/hooks/editor/canvas/canvasView'
import { useGridStore } from '@/store/gridStore'

afterEach(() => {
  resetCanvasView()
  resetLookView()
  useGridStore.getState().resetGrid()
})

/** One node of every kind the View menu has an entry for. */
const everyKind = [
  { id: 'ground', type: 'tile', name: 'Ground', z: 0, data: {} },
  { id: 'grass', type: 'scatter', name: 'Grass', z: 0, data: {}, recipe: { plants: [] }, children: [] },
  { id: 'walls', type: 'collision', name: 'Walls', data: {}, children: [] },
  { id: 'zone', type: 'pluginLayer', kind: 'creatures.encounters', name: 'Encounters', data: {} },
  {
    id: 'lamp',
    type: 'entity',
    name: 'Lamp',
    x: 16,
    y: 32,
    components: { Event: { states: [] }, Light: { kind: 'point' }, Sound: {} },
    children: [
      { id: 'pic', type: 'picture', name: 'Post', graphicId: 'post.png', x: 0, y: 0 },
      { id: 'anim', type: 'animatedSprite', name: 'Flame', props: {} },
      { id: 'zone2', type: 'area', name: 'Area', props: {}, children: [] },
    ],
  },
  { id: 'look', type: 'look', name: 'Look', look: { default: { shaders: [{ id: 's', shader: 'wave' }] } } },
]
const town = (nodes: unknown[]) => ({ name: 'Town', fileName: 'town.json', width: 30, height: 20, nodes })

const base = (over: Record<string, any> = {}) => ({
  activeMap: { name: 'Town', fileName: 'town.json', width: 30, height: 20 },
  canUndo: true,
  canRedo: true,
  handleUndo: vi.fn(),
  handleRedo: vi.fn(),
  activeTool: 'brush',
  setActiveTool: vi.fn(),
  paintMode: 'discontinuous',
  setPaintMode: vi.fn(),
  showGrid: true,
  toggleShowGrid: vi.fn(),
  snapToGrid: true,
  toggleSnapToGrid: vi.fn(),
  ...over,
})

describe('EditorTopToolbar', () => {
  it('Play plays the open map, or the open scene', () => {
    const playActive = vi.fn()
    const { unmount } = renderWithEditor(<EditorTopToolbar />, base({ playActive }) as any)
    fireEvent.click(screen.getByRole('button', { name: 'Play map' }))
    expect(playActive).toHaveBeenCalledTimes(1)
    unmount()
    renderWithEditor(<EditorTopToolbar />, base({ playActive, activeMap: { name: 'demo/camp', fileName: 'demo/camp', width: 20, height: 15, scene: { id: 'demo/camp' } } }) as any)
    expect(screen.getByRole('button', { name: 'Play scene' })).toBeEnabled()
  })

  it('has no Collider tool: colliders are edited from the Properties panel only', () => {
    renderWithEditor(<EditorTopToolbar />, base() as any)
    expect(screen.queryByRole('button', { name: /Collider Tool/ })).toBeNull()
  })

  it('has the cell size of the active TileMap, only while painting tiles on one', () => {
    const setCellSize = vi.fn()
    const { unmount } = renderWithEditor(<EditorTopToolbar />, base({ cellSize: 32, setCellSize }) as any)
    expect(screen.getByRole('radio', { name: '32 px' })).toBeChecked()
    fireEvent.click(screen.getByRole('radio', { name: '16 px' }))
    expect(setCellSize).toHaveBeenCalledWith(16)
    unmount()
    renderWithEditor(<EditorTopToolbar />, base({ cellSize: null, setCellSize }) as any)
    expect(screen.queryByTestId('cell-size')).toBeNull()
  })

  it('Animation starts and stops all that moves by itself; it is off at first, and the View menu has no switch of its own for the wind', () => {
    renderWithEditor(<EditorTopToolbar />, base() as any)
    const button = screen.getByRole('button', { name: 'Preview animation' })
    expect(button).toHaveTextContent('Animation')
    expect(button).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(button)
    expect(getLookView().animate).toBe(true)
    expect(button).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(button)
    expect(getLookView().animate).toBe(false)
    openView()
    expect(screen.queryByRole('menuitemcheckbox', { name: 'Wind' })).toBeNull()
  })

  it('marks the active tool', () => {
    renderWithEditor(<EditorTopToolbar />, base({ activeTool: 'eraser' }) as any)
    expect(screen.getByRole('button', { name: /Eraser Tool/ })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: /Brush Tool/ })).toHaveAttribute('aria-pressed', 'false')
  })

  const openView = () => fireEvent.pointerDown(screen.getByRole('button', { name: 'View' }), { button: 0, ctrlKey: false })
  const viewItem = (name: string) => screen.getByRole('menuitemcheckbox', { name })

  it('the View menu switches every kind of node, looks, shaders, light and marks, and stays open', () => {
    renderWithEditor(<EditorTopToolbar />, base({ activeMap: town(everyKind) }) as any)
    openView()
    const keys = { TileMaps: 'tiles', Sprites: 'pictures', AnimatedSprites: 'sprites', StaticBodies: 'collision', Areas: 'areas', Lights: 'lightNodes', Sounds: 'soundNodes', 'Plugin layers and nodes': 'plugins', 'Light and shadows': 'light', Anchors: 'anchors', Names: 'labels', 'Event badges': 'badges' } as const
    for (const [name, key] of Object.entries(keys)) {
      expect(viewItem(name)).toHaveAttribute('aria-checked', 'true')
      fireEvent.click(viewItem(name))
      expect(getCanvasView()[key]).toBe(false)
      expect(viewItem(name)).toHaveAttribute('aria-checked', 'false')
    }
    fireEvent.click(viewItem('Shaders'))
    fireEvent.click(viewItem('Looks'))
    expect(getLookView()).toMatchObject({ enabled: false, shaders: false })
    fireEvent.click(screen.getByRole('menuitem', { name: 'Show everything' }))
    expect(getCanvasView()).toEqual(DEFAULT_CANVAS_VIEW)
    expect(getLookView()).toMatchObject({ enabled: true, shaders: true })
  })

  it('plays and pauses the preview of what moves', () => {
    renderWithEditor(<EditorTopToolbar />, base() as any)
    const btn = screen.getByRole('button', { name: 'Preview animation' })
    const was = getLookView().animate
    fireEvent.click(btn)
    expect(getLookView().animate).toBe(!was)
    fireEvent.click(btn)
    expect(getLookView().animate).toBe(was)
  })

  it('greys out what the map has none of, and says so', () => {
    renderWithEditor(<EditorTopToolbar />, base({ activeMap: town(everyKind.slice(0, 1)) }) as any)
    openView()
    expect(viewItem('TileMaps')).not.toHaveAttribute('aria-disabled')
    expect(viewItem('Light and shadows')).not.toHaveAttribute('aria-disabled')
    for (const name of ['Scatter', 'Sprites', 'Lights', 'Shaders', 'Names', 'Event badges']) expect(viewItem(name)).toHaveAttribute('aria-disabled', 'true')
    expect(viewItem('Sprites')).toHaveAttribute('title', 'This map has no Sprites')
    expect(viewItem('Lights')).toHaveAttribute('title', 'This map has no Node with a Light')
  })

  it('greys out everything the canvas shows without a map', () => {
    renderWithEditor(<EditorTopToolbar />, base({ activeMap: null }) as any)
    openView()
    expect(viewItem('TileMaps')).toHaveAttribute('title', 'Open a map first')
    expect(viewItem('Clip to map')).toHaveAttribute('aria-disabled', 'true')
  })

  it('has the brush and the eraser of a look mask while one is painted', () => {
    renderWithEditor(<EditorTopToolbar />, base() as any)
    expect(screen.queryByRole('button', { name: 'Mask eraser' })).toBeNull()
    act(() => setLookView({ brushing: true }))
    expect(screen.getByTestId('tool-context')).toHaveTextContent('Mask')
    expect(screen.queryByRole('button', { name: /Eraser Tool/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Mask eraser' }))
    expect(getLookView().brush.erase).toBe(true)
    expect(screen.getByRole('button', { name: 'Mask eraser' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'Mask brush' }))
    expect(getLookView().brush.erase).toBe(false)
  })

  it('Clip to map starts off, turns on and off, and is no part of Show everything', () => {
    renderWithEditor(<EditorTopToolbar />, base({ activeMap: town([]) }) as any)
    openView()
    expect(viewItem('Clip to map')).toHaveAttribute('aria-checked', 'false')
    fireEvent.click(viewItem('Clip to map'))
    expect(getCanvasView().clip).toBe(true)
    expect(screen.getByRole('menuitem', { name: 'Show everything' })).toHaveAttribute('aria-disabled', 'true')
    fireEvent.click(viewItem('Clip to map'))
    expect(getCanvasView().clip).toBe(false)
  })

  it('shows only the tools that fit the selected node', () => {
    const { unmount } = renderWithEditor(<EditorTopToolbar />, base({ toolContext: 'tiles' }) as any)
    const names = () => [...screen.getByRole('group', { name: /tools$/ }).querySelectorAll('button')].map((b) => b.getAttribute('aria-label'))
    expect(names()).toEqual(['Brush Tool', 'Line Tool', 'Eraser Tool', 'Rectangle fill Tool', 'Paint bucket Tool', 'Tile picker Tool', 'Hand Tool'])
    expect(screen.getByRole('group', { name: 'Paint mode' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Lock pictures to their layer' })).toBeNull()
    unmount()

    const r2 = renderWithEditor(<EditorTopToolbar />, base({ toolContext: 'collision', activeTool: 'move' }) as any)
    expect(names()).toEqual(['Move Tool', 'Resize Tool', 'Edit points Tool', 'Pen Tool', 'Rectangle shape Tool', 'Brush Tool', 'Line Tool', 'Eraser Tool', 'Rectangle fill Tool', 'Paint bucket Tool', 'Hand Tool'])
    expect(screen.getByRole('button', { name: 'Move Tool' })).toHaveAttribute('aria-pressed', 'true')
    // Paint modes only matter for tiles from a tileset.
    expect(screen.queryByRole('group', { name: 'Paint mode' })).toBeNull()
    expect(screen.getByTestId('tool-context').textContent).toBe('Collision')
    r2.unmount()

    const r3 = renderWithEditor(<EditorTopToolbar />, base({ toolContext: 'body', activeTool: 'resize' }) as any)
    expect(names()).toEqual(['Move Tool', 'Resize Tool', 'Edit points Tool', 'Pen Tool', 'Rectangle shape Tool', 'Hand Tool'])
    expect(screen.getByRole('button', { name: 'Resize Tool' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByTestId('tool-context').textContent).toBe('StaticBody')
    r3.unmount()

    renderWithEditor(<EditorTopToolbar />, base({ toolContext: 'node', activeTool: 'move' }) as any)
    expect(names()).toEqual(['Move Tool', 'Move anchor Tool', 'Hand Tool'])
    expect(screen.queryByRole('button', { name: /Brush Tool/ })).toBeNull()
    expect(screen.queryByRole('group', { name: 'Paint mode' })).toBeNull()
  })

  it('a tool button asks for that tool, its shortcut in the tooltip', () => {
    const setActiveTool = vi.fn()
    renderWithEditor(<EditorTopToolbar />, base({ toolContext: 'collision', activeTool: 'move', setActiveTool }) as any)
    const pen = screen.getByRole('button', { name: 'Pen Tool' })
    expect(pen.getAttribute('title')).toMatch(/^Pen \(P\): /)
    fireEvent.click(pen)
    expect(setActiveTool).toHaveBeenCalledWith('pen')
  })

  it('has a lock that ties pictures to their own layer (on by default) and can be turned off', () => {
    renderWithEditor(<EditorTopToolbar />, base({ toolContext: 'node', activeTool: 'move' }) as any)
    const lock = screen.getByRole('button', { name: 'Lock pictures to their layer' })
    expect(lock).toHaveAttribute('aria-pressed', 'true')
    expect(getCanvasView().lockImages).toBe(true)
    fireEvent.click(lock)
    expect(getCanvasView().lockImages).toBe(false)
    expect(lock).toHaveAttribute('aria-pressed', 'false')
  })

  it('disables map tools without a map but keeps the View menu usable', () => {
    renderWithEditor(<EditorTopToolbar />, base({ activeMap: null }) as any)
    expect(screen.getByRole('button', { name: /Brush Tool/ })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'View' })).toBeEnabled()
    expect(screen.getByText('No map focused')).toBeInTheDocument()
  })

  describe('picture grid settings', () => {
    const open = () => {
      renderWithEditor(<EditorTopToolbar />, base() as any)
      fireEvent.contextMenu(screen.getByRole('button', { name: 'Grid snapping' }))
    }

    it('right-click on the grid snapping button opens the settings, a plain click still toggles snapping', () => {
      const toggleSnapToGrid = vi.fn()
      renderWithEditor(<EditorTopToolbar />, base({ toggleSnapToGrid }) as any)
      fireEvent.click(screen.getByRole('button', { name: 'Grid snapping' }))
      expect(toggleSnapToGrid).toHaveBeenCalledTimes(1)
      expect(screen.queryByRole('dialog', { name: 'Picture grid settings' })).toBeNull()
      fireEvent.contextMenu(screen.getByRole('button', { name: 'Grid snapping' }))
      expect(screen.getByRole('dialog', { name: 'Picture grid settings' })).toBeTruthy()
      expect(toggleSnapToGrid).toHaveBeenCalledTimes(1)
    })

    it('edits size and offset, which are stored for every map, and resets them', () => {
      open()
      const field = (label: string, value: string) => {
        const input = screen.getByLabelText(label) as HTMLInputElement
        fireEvent.change(input, { target: { value } })
        fireEvent.blur(input)
      }
      field('Grid size X', '16')
      field('Grid size Y', '24')
      field('Grid offset X', '4')
      field('Grid offset Y', '6')
      expect(useGridStore.getState().grid).toEqual({ sizeX: 16, sizeY: 24, offsetX: 4, offsetY: 6 })
      fireEvent.click(screen.getByRole('button', { name: 'Reset the picture grid' }))
      expect(useGridStore.getState().grid).toEqual({ sizeX: 32, sizeY: 32, offsetX: 0, offsetY: 0 })
    })

    it('keeps an offset inside one cell and closes on Esc', () => {
      open()
      const input = screen.getByLabelText('Grid offset X') as HTMLInputElement
      fireEvent.change(input, { target: { value: '40' } })
      fireEvent.blur(input)
      expect(useGridStore.getState().grid.offsetX).toBe(8)
      fireEvent.keyDown(window, { key: 'Escape' })
      expect(screen.queryByRole('dialog', { name: 'Picture grid settings' })).toBeNull()
    })
  })
})

describe('EditorTopToolbar painting terrains', () => {
  const set = (mode: 'sides' | 'corners') => ({ id: 's', name: 'S', mode, terrains: [{ id: 'road', name: 'Road', color: '#fff' }], tiles: [] })
  const terrain = (over: Record<string, any> = {}) =>
    base({ toolContext: 'tiles', paintSource: 'terrains', setPaintSource: vi.fn(), autotileSet: set('sides'), autotileBrush: { tilesetId: 'ts', setId: 's', terrain: 'road' }, autotileJoin: 'connect', setAutotileJoin: vi.fn(), ...over })

  it('has no Tiles / Terrains switch any more (the TileMap panel\'s tabs are it); terrains replace the paint modes', () => {
    const { unmount } = renderWithEditor(<EditorTopToolbar />, base({ toolContext: 'tiles', paintSource: 'tiles' }) as any)
    expect(screen.queryByRole('radiogroup', { name: 'Paint with' })).toBeNull()
    expect(screen.getByRole('button', { name: /Random Mode/ })).toBeTruthy()
    unmount()
    // painting terrains with none picked yet says so
    renderWithEditor(<EditorTopToolbar />, terrain({ autotileSet: null, autotileBrush: null }) as any)
    expect(screen.getByTestId('terrain-name').textContent).toBe('Pick a terrain')
    expect(screen.queryByRole('button', { name: /Random Mode/ })).toBeNull()
  })

  it('shows the terrain and Connect / Path in place of the paint modes', () => {
    const setAutotileJoin = vi.fn()
    renderWithEditor(<EditorTopToolbar />, terrain({ setAutotileJoin }) as any)
    expect(screen.getByTestId('terrain-name').textContent).toBe('Road')
    expect(screen.queryByRole('button', { name: /Random Mode/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /^Path/ }))
    expect(setAutotileJoin).toHaveBeenCalledWith('path')
  })

  it('offers no Path for a corners set, nor for the eraser', () => {
    const { unmount } = renderWithEditor(<EditorTopToolbar />, terrain({ autotileSet: set('corners') }) as any)
    expect(screen.getByRole('button', { name: /^Connect/ })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByRole('button', { name: /^Path/ })).toBeNull()
    unmount()
    renderWithEditor(<EditorTopToolbar />, terrain({ activeTool: 'eraser', autotileJoin: 'path' }) as any)
    expect(screen.getByRole('button', { name: /^Path/ })).toBeDisabled()
    expect(screen.getByRole('button', { name: /^Connect/ })).toHaveAttribute('aria-pressed', 'true')
  })

  it('Random mode with no terrain has a scatter density', () => {
    const setScatterDensity = vi.fn()
    renderWithEditor(<EditorTopToolbar />, base({ toolContext: 'tiles', paintMode: 'random', scatterDensity: 1, setScatterDensity }) as any)
    const density = screen.getByRole('textbox', { name: 'Scatter density' }) as HTMLInputElement
    expect(density.value).toBe('100')
    fireEvent.change(density, { target: { value: '25' } })
    fireEvent.blur(density)
    expect(setScatterDensity).toHaveBeenCalledWith(0.25)
  })

  it('the View menu opens and closes panels; one that does not fit what is selected is grey and says what to select', () => {
    const togglePanel = vi.fn()
    renderWithEditor(<EditorTopToolbar />, base({ togglePanel, openPanels: ['maps', 'layers', 'inspector'], rightShown: ['inspector'] }) as any)
    fireEvent.keyDown(screen.getByRole('button', { name: 'View' }), { key: 'Enter' })
    const item = (name: string) => screen.getByRole('menuitemcheckbox', { name })
    expect(item('Scene')).toBeChecked()
    expect(item('History')).not.toBeChecked()
    fireEvent.click(item('History'))
    expect(togglePanel).toHaveBeenCalledWith('history')
    expect(item('Collision')).toHaveAttribute('data-disabled')
    expect(item('Collision')).toHaveAttribute('title', 'Select a StaticBody or an Area to see it')
  })
})
