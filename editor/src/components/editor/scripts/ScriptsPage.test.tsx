import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { RouterProvider, createMemoryHistory, createRootRoute, createRoute, createRouter } from '@tanstack/react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { resetScriptProjectForTests } from '@/scripts/scriptProject'
import { ScriptsPage } from './ScriptsPage'
import { scriptTemplate } from '../../../../../shared/script/templates'

const META = { script: true, props: [{ name: 'speed', kind: 'number', default: 2 }], signals: ['arrived'], methods: [{ name: 'goTo', params: ['floor'] }], commands: [], conditions: [], events: [], resources: [], processAlways: false }

interface Calls {
  saved: [string, string][]
  created: string[]
  createdSources?: string[]
  autoloads: unknown[]
}

function fakeApi(calls: Calls) {
  let scripts = [{ id: 'demo/elevator', source: 'export default 1' }, { id: 'demo/elevator.test', source: "import { it } from 'elementals/testing'" }, { id: 'top', source: '' }]
  return {
    listScripts: async () => ({ success: true, scripts, folders: ['demo', 'empty'] }),
    getAutoloads: async () => ({ success: true, autoloads: null }),
    getScriptMeta: async () => ({ success: true, scripts: [{ id: 'demo/elevator', meta: META }, { id: 'top', error: 'SyntaxError: bad' }] }),
    getResources: async () => ({ success: true, resources: {}, warnings: [] }),
    saveScript: async (id: string, source: string) => {
      calls.saved.push([id, source])
      scripts = scripts.map((s) => (s.id === id ? { id, source } : s))
      return { success: true, script: { id, source } }
    },
    createScript: async (id: string, source?: string) => {
      calls.created.push(id)
      ;(calls.createdSources ??= []).push(source ?? '')
      scripts = [...scripts, { id, source: '' }]
      return { success: true, script: { id, source: '' } }
    },
    saveAutoloads: async (a: unknown) => {
      calls.autoloads.push(a)
      return { success: true, autoloads: a }
    },
    openScriptFile: undefined,
  }
}

async function setup(start = '/scripts') {
  const calls: Calls = { saved: [], created: [], autoloads: [] }
  window.electronAPI = fakeApi(calls) as never
  resetScriptProjectForTests({ loaded: false, metaLoaded: false })
  const root = createRootRoute()
  const route = createRoute({
    getParentRoute: () => root,
    path: '/scripts',
    component: ScriptsPage,
    validateSearch: (s: Record<string, unknown>) => ({ id: typeof s.id === 'string' ? s.id : undefined }),
  })
  const router = createRouter({ routeTree: root.addChildren([route]), history: createMemoryHistory({ initialEntries: [start] }) })
  await act(async () => {
    render(<RouterProvider router={router} />)
  })
  // The store loads from the fake API on first use; wait until the tree has been filled.
  await screen.findByRole('treeitem', { name: 'demo' })
  return calls
}

beforeEach(() => window.localStorage.clear())
afterEach(() => {
  window.electronAPI = undefined as never
})

describe('ScriptsPage', () => {
  it('lists folders closed, opens one on click and remembers it', async () => {
    await setup()
    expect(screen.queryByRole('treeitem', { name: 'elevator' })).toBeNull()
    fireEvent.click(within(screen.getByRole('treeitem', { name: 'demo' })).getAllByRole('button')[0])
    expect(screen.getByRole('treeitem', { name: 'elevator' })).toBeInTheDocument()
    expect(JSON.parse(window.localStorage.getItem('elementals.scripts.openFolders') ?? '[]')).toEqual(['demo'])
  })

  it('shows the metadata of the picked script, and the error of one that does not load', async () => {
    await setup('/scripts?id=demo%2Felevator')
    expect(await screen.findByTestId('script-meta')).toHaveTextContent('goTo(floor)')
    expect(screen.getByTestId('script-meta')).toHaveTextContent('speed')
    fireEvent.click(screen.getByRole('button', { name: /^top/ }))
    expect(await screen.findByTestId('script-error')).toHaveTextContent('SyntaxError: bad')
  })

  it('saves an edit and hides Open in external editor in the browser', async () => {
    const calls = await setup('/scripts?id=demo%2Felevator')
    expect(screen.queryByRole('button', { name: /external editor/ })).toBeNull()
    const code = await screen.findByRole('textbox', { name: 'Script source' })
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
    fireEvent.change(code, { target: { value: 'export default 2' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await vi.waitFor(() => expect(calls.saved).toEqual([['demo/elevator', 'export default 2']]))
  })

  it('creates a script in the folder picked from its row, by a dialog', async () => {
    const calls = await setup()
    fireEvent.click(screen.getByRole('button', { name: 'New script in demo' }))
    const dialog = await screen.findByRole('dialog')
    const input = within(dialog).getByRole('textbox')
    fireEvent.change(input, { target: { value: 'lift' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create script' }))
    await vi.waitFor(() => expect(calls.created).toEqual(['demo/lift']))
  })

  it('starts the new script from the template picked in the dialog', async () => {
    const calls = await setup()
    fireEvent.click(screen.getByRole('button', { name: 'New script' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByTestId('template-description')).toHaveTextContent('A property, a node variable, a signal')
    fireEvent.click(within(dialog).getByRole('combobox'))
    fireEvent.click(await screen.findByRole('option', { name: 'Puzzle piece' }))
    expect(within(dialog).getByTestId('template-description')).toHaveTextContent('pressure plate')
    fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: 'plate' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create script' }))
    await vi.waitFor(() => expect(calls.created).toEqual(['plate']))
    expect(calls.createdSources?.[0]).toBe(scriptTemplate('puzzle').source)
  })

  it('a Script test is saved as <name>.test', async () => {
    const calls = await setup()
    fireEvent.click(screen.getByRole('button', { name: 'New script' }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByRole('combobox'))
    fireEvent.click(await screen.findByRole('option', { name: 'Script test' }))
    fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: 'lift' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create script' }))
    await vi.waitFor(() => expect(calls.created).toEqual(['lift.test']))
    expect(calls.createdSources?.[0]).toBe(scriptTemplate('test').source)
  })

  it('a test file shows as a test of the scripts', async () => {
    await setup('/scripts?id=demo/elevator.test')
    expect(await screen.findByTestId('script-test-note')).toHaveTextContent('A test of the scripts')
    expect(screen.queryByTestId('script-meta')).toBeNull()
    expect(screen.queryByText('Not read yet.')).toBeNull()
  })

  it('refuses a name a script has, in the dialog', async () => {
    await setup()
    fireEvent.click(screen.getByRole('button', { name: 'New script' }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: 'top' } })
    expect(within(dialog).getByRole('alert')).toHaveTextContent('already exists')
    expect(within(dialog).getByRole('button', { name: 'Create script' })).toBeDisabled()
  })

  it('switches a script into an autoload with a name', async () => {
    const calls = await setup('/scripts?id=demo%2Felevator')
    fireEvent.click(await screen.findByRole('switch', { name: 'Autoload' }))
    await vi.waitFor(() => expect(calls.autoloads).toEqual([{ autoloads: [{ name: 'elevator', script: 'demo/elevator' }] }]))
  })
})
