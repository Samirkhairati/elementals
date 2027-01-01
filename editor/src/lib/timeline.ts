// One order for the two undo histories of the Map Editor: the steps of the open map (lib/history.ts) and those of the project
// around it (lib/projectHistory.ts), by the time they were made. Ctrl+Z takes back the latest of both, like Godot's scene and
// global histories; the History panel lists them together. Pure but for `useTimeline`.

import { useCallback, useMemo, useSyncExternalStore } from 'react'
import { inTurn, getProjectSteps, moveProject, nextProjectRedo, nextProjectUndo, settleProjectSteps, useProjectSteps, type ProjectStep } from './projectHistory'
import { mapSteps, type HistoryState, type MapStep } from './history'

export interface TimelineItem {
  key: string
  at: number
  kind: 'map' | 'project'
  undone: boolean
  blocked?: boolean
  label: () => string
}

/** Both histories, oldest first. */
export function timelineOf(map: readonly MapStep[], project: readonly ProjectStep[]): TimelineItem[] {
  return [
    ...map.map((s): TimelineItem => ({ key: `map:${s.key}`, at: s.at, kind: 'map', undone: s.undone, label: s.label })),
    ...project.map((s): TimelineItem => ({ key: `project:${s.id}`, at: s.at, kind: 'project', undone: s.undone, blocked: s.blocked, label: () => s.label })),
  ].sort((a, b) => a.at - b.at)
}

/** Which history the next undo (or redo) belongs to; null = there is nothing. */
export function nextSide(undo: boolean, map: readonly MapStep[], project: readonly ProjectStep[]): 'map' | 'project' | null {
  const mine = undo ? map.findLast((s) => !s.undone) : map.find((s) => s.undone)
  const other = undo ? project.findLast((s) => !s.undone && !s.blocked) : project.find((s) => s.undone && !s.blocked)
  if (!mine || !other) return mine ? 'map' : other ? 'project' : null
  return (undo ? mine.at >= other.at : mine.at <= other.at) ? 'map' : 'project'
}

export interface Timeline {
  canUndo: boolean
  canRedo: boolean
  undo: () => void
  redo: () => void
  /** Undoes or redoes until the step `key` is the last one done; null = before all of them. */
  goTo: (key: string | null) => void
}

interface MapHistory {
  getState: () => HistoryState
  state: HistoryState
  undo: () => boolean
  redo: () => boolean
}

export function useTimeline(map: MapHistory): Timeline {
  const project = useProjectSteps()
  const { getState, undo: undoMap, redo: redoMap } = map
  const own = useMemo(() => mapSteps(map.state), [map.state])
  /** One step; false when there was none or it could not be done. */
  const step = useCallback(
    async (undo: boolean): Promise<boolean> => {
      await settleProjectSteps()
      const side = nextSide(undo, mapSteps(getState()), getProjectSteps())
      if (side === 'map') return undo ? undoMap() : redoMap()
      const next = undo ? nextProjectUndo() : nextProjectRedo()
      return side === 'project' && next ? moveProject(undo, next.id) : false
    },
    [getState, undoMap, redoMap]
  )
  const undo = useCallback(() => void inTurn(() => step(true)), [step])
  const redo = useCallback(() => void inTurn(() => step(false)), [step])
  const goTo = useCallback(
    (key: string | null) =>
      void inTurn(async () => {
        for (let guard = 0; guard < 1000; guard++) {
          const items = timelineOf(mapSteps(getState()), getProjectSteps()).filter((i) => !i.blocked)
          const at = key === null ? -1 : items.findIndex((i) => i.key === key)
          if (key !== null && at < 0) return
          const back = items.slice(at + 1).some((i) => !i.undone)
          const forward = items.slice(0, at + 1).some((i) => i.undone)
          if (!back && !forward) return
          if (!(await step(back))) return
        }
      }),
    [getState, step]
  )
  return { canUndo: nextSide(true, own, project) !== null, canRedo: nextSide(false, own, project) !== null, undo, redo, goTo }
}

// ── what the History panel shows ──

let shownState: HistoryState | null = null
const listeners = new Set<() => void>()
/** The editor tells which map's steps the panel lists (a store: the panel must not redraw the editor, nor the other way round). */
export function showMapHistory(state: HistoryState | null): void {
  if (state === shownState) return
  shownState = state
  for (const l of listeners) l()
}

/** The steps of the open map and the project, oldest first. */
export function useTimelineItems(): TimelineItem[] {
  const state = useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => shownState
  )
  const project = useProjectSteps()
  return useMemo(() => timelineOf(state ? mapSteps(state) : [], project), [state, project])
}
