// The scene tree of the open map and what is selected in it. The tree is the active map's `nodes`: this hook holds no copy
// of it, it reads the map and writes changes back through the map manager's synchronous setter (so several changes in one
// tick compose). Every change goes through `commit` (one history step, one save) or `commitView` (a change that is saved
// with the map but is no history step, such as a paint stroke in progress). Which nodes are open in the Scene panel is not
// the map's: it is per-map view state (`lib/sceneOpen.ts`). The flat views (layers, entities, pictures, lookups by id) are
// `sceneIndex(nodes)`, computed once per tree identity.

import { useCallback, useEffect, useMemo, useRef } from 'react'
import type { Dispatch, SetStateAction } from 'react'
import type { MapData } from '@/types/editor'
import type { SceneNode } from '../../../../shared/sceneTree'
import { promoteNodes, walkPanel } from '../../../../shared/sceneTree'
import { currentSceneResolver, sceneIndex, type SceneIndex } from '@/lib/sceneIndex'
import { keepSceneRoot, newInstanceProblem } from '@/lib/sceneDocument'
import { useSceneLibrary } from '@/lib/sceneLibrary'
import { routeInstanceEdits } from '@/lib/instanceEdits'
import {
  NO_SELECTION,
  clearSelection as clearSel,
  pruneSelection,
  sameView,
  selectMany as selectManyOf,
  selectNode,
  viewOf,
  type SceneSelection,
  type SelectMode,
  type SelectionView,
} from '@/lib/sceneSelection'
import { getOpenIds, revealNode, sceneOpenKey, useSceneOpen } from '@/lib/sceneOpen'
import { useSyncedState } from '@/hooks/useSyncedState'

const NO_NODES: SceneNode[] = []

export interface UseSceneTreeOptions {
  /** The open map (its `nodes` are the tree). */
  activeMap: MapData | null
  /** The open map, readable synchronously (event handlers, several changes in one tick). */
  getActiveMap: () => MapData | null
  /** Functional updates only. */
  setActiveMap: Dispatch<SetStateAction<MapData | null>>
  /** Called once per committed change, after the new tree is readable through `getNodes()`. */
  onCommitHistory?: (nodes: SceneNode[]) => void
  /** A change was refused (a scene instancing itself): the message for the author. */
  onRefused?: (message: string) => void
}

export function useSceneTree({ activeMap, getActiveMap, setActiveMap, onCommitHistory, onRefused }: UseSceneTreeOptions) {
  const nodes = activeMap?.nodes ?? NO_NODES
  // The instances expand through the scene library: a scene saved in another tab changes what this tree stands for.
  const libraryVersion = useSceneLibrary().version
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const index = useMemo(() => sceneIndex(nodes), [nodes, libraryVersion])

  /** The latest tree, readable synchronously. */
  const getNodes = useCallback(() => getActiveMap()?.nodes ?? NO_NODES, [getActiveMap])
  /** The index of the latest tree. */
  const getIndex = useCallback((): SceneIndex => sceneIndex(getNodes()), [getNodes])

  const commit = useCallback(
    (updater: (prev: SceneNode[]) => SceneNode[], onAfter?: (next: SceneNode[]) => void) => {
      // Computed from the live map, *outside* of any React updater: side effects below run exactly once.
      const prev = getNodes()
      // A Node given a component becomes an entity, whatever made the change (add, paste, drop, prefab).
      // Edits of what a scene instance owns are kept as overrides of that instance (lib/instanceEdits.ts).
      let next = promoteNodes(routeInstanceEdits(prev, updater))
      // A scene document keeps its one root (and no map-only nodes): what the change did elsewhere is moved under it or refused.
      const doc = getActiveMap()
      if (doc?.scene) {
        // (a map scene is edited as the map it is: any number of top-level nodes, terrain and plugin layers too)
        if (!doc.scene.map) next = keepSceneRoot(prev, next)
        // A scene cannot hold itself: an instance that would close the loop is refused, with a message.
        const problem = newInstanceProblem(doc.scene.id, prev, next, currentSceneResolver)
        if (problem) {
          onRefused?.(problem)
          return
        }
      }
      if (next === prev) return
      setActiveMap((m) => (m ? { ...m, nodes: next } : m))
      onCommitHistory?.(next)
      onAfter?.(next)
    },
    [getNodes, getActiveMap, setActiveMap, onCommitHistory, onRefused]
  )

  /** A change that is saved with the map but is not an undo step (a stroke in progress). */
  const commitView = useCallback(
    (updater: (prev: SceneNode[]) => SceneNode[]) => {
      const prev = getNodes()
      const next = updater(prev)
      if (next === prev) return
      setActiveMap((m) => (m ? { ...m, nodes: next } : m))
    },
    [getNodes, setActiveMap]
  )

  // ── selection ─────────────────────────────────────────────────────────────
  const [selection, setSelectionState, selectionRef] = useSyncedState<SceneSelection>(NO_SELECTION)
  const getSelection = useCallback(() => selectionRef.current, [selectionRef])
  const setSelection = setSelectionState

  const viewRef = useRef<SelectionView | null>(null)
  const view = useMemo(() => {
    const next = viewOf(selection, index)
    if (sameView(viewRef.current, next)) return viewRef.current as SelectionView
    viewRef.current = next
    return next
  }, [selection, index])

  /** The ids of the rows the panel lists, top to bottom (closed groups hide theirs): the order a shift-click range runs in. */
  const openKey = sceneOpenKey(activeMap)
  const openIds = useSceneOpen(openKey)
  const rows = useMemo(() => walkPanel(nodes, { open: openIds }).map((e) => e.node.id), [nodes, openIds])

  /** Opens what hides `id` in the Scene panel (and `id` itself with `self`: a node that was dropped into a closed group). */
  const reveal = useCallback((id: string, self = false) => revealNode(openKey, getNodes(), id, self), [openKey, getNodes])

  /** A click on a node: only it, added or removed (`toggle`), or the range to it (`range`). */
  const select = useCallback(
    (id: string, mode: SelectMode = 'replace') => {
      const tree = getNodes()
      const idx = sceneIndex(tree)
      const rowIds = mode === 'range' ? walkPanel(tree, { open: getOpenIds(openKey) }).map((e) => e.node.id) : []
      setSelection((sel) => selectNode(sel, idx, id, mode, rowIds))
    },
    [getNodes, setSelection, openKey]
  )

  /** Exactly these nodes are selected. */
  const selectMany = useCallback(
    (primary: string | null, ids: readonly string[], openGroupId: string | null = null) => {
      setSelection((sel) => selectManyOf(sel, getIndex(), primary, ids, openGroupId))
    },
    [getIndex, setSelection]
  )

  // Whatever selects a node (a click on the map, the list, a new node, undo) opens what hides its row.
  useEffect(() => {
    if (view.primaryId) revealNode(openKey, getNodes(), view.primaryId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, openKey])

  const clearSelection = useCallback(() => setSelection((sel) => clearSel(sel)), [setSelection])

  /**
   * Drops selected ids that are no longer in the tree (after undo, delete, resize). With `fallback`, a selection that
   * emptied because of it goes to the topmost layer, like the active layer always did after an undo.
   */
  const pruneToTree = useCallback(
    (fallback = false) =>
      setSelection((sel) => {
        const idx = getIndex()
        const kept = pruneSelection(sel, idx)
        if (!fallback || kept.primary !== null || sel.primary === null) return kept
        const first = idx.layersTopFirst[0]
        return first ? selectNode(kept, idx, first.id) : kept
      }),
    [getIndex, setSelection]
  )

  /** The map's size in tiles (moving painted collision cells needs it). */
  const getGrid = useCallback(() => {
    const map = getActiveMap()
    return map ? { width: map.width, height: map.height } : undefined
  }, [getActiveMap])

  return {
    nodes,
    getNodes,
    getGrid,
    index,
    getIndex,
    commit,
    commitView,
    reveal,
    openKey,
    selection,
    getSelection,
    setSelection,
    view,
    rows,
    select,
    selectMany,
    clearSelection,
    pruneToTree,
  }
}

export type SceneTreeApi = ReturnType<typeof useSceneTree>
