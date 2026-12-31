import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import type { MapData } from '@/types/editor'
import { resetRememberedOpen } from '@/lib/openState'
import { loadSceneLibrary } from '@/lib/sceneLibrary'
import { MapsPanel } from './MapsPanel'

const market: MapData = { name: 'market', fileName: 'market.json', folderPath: null, width: 15, height: 15, nodes: [] }

function setup() {
  const handlers = {
    handleExportMap: vi.fn(),
    handleExportMapToGame: vi.fn(),
    handleResizeMap: vi.fn(),
  }
  render(
    <MapsPanel
      maps={[market]}
      mapFolders={[]}
      activeMap={null}
      expandedMapFolders={new Set()}
      toggleMapFolder={vi.fn()}
      setCreateMapData={vi.fn()}
      setCreateMapDialog={vi.fn()}
      setCreateMapFolderName={vi.fn()}
      setCreateMapFolderDialog={vi.fn()}
      setRenameInput={vi.fn()}
      setRenameDialog={vi.fn()}
      handleDeleteMapFolder={vi.fn()}
      handleDeleteMap={vi.fn()}
      handleMapDrop={vi.fn()}
      onSelectMap={vi.fn()}
      {...handlers}
    />,
  )
  fireEvent.contextMenu(screen.getByText('market'))
  return handlers
}

describe('MapsPanel map context menu', () => {
  it('lists the map actions', () => {
    setup()
    for (const name of ['Rename', 'Resize…', 'Export to Game', 'Export as File…', 'Delete Map']) {
      expect(screen.getByRole('menuitem', { name })).toBeInTheDocument()
    }
  })

  it('Export to Game exports that map straight away', () => {
    const h = setup()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Export to Game' }))
    expect(h.handleExportMapToGame).toHaveBeenCalledWith(market)
    expect(h.handleExportMap).not.toHaveBeenCalled()
  })

  it('Resize… opens the resize flow for that map', async () => {
    const h = setup()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Resize…' }))
    await vi.waitFor(() => expect(h.handleResizeMap).toHaveBeenCalledWith(market))
  })
})

describe('MapsPanel in the Scenes list', () => {
  const props = () => ({
    maps: [market],
    mapFolders: [],
    activeMap: null,
    expandedMapFolders: new Set<string>(),
    toggleMapFolder: vi.fn(),
    setCreateMapData: vi.fn(),
    setCreateMapDialog: vi.fn(),
    setCreateMapFolderName: vi.fn(),
    setCreateMapFolderDialog: vi.fn(),
    setRenameInput: vi.fn(),
    setRenameDialog: vi.fn(),
    handleDeleteMapFolder: vi.fn(),
    handleDeleteMap: vi.fn(),
    handleExportMap: vi.fn(),
    handleExportMapToGame: vi.fn(),
    handleResizeMap: vi.fn(),
    handleMapDrop: vi.fn(),
    onSelectMap: vi.fn(),
    keepMap: vi.fn(),
  })
  const scenes = { openScene: vi.fn(), documents: [], renameScene: vi.fn(), setConfirmDialog: vi.fn() }

  it('shows the maps or the scenes, one at a time; a click opens a map, a double-click keeps its tab', async () => {
    localStorage.clear()
    resetRememberedOpen()
    await loadSceneLibrary()
    const p = props()
    render(<MapsPanel {...p} scenes={scenes} />)
    expect(screen.getByRole('radio', { name: 'Maps' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.queryAllByTestId(/^scene-folder-/)).toHaveLength(0)
    fireEvent.click(screen.getByTestId('map-row-market.json'))
    expect(p.onSelectMap).toHaveBeenCalledWith(market)
    fireEvent.doubleClick(screen.getByTestId('map-row-market.json'))
    expect(p.keepMap).toHaveBeenCalledWith(market)

    fireEvent.click(screen.getByRole('radio', { name: 'Scenes' }))
    expect(screen.queryByTestId('map-row-market.json')).toBeNull()
    expect(screen.queryAllByTestId(/^scene-folder-/).length).toBeGreaterThan(0)
  })

  it('remembers the side shown', () => {
    localStorage.clear()
    resetRememberedOpen()
    const { unmount } = render(<MapsPanel {...props()} scenes={scenes} />)
    fireEvent.click(screen.getByRole('radio', { name: 'Scenes' }))
    unmount()
    render(<MapsPanel {...props()} scenes={scenes} />)
    expect(screen.getByRole('radio', { name: 'Scenes' })).toHaveAttribute('aria-checked', 'true')
  })

  it('follows what is being edited', () => {
    localStorage.clear()
    resetRememberedOpen()
    const { rerender } = render(<MapsPanel {...props()} scenes={scenes} />)
    fireEvent.click(screen.getByRole('radio', { name: 'Scenes' }))
    rerender(<MapsPanel {...props()} activeMap={market} scenes={scenes} />)
    expect(screen.getByRole('radio', { name: 'Maps' })).toHaveAttribute('aria-checked', 'true')
    // the author's own switch stays while the same map is edited
    fireEvent.click(screen.getByRole('radio', { name: 'Scenes' }))
    rerender(<MapsPanel {...props()} activeMap={{ ...market }} scenes={scenes} />)
    expect(screen.getByRole('radio', { name: 'Scenes' })).toHaveAttribute('aria-checked', 'true')
  })

  it('makes a map from the Maps side', async () => {
    localStorage.clear()
    resetRememberedOpen()
    const p = props()
    render(<MapsPanel {...p} scenes={scenes} />)
    fireEvent.click(screen.getByRole('button', { name: 'New Map…' }))
    await vi.waitFor(() => expect(p.setCreateMapDialog).toHaveBeenCalledWith({ open: true, parentPath: null }))
  })
})
