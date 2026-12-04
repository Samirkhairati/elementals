import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { RouterProvider, createMemoryHistory, createRootRoute, createRoute, createRouter } from '@tanstack/react-router'
import { afterEach, describe, expect, it } from 'vitest'
import { flushSceneLibrary, loadSceneLibrary } from '@/lib/sceneLibrary'
import { flushMapGroups, resetMapGroups } from '@/lib/mapGroupsProject'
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
  return {
    listScenes: async () => ({
      success: true,
      scenes: [
        { id: 'maps/town', scene: level('Town', 20, 15, { id: 'world', x: 0, y: 0 }) },
        { id: 'maps/route', scene: level('Route', 10, 30, { id: 'world', x: 20, y: 5 }) },
        { id: 'maps/house', scene: level('House', 6, 6) },
      ],
    }),
    getPrefabs: async () => ({ success: true, prefabs: null }),
    saveScene: async (id: string, scene: { level?: { group?: unknown } }) => {
      calls.scenes.push([id, scene])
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
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true })
    await flush()
    expect(calls.scenes.at(-1)).toEqual(['maps/house', expect.objectContaining({ level: { width: 6, height: 6 } })])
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
})
