// The Audio library's part of libraryActions: where sounds are used (maps, scenes, sprites, common events, game settings,
// footsteps), and the rename that updates all of it (lib/soundOps.ts).

import { useEffect, useMemo, useSyncExternalStore } from 'react'
import type { Reference } from '../../../../../shared/engine/references'
import type { CommonEvent } from '../../../../../shared/engine/common'
import { normalizeGameSettings, type GameSettings } from '../../../../../shared/gameSettings'
import { audioOp, followSounds, getAudioProject, loadAudioProject, useAudioProject } from '@/lib/audioProject'
import { allFolders } from '@/lib/assetOps'
import { flushHolders, reloadHolders } from '@/lib/fileHolders'
import { runIpc } from '@/lib/opResult'
import { stopPreview } from '@/lib/soundPreview'
import { applySoundPlan, planSoundChanges, soundDeleteGuard, soundReferences, type SoundPlan, type SoundSources } from '@/lib/soundOps'
import { getScriptProjectState, useScriptProject } from '@/scripts/scriptProject'
import { libraryActions, type Outcome } from './libraryActions'
import { soundImporter, type Importer } from './importFlow'
import { saveMapFile } from './mapIo'
import type { DatabaseData } from './useDatabaseData'

// ── what names sounds outside the maps and sprites: read when the page is shown ──

interface Extra {
  commonEvents: CommonEvent[]
  settings: GameSettings | null
}
let extra: Extra = { commonEvents: [], settings: null }
const listeners = new Set<() => void>()
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

async function readExtra(): Promise<void> {
  const api = window.electronAPI
  await Promise.all([flushHolders('common-events'), flushHolders('game-settings')])
  const [events, settings] = await Promise.all([
    runIpc(() => api?.getCommonEvents?.(), (r) => ({ events: r.events })),
    runIpc(() => api?.getGameSettings?.(), (r) => ({ settings: r.settings })),
  ])
  extra = { commonEvents: events.ok ? events.events : [], settings: settings.ok ? normalizeGameSettings(settings.settings) : null }
  for (const l of listeners) l()
}

/** Whether a script's property is a sound: its metadata says; undefined while the script has not been read. */
function isSoundProp(script: string, prop: string): boolean | undefined {
  const meta = getScriptProjectState().info[script]?.meta
  return meta ? meta.props.some((p) => p.name === prop && p.kind === 'sound') : undefined
}

let lastRefs: { key: readonly unknown[]; refs: Record<string, Reference[]> } | null = null
/** One scan of the project for the browser, the detail and the toolbar together. */
function referencesOf(sources: SoundSources, scripts: unknown): Record<string, Reference[]> {
  const key = [sources.documents, sources.characters, sources.commonEvents, sources.settings, sources.audio.footsteps, scripts]
  if (!lastRefs || lastRefs.key.some((v, i) => v !== key[i])) lastRefs = { key, refs: soundReferences(sources) }
  return lastRefs.refs
}

/** Everything the Audio page works with; `load` reads the common events and the settings again (the list does, on showing). */
export function useAudioLibrary(data: DatabaseData, load = false) {
  const project = useAudioProject()
  const scripts = useScriptProject().info
  const more = useSyncExternalStore(subscribe, () => extra)
  useEffect(() => {
    if (load) void readExtra()
  }, [load])
  return useMemo(() => {
    const ids = project.sounds.map((s) => s.id)
    const sources: SoundSources = { documents: data.documents, characters: data.sprites.characters, commonEvents: more.commonEvents, settings: more.settings, audio: project.file, isSoundProp }
    const refs = referencesOf(sources, scripts)
    const existing = new Set(ids)
    const actions = libraryActions<SoundPlan>({
      noun: 'sound',
      ids,
      folders: project.folders,
      plan: (changes) => planSoundChanges(sources, refs, existing, changes),
      apply: async (plan, diskOp) => {
        stopPreview()
        const r = await applySoundPlan(plan, diskOp, {
          follow: followSounds,
          saveCharacter: (id, def) => data.sprites.saveCharacter(id, def),
          saveMap: saveMapFile,
          saveCommonEvent: (event) => runIpc(() => window.electronAPI?.saveCommonEvent(event), () => ({})),
          saveSettings: (settings) => runIpc(() => window.electronAPI?.saveGameSettings(settings), () => ({})),
        })
        await Promise.all([...(plan.commonEvents.length ? [reloadHolders('common-events')] : []), ...(plan.settings ? [reloadHolders('game-settings')] : [])])
        return r
      },
      disk: {
        rename: (id, newId) => audioOp((api) => api.renameAudio(id, newId)),
        remove: (id) => audioOp((api) => api.deleteAudio(id)),
        createFolder: async (parent, name) => {
          const r = await audioOp((api) => api.createAudioFolder(parent, name))
          await loadAudioProject(true)
          return r
        },
        renameFolder: (folder, name) => audioOp((api) => api.renameAudioFolder(folder, name)),
        moveFolder: (folder, parent) => audioOp((api) => api.moveAudioFolder(folder, parent)),
        removeFolder: (folder) => audioOp((api) => api.deleteAudioFolder(folder)),
      },
      guard: (targets) => soundDeleteGuard(refs, targets),
      reload: async () => {
        await Promise.all([loadAudioProject(true), data.reload(), readExtra()])
      },
      removed: (gone) => followSounds(gone.map((from) => ({ from, to: null }))),
    })
    const used = Object.fromEntries(ids.map((id) => [id, refs[id]?.length ?? 0]))
    /** Another file in the place of a sound. */
    const replace = async (id: string, source: string): Promise<Outcome> => {
      stopPreview()
      const r = await audioOp((api) => api.replaceAudio(source, id))
      await loadAudioProject(true)
      return r.ok ? { ok: true, error: '', message: `Replaced ${id}.` } : { ok: false, error: r.error, message: '' }
    }
    return { project, refs, used, actions: { ...actions, replace } }
  }, [project, data, more, scripts])
}

export const audioImporter = (): Importer => {
  const { sounds, folders } = getAudioProject()
  const ids = sounds.map((s) => s.id)
  return soundImporter(ids, allFolders(ids, folders), (path, id) => audioOp((api) => api.importAudio(path, id)), () => loadAudioProject(true))
}
