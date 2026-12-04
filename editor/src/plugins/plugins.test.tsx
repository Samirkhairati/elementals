import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { RouterProvider, createMemoryHistory, createRootRoute, createRoute, createRouter } from '@tanstack/react-router'
import { normalizePluginProject, INSTALLED_PLUGINS } from '../../../shared/plugins'
import { installElectronAPI, uninstallElectronAPI } from '@/test/helpers'
import { PluginsPage } from '@/routes/plugins'
import { paletteEntries } from '@/components/editor/events/NodePalette'
import { ConditionsEditor } from '@/components/editor/events/ConditionsEditor'
import { makeEnv, renderWithEnv } from '@/components/editor/events/eventTestUtils'
import type { DatabaseData } from '@/components/editor/database/useDatabaseData'
import { CollectionBrowser, CollectionDetail, CollectionToolbar, recordIdFor, recordUsers } from './CollectionTable'
import { flushPluginProject, getPluginProjectState, loadPluginProject, resetPluginProjectForTests, setRecords } from './pluginProject'
import { openByDefaultInTests } from '@/lib/openState'
import { loadScriptProject } from '@/scripts/scriptProject'

// Cards, folders and groups start closed; these tests look inside them.
beforeEach(() => openByDefaultInTests())

const SPECIES = 'creatures.species'

function renderPage(ui: React.ReactElement) {
  const root = createRootRoute()
  const page = createRoute({ getParentRoute: () => root, path: '/', component: () => ui })
  const db = createRoute({ getParentRoute: () => root, path: '/database', component: () => <p>database</p> })
  const router = createRouter({ routeTree: root.addChildren([page, db]), history: createMemoryHistory({ initialEntries: ['/'] }) })
  return render(<RouterProvider router={router} />)
}

let saveProject: ReturnType<typeof vi.fn>
let saveCollection: ReturnType<typeof vi.fn>

beforeEach(() => {
  saveProject = vi.fn((project: unknown) => Promise.resolve({ success: true, project }))
  saveCollection = vi.fn((_p: string, _c: string, file: unknown) => Promise.resolve({ success: true, file }))
  installElectronAPI({ savePluginProject: saveProject as never, savePluginCollection: saveCollection as never })
  resetPluginProjectForTests()
})
afterEach(() => uninstallElectronAPI())

describe('plugin store', () => {
  it('loads plugins.json and the collection files, cleaning the records', async () => {
    installElectronAPI({
      getPluginProject: (() => Promise.resolve({ success: true, project: { version: 1, enabled: [] } })) as never,
      getPluginCollections: (() => Promise.resolve({ success: true, collections: { [SPECIES]: { records: [{ id: 'a', hp: 9999 }] }, 'ghost.things': { records: [] } }, warnings: [] })) as never,
    })
    await loadPluginProject(true)
    const s = getPluginProjectState()
    expect(s.stored).toBe(true)
    expect(s.project.enabled).toEqual([])
    expect(s.records[SPECIES]).toMatchObject([{ id: 'a', name: 'a', hp: 255 }])
    expect(s.records['ghost.things']).toBeUndefined()
  })

  it('saves a collection file shortly after a change', async () => {
    setRecords(SPECIES, () => [{ id: 'a', name: 'A' }])
    await act(() => flushPluginProject())
    expect(saveCollection).toHaveBeenCalledWith('creatures', 'species', { version: 1, records: [expect.objectContaining({ id: 'a', name: 'A', hp: 45 })] })
  })
})

describe('Plugins page', () => {
  it('lists the installed plugins with what they add, and switches one off', async () => {
    renderPage(<PluginsPage />)
    const card = await screen.findByTestId('plugin-creatures')
    expect(within(card).getByText(/Give Creature, Heal Party, Start Battle/)).toBeInTheDocument()
    expect(within(card).queryByText(/planned/)).toBeNull()
    expect(within(card).getByRole('link', { name: 'Species' })).toBeInTheDocument()
    const toggle = within(card).getByRole('switch', { name: 'Use the Creatures plugin' })
    expect(toggle).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(toggle)
    // nothing in the project uses it: off without asking
    await waitFor(() => expect(toggle).toHaveAttribute('aria-checked', 'false'))
    await act(() => flushPluginProject())
    expect(saveProject).toHaveBeenLastCalledWith(expect.objectContaining({ enabled: [] }))
    // off: no settings, and the tables are plain text
    expect(within(card).queryByText('Settings')).toBeNull()
    expect(within(card).queryByRole('link', { name: 'Species' })).toBeNull()
  })

  it('asks before switching off a plugin the project uses, listing where; Cancel keeps it on', async () => {
    installElectronAPI({
      listScenes: (() =>
        Promise.resolve({
          success: true,
          scenes: [
            { id: 'maps/route-1', scene: { level: {}, root: { children: [{ type: 'pluginLayer', kind: 'creatures.encounters' }] } } },
            { id: 'props/rock', scene: { root: { type: 'group' } } },
          ],
          warnings: [],
        })) as never,
      savePluginProject: saveProject as never,
    })
    renderPage(<PluginsPage />)
    const card = await screen.findByTestId('plugin-creatures')
    const toggle = within(card).getByRole('switch', { name: 'Use the Creatures plugin' })
    fireEvent.click(toggle)
    const box = await within(card).findByRole('alertdialog', { name: 'Switch Creatures off?' })
    expect(within(box).getByText(/Used in 1 place\./)).toBeInTheDocument()
    expect(within(box).getByRole('list', { name: 'What uses Creatures' })).toHaveTextContent('Map route-1: Encounters layer')
    expect(toggle).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(within(box).getByRole('button', { name: 'Cancel' }))
    expect(within(card).queryByRole('alertdialog')).toBeNull()
    expect(toggle).toHaveAttribute('aria-checked', 'true')

    fireEvent.click(toggle)
    fireEvent.click(within(await within(card).findByRole('alertdialog')).getByRole('button', { name: 'Switch off anyway' }))
    await act(() => flushPluginProject())
    expect(saveProject).toHaveBeenLastCalledWith(expect.objectContaining({ enabled: [] }))
  })

  it('edits a plugin setting', async () => {
    renderPage(<PluginsPage />)
    const card = await screen.findByTestId('plugin-creatures')
    const size = within(card).getByRole('textbox', { name: 'Party size' })
    fireEvent.change(size, { target: { value: '4' } })
    fireEvent.blur(size)
    await act(() => flushPluginProject())
    expect(saveProject).toHaveBeenLastCalledWith(expect.objectContaining({ settings: expect.objectContaining({ creatures: expect.objectContaining({ partySize: 4 }) }) }))
  })

  it('a pick setting offers the scripts that implement its hook', async () => {
    const meta = (hooks: string[]) => ({ script: true, props: [], signals: [], methods: [], commands: [], conditions: [], events: [], resources: [], processAlways: false, hooks })
    installElectronAPI({
      savePluginProject: saveProject as never,
      listScripts: (() => Promise.resolve({ success: true, scripts: [{ id: 'rules/levels' }, { id: 'npc/talk' }], folders: [] })) as never,
      getScriptMeta: (() => Promise.resolve({ success: true, scripts: [{ id: 'rules/levels', meta: meta(['creatures.giveLevel']) }, { id: 'npc/talk', meta: meta([]) }] })) as never,
    })
    await loadScriptProject(true)
    renderPage(<PluginsPage />)
    const card = await screen.findByTestId('plugin-creatures')
    const rule = within(card).getByRole('combobox', { name: 'Level rule' })
    expect(rule).toHaveTextContent('None')
    fireEvent.click(rule)
    const options = within(within(document.body).getByRole('listbox')).getAllByRole('option').map((o) => o.textContent)
    expect(options).toEqual(['None', 'rules/levels'])
    fireEvent.click(within(document.body).getByRole('option', { name: 'rules/levels' }))
    await act(() => flushPluginProject())
    expect(saveProject).toHaveBeenLastCalledWith(expect.objectContaining({ settings: expect.objectContaining({ creatures: expect.objectContaining({ levelRule: 'rules/levels' }) }) }))
  })
})

describe('collection tables', () => {
  const data = { sprites: { characters: { 'characters/sprout': { id: 'characters/sprout', def: { name: 'Sprout' } } } } } as unknown as DatabaseData

  function Table() {
    const [id, setId] = React.useState('')
    return (
      <>
        <CollectionToolbar collection={SPECIES} onSelect={setId} />
        <CollectionBrowser collection={SPECIES} data={data} query="" selected={id} mode="list" onSelect={setId} />
        <CollectionDetail collection={SPECIES} data={data} id={id} onSelect={setId} />
      </>
    )
  }

  it('adds a record from its name, edits its fields and deletes it', async () => {
    render(<Table />)
    expect(screen.getByText('No species yet.')).toBeInTheDocument()
    fireEvent.change(screen.getByRole('textbox', { name: 'New species name' }), { target: { value: 'Sproutle' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add a species' }))
    expect(getPluginProjectState().records[SPECIES]).toMatchObject([{ id: 'sproutle', name: 'Sproutle', hp: 45 }])
    const detail = screen.getByTestId('collection-detail')
    const hp = within(detail).getByRole('spinbutton', { name: 'Base HP' })
    fireEvent.change(hp, { target: { value: '60' } })
    fireEvent.blur(hp)
    expect(getPluginProjectState().records[SPECIES][0].hp).toBe(60)
    fireEvent.click(within(detail).getByRole('button', { name: 'Delete this species' }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete anyway' }))
    expect(getPluginProjectState().records[SPECIES]).toEqual([])
  })

  it('a list field adds entries (a learnset)', () => {
    setRecords(SPECIES, () => [{ id: 'a', name: 'A' }])
    setRecords('creatures.moves', () => [{ id: 'tackle', name: 'Tackle' }])
    render(<CollectionDetail collection={SPECIES} data={data} id="a" />)
    fireEvent.click(within(screen.getByTestId('list-learnset')).getByRole('button', { name: /Add/ }))
    expect(getPluginProjectState().records[SPECIES][0].learnset).toEqual([{ move: '', level: 1 }])
  })

  it('reports records that point at missing ones, and who uses a record', () => {
    setRecords('creatures.elements', () => [{ id: 'fire', name: 'Fire' }])
    setRecords(SPECIES, () => [{ id: 'a', name: 'A', elements: ['fire', 'ghost'] }])
    render(<CollectionDetail collection={SPECIES} data={data} id="a" />)
    expect(screen.getByRole('status')).toHaveTextContent('Elements "ghost" does not exist')
    expect(recordUsers(getPluginProjectState().records, 'creatures.elements', 'fire').map((u) => u.record.id)).toEqual(['a'])
  })

  it('record ids come from names and stay unique', () => {
    expect(recordIdFor('Mr. Mime!', [])).toBe('mr-mime')
    expect(recordIdFor('Fire', ['fire', 'fire-2'])).toBe('fire-3')
    expect(recordIdFor('   ', [])).toBe('record')
  })
})

describe('event editor', () => {
  it('the palette offers a plugin\'s commands only while it is on', () => {
    const types = (enabled?: string[]) => paletteEntries(enabled).map((e) => e.type)
    expect(types(['creatures'])).toContain('creatures.giveCreature')
    expect(types([])).not.toContain('creatures.giveCreature')
    expect(types()).toContain('creatures.giveCreature')
  })

  it('conditions of enabled plugins can be added and edited with their own fields', () => {
    setRecords(SPECIES, () => [{ id: 'sproutle', name: 'Sproutle' }])
    const onChange = vi.fn()
    const env = makeEnv({ plugins: { enabled: ['creatures'], records: getPluginProjectState().records } })
    const { unmount } = renderWithEnv(<ConditionsEditor conditions={[]} onChange={onChange} />, env)
    fireEvent.click(screen.getByRole('button', { name: 'Add condition' }))
    fireEvent.click(screen.getByRole('menuitem', { name: /^Party has/ }))
    expect(onChange).toHaveBeenLastCalledWith([{ kind: 'creatures.partyHas', species: '', count: 1 }])
    unmount()

    renderWithEnv(<ConditionsEditor conditions={[{ kind: 'creatures.partyHas', species: 'sproutle', count: 1 }]} onChange={onChange} />, env)
    expect(screen.getByRole('button', { name: /Sproutle/ })).toBeInTheDocument()
  })

  it('with the plugin off its conditions are not offered, and an existing one is kept and flagged', () => {
    const env = makeEnv({ plugins: { enabled: [], records: {} } })
    renderWithEnv(<ConditionsEditor conditions={[{ kind: 'creatures.partyHas', species: '', count: 1 }]} onChange={() => {}} />, env)
    expect(screen.getByText(/needs the Creatures plugin, which is off/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Add condition' }))
    expect(screen.queryByRole('menuitem', { name: /^Party has/ })).toBeNull()
  })
})

describe('defaults', () => {
  it('a project without plugins.json uses the plugins that are on by default', () => {
    expect(normalizePluginProject(null, INSTALLED_PLUGINS).enabled).toEqual(['creatures'])
  })
})
