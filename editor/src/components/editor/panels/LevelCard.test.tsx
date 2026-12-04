import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen } from '@testing-library/react'
import { openByDefaultInTests } from '@/lib/openState'
import { renderWithScene } from '@/test/sceneHarness'
import { makeEntity, makeGroup, makeLayer, makeMap } from '@/test/helpers'
import { LevelCard, levelSource } from './LevelCard'
import { resetMapGroups } from '@/lib/mapGroupsProject'

beforeEach(() => openByDefaultInTests())

const handlers = () => ({
  setMapBounds: vi.fn(),
  handleMapSettings: vi.fn(),
  handleResizeMap: vi.fn(),
  handleConvertMaps: vi.fn(),
  handleExportMapToGame: vi.fn(),
  setSceneLevel: vi.fn(),
  setLevelGroup: vi.fn(),
})

describe('levelSource', () => {
  it('names the file and the game id of a map, a level scene and a plain scene', () => {
    expect(levelSource({ fileName: 'Town Hall.json', folderPath: 'south' })).toEqual({ kind: 'map', file: 'maps/south/Town Hall.json', gameId: 'town-hall' })
    expect(levelSource({ fileName: 'maps/cave', folderPath: '::scenes', scene: { id: 'maps/cave', map: { rootId: 'r', name: 'Cave' } } })).toEqual({ kind: 'level', file: 'scenes/maps/cave.json', gameId: 'cave' })
    expect(levelSource({ fileName: 'npcs/elder', folderPath: '::scenes', scene: { id: 'npcs/elder' } })).toEqual({ kind: 'scene', file: 'scenes/npcs/elder.json' })
  })
})

describe('LevelCard', () => {
  it('shows a map\'s file, game id and bounds; typing a size moves the right / bottom edge', () => {
    const h = handlers()
    renderWithScene(<LevelCard />, makeMap({ fileName: 'Town.json', width: 10, height: 8, nodes: [makeLayer('ground')] }), { extra: h })
    expect(screen.getByTestId('level-game-id')).toHaveTextContent('town')
    expect(screen.getByText('maps/Town.json')).toBeInTheDocument()
    const width = screen.getByLabelText('Level width')
    fireEvent.change(width, { target: { value: '14' } })
    fireEvent.keyDown(width, { key: 'Enter' })
    expect(h.setMapBounds).toHaveBeenCalledWith({ left: 0, top: 0, right: 4, bottom: 0 })
    const height = screen.getByLabelText('Level height')
    fireEvent.change(height, { target: { value: '5' } })
    fireEvent.keyDown(height, { key: 'Enter' })
    expect(h.setMapBounds).toHaveBeenLastCalledWith({ left: 0, top: 0, right: 0, bottom: -3 })
  })

  it('a map offers Convert to scene (that map only), a level scene Remove level', () => {
    const h = handlers()
    const { unmount } = renderWithScene(<LevelCard />, makeMap({ fileName: 'town.json' }), { extra: h })
    fireEvent.click(screen.getByRole('button', { name: /Convert to scene/ }))
    expect(h.handleConvertMaps).toHaveBeenCalledWith(expect.objectContaining({ fileName: 'town.json' }))
    expect(screen.queryByRole('button', { name: /Remove level/ })).toBeNull()
    unmount()
    renderWithScene(<LevelCard />, makeMap({ fileName: 'maps/town', folderPath: '::scenes', scene: { id: 'maps/town', map: { rootId: 'r', name: 'Town' } } }), { extra: h })
    fireEvent.click(screen.getByRole('button', { name: /Remove level/ }))
    expect(h.setSceneLevel).toHaveBeenCalledWith(false)
    expect(screen.queryByRole('button', { name: /Convert to scene/ })).toBeNull()
  })

  it('a plain scene rooted at a Node can be made a level; one rooted at an entity cannot', () => {
    const h = handlers()
    const scene = (root: ReturnType<typeof makeGroup>) => makeMap({ fileName: 'props/lamp', folderPath: '::scenes', scene: { id: 'props/lamp' }, nodes: [root] })
    const { unmount } = renderWithScene(<LevelCard />, scene(makeGroup('lamp', [])), { extra: h })
    fireEvent.click(screen.getByRole('button', { name: /Add level/ }))
    expect(h.setSceneLevel).toHaveBeenCalledWith(true)
    unmount()
    renderWithScene(<LevelCard />, scene(makeEntity('elder') as unknown as ReturnType<typeof makeGroup>), { extra: h })
    expect(screen.getByRole('button', { name: /Add level/ })).toBeDisabled()
  })

  it('a level picks its map group (or none); a map file has no group field', () => {
    resetMapGroups({ loaded: true, file: { version: 1, groups: [{ id: 'world', name: 'World' }, { id: 'caves', name: 'Caves' }] } })
    const h = handlers()
    const level = makeMap({ fileName: 'maps/town', folderPath: '::scenes', scene: { id: 'maps/town', map: { rootId: 'r', name: 'Town' } }, group: { id: 'world', x: 4, y: -2 } })
    const { unmount } = renderWithScene(<LevelCard />, level, { extra: h })
    const select = screen.getByRole('combobox', { name: 'Map group' })
    expect(select).toHaveTextContent('World')
    expect(screen.getByTestId('level-group-layout')).toHaveAttribute('title', expect.stringContaining('4, -2'))
    fireEvent.click(select)
    fireEvent.click(screen.getByRole('option', { name: 'Caves' }))
    expect(h.setLevelGroup).toHaveBeenCalledWith('caves')
    fireEvent.click(select)
    fireEvent.click(screen.getByRole('option', { name: 'None' }))
    expect(h.setLevelGroup).toHaveBeenLastCalledWith(null)
    unmount()
    renderWithScene(<LevelCard />, makeMap({ fileName: 'town.json' }), { extra: h })
    expect(screen.queryByRole('combobox', { name: 'Map group' })).toBeNull()
    resetMapGroups()
  })
})
