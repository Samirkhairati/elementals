// The Graphics library's part of libraryActions: a renamed picture is rewritten in the sprites and maps that use it.

import { applyAssetPlan, graphicDeleteGuard, planGraphicChanges, type AssetPlan } from '@/lib/assetOps'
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
    apply: (plan, diskOp) => applyAssetPlan(plan, diskOp, { saveCharacter: (id, def) => s.saveCharacter(id, def), saveMap: saveMapFile }),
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
