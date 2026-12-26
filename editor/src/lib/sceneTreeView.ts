// How the Scene panel lists the tree (view state, never an undo step, kept in localStorage): which node types it hides
// and what the icon of a Node row shows. `visibleEntries` is the pure filter the panel applies to the walked rows.

import { useSyncExternalStore } from 'react'
import { NODE_TYPES, type SceneNode, type SceneNodeType, type WalkEntry } from '../../../shared/sceneTree'

/** What a Node row's icon shows: its type icon, its picture (an AnimatedSprite's frame, a Sprite's picture), or both. */
export type SceneRowIcon = 'type' | 'picture' | 'both'
export const SCENE_ROW_ICONS: { value: SceneRowIcon; label: string }[] = [
  { value: 'picture', label: 'Picture (type icon without one)' },
  { value: 'type', label: 'Type icon' },
  { value: 'both', label: 'Type icon and picture' },
]

export interface SceneTreeView {
  /** Node types left out of the list (with what they hold). */
  hidden: SceneNodeType[]
  icon: SceneRowIcon
}

const KEY = 'elementals.sceneTree.view'
const DEFAULT_VIEW: SceneTreeView = { hidden: [], icon: 'picture' }

function read(): SceneTreeView {
  try {
    const raw = JSON.parse(globalThis.localStorage?.getItem(KEY) ?? 'null') as Partial<SceneTreeView> | null
    if (!raw || typeof raw !== 'object') return DEFAULT_VIEW
    return {
      hidden: Array.isArray(raw.hidden) ? raw.hidden.filter((t): t is SceneNodeType => typeof t === 'string' && t in NODE_TYPES) : [],
      icon: SCENE_ROW_ICONS.some((o) => o.value === raw.icon) ? (raw.icon as SceneRowIcon) : DEFAULT_VIEW.icon,
    }
  } catch {
    return DEFAULT_VIEW
  }
}

let current: SceneTreeView = read()
const listeners = new Set<() => void>()

export function getSceneTreeView(): SceneTreeView {
  return current
}

export function setSceneTreeView(patch: Partial<SceneTreeView>): void {
  current = { ...current, ...patch }
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(current))
  } catch {
    // A browser without storage keeps the view for this session only.
  }
  for (const l of [...listeners]) l()
}

/** Shows or hides node types together (hidden when any of them is shown, shown when all are hidden). */
export function toggleSceneTypes(types: readonly SceneNodeType[]): void {
  const { hidden } = current
  const allHidden = types.every((t) => hidden.includes(t))
  setSceneTreeView({ hidden: allHidden ? hidden.filter((t) => !types.includes(t)) : [...new Set([...hidden, ...types])] })
}

/** Tests: back to the defaults (storage cleared). */
export function resetSceneTreeView(): void {
  try {
    globalThis.localStorage?.removeItem(KEY)
  } catch {
    // ignore
  }
  current = DEFAULT_VIEW
  for (const l of [...listeners]) l()
}

export function useSceneTreeView(): SceneTreeView {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    getSceneTreeView,
    getSceneTreeView,
  )
}

/**
 * The walked rows without the hidden types and what they hold. `index` is renumbered among the siblings that stay, so
 * the row that is now listed last (index 0) draws the last connector line.
 */
export function visibleEntries(entries: readonly WalkEntry[], hidden: readonly SceneNodeType[]): WalkEntry[] {
  if (hidden.length === 0) return entries as WalkEntry[]
  const hide = new Set(hidden)
  return renumbered(entries.filter((e) => !hide.has(e.node.type) && !e.ancestors.some((a) => hide.has(a.type))))
}

/** Whether a node answers a search: every word is in its name, its type's label, one of its groups or its components. */
export function matchesSearch(node: SceneNode, query: string): boolean {
  const { groups, components } = node as { groups?: readonly string[]; components?: object }
  const text = [node.name ?? '', NODE_TYPES[node.type].label, ...(groups ?? []), ...Object.keys(components ?? {})].join(' ').toLowerCase()
  return query.toLowerCase().split(/\s+/).every((word) => text.includes(word))
}

/** The walked rows a search leaves: the nodes that match and what they sit in. */
export function searchedEntries(entries: readonly WalkEntry[], query: string): WalkEntry[] {
  const keep = new Set<string>()
  for (const e of entries) if (matchesSearch(e.node, query)) for (const n of [e.node, ...e.ancestors]) keep.add(n.id)
  return renumbered(entries.filter((e) => keep.has(e.node.id)))
}

function renumbered(kept: readonly WalkEntry[]): WalkEntry[] {
  // Siblings that stay, by parent: their new index is their rank by the old one.
  const parentOf = (e: WalkEntry) => e.ancestors[e.ancestors.length - 1]?.id ?? ''
  const byParent = new Map<string, number[]>()
  for (const e of kept) byParent.set(parentOf(e), [...(byParent.get(parentOf(e)) ?? []), e.index])
  for (const list of byParent.values()) list.sort((a, b) => a - b)
  return kept.map((e) => ({ ...e, index: byParent.get(parentOf(e))!.indexOf(e.index) }))
}

/** The node types a tree holds, in the order of NODE_TYPES (what the filter menu offers). */
export function typesInTree(entries: readonly WalkEntry[]): SceneNodeType[] {
  const present = new Set<SceneNodeType>()
  for (const e of entries) present.add(e.node.type)
  return (Object.keys(NODE_TYPES) as SceneNodeType[]).filter((t) => present.has(t))
}
