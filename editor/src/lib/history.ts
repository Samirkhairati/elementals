import type { SceneNode } from '../../../shared/sceneTree'
import type { MapData } from '@/types/editor'
import { describeStep } from './historyLabel'

/**
 * Pure undo/redo history model. Everything here is side-effect free so it can
 * be unit-tested without React; `useHistory` is a thin stateful wrapper.
 */

export interface HistorySnapshot {
  /** The map's scene tree (layers, groups, pictures, entities and collision items). */
  nodes: SceneNode[]
  /** Map size in tiles; only set from the editor, so that undoing a resize brings the old size back. */
  size?: { width: number; height: number }
  /** What else of the map the author sets: its settings, its variables, its place in a map group. */
  doc?: MapDoc
}

/** The fields of a map an undo step keeps beside its tree and size. */
export type MapDoc = Pick<MapData, 'settings' | 'vars' | 'group'>

export const mapDoc = (map: MapData | null | undefined): MapDoc | undefined => (map ? { settings: map.settings, vars: map.vars, group: map.group } : undefined)

/** The map as a snapshot has it. */
export function withSnapshot(map: MapData, snapshot: HistorySnapshot): MapData {
  const next: MapData = { ...map, nodes: snapshot.nodes, ...snapshot.size }
  if (!snapshot.doc) return next
  for (const key of ['settings', 'vars', 'group'] as const) {
    if (snapshot.doc[key] === undefined) delete next[key]
    else Object.assign(next, { [key]: snapshot.doc[key] })
  }
  return next
}

/** The size to record in a snapshot for `map` (nothing when no map is open). */
export function mapSize(map: { width: number; height: number } | null | undefined): HistorySnapshot['size'] {
  return map ? { width: map.width, height: map.height } : undefined
}

export interface HistoryState {
  entries: HistorySnapshot[]
  index: number
}

export const MAX_HISTORY = 50

export const EMPTY_HISTORY: HistoryState = { entries: [], index: -1 }

export function cloneSnapshot(snapshot: HistorySnapshot): HistorySnapshot {
  const clone: HistorySnapshot = {
    nodes: JSON.parse(JSON.stringify(snapshot.nodes ?? [])),
  }
  if (snapshot.size) clone.size = { ...snapshot.size }
  if (snapshot.doc) clone.doc = JSON.parse(JSON.stringify(snapshot.doc))
  return clone
}

function withoutView(key: string, value: unknown) {
  return key === 'collapsed' ? undefined : value
}

export function snapshotsEqual(a: HistorySnapshot | null | undefined, b: HistorySnapshot | null | undefined): boolean {
  if (a === b) return true
  if (!a || !b) return false
  return (
    a.size?.width === b.size?.width &&
    a.size?.height === b.size?.height &&
    JSON.stringify(a.doc) === JSON.stringify(b.doc) &&
    // Opening or closing a group in the list is a view change, not a step of its own.
    JSON.stringify(a.nodes ?? [], withoutView) === JSON.stringify(b.nodes ?? [], withoutView)
  )
}

/**
 * What an entry was recorded from, kept beside it: the live tree it was cloned from (the scene tree is immutable, so
 * the same array again means nothing changed) and its comparison string. A commit then stringifies only the new tree
 * (and skips even that when the tree is the same object), instead of stringifying both trees every time; neo.json
 * is 300 KB.
 */
interface EntryMeta {
  src: SceneNode[]
  eq: string
  /** When it was made, and a number of its own: what the History panel sorts and names it by. */
  at: number
  key: number
  label?: string
}
let nextKey = 1
const meta = new WeakMap<HistorySnapshot, EntryMeta>()

const comparable = (s: HistorySnapshot): string =>
  JSON.stringify([s.size?.width, s.size?.height, s.doc]) + JSON.stringify(s.nodes ?? [], withoutView)

/** Clones `snapshot` for the history and remembers what it came from. */
function record(snapshot: HistorySnapshot, eq: string = comparable(snapshot)): HistorySnapshot {
  const entry = cloneSnapshot(snapshot)
  meta.set(entry, { src: snapshot.nodes, eq, at: Date.now(), key: nextKey++ })
  return entry
}

/** Start a fresh history whose only entry is `initial` (or an empty one for `null`). */
export function createHistory(initial: HistorySnapshot | null): HistoryState {
  if (!initial) return EMPTY_HISTORY
  return { entries: [record(initial)], index: 0 }
}

/**
 * Record `snapshot` as the newest entry. Returns the *same* state object when
 * nothing was recorded (an empty tree, or identical to the current entry).
 * Pushing while in the middle of the stack drops the redo tail.
 */
export function pushSnapshot(
  state: HistoryState,
  snapshot: HistorySnapshot,
  max: number = MAX_HISTORY
): HistoryState {
  if (!snapshot || !snapshot.nodes || snapshot.nodes.length === 0) return state

  const current = state.index >= 0 && state.index < state.entries.length ? state.entries[state.index] : null
  let eq: string | undefined
  if (current) {
    let m = meta.get(current)
    // the same tree object (and size) as the one this entry was recorded from: nothing changed
    if (m && m.src === snapshot.nodes && current.size?.width === snapshot.size?.width && current.size?.height === snapshot.size?.height && JSON.stringify(current.doc) === JSON.stringify(snapshot.doc)) return state
    if (!m) meta.set(current, (m = { src: current.nodes, eq: comparable(current), at: 0, key: nextKey++ }))
    eq = comparable(snapshot)
    if (eq === m.eq) return state
  }

  const entries = state.entries.slice(0, state.index + 1)
  entries.push(record(snapshot, eq))
  while (entries.length > max) entries.shift()
  return { entries, index: entries.length - 1 }
}

/** One step of a map as the History panel lists it: the change that led to an entry (the first entry is the map as it was opened). */
export interface MapStep {
  key: number
  at: number
  undone: boolean
  /** Worked out the first time it is asked for. */
  label: () => string
}

export function mapSteps(state: HistoryState): MapStep[] {
  return state.entries.slice(1).map((entry, i) => {
    const m = meta.get(entry)
    return {
      key: m?.key ?? -i - 1,
      at: m?.at ?? 0,
      undone: i + 1 > state.index,
      label: () => {
        if (m?.label) return m.label
        const label = describeStep(state.entries[i], entry)
        if (m) m.label = label
        return label
      },
    }
  })
}

/** Whether the map is as the history's current entry has it: its steps can go on from there (a tab shown again). */
export function continues(state: HistoryState, snapshot: HistorySnapshot): boolean {
  const current = state.entries[state.index]
  return !!current && snapshotsEqual(current, snapshot)
}

export function canUndo(state: HistoryState): boolean {
  return state.index > 0
}

export function canRedo(state: HistoryState): boolean {
  return state.index < state.entries.length - 1
}

export interface HistoryStep {
  state: HistoryState
  /** A fresh clone of the snapshot to apply, or null when no step was possible. */
  snapshot: HistorySnapshot | null
}

export function undoHistory(state: HistoryState): HistoryStep {
  if (!canUndo(state)) return { state, snapshot: null }
  const index = state.index - 1
  return { state: { entries: state.entries, index }, snapshot: cloneSnapshot(state.entries[index]) }
}

export function redoHistory(state: HistoryState): HistoryStep {
  if (!canRedo(state)) return { state, snapshot: null }
  const index = state.index + 1
  return { state: { entries: state.entries, index }, snapshot: cloneSnapshot(state.entries[index]) }
}
