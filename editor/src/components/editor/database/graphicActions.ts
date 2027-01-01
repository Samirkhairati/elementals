// The Graphics library's part of libraryActions: a renamed picture is rewritten in the sprites and maps that use it.

import { applyAssetPlan, graphicDeleteGuard, planGraphicChanges, type AssetPlan } from '@/lib/assetOps'
import { moveThemePictures } from '@/lib/gameView'
import { renameInPresets } from '@/lib/projectDocuments'
import { movePortraits } from '@/lib/textProject'
import { loadTilesetSettings, updateTilesetSettings } from '@/lib/tilesetSettings'
import { libraryActions } from './libraryActions'
import type { DatabaseData } from './useDatabaseData'
import { saveMapFile } from './mapIo'

export function graphicActions(data: DatabaseData) {
  const s = data.sprites
  const ids = s.graphics.map((g) => g.id)
  const existing = new Set(ids)
  return libraryActions<AssetPlan>({
    noun: 'picture',
    ids,
    folders: s.graphicFolders,
    plan: (changes) => planGraphicChanges(data.refs, s.characters, data.documents, existing, changes),
    apply: async (plan, diskOp) => {
      const r = await applyAssetPlan(plan, diskOp, { saveCharacter: (id, def) => s.saveCharacter(id, def), saveMap: saveMapFile })
      if (!r.ok) return r
      movePortraits(plan.changes)
      // the saved Scatter recipes name their pictures too
      await loadTilesetSettings()
      updateTilesetSettings((s) => plan.changes.reduce((next, c) => renameInPresets(next, 'graphicId', c.from, c.to), s))
      const themes = await moveThemePictures(plan.changes)
      return themes ? { ok: false, error: `The change was made but the themes of the game's windows could not be updated: ${themes}` } : r
    },
    disk: {
      rename: (id, newId) => s.renameGraphic(id, newId),
      remove: (id) => s.deleteGraphic(id),
      createFolder: (parent, name) => s.createGraphicFolder(parent, name),
      renameFolder: (folder, name) => s.renameGraphicFolder(folder, name),
      moveFolder: (folder, parent) => s.moveGraphicFolder(folder, parent),
      removeFolder: (folder) => s.deleteGraphicFolder(folder),
    },
    guard: (targets) => graphicDeleteGuard(data.refs, targets),
    reload: data.reload,
  })
}

export type GraphicActions = ReturnType<typeof graphicActions>
