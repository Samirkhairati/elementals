import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SceneNode } from '../../../shared/sceneTree'
import type { SceneFile } from '../../../shared/scenes'
import { buildProjectReferences } from './referenceIndex'
import { planGraphicChanges, planTilesetRename, tilesetDeleteGuard } from './assetOps'
import { planCharacterRename } from './renameFlow'
import { cleanRecipe } from '../../../shared/scatter/recipe'
import { documentsOfScenes, renameInPresets, renameTilesetInPatterns, saveSceneOfDocument } from './projectDocuments'
import { flushSceneLibrary, getSceneLibrary, loadSceneLibrary, resolveScene } from './sceneLibrary'
import { takeMapsWrittenElsewhere } from './externalMapWrites'

const tile = (tilesetId: string) => ({ tilesetId, x: 0, y: 0 })
const level: SceneFile = {
  schemaVersion: 12, kind: 'node', level: { width: 10, height: 8 },
  root: { id: 'map', type: 'group', name: 'Town', x: 0, y: 0, children: [
    { id: 'ground', type: 'tile', name: 'Ground', data: { '0,0': tile('grass.png'), '1,0': tile('house.png') } },
    {
      id: 'inst', type: 'instance', name: 'Camp', scene: 'demo/camp', x: 0, y: 0,
      overrides: { fire: { graphicId: 'sprites/fire.png' }, 'npc:sprite': { props: { asset: 'characters/guard' } }, floor: { data: { '0,0': tile('grass.png') } } },
      added: { camp: [{ id: 'rug', type: 'tile', name: 'Rug', data: { '0,0': tile('grass.png') } }] },
    },
  ] } as unknown as SceneNode,
}
const camp: SceneFile = {
  schemaVersion: 12, kind: 'node',
  root: { id: 'camp', type: 'group', name: 'Camp', x: 0, y: 0, children: [
    { id: 'floor', type: 'tile', name: 'Floor', data: { '0,0': tile('grass.png') } },
    { id: 'fire', type: 'picture', name: 'Fire', x: 0, y: 0, graphicId: 'sprites/fire.png' },
  ] } as unknown as SceneNode,
}

const saveScene = vi.fn(async (_id: string, _file: unknown): Promise<{ success: boolean; error?: string }> => ({ success: true }))
const documents = () => documentsOfScenes(getSceneLibrary().entries)
const refsOf = () => buildProjectReferences(documents() as never, [])

beforeEach(async () => {
  saveScene.mockClear()
  takeMapsWrittenElsewhere()
  ;(window as unknown as { electronAPI: unknown }).electronAPI = {
    listScenes: async () => ({ success: true, scenes: [{ id: 'maps/town', scene: level }, { id: 'demo/camp', scene: camp }] }),
    getPrefabs: async () => ({ success: true, prefabs: null }),
    saveScene,
  }
  await loadSceneLibrary(true)
})
afterEach(async () => {
  await flushSceneLibrary()
  delete (window as unknown as { electronAPI?: unknown }).electronAPI
})

describe('documents of the project scenes', () => {
  it('are the levels and scenes, not the built-in prefabs, and stay the same objects', () => {
    expect(documents().map((d) => [d.fileName, d.name, d.width, !!d.scene?.map])).toEqual([['maps/town', 'Town', 10, true], ['demo/camp', 'Camp (scene)', 20, false]])
    expect(documents()[0]).toBe(documents()[0])
  })

  it('a tileset painted in a level, in a scene or on an instance is used and cannot be deleted', () => {
    const refs = refsOf()
    expect(refs.of({ table: 'tileset', id: 'house.png' })).toHaveLength(1)
    expect(refs.of({ table: 'tileset', id: 'grass.png' }).map((r) => r.label).sort()).toEqual([
      'Camp (scene) › layer Floor', 'Town › Camp › changed on the instance', 'Town › layer Ground', 'Town › layer Rug',
    ])
    expect(tilesetDeleteGuard(refs, 'grass.png').allowed).toBe(false)
    expect(tilesetDeleteGuard(refs, 'lonely.png').allowed).toBe(true)
    expect(refs.of({ table: 'graphic', id: 'sprites/fire.png' })).toHaveLength(2)
    expect(refs.of({ table: 'character', id: 'characters/guard' })).toHaveLength(1)
  })

  it('renaming a tileset rewrites every level and scene that paints with it, and only the names', async () => {
    const plan = planTilesetRename(refsOf(), documents(), new Set(['grass.png', 'house.png']), 'grass.png', 'meadow')
    expect(plan.maps.map((m) => m.fileName)).toEqual(['maps/town', 'demo/camp'])
    const before = resolveScene('maps/town')!
    for (const m of plan.maps) expect(await saveSceneOfDocument(m)).toEqual({ ok: true })
    expect(saveScene.mock.calls.map((c) => c[0])).toEqual(['maps/town', 'demo/camp'])
    expect(JSON.stringify(saveScene.mock.calls[0][1])).toBe(JSON.stringify(before).replaceAll('grass.png', 'meadow.png'))
    expect([...takeMapsWrittenElsewhere()]).toEqual(['::scenes/maps/town', '::scenes/demo/camp'])
    expect(refsOf().of({ table: 'tileset', id: 'grass.png' })).toEqual([])
  })

  it('renames of pictures and sprites reach what an instance changed', () => {
    const pictures = planGraphicChanges(refsOf(), {}, documents(), new Set(['sprites/fire.png']), [{ from: 'sprites/fire.png', to: 'fx/fire.png' }])
    expect(pictures.maps.map((m) => m.fileName)).toEqual(['maps/town', 'demo/camp'])
    expect(JSON.stringify(pictures.maps)).not.toContain('sprites/fire.png')
    const sprites = planCharacterRename(refsOf(), documents(), new Set(['characters/guard']), 'characters/guard', 'characters/watch')
    expect(sprites.maps.map((m) => m.fileName)).toEqual(['maps/town'])
    expect(JSON.stringify(sprites.maps)).toContain('characters/watch')
  })

  it('a scene file that cannot be written says so', async () => {
    saveScene.mockResolvedValueOnce({ success: false, error: 'disk full' })
    expect(await saveSceneOfDocument(documents()[0])).toEqual({ ok: false, error: 'disk full' })
    expect([...takeMapsWrittenElsewhere()]).toEqual([])
  })
})

it('renameTilesetInPatterns points the saved patterns at the new file', () => {
  const settings = { customData: [], patterns: [{ id: 'a', name: 'A', size: { w: 1, h: 1 }, cells: { '0,0': tile('grass.png') } }, { id: 'b', name: 'B', size: { w: 1, h: 1 }, cells: { '0,0': tile('house.png') } }] }
  const next = renameTilesetInPatterns(settings, 'grass.png', 'meadow.png')
  expect(next.patterns[0].cells).toEqual({ '0,0': tile('meadow.png') })
  expect(next.patterns[1]).toBe(settings.patterns[1])
  expect(renameTilesetInPatterns(settings, 'other.png', 'x.png')).toBe(settings)
})

it('a renamed picture or tileset is renamed in the saved Vegetation recipes', () => {
  const vegetation = [{ id: 'm', name: 'Meadow', recipe: cleanRecipe({ plants: [{ id: 'a', graphicId: 'plants/a.png' }, { id: 'b', tilesetId: 'grass.png' }] }) }]
  const settings = { customData: [], patterns: [], vegetation }
  expect(renameInPresets(settings, 'graphicId', 'plants/a.png', 'green/a.png').vegetation?.[0].recipe.plants.map((p) => p.graphicId)).toEqual(['green/a.png', undefined])
  expect(renameTilesetInPatterns(settings, 'grass.png', 'meadow.png').vegetation?.[0].recipe.plants[1].tilesetId).toBe('meadow.png')
  expect(renameInPresets(settings, 'graphicId', 'x.png', 'y.png')).toBe(settings)
})
