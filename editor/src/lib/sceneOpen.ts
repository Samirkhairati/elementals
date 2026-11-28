// Which nodes of a map are open in the Scene panel. This is view state, not map data: it is kept per map in this browser
// (localStorage, memory when there is none) and never touches the map, the history or the autosave. Every node starts
// closed; a selected node's ancestors are opened so its row shows (`revealNode`).

import { useSyncExternalStore } from 'react'
import { walk, isContainer, findPath, type SceneNode } from '../../../shared/sceneTree'
import type { MapData } from '@/types/editor'

const PREFIX = 'elementals.scene.open.'
const NONE: ReadonlySet<string> = new Set()
const memory = new Map<string, ReadonlySet<string>>()
const listeners = new Set<() => void>()

/** The key of a map's open set: its folder and file name (the same map in another folder is another map). */
export const sceneOpenKey = (map: Pick<MapData, 'fileName' | 'folderPath'> | null | undefined): string => (map ? `${map.folderPath ?? ''}/${map.fileName}` : '')

function load(key: string): ReadonlySet<string> {
  try {
    const raw = JSON.parse(globalThis.localStorage?.getItem(PREFIX + key) ?? 'null') as unknown
    if (Array.isArray(raw)) return new Set(raw.filter((v): v is string => typeof v === 'string'))
  } catch {
    // Unreadable or no storage: everything starts closed.
  }
  return NONE
}

export function getOpenIds(key: string): ReadonlySet<string> {
  let set = memory.get(key)
  if (!set) {
    set = load(key)
    memory.set(key, set)
  }
  return set
}

function write(key: string, next: ReadonlySet<string>): void {
  memory.set(key, next)
  try {
    if (next.size === 0) globalThis.localStorage?.removeItem(PREFIX + key)
    else globalThis.localStorage?.setItem(PREFIX + key, JSON.stringify([...next]))
  } catch {
    // No storage: the open nodes live for this session only.
  }
  for (const l of [...listeners]) l()
}

/** Opens or closes nodes. */
export function setNodesOpen(key: string, ids: readonly string[], open: boolean): void {
  const current = getOpenIds(key)
  if (ids.every((id) => current.has(id) === open)) return
  const next = new Set(current)
  for (const id of ids) {
    if (open) next.add(id)
    else next.delete(id)
  }
  write(key, next)
}

export function toggleNodeOpen(key: string, id: string): void {
  setNodesOpen(key, [id], !getOpenIds(key).has(id))
}

/** Opens every container that has children. */
export function expandAll(key: string, nodes: readonly SceneNode[]): void {
  const ids: string[] = []
  for (const { node } of walk(nodes)) if (isContainer(node) && node.children.length > 0) ids.push(node.id)
  setNodesOpen(key, ids, true)
}

export function collapseAll(key: string): void {
  if (getOpenIds(key).size > 0) write(key, NONE)
}

/** The nodes that have to be open for `id`'s row to show (its ancestors), plus `id` itself with `self`. */
export function ancestorIds(nodes: readonly SceneNode[], id: string, self = false): string[] {
  const path = findPath(nodes, id)
  if (!path) return []
  return (self ? path : path.slice(0, -1)).map((n) => n.id)
}

/** Opens what hides `id` (and `id` itself with `self`). */
export function revealNode(key: string, nodes: readonly SceneNode[], id: string, self = false): void {
  setNodesOpen(key, ancestorIds(nodes, id, self), true)
}

/** Forgets the memory copy (tests). */
export function resetSceneOpen(): void {
  memory.clear()
  for (const l of [...listeners]) l()
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => void listeners.delete(l)
}

/** The open node ids of the map `key`; re-renders when they change. */
export function useSceneOpen(key: string): ReadonlySet<string> {
  return useSyncExternalStore(subscribe, () => getOpenIds(key), () => NONE)
}
