// The project's scripts (docs/scenes-and-scripting-plan.md "Phase 4"): the files of `project/scripts`, what each declares
// (its metadata, read by a child Node 24 through the `get-script-meta` channel) and the autoload list. One store for the
// whole editor, loaded when the editor starts: the metadata feeds the Script component, the event graph's palette and
// condition menu (script nodes are registered in COMMAND_CATALOG and the condition registry while the scripts are loaded)
// and the Database page (resource tables). Saving a script writes the file, which also syncs it into the game.

import { useSyncExternalStore } from 'react'
import { COMMAND_CATALOG } from '../../../shared/engine/commands'
import { clearScriptConditions, moduleMetadata, scriptCommandDefs, scriptConditionDefs, setScriptConditions, type ResourceDef, type ScriptMeta } from '../../../shared/script'
import { PLUGIN_SCRIPTS } from '../../../shared/plugins/installedScripts'
import { pluginOfScript, pluginScriptsOf } from '../../../shared/plugins/scripts'
import { runIpc } from '@/lib/opResult'
import { asOneStep, reloadOnRestore } from '@/lib/projectHistory'
import { setResourceTables } from '@/plugins/pluginProject'
import { autoloadsAfterRename, autoloadsWithout, renamedAutoload, withAutoload, type AutoloadEntry } from '@/lib/scriptEdit'
import { cleanPacksFile, type PacksFile } from '../../../shared/script/packs'

export interface ScriptFileInfo {
  id: string
  source: string
}

/** What the reader found for one script: its metadata, or why the file does not load. */
export interface ScriptInfo {
  meta: ScriptMeta | null
  error: string | null
}

export interface ScriptProjectState {
  loaded: boolean
  scripts: ScriptFileInfo[]
  folders: string[]
  /** By script id; a script not in it has not been read yet. */
  info: Record<string, ScriptInfo>
  /** The metadata has been read at least once. */
  metaLoaded: boolean
  metaLoading: boolean
  /** Why the metadata could not be read at all (no Node 24, repo scripts missing, timeout), or null. */
  metaError: string | null
  autoloads: AutoloadEntry[]
  /** What `project/packs.json` stores for the script packs (enabled, settings). */
  packs: PacksFile
  /** Problems with the resource tables the scripts declare (a name clash, a missing namespace). */
  resourceProblems: string[]
  error: string | null
  /** Why the game's copy was not refreshed after the last save, or null. */
  syncNote: string | null
}

// ── scripts the installed plugins ship ──

let pluginInfoCache: Record<string, ScriptInfo> | null = null

/**
 * What the installed plugins' scripts declare (`<pluginId>:<name>`, shared/plugins/installedScripts.ts), read from their
 * definitions here (they are compiled in, no child Node needed). Every installed plugin's, on or off: the pickers offer the
 * enabled plugins' and the validation flags one of an off plugin (`plugin-off`).
 */
export function pluginScriptInfo(): Record<string, ScriptInfo> {
  if (!pluginInfoCache) {
    pluginInfoCache = {}
    for (const [id, def] of pluginScriptsOf(PLUGIN_SCRIPTS, Object.keys(PLUGIN_SCRIPTS))) pluginInfoCache[id] = { meta: moduleMetadata({ default: def }), error: null }
  }
  return pluginInfoCache
}

/** The ids of the installed plugins' scripts (of `pluginIds` only, when given). */
export function pluginScriptIds(pluginIds?: readonly string[]): string[] {
  return Object.keys(pluginScriptInfo()).filter((id) => !pluginIds || pluginIds.includes(pluginOfScript(id) ?? ''))
}

let state: ScriptProjectState = {
  loaded: false,
  scripts: [],
  folders: [],
  info: pluginScriptInfo(),
  metaLoaded: false,
  metaLoading: false,
  metaError: null,
  autoloads: [],
  packs: cleanPacksFile(null),
  resourceProblems: [],
  error: null,
  syncNote: null,
}
const listeners = new Set<() => void>()
let loading: Promise<void> | null = null

function set(next: Partial<ScriptProjectState>): void {
  state = { ...state, ...next }
  for (const l of listeners) l()
}

export const getScriptProjectState = (): ScriptProjectState => state

export function subscribeScriptProject(l: () => void): () => void {
  listeners.add(l)
  return () => listeners.delete(l)
}

const api = () => (typeof window !== 'undefined' ? window.electronAPI : undefined)

// ── what the scripts add to the editor ──

let registeredCommands = new Set<string>()

/** Puts the graph nodes and conditions the scripts declare where the palette, the condition menu and the validation find them. */
export function registerScriptNodes(info: Record<string, ScriptInfo>): void {
  for (const type of registeredCommands) delete COMMAND_CATALOG[type]
  registeredCommands = new Set()
  clearScriptConditions()
  for (const [id, entry] of Object.entries(info)) {
    if (!entry.meta) continue
    // a plugin's script: its nodes are its plugin's (hidden in the palette while it is off, flagged where used)
    const plugin = pluginOfScript(id)
    for (const d of scriptCommandDefs(id, entry.meta)) {
      COMMAND_CATALOG[d.type] = plugin ? { ...d, plugin } : d
      registeredCommands.add(d.type)
    }
    setScriptConditions(id, scriptConditionDefs(id, entry.meta))
  }
}

/** Every resource table the loaded scripts declare. */
export function resourceDefsOf(info: Record<string, ScriptInfo>): ResourceDef[] {
  return Object.values(info).flatMap((i) => i.meta?.resources ?? [])
}

/** Reads what every script declares (again). A failure keeps what was known and says why. */
export async function refreshScriptMeta(): Promise<void> {
  const a = api()
  if (!a?.getScriptMeta) return
  set({ metaLoading: true })
  // A reply without a list (an old main process, a test's stub) reads as no scripts.
  const r = await runIpc(() => a.getScriptMeta(), (res) => ({ scripts: Array.isArray(res.scripts) ? res.scripts : [] }))
  if (!r.ok) {
    set({ metaLoading: false, metaLoaded: true, metaError: r.error })
    return
  }
  const info: Record<string, ScriptInfo> = { ...pluginScriptInfo() }
  for (const s of r.scripts) info[s.id] = { meta: s.error ? null : ((s.meta as ScriptMeta | undefined) ?? null), error: s.error ?? null }
  registerScriptNodes(info)
  set({ info, metaLoaded: true, metaLoading: false, metaError: null })
  const problems = await setResourceTables(resourceDefsOf(info))
  set({ resourceProblems: problems })
}

/** Loads the script files, the autoloads and (in the background) the metadata, once or again with `force`. */
export function loadScriptProject(force = false): Promise<void> {
  if (loading && !force) return loading
  loading = (async () => {
    const a = api()
    if (!a?.listScripts) {
      set({ loaded: true })
      return
    }
    const getPacks = a.getPacks
    const [l, al, pk] = await Promise.all([
      runIpc(() => a.listScripts(), (r) => ({ scripts: Array.isArray(r.scripts) ? r.scripts : [], folders: Array.isArray(r.folders) ? r.folders : [] })),
      runIpc(() => a.getAutoloads(), (r) => ({ raw: r.autoloads })),
      getPacks ? runIpc(() => getPacks(), (r) => ({ raw: r.packs })) : Promise.resolve({ ok: true as const, raw: null }),
    ])
    set({
      loaded: true,
      scripts: l.ok ? l.scripts : state.scripts,
      folders: l.ok ? l.folders : state.folders,
      autoloads: al.ok ? readAutoloads(al.raw) : state.autoloads,
      packs: pk.ok ? cleanPacksFile(pk.raw) : state.packs,
      error: !l.ok ? l.error : !al.ok ? al.error : !pk.ok ? pk.error : null,
    })
    await refreshScriptMeta()
  })()
  return loading
}

/** The script project, loading it on first use. */
export function useScriptProject(): ScriptProjectState {
  const s = useSyncExternalStore(subscribeScriptProject, getScriptProjectState)
  if (!s.loaded) void loadScriptProject()
  return s
}

/** The ids of the loaded scripts and of the installed plugins' scripts, for the validation. */
export function scriptIds(s: ScriptProjectState = state): string[] {
  return [...s.scripts.map((x) => x.id), ...pluginScriptIds()]
}

export function readAutoloads(raw: unknown): AutoloadEntry[] {
  const list = typeof raw === 'object' && raw !== null && Array.isArray((raw as { autoloads?: unknown }).autoloads) ? (raw as { autoloads: unknown[] }).autoloads : []
  return list.flatMap((a) => {
    const e = a as { name?: unknown; script?: unknown }
    return typeof e?.name === 'string' && typeof e.script === 'string' ? [{ name: e.name, script: e.script }] : []
  })
}

// ── changes (each writes the project and keeps the store in step) ──

const NO_API = 'The editor API is not available'

async function relist(): Promise<void> {
  const a = api()
  if (!a?.listScripts) return
  const l = await runIpc(() => a.listScripts(), (r) => ({ scripts: r.scripts, folders: r.folders }))
  if (l.ok) set({ scripts: l.scripts, folders: l.folders, error: null })
  else set({ error: l.error })
}

/** Saves a script's source (the game's copy follows) and reads the metadata again. */
export async function saveScriptSource(id: string, source: string): Promise<string | null> {
  const a = api()
  if (!a?.saveScript) return NO_API
  const r = await runIpc(() => a.saveScript(id, source), (res) => ({ skipped: res.assets?.skipped }))
  if (!r.ok) return r.error
  set({ scripts: state.scripts.map((s) => (s.id === id ? { id, source } : s)), error: null, syncNote: r.skipped ?? null })
  void refreshScriptMeta()
  return null
}

/** Makes a new script (refused when the id is taken). */
export async function createScript(id: string, source: string): Promise<string | null> {
  const a = api()
  if (!a?.createScript) return NO_API
  const r = await runIpc(() => a.createScript(id, source), (res) => ({ skipped: res.assets?.skipped }))
  if (!r.ok) return r.error
  await relist()
  set({ syncNote: r.skipped ?? null })
  void refreshScriptMeta()
  return null
}

async function writeAutoloads(list: AutoloadEntry[]): Promise<string | null> {
  const a = api()
  if (!a?.saveAutoloads) return NO_API
  const r = await runIpc(() => a.saveAutoloads({ autoloads: list }), (res) => ({ skipped: res.assets?.skipped }))
  if (!r.ok) return r.error
  set({ autoloads: list, syncNote: r.skipped ?? null })
  return null
}

/** Moves or renames a script; an autoload entry follows it. */
export function renameScript(id: string, newId: string): Promise<string | null> {
  return asOneStep(`Rename script "${id}" to "${newId}"`, async () => {
    const a = api()
    if (!a?.renameScript) return NO_API
    const r = await runIpc(() => a.renameScript(id, newId), () => ({}))
    if (!r.ok) return r.error
    await relist()
    const follows = state.autoloads.some((x) => x.script === id)
    if (follows) await writeAutoloads(autoloadsAfterRename(state.autoloads, id, newId))
    void refreshScriptMeta()
    return null
  })
}

export function deleteScript(id: string): Promise<string | null> {
  return asOneStep(`Delete script "${id}"`, async () => {
    const a = api()
    if (!a?.deleteScript) return NO_API
    const r = await runIpc(() => a.deleteScript(id), () => ({}))
    if (!r.ok) return r.error
    await relist()
    if (state.autoloads.some((x) => x.script === id)) await writeAutoloads(autoloadsWithout(state.autoloads, (s) => s === id))
    void refreshScriptMeta()
    return null
  })
}

export async function createScriptFolder(folder: string): Promise<string | null> {
  const a = api()
  if (!a?.createScriptFolder) return NO_API
  const r = await runIpc(() => a.createScriptFolder(folder), () => ({}))
  if (!r.ok) return r.error
  await relist()
  return null
}

/** Moves or renames a folder; autoload entries of the scripts in it follow. */
export function renameScriptFolder(folder: string, newFolder: string): Promise<string | null> {
  return asOneStep(`Rename folder "${folder}" to "${newFolder}"`, async () => {
    const a = api()
    if (!a?.renameScriptFolder) return NO_API
    const r = await runIpc(() => a.renameScriptFolder(folder, newFolder), () => ({}))
    if (!r.ok) return r.error
    await relist()
    const inside = (s: string) => s.startsWith(`${folder}/`)
    if (state.autoloads.some((x) => inside(x.script))) await writeAutoloads(state.autoloads.map((x) => (inside(x.script) ? { ...x, script: `${newFolder}${x.script.slice(folder.length)}` } : x)))
    void refreshScriptMeta()
    return null
  })
}

export function deleteScriptFolder(folder: string): Promise<string | null> {
  return asOneStep(`Delete folder "${folder}"`, async () => {
    const a = api()
    if (!a?.deleteScriptFolder) return NO_API
    const r = await runIpc(() => a.deleteScriptFolder(folder), () => ({}))
    if (!r.ok) return r.error
    await relist()
    const inside = (s: string) => s.startsWith(`${folder}/`)
    if (state.autoloads.some((x) => inside(x.script))) await writeAutoloads(autoloadsWithout(state.autoloads, inside))
    void refreshScriptMeta()
    return null
  })
}

/** Switches a script's autoload on (with a name) or off. */
export function setAutoload(script: string, on: boolean, name?: string): Promise<string | null> {
  return writeAutoloads(withAutoload(state.autoloads, script, on, name))
}

export function renameAutoload(script: string, name: string): Promise<string | null> {
  return writeAutoloads(renamedAutoload(state.autoloads, script, name))
}

/** Writes the packs file; the store has the new state at once (a quick second change builds on it), the old one back on failure. */
async function writePacks(file: PacksFile): Promise<string | null> {
  const a = api()
  if (!a?.savePacks) return NO_API
  const before = state.packs
  set({ packs: file })
  const r = await runIpc(() => a.savePacks(file), (res) => ({ skipped: res.assets?.skipped }))
  if (!r.ok) {
    if (state.packs === file) set({ packs: before })
    return r.error
  }
  set({ syncNote: r.skipped ?? null })
  return null
}

const packState = (file: PacksFile, id: string) => file.packs[id] ?? { enabled: true, settings: {} }

/** Switches a script pack on or off (its autoloads run while it is on). */
export function setPackEnabled(id: string, enabled: boolean): Promise<string | null> {
  const current = packState(state.packs, id)
  return writePacks({ ...state.packs, packs: { ...state.packs.packs, [id]: { ...current, enabled } } })
}

/** Sets one setting of a pack (undefined = back to the pack's default). */
export function setPackSetting(id: string, name: string, value: unknown): Promise<string | null> {
  const current = packState(state.packs, id)
  const settings = { ...current.settings }
  if (value === undefined) delete settings[name]
  else settings[name] = value
  return writePacks({ ...state.packs, packs: { ...state.packs.packs, [id]: { ...current, settings } } })
}

reloadOnRestore(['scripts', 'autoloads.json', 'packs.json'], () => (state.loaded ? loadScriptProject(true) : undefined))

/** The metadata of a script, if it was read and loads. */
export function metaOf(id: string, s: ScriptProjectState = state): ScriptMeta | null {
  return s.info[id]?.meta ?? null
}

/** Tests: a given store state. */
export function resetScriptProjectForTests(next: Partial<ScriptProjectState> = {}): void {
  loading = null
  state = { ...state, loaded: true, scripts: [], folders: [], metaLoaded: true, metaLoading: false, metaError: null, autoloads: [], packs: cleanPacksFile(null), resourceProblems: [], error: null, syncNote: null, ...next, info: { ...pluginScriptInfo(), ...(next.info ?? {}) } }
  registerScriptNodes(state.info)
  for (const l of listeners) l()
}
