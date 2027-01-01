import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { RouterProvider, createMemoryHistory, createRootRoute, createRoute, createRouter } from '@tanstack/react-router'
import { afterEach, describe, expect, it } from 'vitest'
import { flushSceneLibrary, loadSceneLibrary } from '@/lib/sceneLibrary'
import { flushMapGroups, resetMapGroups } from '@/lib/mapGroupsProject'
import { refreshProjectHistory, resetProjectHistoryForTests, stepProject } from '@/lib/projectHistory'
import { sceneEntry } from '@/lib/sceneLibrary'
import { MapGroupsPage } from './MapGroupsPage'

const level = (name: string, width: number, height: number, group?: { id: string; x: number; y: number }) => ({
  schemaVersion: 12,
  kind: 'node',
  root: { id: `root-${name}`, type: 'group', name, children: [] },
  level: { width, height, ...(group ? { group } : {}) },
})

interface Calls {
  scenes: [string, { level?: { group?: unknown } }][]
  groups: unknown[]
}

function fakeApi(calls: Calls) {
  let scenes: Record<string, unknown> = {
    'maps/town': level('Town', 20, 15, { id: 'world', x: 0, y: 0 }),
    'maps/route': level('Route', 10, 30, { id: 'world', x: 20, y: 5 }),
    'maps/house': level('House', 6, 6),
  }
  // The undo history of the files (electron/ipc/journal.ts), as far as this page needs it: all saves of a test are one step.
  let before: typeof scenes | null = null
  let undone = false
  const changed = new Set<() => void>()
  return {
    getHistory: async () => ({ success: true, steps: before ? [{ id: 1, at: 1, label: 'Change', undone }] : [] }),
    undoChange: async () => {
      scenes = before!
      undone = true
      return { success: true, step: { id: 1, label: 'Change' }, paths: Object.keys(scenes).map((id) => `scenes/${id}.json`) }
    },
    redoChange: async () => ({ success: false, error: 'not here' }),
    onProjectChange: (l: () => void) => {
      changed.add(l)
      return () => changed.delete(l)
    },
    listScenes: async () => ({ success: true, scenes: Object.entries(scenes).map(([id, scene]) => ({ id, scene })) }),
    getPrefabs: async () => ({ success: true, prefabs: null }),
    saveScene: async (id: string, scene: { level?: { group?: unknown } }) => {
      calls.scenes.push([id, scene])
      before ??= { ...scenes }
      scenes = { ...scenes, [id]: scene }
      changed.forEach((l) => l())
      return { success: true }
    },
    getMapGroups: async () => ({ success: true, groups: { version: 1, groups: [{ id: 'world', name: 'World' }] } }),
    saveMapGroups: async (groups: unknown) => {
      calls.groups.push(groups)
      return { success: true, groups }
    },
    getTilesets: async () => ({ success: true, tilesets: [] }),
  }
}

async function setup() {
  const calls: Calls = { scenes: [], groups: [] }
  window.electronAPI = fakeApi(calls) as never
  resetMapGroups()
  resetProjectHistoryForTests()
  await loadSceneLibrary(true)
  const root = createRootRoute()
  const route = createRoute({ getParentRoute: () => root, path: '/map-groups', component: MapGroupsPage, validateSearch: (s: Record<string, unknown>) => ({ group: typeof s.group === 'string' ? s.group : undefined }) })
  const router = createRouter({ routeTree: root.addChildren([route]), history: createMemoryHistory({ initialEntries: ['/map-groups'] }) })
  await act(async () => {
    render(<RouterProvider router={router} />)
  })
  await screen.findByRole('treeitem', { name: 'World' })
  return calls
}

const flush = () =>
  act(async () => {
    await flushSceneLibrary()
    await flushMapGroups()
  })

afterEach(() => {
  window.electronAPI = undefined as never
})

describe('MapGroupsPage', () => {
  it('lists the groups with their maps and the levels in none, and draws the maps with a bar where they connect', async () => {
    await setup()
    const world = screen.getByRole('treeitem', { name: 'World' })
    expect(within(world).getByRole('treeitem', { name: 'Town' })).toBeInTheDocument()
    expect(within(world).getByRole('treeitem', { name: 'Route' })).toBeInTheDocument()
    expect(within(screen.getByRole('treeitem', { name: 'Not in a group' })).getByRole('treeitem', { name: 'House' })).toBeInTheDocument()
    expect(screen.getByTestId('group-map-maps/route')).toHaveAttribute('data-x', '20')
    expect(screen.getAllByTestId('connection-bar')).toHaveLength(1)
  })

  it('adds a level to the shown group right of its maps, and undoes it', async () => {
    const calls = await setup()
    fireEvent.click(screen.getByRole('button', { name: 'Add to World' }))
    await flush()
    expect(calls.scenes.at(-1)).toEqual(['maps/house', expect.objectContaining({ level: { width: 6, height: 6, group: { id: 'world', x: 30, y: 0 } } })])
    // the groups file is saved too (it refreshes the game's copy)
    expect(calls.groups.length).toBeGreaterThan(0)
    expect(screen.getByTestId('group-map-maps/house')).toBeInTheDocument()
    // (Ctrl+Z is the same everywhere outside the Map Editor: components/ProjectUndo.tsx)
    await act(async () => void (await stepProject(true)))
    expect(sceneEntry('maps/house')?.file.level).toEqual({ width: 6, height: 6 })
    expect(screen.queryByTestId('group-map-maps/house')).toBeNull()
  })

  it('takes the picked map out of its group with Delete and moves it with the arrow keys', async () => {
    const calls = await setup()
    fireEvent.click(screen.getByRole('treeitem', { name: 'Route' }).querySelector('button')!)
    fireEvent.keyDown(window, { key: 'ArrowUp' })
    await flush()
    expect(calls.scenes.at(-1)?.[1].level?.group).toEqual({ id: 'world', x: 20, y: 4 })
    fireEvent.keyDown(window, { key: 'Delete' })
    await flush()
    expect(calls.scenes.at(-1)?.[1].level?.group).toBeUndefined()
  })

  it('picks several maps with Shift+click and moves them together as one undo step', async () => {
    const calls = await setup()
    fireEvent.mouseDown(screen.getByTestId('group-map-maps/town'), { button: 0 })
    fireEvent.mouseUp(window, { button: 0 })
    fireEvent.mouseDown(screen.getByTestId('group-map-maps/route'), { button: 0, shiftKey: true })
    expect(screen.getByTestId('picked-maps-card')).toHaveTextContent('2 maps')
    fireEvent.keyDown(window, { key: 'ArrowRight', shiftKey: true })
    await flush()
    const groupOf = (id: string) => calls.scenes.filter(([sid]) => sid === id).at(-1)?.[1].level?.group
    expect(groupOf('maps/town')).toEqual({ id: 'world', x: 10, y: 0 })
    expect(groupOf('maps/route')).toEqual({ id: 'world', x: 30, y: 5 })
    await act(refreshProjectHistory)
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Undo' })))
    await act(async () => void (await new Promise((done) => setTimeout(done, 20))))
    expect(sceneEntry('maps/town')?.file.level?.group).toEqual({ id: 'world', x: 0, y: 0 })
    expect(sceneEntry('maps/route')?.file.level?.group).toEqual({ id: 'world', x: 20, y: 5 })
  })

  it('shows the picked map\'s place and connections: typing a row moves it, a connection picks the neighbour', async () => {
    const calls = await setup()
    fireEvent.click(within(screen.getByRole('treeitem', { name: 'Route' })).getAllByRole('button')[0])
    const card = within(screen.getByTestId('connections-card'))
    expect(card.getByRole('button', { name: /Connected|Town/ })).toHaveTextContent('left 0–9')
    const row = screen.getByRole('textbox', { name: 'Row' })
    fireEvent.change(row, { target: { value: '2' } })
    fireEvent.keyDown(row, { key: 'Enter' })
    await flush()
    expect(calls.scenes.at(-1)?.[1].level?.group).toEqual({ id: 'world', x: 20, y: 2 })
    fireEvent.click(card.getByRole('button', { name: /Town/ }))
    expect(screen.getByTestId('picked-map-card')).toHaveTextContent('Town')
  })

  it('filters the list by the search, and a level dropped on Not in a group leaves its group', async () => {
    const calls = await setup()
    fireEvent.change(screen.getByLabelText('Search maps'), { target: { value: 'hou' } })
    expect(screen.queryByRole('treeitem', { name: 'Town' })).toBeNull()
    expect(screen.getByRole('treeitem', { name: 'House' })).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Search maps'), { target: { value: '' } })
    const data = new Map<string, string>()
    const dataTransfer = { types: [] as string[], setData: (k: string, v: string) => (data.set(k, v), dataTransfer.types.push(k)), getData: (k: string) => data.get(k) ?? '', effectAllowed: '', dropEffect: '' }
    fireEvent.dragStart(within(screen.getByRole('treeitem', { name: 'Town' })).getAllByRole('button')[0].parentElement!, { dataTransfer })
    const none = within(screen.getByTestId('group-row-none')).getAllByRole('button')[0].parentElement!
    fireEvent.dragOver(none, { dataTransfer })
    fireEvent.drop(none, { dataTransfer })
    await flush()
    expect(calls.scenes.at(-1)).toEqual(['maps/town', expect.objectContaining({ level: { width: 20, height: 15 } })])
  })
})
