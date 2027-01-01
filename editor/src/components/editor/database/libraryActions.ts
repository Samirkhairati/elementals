// What a library table (graphics, sounds) does with its items: rename, move and delete them and their folders, each change
// planned first (so the dialog can show what gets rewritten), then applied. What a plan is, how it is applied and the
// disk operations are the library's own (graphicActions.ts, audioActions.ts).

import { allFolders, canMoveFolder, folderChanges, folderOfId, joinId, leafOfId, summarizeReferences, type AssetPlan, type IdChange } from '@/lib/assetOps'
import { describeSelection, topLevelOnly, type LibrarySelection } from '@/lib/librarySelection'
import type { OpResult } from '@/lib/opResult'
import { asOneStep } from '@/lib/projectHistory'
import type { Reference } from '../../../../../shared/engine/references'
import { withBulkImport } from './importFlow'

export interface Outcome {
  ok: boolean
  error: string
  /** One line for the status area ("Moved 3 pictures; 2 references updated"). */
  message: string
}

export const FOLDER_NAME = /^[a-zA-Z0-9][a-zA-Z0-9_-]*$/

/** The operations on disk; none of them rewrites what refers to the item. */
export interface LibraryDisk {
  rename: (id: string, newId: string) => Promise<OpResult>
  remove: (id: string) => Promise<OpResult>
  createFolder: (parent: string | null, name: string) => Promise<OpResult>
  renameFolder: (folder: string, name: string) => Promise<OpResult>
  moveFolder: (folder: string, parent: string | null) => Promise<OpResult>
  removeFolder: (folder: string) => Promise<OpResult>
}

export interface LibrarySpec<P extends AssetPlan> {
  /** "picture", "sound". */
  noun: string
  ids: readonly string[]
  folders: readonly string[]
  plan: (changes: IdChange[]) => P
  /** Runs the disk operation, then rewrites what the plan lists. */
  apply: (plan: P, diskOp: () => Promise<OpResult>) => Promise<{ ok: boolean; error?: string }>
  disk: LibraryDisk
  guard: (ids: readonly string[]) => { allowed: boolean; references: Reference[] }
  reload: () => Promise<void>
  /** After items were deleted. */
  removed?: (ids: readonly string[]) => Promise<unknown>
}

export function libraryActions<P extends AssetPlan>(spec: LibrarySpec<P>) {
  const { noun, ids, plan, disk } = spec
  const outcome = (r: { ok: boolean; error?: string }, message: string): Outcome => (r.ok ? { ok: true, error: '', message } : { ok: false, error: r.error ?? '', message: '' })

  const run = async (p: P, diskOp: () => Promise<OpResult>, what: string, step = what.replace(/^Moved/, 'Move')): Promise<Outcome> => {
    const r = await asOneStep(step, () => spec.apply(p, diskOp))
    await spec.reload()
    return outcome(r, `${what}${p.references.length ? `; ${summarizeReferences(p.references)} updated` : ''}.`)
  }
  const reached = (sel: LibrarySelection): string[] => {
    const top = topLevelOnly(sel, folderOfId)
    return [...new Set([...top.items, ...top.folders.flatMap((f) => ids.filter((id) => id.startsWith(`${f}/`)))])]
  }
  /** Deletes, one after the other, with what is left of it told to the library. */
  const removeAll = async (sel: LibrarySelection, message: string): Promise<Outcome> => {
    const gone = reached(sel)
    const r = await asOneStep(message.replace(/^Deleted/, 'Delete').replace(/\.$/, ''), () => withBulkImport(2, async (): Promise<OpResult> => {
      for (const id of sel.items) {
        const done = await disk.remove(id)
        if (!done.ok) return done
      }
      for (const f of sel.folders) {
        const done = await disk.removeFolder(f)
        if (!done.ok) return done
      }
      await spec.removed?.(gone)
      return { ok: true }
    }))
    await spec.reload()
    return outcome(r, message)
  }

  return {
    noun,
    ids,
    folders: allFolders(ids, spec.folders),
    plan,

    /** An item gets a new id (rename, move, or both). */
    rename: (id: string, newId: string) => run(plan([{ from: id, to: newId }]), () => disk.rename(id, newId), `Moved ${leafOfId(newId)}`, folderOfId(id) === folderOfId(newId) ? `Rename ${noun} "${leafOfId(id)}" to "${leafOfId(newId)}"` : `Move ${noun} "${leafOfId(newId)}"`),
    planMove: (id: string, folder: string) => plan([{ from: id, to: joinId(folder, leafOfId(id)) }]),

    /** The id changes if `folder` becomes `newPath`. */
    planFolder: (folder: string, newPath: string): P => (newPath === folder ? { ...plan([]), ok: false, problem: 'That is where it is already.' } : plan(folderChanges(ids, folder, newPath))),
    /** Rename and/or move a folder; renames first, then moves (each one step on disk). */
    changeFolder: async (folder: string, newPath: string): Promise<Outcome> => {
      const p = plan(folderChanges(ids, folder, newPath))
      const renamed = joinId(folderOfId(folder), leafOfId(newPath))
      const diskOp = async (): Promise<OpResult> => {
        let at = folder
        if (leafOfId(newPath) !== leafOfId(folder)) {
          const r = await disk.renameFolder(at, leafOfId(newPath))
          if (!r.ok) return r
          at = renamed
        }
        if (folderOfId(newPath) !== folderOfId(at)) return disk.moveFolder(at, folderOfId(newPath) || null)
        return { ok: true }
      }
      return run(p, diskOp, `Moved folder ${leafOfId(newPath)}`)
    },
    canMoveFolder,

    /** The items and folders picked, without what a picked folder already carries. */
    topLevel: (sel: LibrarySelection): LibrarySelection => topLevelOnly(sel, folderOfId),
    /** Every item a selection reaches (the picked ones and everything inside the picked folders). */
    reached,
    /** Several items and folders into `target` at once: one plan, so everything is rewritten together. */
    moveMany: async (sel: LibrarySelection, target: string): Promise<Outcome> => {
      const top = topLevelOnly(sel, folderOfId)
      const items = top.items.filter((id) => folderOfId(id) !== target)
      const folders = top.folders.filter((f) => canMoveFolder(f, target))
      if (items.length + folders.length === 0) return { ok: true, error: '', message: '' }
      const changes = [...items.map((id) => ({ from: id, to: joinId(target, leafOfId(id)) })), ...folders.flatMap((f) => folderChanges(ids, f, joinId(target, leafOfId(f))))]
      const diskOp = (): Promise<OpResult> =>
        withBulkImport(2, async () => {
          for (const id of items) {
            const r = await disk.rename(id, joinId(target, leafOfId(id)))
            if (!r.ok) return r
          }
          for (const f of folders) {
            const r = await disk.moveFolder(f, target || null)
            if (!r.ok) return r
          }
          return { ok: true } as OpResult
        })
      return run(plan(changes), diskOp, `Moved ${describeSelection({ items, folders }, noun)}`)
    },
    /** Deletes the items and folders picked (the caller has checked the guard). */
    removeMany: (sel: LibrarySelection): Promise<Outcome> => {
      const top = topLevelOnly(sel, folderOfId)
      return removeAll(top, `Deleted ${describeSelection(top, noun)}.`)
    },

    deleteGuard: (targets: readonly string[]) => spec.guard(targets),
    remove: (id: string): Promise<Outcome> => removeAll({ items: [id], folders: [] }, `Deleted ${leafOfId(id)}.`),
    removeFolder: (folder: string): Promise<Outcome> => removeAll({ items: [], folders: [folder] }, `Deleted folder ${folder}.`),
    createFolder: async (parent: string, name: string): Promise<Outcome> => outcome(await disk.createFolder(parent || null, name), `Created folder ${joinId(parent, name)}.`),
  }
}

export type LibraryActions<P extends AssetPlan = AssetPlan> = ReturnType<typeof libraryActions<P>>
