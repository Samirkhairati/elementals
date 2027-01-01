// The layers of the open map on top of the scene tree (`useSceneTree`): which node is active, creating, copying, deleting,
// grouping and moving nodes, and the tile-painting state. The pictures of image layers are `useImageItems`, composed here
// so the editor sees one manager. Every change goes through the tree's `commit`.

import { typedNodes } from '../../../../shared/sceneTreeMigrate'
import { useState, useRef, useEffect, useCallback, useMemo } from 'react'
import { snapshot, useEditorClipboard } from '@/store/editorClipboard'
import type { TileSelection, ActiveTool, PaintMode, DebugInfo } from '@/types/editor'
import {
  addNode,
  addEntity,
  withFreshEventIds,
  syncEntityTransforms,
  copiesOf,
  deleteNodes,
  duplicateNodes,
  groupNodes,
  makeNode,
  newNodeName,
  siblingNames,
  pasteCopies,
  patchNode,
  placeNode,
  moveCollisionLayer,
  rotateNode,
  setNodeGroups,
  addAreaTo,
  translateNodes,
  renameNode,
  setLocked,
  setVisible,
  setYSort,
  moveNodesTo,
  parentPathFor,
  ungroupNode,
  type DropWhere,
  type NewNodeOptions,
  type NewNodeType,
} from '@/lib/sceneOps'
import { routeInstanceEdits } from '@/lib/instanceEdits'
import { sceneIndex } from '@/lib/sceneIndex'
import { pruneSelection, type SelectMode } from '@/lib/sceneSelection'
import { collisionLayerLike, entityFromGroup, insertNode, isBranch, isLayerNode, locate, nodeAnchor, updateNode, type CollisionShapeNode, type SceneNode } from '../../../../shared/sceneTree'
import { entityWithComponents } from '../../../../shared/sceneEntity'
import { getCanvasViewRect } from '@/lib/look/lookView'
import type { CellSize } from '../../../../shared/cellKeys'
import { layerForCellSize, withCellSize } from '@/lib/cellSizeLayers'
import { pluginLayerType } from '../../../../shared/plugins/layers'
import { pluginNodeType } from '../../../../shared/plugins/pluginNodes'
import { moveTileGroup, nextTileGroupName } from '../../../../shared/collisionLayers'
import type { CollisionShape } from '../../../../shared/collisionShapes'
import { useImageItems } from './useImageItems'
import { canvasToolStore, toolContextOf, toolIn, useCanvasTools } from '@/lib/canvasTools'
import { usePolygonEdit } from '@/lib/polygonEditStore'
import type { SceneTreeApi } from './useSceneTree'
import { collisionTargetOf, editCollisionTarget } from '@/lib/areaView'
import type { AutotileBrush, AutotileJoin, PaintSource } from '@/lib/autotiles'

const newId = () => crypto.randomUUID()

/**
 * Where a new Node's anchor goes: on its parent's (an entity's always; a plain Node's when it is on screen, as one that only
 * groups things has its anchor anywhere), else the tile anchor in the middle of the view.
 */
function newNodeAnchor(parent: SceneNode | undefined): { x: number; y: number } {
  const view = getCanvasViewRect()
  if (parent && (parent.type === 'entity' || (parent.type === 'group' && parent.x !== undefined))) {
    const at = nodeAnchor(parent)!
    const shown = !view || (at.x >= view.x && at.x <= view.x + view.w && at.y >= view.y && at.y <= view.y + view.h)
    if (parent.type === 'entity' || shown) return at
  }
  if (!view) return { x: 16, y: 32 }
  const col = Math.max(0, Math.floor((view.x + view.w / 2) / 32))
  const row = Math.max(0, Math.floor((view.y + view.h / 2) / 32))
  return { x: col * 32 + 16, y: (row + 1) * 32 }
}

export function useLayerManager(tree: SceneTreeApi) {
  const { commit, commitView, reveal, getNodes, getIndex, getGrid, getSelection, setSelection, view, index, select, selectMany } = tree

  /** Pinned: a right-drag samples every selected layer (not just the active one) and painting writes back to all of them. */
  const [pinSelection, setPinSelection] = useState(false)
  /** The node the last "new layer / group" made (and how many were made), so the list can open its name for typing. */
  const [justCreatedLayer, setJustCreatedLayer] = useState<{ id: string; n: number } | null>(null)
  const [tileSelection, setTileSelectionState] = useState<TileSelection | null>(null)
  /**
   * What the paint tools paint on a TileMap (docs/tilesets.md): the tile selection (`tiles`, the tileset panels) or a terrain
   * of an autotile set (`terrains`, the Terrains panel). Each keeps its own pick, so switching back and forth loses nothing.
   */
  const [paintSource, setPaintSource] = useState<PaintSource>('tiles')
  const [pickedTerrain, setPickedTerrain] = useState<AutotileBrush | null>(null)
  /** The terrain the paint tools paint: the picked one while painting terrains, else none. */
  const autotileBrush = paintSource === 'terrains' ? pickedTerrain : null
  /** Picks a terrain and paints terrains. */
  const setAutotileBrush = useCallback((brush: AutotileBrush | null) => {
    setPickedTerrain(brush)
    if (brush) setPaintSource('terrains')
  }, [])
  /** The pattern the Patterns tab picked (an id of the TileSet settings' patterns). */
  const [pickedPatternId, setPickedPatternId] = useState<string | null>(null)
  /** Picks a pattern and paints patterns. */
  const setPickedPattern = useCallback((id: string | null) => {
    setPickedPatternId(id)
    if (id) setPaintSource('patterns')
  }, [])
  const [autotileJoin, setAutotileJoin] = useState<AutotileJoin>('connect')
  /** Random mode: the share of the stamp's cells the brush paints. */
  const [scatterDensity, setScatterDensity] = useState(1)
  /** The size of the cells a Scatter node's area is painted with. */
  const [scatterCell, setScatterCell] = useState<CellSize>(32)
  /** Picking tiles (in the tileset, with the picker or a right-drag) goes back to painting tiles. */
  const setTileSelection = useCallback((selection: TileSelection | null) => {
    setTileSelectionState(selection)
    setPaintSource('tiles')
  }, [])
  const [paintMode, setPaintMode] = useState<PaintMode>('discontinuous')
  const [isPainting, setIsPainting] = useState(false)
  const [paintStartPos, setPaintStartPos] = useState<{ x: number; y: number } | null>(null)
  const [debugInfo, setDebugInfo] = useState<DebugInfo | null>(null)

  const images = useImageItems(tree)

  const { activeLayerId, selectedLayerIds } = view

  // ── Map tools: the selected node decides which tools there are, and each kind of node remembers its own ──
  const colliderEditing = usePolygonEdit().colliderEntityId !== null
  const toolContext = useMemo(() => toolContextOf(index, view.primaryId, activeLayerId, colliderEditing), [index, view.primaryId, activeLayerId, colliderEditing])
  const activeTool = toolIn(useCanvasTools(), toolContext)
  /** Uses `tool` for the selected kind of node; a tool that makes no sense for it (a brush on a Node) is ignored. */
  const setActiveTool = useCallback((tool: ActiveTool) => canvasToolStore.set(toolContext, tool), [toolContext])

  /** Activating a layer drops the multi-selection (use `select` with a mode to extend it). `null` clears the selection. */
  const setActiveLayerId = useCallback(
    (id: string | null) => {
      if (id === null) setSelection((sel) => ({ ...sel, ids: [], primary: null, anchor: null, openGroupId: null }))
      else select(id)
    },
    [select, setSelection]
  )

  /** A click on a layer row or picture: only it, added or removed (`toggle`), or the range to it (`range`). `additive` is the old boolean | 'range' form. */
  const selectLayer = useCallback((id: string, additive: boolean | 'range' | SelectMode = false) => select(id, additive === true ? 'toggle' : additive === false ? 'replace' : additive), [select])

  // ── Collision Virtual Tile Effect ─────────────────────────────────────────
  const prevTileSelectionRef = useRef<TileSelection | null>(null)
  const activeType = useMemo(() => index.byId.get(activeLayerId ?? '')?.node.type ?? null, [index, activeLayerId])

  useEffect(() => {
    // A pinned (possibly multi-layer) selection is the user's; it is not swapped for the collision marker.
    if (pinSelection) return
    if (activeType === 'collision' || activeType === 'scatter') {
      setTileSelectionState((current) => {
        if (current?.tiles[0]?.tilesetId !== '__collision__') {
          prevTileSelectionRef.current = current
        }
        return { width: 1, height: 1, tiles: [{ tilesetId: '__collision__', x: 0, y: 0 }] }
      })
    } else if (activeType === 'tile') {
      setTileSelectionState((current) => {
        if (current?.tiles[0]?.tilesetId === '__collision__') {
          return prevTileSelectionRef.current
        }
        return current
      })
    }
  }, [activeType, pinSelection])

  // ── Node helpers ──────────────────────────────────────────────────────────
  const toggleNodeVisibility = useCallback(
    (id: string) => {
      commit((prev) => {
        const node = sceneIndex(prev).byId.get(id)?.node
        return node ? setVisible(prev, id, node.visible === false) : prev
      })
    },
    [commit]
  )

  const toggleNodeLock = useCallback(
    (id: string) => {
      commit((prev) => {
        const node = sceneIndex(prev).byId.get(id)?.node
        return node ? setLocked(prev, id, node.locked !== true) : prev
      })
    },
    [commit]
  )

  /** Y-sort of a Node on (it gets a YSort child) or off (its YSort child goes). */
  const setNodeYSort = useCallback((id: string, value: boolean | undefined) => commit((prev) => setYSort(prev, id, value)), [commit])

  /** Whether a click on one of the sprites of a Node picks all of them. */
  const setPickAsOne = useCallback(
    (id: string, value: boolean) =>
      commit((prev) => {
        const node = sceneIndex(prev).byId.get(id)?.node
        if (!node || !isBranch(node) || (node.pickAsOne === true) === value) return prev
        if (value) return patchNode(prev, id, { pickAsOne: true })
        return updateNode(prev, id, (n) => {
          const { pickAsOne: _p, ...rest } = n as typeof node
          return rest as typeof n
        })
      }),
    [commit]
  )

  /** Makes a node of `type` (inside `anchorId` when it holds that type, else next to it in the nearest place that does), opens its name for typing and selects it. */
  const createNode = useCallback(
    (type: NewNodeType, anchorId?: string | null, { kind, cellSize = 32, components, label }: NewNodeOptions = {}) => {
      let made: string | null = null
      commit(
        (prev) => {
          // Next to the selection when that is a layer or a Node; leaves (entities, pictures...) do not decide where a layer goes.
          const sel = getSelection().primary
          const selected = sel ? sceneIndex(prev).byId.get(sel)?.node : undefined
          const home = selected && (isLayerNode(selected) || isBranch(selected)) ? selected.id : null
          const anchor = anchorId === undefined ? home : anchorId
          const parentPath = parentPathFor(prev, type, anchor, kind)
          const id = newId()
          const parent = parentPath[parentPath.length - 1]
          const name =
            type === 'pluginLayer'
              ? (pluginLayerType(kind ?? '')?.label ?? 'Layer')
              : type === 'pluginNode'
                ? newNodeName(siblingNames(prev, parent?.id ?? null), type, pluginNodeType(kind ?? '')?.label)
                : newNodeName(siblingNames(prev, parent?.id ?? null), type, label)
          let made0 = makeNode(type, id, name, parent?.type, kind)
          if (made0.type === 'tile') made0 = withCellSize(made0, cellSize)
          // A new Node gets an anchor: its parent's, else the middle of the map view (on a tile anchor), so it is on screen.
          if (made0.type === 'group' || made0.type === 'pluginNode') made0 = { ...made0, ...newNodeAnchor(parent) }
          if (made0.type === 'group' && components) {
            // An Area it starts with becomes its child node.
            const entity = entityFromGroup(made0)
            made0 = entityWithComponents(entity, { ...entity.components, ...components })
          }
          const result = addNode(prev, made0, anchor)
          if (!result.node) return prev
          made = result.node.id
          return result.nodes
        },
        () => {
          if (!made) return
          select(made)
          const id = made
          setJustCreatedLayer((prev) => ({ id, n: (prev?.n ?? 0) + 1 }))
        }
      )
    },
    [commit, getSelection, select]
  )

  /** Paints on cells of `size` px from now on. A Scatter node takes any of them (lib/scatterPaint.ts); for a TileMap: selects the TileMap that has them, resizes an empty one or makes one (lib/cellSizeLayers.ts). */
  const setCellSize = useCallback(
    (size: CellSize) => {
      if (getIndex().byId.get(getSelection().primary ?? '')?.node.type === 'scatter') return setScatterCell(size)
      const now = layerForCellSize(getNodes(), getSelection().primary, size, newId)
      if (!now.id) return
      const target = now.id
      if (now.nodes === getNodes()) select(target)
      else commit(() => now.nodes, () => select(target))
    },
    [commit, getIndex, getNodes, getSelection, select]
  )

  /**
   * Puts a node made elsewhere on the map: a placed prefab (`placePrefab`, already at its spot) or a new plain Node,
   * inside `anchorId` when that can hold it, else where an entity would go; the new node is selected.
   */
  const addPlacedNode = useCallback(
    (make: (newId: () => string) => SceneNode, anchorId?: string | null) => {
      let made: string | null = null
      commit(
        (prev) => {
          const node = syncEntityTransforms(withFreshEventIds(make(newId)))
          const anchor = anchorId === undefined ? getSelection().primary : anchorId
          const next = node.type === 'entity' ? addEntity(prev, node, anchor) : addNode(prev, node, anchor).nodes
          if (next === prev) return prev
          made = node.id
          return next
        },
        () => made && select(made)
      )
    },
    [commit, getSelection, select]
  )

  /** A click on a picture (the canvas and the Scene panel). */
  const selectImage = useCallback((_layerId: string, imageId: string, mode: SelectMode = 'replace') => select(imageId, mode), [select])

  /** A new, empty tiles item in a collision layer; returns its id (null when the layer is missing). */
  const addCollisionTiles = useCallback(
    (layerId: string): string | null => {
      let made: string | null = null
      commit((prev) => {
        const layer = collisionTargetOf(sceneIndex(prev), layerId, getGrid()?.width ?? 0)
        if (!layer) return prev
        const id = newId()
        const next = insertNode(prev, layerId, { id, type: 'collisionTiles', name: nextTileGroupName(collisionLayerLike(layer)) })
        if (next !== prev) made = id
        return next
      })
      return made
    },
    [commit, getGrid]
  )

  const renameNodeTo = useCallback((id: string, name: string) => commit((prev) => renameNode(prev, id, name)), [commit])

  /** A patch of fields (`z`, `look`, ...) applied to a node in one undo step. */
  /** Any edit of the stored tree in one undo step (what an instance's edits go through too: `routeInstanceEdits`). */
  const editTree = useCallback((fn: (nodes: SceneNode[]) => SceneNode[]) => commit(fn), [commit])
  const editNode = useCallback((id: string, patch: Record<string, unknown>) => commit((prev) => patchNode(prev, id, patch)), [commit])
  /** `editNode` while a slider is dragged: the map shows it, no undo step (the release is an `editNode`). */
  const previewNode = useCallback((id: string, patch: Record<string, unknown>) => commitView((prev) => routeInstanceEdits(prev, (nodes) => patchNode(nodes, id, patch))), [commitView])

  /** Puts a node's anchor at (x, y), what is below it moving along unless `carry` is false (its origin moves alone). */
  const placeNodeAt = useCallback((id: string, x: number, y: number, carry = true) => commit((prev) => placeNode(prev, id, x, y, carry, getGrid())), [commit, getGrid])
  /** Moves several nodes (and what is below them) by (dx, dy) in one undo step. */
  const translateNodesBy = useCallback((ids: readonly string[], dx: number, dy: number) => commit((prev) => translateNodes(prev, ids, dx, dy, getGrid())), [commit, getGrid])
  /** Moves everything on a StaticBody or an Area (its shapes and painted cells) by (dx, dy) pixels, in one undo step. */
  const moveCollisionLayerBy = useCallback(
    (id: string, dx: number, dy: number) => {
      const grid = getGrid()
      if (grid) commit((prev) => moveCollisionLayer(prev, id, dx, dy, grid))
    },
    [commit, getGrid]
  )
  /** Turns a node to `degrees`; a Node turns what is below it around its anchor unless `carry` is false. */
  const rotateNodeTo = useCallback((id: string, degrees: number, carry = true) => commit((prev) => rotateNode(prev, id, degrees, carry)), [commit])
  /** Sets the groups a node is in. */
  const setNodeGroupsOf = useCallback((id: string, groups: readonly string[]) => commit((prev) => setNodeGroups(prev, id, groups)), [commit])
  /** Gives an entity a working Area (one tile, or its StaticBody's shape). */
  const addAreaOf = useCallback((entityId: string) => commit((prev) => addAreaTo(prev, entityId, newId).nodes), [commit])

  /** Replaces the shapes of a collision layer or an Area (the shape editor on the canvas), one undo step. */
  const setCollisionShapes = useCallback(
    (layerId: string, shapes: readonly CollisionShape[]) => {
      commit((prev) => editCollisionTarget(prev, layerId, getGrid()?.width ?? 0, (layer) => {
        const old = new Map(layer.children.filter((c): c is CollisionShapeNode => c.type === 'collisionShape').map((c) => [c.id, c]))
        const nodes: CollisionShapeNode[] = shapes.map((s) => {
          const before = old.get(s.id)
          if (before && before.points === s.points && before.closed === s.closed && before.name === (s.name ?? '')) return before
          return { id: s.id, type: 'collisionShape', name: s.name ?? '', points: s.points, closed: s.closed }
        })
        const same = nodes.length === old.size && nodes.every((n) => old.get(n.id) === n)
        if (same) return layer
        return { ...layer, children: [...layer.children.filter((c) => c.type !== 'collisionShape'), ...nodes] }
      }))
    },
    [commit, getGrid]
  )

  /** Moves a tiles item of a collision layer by whole tiles (one undo step); the move stops at the map's edge. */
  const moveCollisionTiles = useCallback(
    (layerId: string, groupId: string, dCol: number, dRow: number, width: number, height: number) => {
      commit((prev) => editCollisionTarget(prev, layerId, width, (layer) => {
        const moved = moveTileGroup(collisionLayerLike(layer), groupId, dCol, dRow, width, height)
        return moved.dCol === 0 && moved.dRow === 0 ? layer : { ...layer, data: moved.data }
      }))
    },
    [commit]
  )

  /** Deletes nodes and what is inside them in one undo step; selection ids that are gone are dropped. */
  const deleteNodesById = useCallback(
    (ids: readonly string[]) => {
      commit(
        (prev) => deleteNodes(prev, ids),
        (next) => setSelection((sel) => pruneSelection(sel, sceneIndex(next)))
      )
    },
    [commit, setSelection]
  )

  // ── copy, paste, duplicate, group ─────────────────────────────────────────
  /** Copy nodes to the editor clipboard (each with what is inside it); returns how many were copied. */
  const copyNodes = useCallback(
    (ids: readonly string[]) => {
      const list = copiesOf(getNodes(), ids)
      if (list.length > 0) useEditorClipboard.getState().set({ kind: 'nodes', nodes: snapshot(list) })
      return list.length
    },
    [getNodes]
  )

  /** Paste the copied nodes next to / into `targetId` (see `pasteCopies`); `at` is where copied pictures land (the cursor). */
  const pasteNodes = useCallback(
    (targetId: string | null, at: { x: number; y: number } | null = null) => {
      const content = useEditorClipboard.getState().content
      if (content?.kind !== 'nodes') return
      let ids: string[] = []
      commit(
        (prev) => {
          // Copies from before schema 12 (component nodes) are brought up to date as a loaded map's nodes are.
          const result = pasteCopies(prev, typedNodes(content.nodes), targetId, newId, { at })
          ids = result.ids
          return result.nodes
        },
        () => {
          if (ids.length > 0) selectMany(ids[ids.length - 1], ids)
        }
      )
    },
    [commit, selectMany]
  )

  /** Duplicate nodes in one undo step; the copies are selected. */
  const duplicateNodesById = useCallback(
    (ids: readonly string[]) => {
      let made: string[] = []
      commit(
        (prev) => {
          const result = duplicateNodes(prev, ids, newId)
          made = result.ids
          return result.nodes
        },
        () => {
          if (made.length > 0) selectMany(made[made.length - 1], made)
        }
      )
    },
    [commit, selectMany]
  )

  /** Put the nodes in one new group, which sits where the highest of them was; opens its name for typing. */
  const groupNodesById = useCallback(
    (ids: readonly string[]) => {
      let made: string | null = null
      commit(
        (prev) => {
          const grouped = groupNodes(prev, ids, newId(), '')
          // Named once it is in place: free among the nodes beside it.
          const at = grouped.group ? locate(grouped.nodes, grouped.group.id) : null
          const name = newNodeName(siblingNames(grouped.nodes, at?.parent?.id ?? null), 'group')
          const result = grouped.group ? { nodes: updateNode(grouped.nodes, grouped.group.id, (n) => ({ ...n, name })), group: { ...grouped.group, name } } : grouped
          made = result.group?.id ?? null
          return result.nodes
        },
        () => {
          if (!made) return
          selectMany(made, [made])
          const id = made
          setJustCreatedLayer((prev) => ({ id, n: (prev?.n ?? 0) + 1 }))
        }
      )
    },
    [commit, selectMany]
  )

  /** A group dissolved: what it held takes its place. */
  const ungroupNodeById = useCallback(
    (id: string) => {
      commit(
        (prev) => ungroupNode(prev, id),
        (next) => setSelection((sel) => pruneSelection(sel, sceneIndex(next)))
      )
    },
    [commit, setSelection]
  )

  /** Nodes dragged in the list: dropped above / below a row or inside a container, in one undo step. */
  const moveNodes = useCallback(
    (ids: readonly string[], targetId: string, where: DropWhere) => {
      commit((prev) => {
        const next = moveNodesTo(prev, ids, targetId, where)
        return next
      })
      // A drop into a closed group opens it; one above / below a row opens what hides that row.
      reveal(targetId, where === 'inside')
    },
    [commit, reveal]
  )

  const handleCreateLayer = useCallback(() => createNode('tile', null), [createNode])

  return {
    ...images,
    // the tree and what is selected in it
    activeLayerId,
    setActiveLayerId,
    selectedLayerIds,
    selectLayer,
    select,
    selectMany,
    selectedImageId: view.selectedImageId,
    pickedImageIds: view.pickedImageIds,
    openImageGroupId: view.openImageGroupId,
    pinSelection,
    setPinSelection,
    tileSelection,
    setTileSelection,
    autotileBrush,
    setAutotileBrush,
    pickedTerrain,
    paintSource,
    setPaintSource,
    pickedPatternId,
    setPickedPattern,
    autotileJoin,
    setAutotileJoin,
    scatterDensity,
    scatterCell,
    setScatterDensity,
    activeTool,
    setActiveTool,
    toolContext,
    paintMode,
    setPaintMode,
    isPainting,
    setIsPainting,
    paintStartPos,
    setPaintStartPos,
    debugInfo,
    setDebugInfo,
    activeLayerType: activeType,
    justCreatedLayer,
    // node operations
    createNode,
    setCellSize,
    handleCreateLayer,
    renameNode: renameNodeTo,
    selectImage,
    addCollisionTiles,
    editNode,
    previewNode,
    editTree,
    addPlacedNode,
    placeNodeAt,
    translateNodesBy,
    rotateNodeTo,
    setNodeGroupsOf,
    addAreaOf,
    setCollisionShapes,
    moveCollisionTiles,
    moveCollisionLayer: moveCollisionLayerBy,
    toggleNodeVisibility,
    toggleNodeLock,
    setNodeYSort,
    setPickAsOne,
    deleteNodes: deleteNodesById,
    copyNodes,
    pasteNodes,
    duplicateNodes: duplicateNodesById,
    groupNodes: groupNodesById,
    ungroupNode: ungroupNodeById,
    moveNodes,
    getIndex,
  }
}
