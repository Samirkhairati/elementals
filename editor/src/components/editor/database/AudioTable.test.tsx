import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { RouterProvider, createMemoryHistory, createRootRoute, createRoute, createRouter } from '@tanstack/react-router'
import { installElectronAPI, uninstallElectronAPI } from '@/test/helpers'
import { flushAudioProject, resetAudioProject } from '@/lib/audioProject'
import { openByDefaultInTests } from '@/lib/openState'
import { DatabasePage } from './DatabasePage'

/** A little library on "disk": the calls change it, as the store does. */
function disk() {
  const state = { ids: ['sfx/door', 'sfx/lonely', 'music/town'], settings: { sounds: { 'sfx/door': { volume: 0.5 } }, footsteps: { kinds: {}, other: ['sfx/lonely2'] } } as unknown }
  const api = {
    getAudio: vi.fn(async () => ({ success: true, files: state.ids.map((id) => ({ id, ext: 'ogg', bytes: 2048, mtimeMs: 1 })), folders: ['music', 'sfx'], settings: state.settings, warnings: [] })),
    readAudio: vi.fn(async () => ({ success: false, error: 'no sound in tests' })),
    saveAudioSettings: vi.fn(async (settings: unknown) => { state.settings = settings; return { success: true, settings } }),
    renameAudio: vi.fn(async (id: string, newId: string) => { state.ids = state.ids.map((x) => (x === id ? newId : x)); return { success: true, id: newId } }),
    deleteAudio: vi.fn(async (id: string) => { state.ids = state.ids.filter((x) => x !== id); return { success: true } }),
    importAudio: vi.fn(async (_: string, id: string) => { state.ids.push(id); return { success: true, id } }),
    replaceAudio: vi.fn(async (_: string, id: string) => ({ success: true, id })),
    createAudioFolder: vi.fn(async () => ({ success: true, folderId: 'x' })),
    pickAudioFiles: vi.fn(async () => ({ success: true, files: [{ sourcePath: '/tmp/Big Bell.mp3', defaultName: 'Big Bell', ext: 'mp3', previewUrl: '' }] })),
    getCharacters: async () => ({ success: true, characters: [], graphics: [], images: {}, folders: [], warnings: [] }),
    getTilesets: async () => ({ success: true, tilesets: [] }),
    getMaps: async () => ({ success: true, maps: [{ name: 'Town', fileName: 'town.json', folderPath: null, width: 10, height: 8, schemaVersion: 5, layers: [], entities: [{ id: 'c', name: 'Bell', x: 0, y: 0, components: { Sound: { sound: 'sfx/door' } } }] }] }),
    saveMap: vi.fn(async () => ({ success: true })),
    getDatabase: async () => ({ success: true, database: { version: 2, switches: [], variables: [], stages: [] } }),
    getCommonEvents: async () => ({ success: true, events: [], warnings: [] }),
    getGameSettings: async () => ({ success: true, settings: { sound: { bump: 'sfx/door' } } }),
    saveGameSettings: vi.fn(async (settings: unknown) => ({ success: true, settings })),
  }
  return { state, api }
}

function renderAt(url: string) {
  const root = createRootRoute()
  const page = (path: string) => createRoute({ getParentRoute: () => root, path, component: () => <p>{path}</p> })
  const db = createRoute({ getParentRoute: () => root, path: '/database', component: DatabasePage, validateSearch: (s: Record<string, unknown>) => ({ table: s.table as string | undefined, id: s.id as string | undefined, tab: s.tab as string | undefined }) })
  const router = createRouter({ routeTree: root.addChildren([db, page('/editor'), page('/game-settings')]), history: createMemoryHistory({ initialEntries: [url] }) })
  render(<RouterProvider router={router} />)
  return router
}
const at = (id: string) => `/database?table=audio${id ? `&id=${encodeURIComponent(id)}` : ''}`

let d: ReturnType<typeof disk>
beforeEach(() => {
  openByDefaultInTests()
  resetAudioProject()
  d = disk()
  installElectronAPI(d.api as never)
})
afterEach(async () => {
  await flushAudioProject()
  uninstallElectronAPI()
})

describe('Database › Audio', () => {
  it('lists the sounds, badges the unused ones and shows who plays the picked one', async () => {
    renderAt(at('sfx/door'))
    const detail = await screen.findByTestId('sound-detail')
    const refs = within(within(detail).getByTestId('references'))
    expect(await refs.findByTitle('Bell › Sound: open in the Map Editor')).toBeInTheDocument()
    expect(refs.getByText('Town')).toBeInTheDocument()
    expect(await refs.findByTitle(/^Game Settings › Sound › .*: open the game settings$/)).toBeInTheDocument()
    expect(within(detail).getByRole('textbox', { name: 'Volume' })).toHaveValue('50')
    expect(await within(detail).findByRole('alert')).toHaveTextContent('no sound in tests')
    const list = screen.getByTestId('list-pane')
    expect(within(list).getAllByText('unused')).toHaveLength(2)
  })

  it('saves a changed setting, and takes it out again with Reset', async () => {
    renderAt(at('sfx/door'))
    const detail = await screen.findByTestId('sound-detail')
    const limit = within(detail).getByRole('textbox', { name: 'At once' })
    fireEvent.change(limit, { target: { value: '1' } })
    fireEvent.blur(limit)
    fireEvent.click(within(detail).getByRole('button', { name: 'Reset volume' }))
    await flushAudioProject()
    expect(d.api.saveAudioSettings).toHaveBeenLastCalledWith(expect.objectContaining({ sounds: { 'sfx/door': { limit: 1 } } }))
  })

  it('renames a sound: its settings, the map and the game settings follow', async () => {
    const router = renderAt(at('sfx/door'))
    const detail = await screen.findByTestId('sound-detail')
    await waitFor(() => expect(within(detail).getByTestId('references')).toHaveTextContent('the game settings'))
    fireEvent.click(within(detail).getByRole('button', { name: /Rename/ }))
    fireEvent.change(await screen.findByRole('textbox', { name: 'Sound name' }), { target: { value: 'gate' } })
    fireEvent.click(screen.getByRole('button', { name: 'Rename & update' }))
    await waitFor(() => expect(router.state.location.search).toMatchObject({ id: 'sfx/gate' }))
    expect(d.api.renameAudio).toHaveBeenCalledWith('sfx/door', 'sfx/gate')
    expect(d.state.settings).toMatchObject({ sounds: { 'sfx/gate': { volume: 0.5 } } })
    expect(JSON.stringify(d.api.saveMap.mock.calls)).toContain('sfx/gate')
    expect(d.api.saveGameSettings).toHaveBeenCalledWith(expect.objectContaining({ sound: expect.objectContaining({ bump: 'sfx/gate' }) }))
  })

  it('refuses to delete a sound that is played, deletes one that is not', async () => {
    renderAt(at('sfx/door'))
    const detail = await screen.findByTestId('sound-detail')
    await waitFor(() => expect(within(detail).getByTestId('references')).toHaveTextContent('Bell'))
    fireEvent.click(within(detail).getByRole('button', { name: 'Delete' }))
    expect(await screen.findByTestId('delete-blocked')).toHaveTextContent('Town › Bell › Sound')
    fireEvent.click(screen.getByRole('button', { name: /^Cancel/ }))
    fireEvent.click(within(screen.getByTestId('list-pane')).getByText('lonely'))
    await waitFor(() => expect(within(screen.getByTestId('sound-detail')).getByRole('heading', { name: 'lonely' })).toBeInTheDocument())
    fireEvent.click(within(screen.getByTestId('sound-detail')).getByRole('button', { name: 'Delete' }))
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: /^Delete/ }))
    await waitFor(() => expect(d.api.deleteAudio).toHaveBeenCalledWith('sfx/lonely'))
    // back to the footsteps, with nothing picked
    expect(await screen.findByTestId('footsteps')).toBeInTheDocument()
  })

  it('imports sounds under names of their own', async () => {
    renderAt(at(''))
    fireEvent.click(await screen.findByRole('button', { name: /Import…/ }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByRole('heading')).toHaveTextContent('Import 1 sound')
    expect(within(dialog).getByRole('textbox', { name: /Name for/ })).toHaveValue('Big-Bell')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Import 1 sound' }))
    await waitFor(() => expect(d.api.importAudio).toHaveBeenCalledWith('/tmp/Big Bell.mp3', 'Big-Bell'))
    expect(await screen.findByTestId('sound-detail')).toBeInTheDocument()
  })

  it('sets up the footsteps with no sound picked', async () => {
    renderAt(at(''))
    const page = await screen.findByTestId('footsteps')
    fireEvent.change(within(page).getByRole('combobox', { name: 'Kind of ground' }), { target: { value: 'grass' } })
    fireEvent.click(within(page).getByRole('button', { name: /Add ground/ }))
    const pickers = await within(page).findAllByText('Add a sound…')
    expect(pickers).toHaveLength(2)
    fireEvent.click(pickers[1])
    fireEvent.click(await screen.findByRole('option', { name: /lonely/ }))
    fireEvent.click(within(within(page).getByRole('list', { name: 'Steps on Any other ground' })).getByRole('button', { name: 'Remove sfx/lonely2' }))
    await flushAudioProject()
    expect(d.state.settings).toMatchObject({ footsteps: { kinds: { grass: ['sfx/lonely'] }, other: [] } })
  })
})
