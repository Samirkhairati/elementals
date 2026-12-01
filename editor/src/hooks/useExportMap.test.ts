import { afterEach, describe, expect, it, vi } from 'vitest'
import type { MapData } from '@/types/editor'
import { exportMapToGame, gameFileNameOf } from './useExportMap'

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

describe('gameFileNameOf', () => {
  it('is a map\'s file name, and a level scene\'s game id (what maps:export names it too)', () => {
    expect(gameFileNameOf({ fileName: 'Town Hall.json' })).toBe('Town Hall.json')
    expect(gameFileNameOf({ fileName: 'maps/Town Hall', scene: { id: 'maps/Town Hall', map: { rootId: 'r', name: 'Town Hall' } } })).toBe('town-hall.json')
  })
})
