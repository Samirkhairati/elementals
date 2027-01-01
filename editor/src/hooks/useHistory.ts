import { useCallback, useRef, useState } from 'react'
import {
  EMPTY_HISTORY,
  continues,
  createHistory,
  pushSnapshot,
  redoHistory,
  undoHistory,
  type HistorySnapshot,
  type HistoryState,
} from '@/lib/history'

/** How many maps beside the open one keep their steps. */
const OTHER_HISTORIES = 5

export type ApplySnapshot = (snapshot: HistorySnapshot) => void

export interface UseHistoryReturn {
  history: HistorySnapshot[]
  historyIndex: number
  /** Record a snapshot (layers + entities). No-op for duplicates / empty layer lists. */
  commitHistory: (snapshot: HistorySnapshot) => void
  /** Replace the whole history with a single initial snapshot, or clear it with `null`. */
  resetHistory: (snapshot: HistorySnapshot | null) => void
  /** The history of the map `key`: the one it had when it was open last, if the map is still as it left it, else a new one. */
  openHistory: (key: string, snapshot: HistorySnapshot) => void
  state: HistoryState
  getState: () => HistoryState
  /** Step back; `apply` receives a fresh clone of the target snapshot. Returns whether a step happened. */
  handleUndo: (apply: ApplySnapshot) => boolean
  handleRedo: (apply: ApplySnapshot) => boolean
}

export function useHistory(): UseHistoryReturn {
  const [state, setState] = useState<HistoryState>(EMPTY_HISTORY)
  const stateRef = useRef<HistoryState>(state)

  const update = useCallback((next: HistoryState) => {
    if (next === stateRef.current) return
    stateRef.current = next
    setState(next)
  }, [])

  const commitHistory = useCallback(
    (snapshot: HistorySnapshot) => update(pushSnapshot(stateRef.current, snapshot)),
    [update]
  )

  const resetHistory = useCallback(
    (snapshot: HistorySnapshot | null) => {
      const next = createHistory(snapshot)
      stateRef.current = next
      setState(next)
    },
    []
  )

  // The maps and scenes that were open before this one keep their steps (a few: every step is a copy of the tree).
  const openKey = useRef<string | null>(null)
  const others = useRef(new Map<string, HistoryState>())
  const openHistory = useCallback((key: string, snapshot: HistorySnapshot) => {
    const kept = others.current
    if (openKey.current !== null && openKey.current !== key) {
      kept.delete(openKey.current)
      kept.set(openKey.current, stateRef.current)
      if (kept.size > OTHER_HISTORIES) kept.delete(kept.keys().next().value!)
    }
    const before = openKey.current === key ? stateRef.current : kept.get(key)
    openKey.current = key
    kept.delete(key)
    const next = before && continues(before, snapshot) ? before : createHistory(snapshot)
    stateRef.current = next
    setState(next)
  }, [])

  const getState = useCallback(() => stateRef.current, [])

  const handleUndo = useCallback(
    (apply: ApplySnapshot) => {
      const step = undoHistory(stateRef.current)
      if (!step.snapshot) return false
      update(step.state)
      apply(step.snapshot)
      return true
    },
    [update]
  )

  const handleRedo = useCallback(
    (apply: ApplySnapshot) => {
      const step = redoHistory(stateRef.current)
      if (!step.snapshot) return false
      update(step.state)
      apply(step.snapshot)
      return true
    },
    [update]
  )

  return {
    history: state.entries,
    historyIndex: state.index,
    commitHistory,
    resetHistory,
    openHistory,
    state,
    getState,
    handleUndo,
    handleRedo,
  }
}
