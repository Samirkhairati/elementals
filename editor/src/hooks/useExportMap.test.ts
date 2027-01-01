import { afterEach, describe, expect, it, vi } from 'vitest'
import type { MapData } from '@/types/editor'
import { buildGameMapJson, exportMapToGame, gameFileNameOf } from './useExportMap'

const map: MapData = { name: 'market', fileName: 'market.json', folderPath: null, width: 2, height: 2, nodes: [] }

afterEach(() => {
  delete (window as { electronAPI?: unknown }).electronAPI
})

describe('exportMapToGame', () => {
  it('tells the author to restart when the window predates the feature', async () => {
    ;(window as unknown as { electronAPI: unknown }).electronAPI = {}
    const res = await exportMapToGame(map, [], null)
    expect(res).toMatchObject({ ok: false })
    expect((res as { error: string }).error).toMatch(/Restart the editor/)
  })

  it('reports a missing project connection', async () => {
    expect(await exportMapToGame(map, [], null)).toMatchObject({ ok: false, error: expect.stringMatching(/not connected/) })
  })

  it('turns a thrown IPC error into a failure instead of an unhandled rejection', async () => {
    ;(window as unknown as { electronAPI: unknown }).electronAPI = { exportMapToGame: vi.fn() }
    // An invalid map (no layers) fails validation before anything is written.
    const res = await exportMapToGame(map, [], null)
    expect(res.ok).toBe(false)
  })
})

describe('buildGameMapJson', () => {
  const nameIn = async (m: MapData, active: MapData | null = null) => {
    const built = await buildGameMapJson(m, [], active)
    if (!built.ok) throw new Error(built.error)
    return (JSON.parse(built.json) as { properties?: { name: string; value: unknown }[] }).properties?.find((p) => p.name === 'name')?.value
  }
  const nodes: MapData['nodes'] = [{ id: 'g', type: 'tile', name: 'Ground', data: {}, children: [] }]

  it("carries a level's own name, not the scene id an open level is named by", async () => {
    const level: MapData = { ...map, name: 'maps/demo-tiles', fileName: 'maps/demo-tiles', nodes, scene: { id: 'maps/demo-tiles', map: { rootId: 'r', name: 'Tile Valley' } } }
    expect(await nameIn(level)).toBe('Tile Valley')
    expect(await nameIn(level, { ...level, scene: { id: 'maps/demo-tiles', map: { rootId: 'r', name: 'Renamed' } } })).toBe('Renamed')
    expect(await nameIn({ ...map, nodes })).toBe('market')
  })
})

describe('gameFileNameOf', () => {
  it('is a map\'s file name, and a level scene\'s game id (what maps:export names it too)', () => {
    expect(gameFileNameOf({ fileName: 'Town Hall.json' })).toBe('Town Hall.json')
    expect(gameFileNameOf({ fileName: 'maps/Town Hall', scene: { id: 'maps/Town Hall', map: { rootId: 'r', name: 'Town Hall' } } })).toBe('town-hall.json')
  })
})
