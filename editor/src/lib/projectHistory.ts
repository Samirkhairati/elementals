// The undo history of everything in the project that is not the open map: presets, tilesets, pictures, sprites, scenes, game
// settings, scripts... (docs/editor-undo.md). The steps are kept where the files are written (electron/ipc/journal.ts); this is
// the editor's view of them, with undo and redo. What is taken back changes files, so every store that holds some of them reads
// them again (`reloadOnRestore`). The open maps and scenes have their own steps (lib/history.ts); lib/timeline.ts puts both in one order.

import { useEffect, useRef, useSyncExternalStore } from 'react'
import { runIpc } from '@/lib/opResult'
import { flushAllSaves, hasPendingProjectSaves } from '@/lib/saveQueue'
import { showNotice } from '@/lib/notice'

export interface ProjectStep {
  id: number
  at: number
  label: string
  undone: boolean
  /** It could not be taken back or done again (its files were changed since): undo and redo pass over it. */
  blocked?: boolean
}

let steps: readonly ProjectStep[] = []
const blocked = new Set<number>()
const listeners = new Set<() => void>()
const api = () => (typeof window !== 'undefined' ? window.electronAPI : undefined)

function publish(next: readonly ProjectStep[]): void {
  steps = next.map((s) => (blocked.has(s.id) ? { ...s, blocked: true } : s))
  for (const l of listeners) l()
}

/** Reads the steps (a main process from before this, or a test's stub, has none). */
export async function refreshProjectHistory(): Promise<void> {
  const a = api()
  if (!a?.getHistory) return
  const r = await runIpc(() => a.getHistory!(), (res) => ({ steps: res.steps }))
  if (r.ok && Array.isArray(r.steps)) publish(r.steps)
}

let watching = false
let refreshTimer: ReturnType<typeof setTimeout> | null = null
/** Follows every call that changes the project, once for the whole editor. */
function watch(): void {
  if (watching || !api()?.onProjectChange) return
  watching = true
  api()!.onProjectChange!(() => {
    if (refreshTimer) return
    refreshTimer = setTimeout(() => {
      refreshTimer = null
      void refreshProjectHistory()
    }, 40)
  })
  void refreshProjectHistory()
}

export const getProjectSteps = (): readonly ProjectStep[] => steps

/** The steps, oldest first. */
export function useProjectSteps(): readonly ProjectStep[] {
  return useSyncExternalStore((l) => {
    watch()
    listeners.add(l)
    return () => listeners.delete(l)
  }, getProjectSteps)
}

// ── what was restored ──

const restoreListeners = new Set<(paths: readonly string[]) => void | Promise<unknown>>()

/** Calls `reload` after an undo or redo changed a project file that starts with one of `prefixes` (from the project folder, with `/`). */
export function reloadOnRestore(prefixes: readonly string[], reload: (paths: readonly string[]) => void | Promise<unknown>): () => void {
  const listener = (paths: readonly string[]) => {
    const mine = paths.filter((p) => prefixes.some((x) => p.startsWith(x)))
    if (mine.length > 0) return reload(mine)
  }
  restoreListeners.add(listener)
  return () => restoreListeners.delete(listener)
}

/** `reloadOnRestore` for a component that holds project data of its own. */
export function useReloadOnRestore(prefixes: readonly string[], reload: (paths: readonly string[]) => void | Promise<unknown>): void {
  const latest = useRef(reload)
  latest.current = reload
  const key = prefixes.join('|')
  useEffect(() => reloadOnRestore(key.split('|'), (paths) => latest.current(paths)), [key])
}

// ── undo and redo ──

let running: Promise<unknown> = Promise.resolve()
/** One after the other: a second Ctrl+Z waits for the first. */
export function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const next = running.then(work, work)
  running = next.catch(() => undefined)
  return next
}

/** Writes what is still waiting to be saved, so the last change is a step already. */
export async function settleProjectSteps(): Promise<void> {
  // (a save that was just written is not in the list yet either)
  if (!hasPendingProjectSaves() && !refreshTimer) return
  await flushAllSaves()
  await refreshProjectHistory()
}

export const nextProjectUndo = (): ProjectStep | undefined => steps.findLast((s) => !s.undone && !s.blocked)
export const nextProjectRedo = (): ProjectStep | undefined => steps.find((s) => s.undone && !s.blocked)

/** Takes a step back (`undo`) or does it again. Everything waiting is saved first, and what it changed is read again after. */
export async function moveProject(undo: boolean, id: number): Promise<boolean> {
  const a = api()
  if (!a?.undoChange || !a.redoChange) return false
  await flushAllSaves()
  const r = await runIpc(() => (undo ? a.undoChange!(id) : a.redoChange!(id)), (res) => ({ step: res.step, paths: res.paths }))
  if (!r.ok) {
    blocked.add(id)
    await refreshProjectHistory()
    showNotice({ kind: 'error', text: r.error })
    return false
  }
  await Promise.all([...restoreListeners].map((l) => l(r.paths)))
  await refreshProjectHistory()
  showNotice({ kind: 'info', text: `${undo ? 'Undid' : 'Did again'}: ${r.step.label}` })
  return true
}

/** Undo or redo of the project alone: the views that are not the Map Editor. */
export function stepProject(undo: boolean): Promise<boolean> {
  return inTurn(async () => {
    await settleProjectSteps()
    const step = undo ? nextProjectUndo() : nextProjectRedo()
    return step ? moveProject(undo, step.id) : false
  })
}

/**
 * Runs something that writes several files as one step (a rename that rewrites the maps using it). `label` is its name in the
 * history; '' = named by what it changed. What it schedules to be saved is written before the step ends.
 */
export async function asOneStep<T>(label: string, work: () => Promise<T>): Promise<T> {
  const a = api()
  if (!a?.beginStep || !a.endStep) return work()
  await flushAllSaves()
  await a.beginStep(label)
  try {
    const result = await work()
    await flushAllSaves()
    return result
  } finally {
    await a.endStep()
  }
}

/** Tests: a given history. */
export function resetProjectHistoryForTests(next: readonly ProjectStep[] = []): void {
  blocked.clear()
  watching = false
  running = Promise.resolve()
  publish(next)
}
