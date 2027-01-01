// The Scene panel (dock panel `layers`): the map's whole scene tree under one root row, the map itself (its children are
// the map's `nodes`). Every node is one row from the same row component: its icon, name, badges, eye and lock; a node
// with children opens and closes, and connector lines join each node to its parent, as in Godot.
// Right-click › Add Child Node offers what the node may hold (shared/sceneTree.ts `canHold`): an entity holds its
// components, a StaticBody or Area a CollisionShape, a Sprite or TileMap a Look, a Node a YSort.
// A container lists its children last first, so the top row is the one drawn on top. Click selects (Ctrl/Cmd+click adds,
// Shift+click picks a range), double-click renames, drag moves between any places the placement rules allow (the lower half
// of a container's row drops inside it) and right-click opens the menu of that kind of node.

import React, { memo, useDeferredValue, useEffect, useMemo, useState } from 'react'
import {
  ArrowDownWideNarrow,
  Box,
  BrickWall,
  CircleDot,
  Clapperboard,
  Footprints,
  Route,
  UserRound,
  CableCar,
  Gamepad2,
  Grid2x2,
  Move,
  Palette,
  Scan,
  User,
  ChevronDown,
  ChevronRight,
  ClipboardPaste,
  Map as MapIcon,
  Sparkles,
  Copy,
  CopyPlus,
  Droplet,
  Edit2,
  Eye,
  EyeOff,
  Grid3x3,
  Group as GroupIcon,
  Image as ImageIcon,
  Layers as LayersIcon,
  Leaf,
  ChevronsDownUp,
  ChevronsUpDown,
  Lightbulb,
  Volume2,
  Lock,
  Pentagon,
  Pencil,
  Link2,
  Package,
  TriangleAlert,
  Plus,
  Stamp,
  Trash2,
  Undo2,
  Unlink,
  ExternalLink,
  Ungroup,
  Unlock,
  Zap,
  Layers,
  type LucideIcon,
  RefreshCw,
  ListFilter,
} from 'lucide-react'
import type { EntityData } from '@/types/editor'
import {
  NODE_TYPES,
  canHold,
  childTypesOf,
  collisionItemsOf,
  effectiveYSort,
  effectiveZ,
  isBranch,
  isContainer,
  isLayerNode,
  mapTree,
  updateNode,
  walk,
  walkPanel,
  type NodeCategory,
  type SceneNode,
  type SceneNodeType,
  type WalkEntry,
  childrenOf,
  mapLookNode,
} from '../../../../../shared/sceneTree'
import { CELL_SIZES, cellSizeOf } from '../../../../../shared/cellKeys'
import { CELL_SIZE_TITLES, cellSizeLabel } from '@/lib/cellSizeLayers'
import type { NewNodeOptions } from '@/lib/sceneOps'
import type { PropBag } from '@/types/editor'
import { createDefaultComponent } from '../../../../../shared/engine/components'
import { LIGHT_NODES } from '../../../../../shared/engine/light'
import { TRAVERSAL_NODES } from '../../../../../shared/engine/traversal'
import { SOUND_NODES, type SoundNode } from '../../../../../shared/engine/sound'
import { CellSizeBadge } from '../ui/cellSize'
import { nodeInfoOf } from '../../../../../shared/nodeTypes'
import { pluginLayerTypes } from '../../../../../shared/plugins/layers'
import { pluginNodeTypes } from '../../../../../shared/plugins/pluginNodes'
import { enabledManifests, usePluginProject } from '@/plugins/pluginProject'
import { entityView, sceneIndex, type SceneIndex } from '@/lib/sceneIndex'
import { SCENE_ROOT_ID, canDrop, countWithin, lookDropWhere, topLevelIds, type DropWhere, type NewNodeType } from '@/lib/sceneOps'
import { useEditorClipboard } from '@/store/editorClipboard'
import { describeBindings } from '@/lib/shortcuts'
import { useBindings } from '@/store/shortcutStore'
import { imagePickKey, imagePickName } from '@/lib/graphicAssets'
import { collapseAll, expandAll, sceneOpenKey, toggleNodeOpen, useSceneOpen } from '@/lib/sceneOpen'
import { matchesSearch, SCENE_ROW_ICONS, searchedEntries, setSceneTreeView, toggleSceneTypes, typesInTree, useSceneTreeView, visibleEntries, type SceneRowIcon } from '@/lib/sceneTreeView'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { summarizeEntity } from '@/lib/entityVisuals'
import { openEventEditor } from '@/lib/openEventEditor'
import { openPicturePicker } from '@/lib/picturePickerEvent'
import { useSceneLibrary } from '@/lib/sceneLibrary'
import { makeInstanceLocal, revertAllOverrides, setEditable } from '@/lib/instanceEdits'
import { PrefabMenuItems, type PrefabMenuParts } from '../ui/PrefabMenuItems'
import type { NodePrefab } from '../../../../../shared/prefabs'
import { linkedPrefab, openPrefabDialog, openScene } from '../dialogs/PrefabDialogs'
import { isMapOnlyType, MAP_ONLY_REASON } from '@/lib/sceneDocument'
import { usePolygonEdit } from '@/lib/polygonEditStore'
import { useEditorSelector, type EditorContextValue } from '../layout/EditorContext'
import { YSortBadge } from '../ui/YSortBadge'
import { Badge, IconButton, InfoTip } from '../ui/controls'
import { NamedIcon, hasIcon, iconByName } from '../ui/icons'
import { RenameInput } from '../ui/RenameInput'
import { SearchField } from '../ui/SearchField'
import { SpriteThumb } from '../sprites/SpriteThumb'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuCheckboxItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from '@/components/ui/context-menu'
import { reuseRowInfos, type RowInfo } from './sceneRows'
import { planKindsToTiles, terrainAsTileLayer } from '@/lib/terrainToTiles'
import { usePick } from '@/hooks/usePick'
import { CollisionItemIcon, pickCollisionItem } from './CollisionPanel'

// ── what a row looks like ──────────────────────────────────────────────────────────────────────────

/** The lucide icon of each `NODE_TYPES` icon name. */
const ICONS: Record<string, LucideIcon> = {
  'circle-dot': CircleDot,
  'arrow-down-wide-narrow': ArrowDownWideNarrow,
  'grid-2x2': Grid2x2,
  image: ImageIcon,
  palette: Palette,
  'brick-wall': BrickWall,
  'grid-3x3': Grid3x3,
  pentagon: Pentagon,
  droplet: Droplet,
  leaf: Leaf,
  box: Box,
  user: User,
  clapperboard: Clapperboard,
  scan: Scan,
  footprints: Footprints,
  'gamepad-2': Gamepad2,
  move: Move,
  zap: Zap,
  route: Route,
  'user-round': UserRound,
  'cable-car': CableCar,
  eye: Eye,
  package: Package,
}

/** The icon of a node type, in its colour. */
export function NodeTypeIcon({ type, kind, className }: { type: SceneNodeType; kind?: string; className?: string }) {
  const info = nodeInfoOf({ type, kind })
  const Icon = ICONS[info.icon] ?? (hasIcon(info.icon) ? iconByName(info.icon) : LayersIcon)
  return <Icon className={className} style={{ color: info.accent }} />
}

const kindOf = (node: SceneNode) => (node.type === 'pluginLayer' || node.type === 'pluginNode' ? node.kind : undefined)

function NodeIcon({ node }: { node: SceneNode }) {
  return <NodeTypeIcon type={node.type} kind={kindOf(node)} />
}

/** A short readout of a component node's settings for its row. */
function componentBadge(node: SceneNode): string | null {
  if (node.type === 'animatedSprite') return typeof node.props.asset === 'string' && node.props.asset ? node.props.asset.split('/').pop() ?? null : 'no sprite'
  if (node.type === 'collisionShape' && node.box) return `${node.box.width}×${node.box.height}`
  return null
}

const selectSpriteAssets = (c: EditorContextValue) => c.spriteAssets

/**
 * The icon of a Node row, as the panel's Row icons option says: the type icon, the picture (an entity's AnimatedSprite
 * frame, a Sprite's picture; the type icon when it has none), or both side by side.
 */
function NodeGlyph({ node, entity }: { node: SceneNode; entity?: EntityData }) {
  const assets = useEditorSelector(selectSpriteAssets)
  const mode = useSceneTreeView().icon
  const key = entity ? (typeof entity.components.Sprite?.asset === 'string' ? entity.components.Sprite.asset : '') : node.type === 'picture' ? imagePickKey(node) : ''
  const asset = key && mode !== 'type' ? assets?.[key] : undefined
  const icon = <NodeTypeIcon type={node.type} kind={kindOf(node)} />
  if (!asset) return <span className="flex size-[var(--icon-size)] shrink-0 items-center justify-center">{icon}</span>
  const thumb = <SpriteThumb asset={asset} size={20} />
  if (mode === 'picture') return <span className="flex size-[var(--icon-size)] shrink-0 items-center justify-center" data-testid="row-picture">{thumb}</span>
  return (
    <span className="flex shrink-0 items-center gap-1" data-testid="row-picture">
      {icon}
      {thumb}
    </span>
  )
}

function EntityBadges({ entity }: { entity: EntityData }) {
  const s = summarizeEntity(entity)
  return (
    <>
      {s.hasEvent && (
        <Badge tone="event" title="Has an Event">
          <NamedIcon name="zap" />
        </Badge>
      )}
      {s.controller && s.controller !== 'none' && (
        <Badge tone="move" title={`Movement: ${s.controller}`}>
          <NamedIcon name="footprints" />
        </Badge>
      )}
      {s.solid === true && (
        <Badge tone="solid" title="Solid collider">
          solid
        </Badge>
      )}
      {s.solid === false && (
        <Badge tone="trigger" title="Trigger zone (not solid)">
          zone
        </Badge>
      )}
    </>
  )
}

// A node without a name (an entity's collision shape, say) shows its type's label.
const nameOfPicture = (n: SceneNode) => (n.type === 'picture' ? n.name || imagePickName(n) : n.name || nodeInfoOf(n).label)
const isCollisionItem = (t: SceneNodeType) => t === 'collisionTiles' || t === 'collisionShape'

/** Everything a row shows and reacts to: plain values, so a row only redraws when something about it changed. */

/** The z badge's tooltip: a z adds to the z of the Nodes above it, so it says where the node really draws. */
function zTitle(node: SceneNode, above: number): string {
  const own = (node as { z?: number }).z ?? 0
  const what = isBranch(node) ? 'its sprites and layers draw' : 'the layer draws'
  return above === 0 ? `z-index: higher draws on top in the game; ${what} at ${own}` : `z-index ${own} + ${above} from the Nodes above: ${what} at ${own + above} in the game`
}

function rowInfos(entries: readonly WalkEntry[], scene: SceneIndex): RowInfo[] {
  // The panel lists a container's children last first: the one listed last is the first child (index 0).
  const lastById = new Map<string, boolean>()
  for (const e of entries) lastById.set(e.node.id, e.index === 0)
  return entries.map(({ node, ancestors, depth, index }) => ({
    node,
    depth: depth + 1,
    last: index === 0,
    // Level 0 is the root's line: it runs on past this row when the map node this row sits in is not the last listed.
    through: ancestors.map((a) => !lastById.get(a.id)),
    hiddenAbove: ancestors.some((a) => a.visible === false),
    lockedAbove: ancestors.some((a) => a.locked === true),
    ySort: isBranch(node) && effectiveYSort(node, []) ? 'own' : (isBranch(node) || node.type === 'picture') && effectiveYSort(node, ancestors) ? 'inherited' : false,
    pictureGroup: isBranch(node) && node.pickAsOne === true,
    inArea: ancestors[ancestors.length - 1]?.type === 'area',
    zAbove: effectiveZ(undefined, ancestors) ?? 0,
    instance: scene.instances.get(node.id) ?? (node.type === 'instance' ? node : undefined),
    owned: scene.owners.has(node.id) && !scene.instances.has(node.id),
    problem: scene.problems.find((p) => p.nodeId === node.id)?.message,
  }))
}

// ── one row ────────────────────────────────────────────────────────────────────────────────────────

/** Row geometry: left padding, the indent per level and the width of the chevron slot (lines run down its centre). */
const PAD = 4
const INDENT = 16
const SLOT = 16
const lineX = (level: number) => PAD + level * INDENT + SLOT / 2
const LINE = 'hsl(var(--muted-foreground) / 0.5)'

/** Godot-style connector lines of a row at `depth`: the lines of the ancestors that run past it, then its own elbow. */
function Guides({ depth, through, last, hasChevron }: { depth: number; through: readonly boolean[]; last: boolean; hasChevron: boolean }) {
  if (depth === 0) return null
  const own = depth - 1
  const elbowEnd = PAD + depth * INDENT + (hasChevron ? 1 : SLOT - 2)
  return (
    <span aria-hidden className="pointer-events-none absolute inset-y-[-1px] left-0" data-testid="tree-guides">
      {through.map((on, level) => (on ? <span key={level} className="absolute inset-y-0 w-px" style={{ left: lineX(level), background: LINE }} /> : null))}
      <span className="absolute top-0 w-px" style={{ left: lineX(own), height: last ? '50%' : '100%', background: LINE }} />
      <span className="absolute top-1/2 h-px" style={{ left: lineX(own), width: elbowEnd - lineX(own), background: LINE }} />
    </span>
  )
}

/** The open / close chevron of a node with children; an empty slot (the elbow line runs through it) otherwise. */
function Chevron({ open, show, name, onToggle }: { open: boolean; show: boolean; name: string; onToggle: () => void }) {
  if (!show) return <span className="shrink-0" style={{ width: SLOT }} aria-hidden />
  return (
    <button
      type="button"
      className="inline-flex shrink-0 items-center justify-center rounded-sm text-muted-foreground hover:bg-muted hover:text-foreground [&>svg]:size-3.5"
      style={{ width: SLOT, height: SLOT }}
      aria-label={open ? `Close ${name}` : `Open ${name}`}
      aria-expanded={open}
      onClick={(e) => {
        e.stopPropagation()
        onToggle()
      }}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      {open ? <ChevronDown /> : <ChevronRight />}
    </button>
  )
}

interface RowProps {
  info: RowInfo
  selected: boolean
  multi: boolean
  editing: boolean
  dragging: boolean
  /** Where a dragged node would land on this row (a line above / below it, or highlighted for inside). */
  drop: DropWhere | null
  /** A collision item is the picked one of its layer. */
  picked: boolean
  /** The node's children are listed (the panel's view state, not map data). */
  open: boolean
  handlers: RowHandlers
}

interface RowHandlers {
  onClick: (e: React.MouseEvent, node: SceneNode) => void
  onChevron: (id: string) => void
  onRename: (id: string, name: string) => void
  onStartRename: (id: string) => void
  onStopRename: () => void
  onToggleVisible: (id: string) => void
  onToggleLock: (id: string) => void
  onDragStart: (e: React.DragEvent, id: string) => void
  onDragOver: (e: React.DragEvent, node: SceneNode) => void
  onDragEnd: () => void
  onDrop: (e: React.DragEvent, node: SceneNode) => void
  renderMenu: (id: string) => React.ReactNode
}

const rowStyle = (depth: number): React.CSSProperties => ({ paddingLeft: PAD + depth * INDENT })

/** Rows this deep stay at the top while what they hold is scrolled through (deeper ones would leave no room for the list). */
const STICKY_DEPTH = 5
/** Where the row of a depth stays: under the search field and the rows above it in the tree. */
const stickyTop = (depth: number) => `calc(var(--control-h) + 6px + ${depth} * var(--row-h))`
/** A row that is scrolled to ends up below the rows that stay above it (here the panel's padding, 8 px, counts; `top` starts inside it). */
const scrollMargin = (depth: number) => `calc(8px + ${stickyTop(Math.min(depth, STICKY_DEPTH + 1))})`

/**
 * A row that stays in view while its children are scrolled through, and leaves with the last of them: it is `sticky` inside a box
 * that holds just it and them.
 */
function StickyRow({ depth, children }: { depth: number; children: React.ReactNode }) {
  return (
    <div className="sticky bg-sidebar" style={{ top: stickyTop(depth), zIndex: 30 - depth }} data-sticky-row={depth}>
      {children}
    </div>
  )
}

/** The flat rows as boxes inside each other: a node with children is a box of its row and theirs. */
function nestRows(rows: readonly RowInfo[], draw: (info: RowInfo) => React.ReactNode): React.ReactNode[] {
  const out: React.ReactNode[] = []
  for (let i = 0; i < rows.length; ) {
    const info = rows[i]
    let end = i + 1
    while (end < rows.length && rows[end].depth > info.depth) end++
    // (also while it is closed, so opening it does not make its row anew)
    if (isContainer(info.node) && info.node.children.length > 0 && info.depth <= STICKY_DEPTH) {
      out.push(
        <div key={info.node.id}>
          <StickyRow depth={info.depth}>{draw(info)}</StickyRow>
          {nestRows(rows.slice(i + 1, end), draw)}
        </div>
      )
    } else {
      out.push(draw(info))
      for (let k = i + 1; k < end; k++) out.push(draw(rows[k]))
    }
    i = end
  }
  return out
}

const SceneRow = memo(function SceneRow({ info, selected, multi, editing, dragging, drop, picked, open: openProp, handlers }: RowProps) {
  const { node, depth, instance } = info
  const container = isContainer(node)
  const hasChildren = container && node.children.length > 0
  const open = hasChildren && openProp
  // A node picked anywhere (the map, a new node, undo) is scrolled to when its row mounts or becomes the picked one.
  const rowRef = React.useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (selected) rowRef.current?.scrollIntoView?.({ block: 'nearest' })
  }, [selected])
  const hidden = node.visible === false || info.hiddenAbove
  // Nodes an instance owns are the scene's (dimmed): editing one records an override on the instance.
  const owned = info.owned === true
  const locked = node.locked === true
  const kind = nodeInfoOf(node)
  const entity = node.type === 'entity' ? (entityView(node) as unknown as EntityData) : null
  const label = nameOfPicture(node)
  const readout = componentBadge(node)

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <div
          ref={rowRef}
          className="ed-row ed-row-fit group gap-1.5"
          style={{ ...rowStyle(depth), scrollMarginTop: scrollMargin(depth) }}
          data-testid={`scene-row-${node.id}`}
          data-node-type={node.type}
          data-selected={selected || picked ? 'true' : undefined}
          data-multi={multi ? 'true' : undefined}
          data-dim={hidden || dragging || owned ? 'true' : undefined}
          data-instance={instance ? 'true' : undefined}
          data-drop={drop === 'inside' ? 'true' : undefined}
          draggable={!editing && !info.lockedAbove}
          onClick={(e) => handlers.onClick(e, node)}
          onDoubleClick={() => handlers.onStartRename(node.id)}
          onDragStart={(e) => handlers.onDragStart(e, node.id)}
          onDragOver={(e) => handlers.onDragOver(e, node)}
          onDragEnd={handlers.onDragEnd}
          onDrop={(e) => handlers.onDrop(e, node)}
        >
          <Guides depth={depth} through={info.through} last={info.last} hasChevron={hasChildren} />
          {drop && drop !== 'inside' && (
            <div className={`pointer-events-none absolute right-0 z-30 h-[2px] rounded-full bg-primary ${drop === 'above' ? '-top-[2px]' : '-bottom-[2px]'}`} style={{ left: PAD + depth * INDENT }} data-testid="drop-line" />
          )}
          <Chevron open={open} show={hasChildren} name={node.name} onToggle={() => handlers.onChevron(node.id)} />
          {instance ? (
            <Package className="size-[var(--icon-size)] shrink-0" style={{ color: NODE_TYPES.instance.accent }} />
          ) : entity || node.type === 'picture' ? (
            <NodeGlyph node={node} entity={entity ?? undefined} />
          ) : node.type === 'collisionTiles' || node.type === 'collisionShape' ? (
            <CollisionItemIcon item={{ kind: node.type === 'collisionTiles' ? 'tiles' : 'shape', closed: node.type === 'collisionShape' ? node.closed : undefined }} className={info.inArea ? 'text-sky-300' : 'text-red-300'} />
          ) : (
            <NodeIcon node={node} />
          )}

          {editing ? (
            <RenameInput initial={label} label={`${kind.label} name`} onRename={(name) => handlers.onRename(node.id, name)} onClose={handlers.onStopRename} className="h-row-sm border-primary/60" />
          ) : (
            <span className={`ed-row-label${owned ? ' italic' : ''}`} title={label}>
              {label}
            </span>
          )}

          <div className="ed-row-actions" onDoubleClick={(e) => e.stopPropagation()}>
            {instance && (
              <span className="ed-badge" data-tone="count" title={`Instance of the scene "${instance.scene}"${instance.editable ? ' (children editable)' : ''}`} data-testid="instance-link">
                <Link2 />
              </span>
            )}
            {instance && Object.keys(instance.overrides ?? {}).length > 0 && (
              <span className="ed-badge" title="Properties changed from the scene (right-click: Revert All Overrides)">
                changed
              </span>
            )}
            {info.problem && (
              <span className="ed-badge" data-tone="danger" title={info.problem} data-testid="instance-problem">
                <TriangleAlert />
              </span>
            )}
            {info.ySort === 'inherited' && <YSortBadge inherited />}
            {info.pictureGroup && (
              <span className="ed-badge" title="A click on one of its sprites on the map picks all of them (select this row to pick single ones)" data-testid="pick-as-one">
                <GroupIcon />
              </span>
            )}
            {readout && (
              <span className="ed-badge" title={readout}>
                {readout}
              </span>
            )}
            {node.type === 'picture' && node.crop && (
              <span className="ed-badge" title={`Shows ${node.crop.w}×${node.crop.h} px of the picture, from ${node.crop.x}, ${node.crop.y}`}>
                crop
              </span>
            )}
            {entity && <EntityBadges entity={entity} />}
            {node.type === 'collision' && (
              <span className="ed-badge" data-tone="count" title="Collision tiles and shapes in it" data-testid="node-count">
                {collisionItemsOf(node).length}
              </span>
            )}
            {node.type === 'collisionTiles' && (
              <span className="ed-badge" data-tone="count" title="Painted tiles item">
                tiles
              </span>
            )}
            {node.type === 'collisionShape' && !node.box && (
              <span className="ed-badge" data-tone="count" title="Points">
                {node.points.length} pts
              </span>
            )}
            {node.type === 'tile' && <CellSizeBadge size={cellSizeOf(node)} />}
            {(isLayerNode(node) && node.type !== 'collision') || (isBranch(node) && node.z !== undefined) ? (
              <span className={`ed-badge${(node as { z?: number }).z ? '' : ' ed-narrow-hide'}`} data-tone="z" title={zTitle(node, info.zAbove ?? 0)} data-testid="layer-z">
                z {(node as { z?: number }).z ?? 0}
              </span>
            ) : null}
            {node.type === 'picture' && node.z !== undefined && node.z !== 0 && (
              <span className="ed-badge" data-tone="z" title="Draw order among the sprites next to it: higher draws on top">
                z {node.z}
              </span>
            )}
            {locked || info.lockedAbove ? (
              <IconButton
                title={locked ? 'Locked: click to unlock' : 'Locked by a group above'}
                aria-label={locked ? `Unlock ${label}` : `Locked by a group above`}
                onClick={(e) => {
                  e.stopPropagation()
                  if (locked) handlers.onToggleLock(node.id)
                }}
              >
                <Lock className="text-amber-400" />
              </IconButton>
            ) : (
              <IconButton
                title="Lock"
                aria-label={`Lock ${label}`}
                className="ed-narrow-hover opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                onClick={(e) => {
                  e.stopPropagation()
                  handlers.onToggleLock(node.id)
                }}
              >
                <Unlock />
              </IconButton>
            )}
            <IconButton
              title={node.visible === false ? 'Show' : 'Hide'}
              aria-label={node.visible === false ? `Show ${label}` : `Hide ${label}`}
              onClick={(e) => {
                e.stopPropagation()
                handlers.onToggleVisible(node.id)
              }}
            >
              {node.visible === false ? <EyeOff className="text-amber-400/90" /> : <Eye />}
            </IconButton>
          </div>
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent onCloseAutoFocus={(e) => e.preventDefault()}>{handlers.renderMenu(node.id)}</ContextMenuContent>
    </ContextMenu>
  )
})

// ── menus ──────────────────────────────────────────────────────────────────────────────────────────

const selectMenu = (c: EditorContextValue) => ({
  nodes: c.activeMap?.nodes,
  openKey: sceneOpenKey(c.activeMap),
  isScene: !!c.activeMap?.scene && !c.activeMap.scene.map,
  view: c.selectionView,
  selectNode: c.selectNode,
  createNode: c.createNode,
  deleteNodes: c.deleteNodes,
  copyNodes: c.copyNodes,
  pasteNodes: c.pasteNodes,
  duplicateNodes: c.duplicateNodes,
  groupNodes: c.groupNodes,
  ungroupNode: c.ungroupNode,
  placeMultiple: c.placeMultiple,
  startPlacement: c.startPlacement,
  editTree: c.editTree,
  addPlacedNode: c.addPlacedNode,
  setConfirmDialog: c.setConfirmDialog,
  tilesets: c.tilesets,
  saveTilesetTiles: c.saveTilesetTiles,
})

const NO_NODES: SceneNode[] = []

const CONTEXT_PARTS: PrefabMenuParts = { Item: ContextMenuItem, Sub: ContextMenuSub, SubTrigger: ContextMenuSubTrigger, SubContent: ContextMenuSubContent, Separator: ContextMenuSeparator }

const selectIsScene = (c: EditorContextValue) => !!c.activeMap?.scene && !c.activeMap.scene.map

const CATEGORY_LABELS: Record<NodeCategory, string> = { scene: 'Scene', drawing: 'Drawing', collision: 'Collision', entity: 'Entity', component: 'Components' }

/** Types kept for old maps only (the Terrain node: ground kinds are custom data of the tiles now), or made another way: never offered as such (an entity is a Node given a component). */
const NOT_OFFERED: readonly SceneNodeType[] = ['objects', 'entity', 'terrain']

/**
 * The node types that can go under `parentPath` (the map root when empty), grouped by category, each disabled when the
 * parent already has one of it (one Look, one sprite per Node, one terrain per map...). A pick
 * makes it; where a Node may go, the project's prefabs are offered next to it.
 */
/** What a ready-made sound node carries: its sound or zone, and the Area it works in. */
function soundNodeComponents({ type, props, area }: SoundNode): Record<string, PropBag> {
  const size = (area ?? 0) * 32
  return {
    [type]: createDefaultComponent(type, props) as unknown as PropBag,
    ...(area ? { Area: { ...createDefaultComponent('Area'), width: size, height: size } as unknown as PropBag } : {}),
  }
}

function AddNodeItems({ parentPath, nodes, onPick, onPrefab, onManage }: { parentPath: readonly SceneNode[]; nodes: readonly SceneNode[]; onPick: (type: SceneNodeType, options?: NewNodeOptions) => void; onPrefab: (prefab: NodePrefab) => void; onManage: () => void }) {
  const bindings = useBindings()
  const prefabs = useSceneLibrary().prefabs
  // The map layers of the plugins switched on (Encounters of Creatures...), offered in place of the generic plugin layer.
  const pluginProject = usePluginProject().project
  const pluginLayers = pluginLayerTypes(enabledManifests(pluginProject))
  // The node types of the plugins switched on , offered in place of the generic plugin node.
  const pluginNodes = pluginNodeTypes(enabledManifests(pluginProject))
  // A scene document has no map cells: the map-only nodes are not offered in it.
  const isScene = useEditorSelector(selectIsScene)
  const types = childTypesOf(parentPath).filter((t) => !NOT_OFFERED.includes(t) && !(isScene && isMapOnlyType(t)))
  const keyOf: Partial<Record<SceneNodeType, string>> = { tile: describeBindings('layer.new', bindings), group: describeBindings('layer.newFolder', bindings) }
  const categories = (Object.keys(CATEGORY_LABELS) as NodeCategory[]).filter((c) => types.some((t) => NODE_TYPES[t].category === c))
  return (
    <>
      {categories.map((category, i) => (
        <React.Fragment key={category}>
          {i > 0 && <ContextMenuSeparator />}
          {categories.length > 1 && <div className="px-2 pb-0.5 pt-1 text-[10px] uppercase tracking-wide text-muted-foreground">{CATEGORY_LABELS[category]}</div>}
          {types
            .filter((t) => NODE_TYPES[t].category === category)
            .flatMap((type) => {
              if (type === 'pluginLayer') {
                return pluginLayers.map((layer) => {
                  const free = canHold(parentPath, type, nodes, undefined, layer.kind)
                  return (
                    <ContextMenuItem key={layer.kind} disabled={!free} title={free ? `${layer.description} (${layer.plugin} plugin)${layer.help ? `. ${layer.help}` : ''}` : 'A map has one of these'} onClick={() => onPick(type, { kind: layer.kind })} data-testid={`add-node-${layer.kind}`}>
                      <NodeTypeIcon type={type} kind={layer.kind} />
                      {layer.label}
                    </ContextMenuItem>
                  )
                })
              }
              if (type === 'pluginNode') {
                return pluginNodes.map((def) => (
                  <ContextMenuItem key={def.kind} title={`${def.description} (${def.plugin} plugin)${def.help ? `. ${def.help}` : ''}`} onClick={() => onPick(type, { kind: def.kind })} data-testid={`add-node-${def.kind}`}>
                    <NodeTypeIcon type={type} kind={def.kind} />
                    {def.label}
                  </ContextMenuItem>
                ))
              }
              const info = NODE_TYPES[type]
              const free = canHold(parentPath, type, nodes)
              // A TileMap is made with the size of its cells; the shortcut makes a 32 px one.
              if (type === 'tile') {
                return (
                  <ContextMenuSub key={type}>
                    <ContextMenuSubTrigger disabled={!free} title={`${info.description}. ${info.help}`} data-testid="add-node-tile">
                      <NodeTypeIcon type={type} />
                      {info.label}
                    </ContextMenuSubTrigger>
                    <ContextMenuSubContent>
                      {CELL_SIZES.map((size, i) => (
                        <ContextMenuItem key={size} title={CELL_SIZE_TITLES[size]} onClick={() => onPick(type, { cellSize: size })} data-testid={`add-node-tile-${size}`}>
                          {cellSizeLabel(size)} cells
                          {i === 0 && keyOf.tile && <ContextMenuShortcut>{keyOf.tile}</ContextMenuShortcut>}
                        </ContextMenuItem>
                      ))}
                    </ContextMenuSubContent>
                  </ContextMenuSub>
                )
              }
              return (
                <ContextMenuItem key={type} disabled={!free} title={free ? `${info.description}. ${info.help}` : 'It already has one of these'} onClick={() => onPick(type)} data-testid={`add-node-${type}`}>
                  <NodeTypeIcon type={type} />
                  {info.label}
                  {keyOf[type] && <ContextMenuShortcut>{keyOf[type]}</ContextMenuShortcut>}
                </ContextMenuItem>
              )
            })}
          {category === 'scene' && types.includes('group') && (
            <ContextMenuSub>
              <ContextMenuSubTrigger data-testid="add-light">
                <Lightbulb className="text-amber-400" />
                Light
              </ContextMenuSubTrigger>
              <ContextMenuSubContent>
                {LIGHT_NODES.map(({ id, label, icon, help, props }) => (
                  <ContextMenuItem key={id} title={help} onClick={() => onPick('group', { label, components: { Light: createDefaultComponent('Light', props) as unknown as PropBag } })} data-testid={`add-light-${id}`}>
                    <NamedIcon name={icon} className="text-muted-foreground" />
                    {label}
                  </ContextMenuItem>
                ))}
              </ContextMenuSubContent>
            </ContextMenuSub>
          )}
          {category === 'scene' &&
            types.includes('group') &&
            TRAVERSAL_NODES.map(({ id, component, label, icon, help }) => (
              <ContextMenuItem key={id} title={help} onClick={() => onPick('group', { label, components: { [component]: createDefaultComponent(component) as unknown as PropBag } })} data-testid={`add-${id}`}>
                <NamedIcon name={icon} className={component === 'Bridge' ? 'text-sky-400' : 'text-violet-400'} />
                {label}
              </ContextMenuItem>
            ))}
          {category === 'scene' && types.includes('group') && (
            <ContextMenuSub>
              <ContextMenuSubTrigger data-testid="add-sound">
                <Volume2 className="text-pink-400" />
                Sound
              </ContextMenuSubTrigger>
              <ContextMenuSubContent>
                {SOUND_NODES.map((made) => (
                  <ContextMenuItem key={made.id} title={made.help} onClick={() => onPick('group', { label: made.label, components: soundNodeComponents(made) })} data-testid={`add-sound-${made.id}`}>
                    <NamedIcon name={made.icon} className="text-muted-foreground" />
                    {made.label}
                  </ContextMenuItem>
                ))}
              </ContextMenuSubContent>
            </ContextMenuSub>
          )}
          {category === 'scene' && types.includes('group') && (
            <ContextMenuSub>
              <ContextMenuSubTrigger data-testid="add-prefab">
                <Sparkles className="text-amber-400" />
                Instance Scene
              </ContextMenuSubTrigger>
              <ContextMenuSubContent className="w-60">
                <PrefabMenuItems
                  prefabs={prefabs}
                  parts={CONTEXT_PARTS}
                  onPick={onPrefab}
                  footer={
                    <ContextMenuItem onClick={onManage} data-testid="manage-prefabs">
                      <Pencil />
                      Scenes…
                    </ContextMenuItem>
                  }
                />
              </ContextMenuSubContent>
            </ContextMenuSub>
          )}
        </React.Fragment>
      ))}
      {isScene && (
        <div className="flex items-center gap-1 px-2 pb-1 pt-1.5 text-[10px] text-muted-foreground" data-testid="map-only-note">
          Map-only nodes are not offered
          <InfoTip>{MAP_ONLY_REASON}</InfoTip>
        </div>
      )}
    </>
  )
}

/** Makes a node of `type` inside the node `parentId` (null = the map root): sprites are picked from the library first, prefabs placed on the map. */
function useAddNode() {
  const ctx = useEditorSelector(selectMenu)
  const add = (type: SceneNodeType, parentId: string | null, options?: NewNodeOptions) => {
    if (type === 'picture') {
      // The picture picker places the sprite into the selected Node.
      if (parentId) ctx.selectNode(parentId)
      openPicturePicker()
      return
    }
    ctx.createNode(type as NewNodeType, parentId, options)
  }
  const prefab = (p: NodePrefab, parentId: string | null) => ctx.startPlacement({ name: p.name, prefab: p, parentId })
  const manage = (parentId: string | null) => setTimeout(() => openPrefabDialog({ mode: 'manage', parentId }), 0)
  return { add, prefab, manage }
}

/** The right-click menu of one row, built when it opens. */
function RowMenu({ id, onRename }: { id: string; onRename: (id: string) => void }) {
  const ctx = useEditorSelector(selectMenu)
  const bindings = useBindings()
  const addNode = useAddNode()
  const canPaste = useEditorClipboard((s) => s.content?.kind === 'nodes')
  const prefabs = useSceneLibrary().prefabs
  const nodes = ctx.nodes ?? NO_NODES
  const index = sceneIndex(nodes)
  const entry = index.byId.get(id)
  if (!entry) return null
  const { node, ancestors } = entry
  const linked = linkedPrefab(prefabs, node)
  const keys = {
    copy: describeBindings('edit.copy', bindings),
    paste: describeBindings('edit.paste', bindings),
    duplicate: describeBindings('edit.duplicate', bindings),
    place: describeBindings('image.placeMultiple', bindings),
    ungroup: describeBindings('image.ungroup', bindings),
  }
  // The row is part of the selection: the command acts on all of it, otherwise on this row alone.
  const targets = ctx.view.ids.includes(id) ? ctx.view.ids : [id]
  const tops = topLevelIds(nodes, targets)
  const lockedHere = node.locked === true
  const item = isCollisionItem(node.type)
  const component = NODE_TYPES[node.type].category === 'component'
  const path = [...ancestors, node]
  const canHaveChildren = childTypesOf(path).some((t) => !NOT_OFFERED.includes(t))
  const host = [...ancestors].reverse().find(isBranch)
  const entity = node.type === 'entity' ? (entityView(node) as unknown as EntityData) : null
  const eventOwner = entity?.components.Event ? node : null
  const groupable = !component && !item && node.type !== 'look'

  const confirmDelete = () => {
    const ids = tops.length > 0 ? tops : [id]
    const withIn = countWithin(nodes, ids)
    const only = ids.length === 1 ? node : null
    if (ids.every((n) => ['picture', 'collisionTiles', 'collisionShape', 'look'].includes(index.byId.get(n)?.node.type ?? '') || NODE_TYPES[index.byId.get(n)?.node.type ?? 'group'].category === 'component')) {
      ctx.deleteNodes(ids)
      return
    }
    const what = only ? NODE_TYPES[only.type].label : ''
    const description = only
      ? `Are you sure you want to delete the ${what} "${only.name}"${withIn > 1 ? ` and the ${withIn - 1} node${withIn === 2 ? '' : 's'} inside it` : ''}?`
      : `Are you sure you want to delete these ${ids.length} nodes${withIn > ids.length ? ` and what is inside them (${withIn} in all)` : ''}?`
    setTimeout(() => {
      ctx.setConfirmDialog({ open: true, title: only ? `Delete ${what}` : 'Delete Nodes', description, action: () => ctx.deleteNodes(ids) })
    }, 0)
  }

  const instance = index.instances.get(id) ?? (node.type === 'instance' ? node : undefined)
  const owned = index.owners.has(id) && !instance
  const newId = () => crypto.randomUUID()

  return (
    <>
      {instance && (
        <>
          <ContextMenuItem onClick={() => openScene(instance.scene)} title={`Open the scene "${instance.scene}" in its own tab`} data-testid="open-scene">
            <ExternalLink />
            Open Scene
          </ContextMenuItem>
          <ContextMenuCheckboxItem checked={instance.editable === true} onCheckedChange={(on) => ctx.editTree((n) => setEditable(n, id, on === true))} data-testid="editable-children">
            Editable Children
          </ContextMenuCheckboxItem>
          <ContextMenuItem onClick={() => ctx.editTree((n) => makeInstanceLocal(n, id, newId))} title="Turn it into plain nodes, with the changes baked in; the scene no longer updates it" data-testid="make-local">
            <Unlink />
            Make Local
          </ContextMenuItem>
          <ContextMenuItem
            disabled={Object.keys(instance.overrides ?? {}).length === 0 && Object.keys(instance.added ?? {}).length === 0}
            onClick={() => ctx.editTree((n) => revertAllOverrides(n, id))}
            title="Forget every change made to this instance: it looks like the scene again"
            data-testid="revert-overrides"
          >
            <Undo2 />
            Revert All Overrides
          </ContextMenuItem>
          <ContextMenuSeparator />
        </>
      )}
      {eventOwner && (
        <ContextMenuItem
          onClick={() => {
            ctx.selectNode(eventOwner.id)
            // let the inspector render the selected entity's Event card first
            openEventEditor(eventOwner.id, 60)
          }}
        >
          <Zap className="ed-icon text-blue-400" />
          Edit event…
        </ContextMenuItem>
      )}
      {canHaveChildren && (
        <ContextMenuSub>
          <ContextMenuSubTrigger data-testid="add-child-node" disabled={lockedHere}>
            <Plus />
            Add Child Node
          </ContextMenuSubTrigger>
          <ContextMenuSubContent>
            <AddNodeItems parentPath={path} nodes={nodes} onPick={(type, options) => addNode.add(type, id, options)} onPrefab={(p) => addNode.prefab(p, id)} onManage={() => addNode.manage(id)} />
          </ContextMenuSubContent>
        </ContextMenuSub>
      )}
      {node.type === 'terrain' && (
        <ContextMenuItem
          onClick={() => {
            const plan = planKindsToTiles(node, ctx.tilesets)
            const notes = [
              plan.conflicts.length ? `${plan.conflicts.length} tile${plan.conflicts.length === 1 ? '' : 's'} already have another ground and keep it.` : '',
              plan.missing.length ? `${plan.missing.length} kind${plan.missing.length === 1 ? ' is' : 's are'} of a tileset the project no longer has.` : '',
            ].filter(Boolean).join(' ')
            setTimeout(() => {
              ctx.setConfirmDialog({
                open: true,
                title: 'Move kinds to the tiles',
                confirmLabel: 'Move kinds',
                description: `${plan.moved} tile${plan.moved === 1 ? '' : 's'} of ${plan.tilesets.length} tileset${plan.tilesets.length === 1 ? '' : 's'} get their kind as their ground (custom data), on every map that paints them, and "${node.name}" becomes an ordinary TileMapLayer. ${notes}`.trim(),
                action: async () => {
                  for (const { tileset, tiles } of plan.tilesets) if (!(await ctx.saveTilesetTiles(tileset, tiles))) return
                  ctx.editTree((list) => updateNode(list, id, (n) => (n.type === 'terrain' ? terrainAsTileLayer(n) : n)))
                },
              })
            }, 0)
          }}
          title="Godot keeps the kind of ground on the tiles: write each kind into its tile's ground data (Database › Tilesets) and make this an ordinary TileMapLayer"
          data-testid="move-kinds"
        >
          <Layers />
          Move kinds to the tiles
        </ContextMenuItem>
      )}
      {node.type === 'picture' && (
        <ContextMenuItem disabled={lockedHere} onClick={() => ctx.placeMultiple(host?.id ?? '', id)} title="Click the map to add more copies: same picture, crop, scale and flips">
          <Stamp />
          Place more copies
          {keys.place && <ContextMenuShortcut>{keys.place}</ContextMenuShortcut>}
        </ContextMenuItem>
      )}
      {(eventOwner || canHaveChildren || node.type === 'picture') && <ContextMenuSeparator />}
      <ContextMenuItem onClick={() => onRename(id)}>
        <Edit2 />
        Rename
      </ContextMenuItem>
      {!item && !owned && (
        <>
          <ContextMenuItem onClick={() => ctx.copyNodes(tops)}>
            <Copy />
            Copy
            {keys.copy && <ContextMenuShortcut>{keys.copy}</ContextMenuShortcut>}
          </ContextMenuItem>
          <ContextMenuItem
            disabled={!canPaste}
            onClick={() => ctx.pasteNodes(id)}
            title={isContainer(node) ? 'Pastes into this one (what cannot go inside goes below it)' : 'Pastes next to this one'}
          >
            <ClipboardPaste />
            {isContainer(node) ? 'Paste inside' : 'Paste'}
            {keys.paste && <ContextMenuShortcut>{keys.paste}</ContextMenuShortcut>}
          </ContextMenuItem>
          {!component && (
            <ContextMenuItem onClick={() => ctx.duplicateNodes(tops)}>
              <CopyPlus />
              Duplicate
              {keys.duplicate && <ContextMenuShortcut>{keys.duplicate}</ContextMenuShortcut>}
            </ContextMenuItem>
          )}
        </>
      )}
      {isBranch(node) && !instance && (
        <>
          <ContextMenuSeparator />
          <ContextMenuItem onClick={() => setTimeout(() => openPrefabDialog({ mode: 'save', nodeId: id }), 0)} title="Save this node and everything inside it as a scene file to place again as instances" data-testid="save-prefab">
            <Sparkles className="text-amber-400" />
            Save Branch as Scene…
          </ContextMenuItem>
          {linked && (
            <ContextMenuItem onClick={() => setTimeout(() => openPrefabDialog({ mode: 'update', nodeId: id }), 0)} title={`Replace the scene "${linked.name}" with this node`} data-testid="update-prefab">
              <RefreshCw className="text-amber-400" />
              Update Scene &quot;{linked.name}&quot;…
            </ContextMenuItem>
          )}
        </>
      )}
      {(groupable || isBranch(node)) && <ContextMenuSeparator />}
      {groupable && (
        <ContextMenuItem disabled={tops.length === 0 || tops.some((t) => !index.byId.get(t) || ['collisionTiles', 'collisionShape', 'look'].includes(index.byId.get(t)!.node.type))} onClick={() => ctx.groupNodes(tops)} title="Put the selected nodes in one new Node">
          <GroupIcon />
          {tops.length > 1 ? `Group ${tops.length} nodes` : 'Group in a Node'}
        </ContextMenuItem>
      )}
      {isBranch(node) && (
        <ContextMenuItem onClick={() => ctx.ungroupNode(id)} title="What is inside stays where it is, in this node's place">
          <Ungroup />
          Ungroup
          {keys.ungroup && <ContextMenuShortcut>{keys.ungroup}</ContextMenuShortcut>}
        </ContextMenuItem>
      )}
      <ContextMenuSeparator />
      <ContextMenuItem onClick={confirmDelete} destructive disabled={owned} title={owned ? 'Part of the scene: change the scene itself (Open Scene)' : undefined}>
        <Trash2 />
        {tops.length > 1 ? `Delete ${tops.length} nodes` : `Delete ${NODE_TYPES[node.type].label}`}
      </ContextMenuItem>
    </>
  )
}

/** The menu of the root row (the map) and of the panel's empty space: new nodes at the top of the map. */
function RootMenu() {
  const ctx = useEditorSelector(selectMenu)
  const addNode = useAddNode()
  const canPaste = useEditorClipboard((s) => s.content?.kind === 'nodes')
  const nodes = ctx.nodes ?? NO_NODES
  const hasLook = !!mapLookNode(nodes)
  return (
    <>
      <ContextMenuSub>
        <ContextMenuSubTrigger data-testid="add-node">
          <Plus />
          Add Child Node
        </ContextMenuSubTrigger>
        <ContextMenuSubContent>
          <AddNodeItems parentPath={[]} nodes={nodes} onPick={(type, options) => addNode.add(type, null, options)} onPrefab={(p) => addNode.prefab(p, null)} onManage={() => addNode.manage(null)} />
        </ContextMenuSubContent>
      </ContextMenuSub>
      <ContextMenuSeparator />
      <ContextMenuItem onClick={() => expandAll(ctx.openKey, nodes)} data-testid="expand-all">
        <ChevronsUpDown />
        Expand all
      </ContextMenuItem>
      <ContextMenuItem onClick={() => collapseAll(ctx.openKey)} data-testid="collapse-all">
        <ChevronsDownUp />
        Collapse all
      </ContextMenuItem>
      <ContextMenuSeparator />
      <ContextMenuItem
        disabled={hasLook || ctx.isScene}
        title={ctx.isScene ? 'A scene has no look of its own: add a Look to a node of it' : hasLook ? 'The map has a look: select its Look row' : 'Colour grading of the whole map. Its row goes to the bottom of the list: a Look reaches the rows above it'}
        onClick={() => addNode.add('look', null)}
        data-testid="add-map-look"
      >
        <Palette style={{ color: NODE_TYPES.look.accent }} />
        Add Look
      </ContextMenuItem>
      <ContextMenuSeparator />
      <ContextMenuItem disabled={!canPaste} onClick={() => ctx.pasteNodes(null)}>
        <ClipboardPaste />
        Paste
      </ContextMenuItem>
    </>
  )
}

// ── the panel ──────────────────────────────────────────────────────────────────────────────────────

const selectPanel = (c: EditorContextValue) => ({
  setFocusedDomain: c.setFocusedDomain,
  nodes: c.activeMap?.nodes,
  hasActiveMap: !!c.activeMap,
  mapName: c.activeMap ? c.activeMap.name || c.activeMap.fileName || 'Scene' : '',
  isScene: !!c.activeMap?.scene && !c.activeMap.scene.map,
  view: c.selectionView,
  selectNode: c.selectNode,
  clearSelection: c.clearSelection,
  justCreatedLayer: c.justCreatedLayer,
  renameNode: c.renameNode,
  toggleNodeVisibility: c.toggleNodeVisibility,
  toggleNodeLock: c.toggleNodeLock,
  openKey: sceneOpenKey(c.activeMap),
  moveNodes: c.moveNodes,
})

/** What a drag over a row means: the top half drops above it, the bottom half below it, and the lower half of a container inside it. */
export function dropWhere(node: SceneNode, fraction: number): DropWhere {
  // A TileMap or a Sprite only takes a Look: its lower half still means "below", so layers and sprites reorder.
  if (isContainer(node) && childTypesOf([node]).some((t) => t !== 'look')) return fraction < 0.5 ? 'above' : 'inside'
  return fraction < 0.5 ? 'above' : 'below'
}

/** The root row: the map itself. Selected while nothing else is (the Look panel then edits the map's look). */
/** The panel's view options (not undo steps, kept in this browser): node types to hide, what Node rows show as icon. */
function SceneViewMenu({ nodes }: { nodes: readonly SceneNode[] }) {
  const view = useSceneTreeView()
  // Types that share a label (a Node and an entity Node, the map's and an entity's StaticBody) are one choice.
  const choices = [...Map.groupBy(typesInTree(walk(nodes)), (t) => NODE_TYPES[t].label).values()]
  const filtered = view.hidden.length > 0
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <IconButton
          active={filtered}
          aria-label="Scene view options"
          title={filtered ? `Hiding ${view.hidden.map((t) => NODE_TYPES[t].label).join(', ')}` : 'Filter node types, row icons'}
          onClick={(e) => e.stopPropagation()}
        >
          <ListFilter />
        </IconButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60" onClick={(e) => e.stopPropagation()}>
        <DropdownMenuLabel className="flex items-center justify-between">
          Show node types
          {filtered && (
            <button type="button" className="text-[10px] font-normal text-primary hover:underline" onClick={() => setSceneTreeView({ hidden: [] })}>
              Show all
            </button>
          )}
        </DropdownMenuLabel>
        {choices.map((types) => (
          <DropdownMenuCheckboxItem key={types[0]} checked={!types.every((t) => view.hidden.includes(t))} onSelect={(e) => e.preventDefault()} onCheckedChange={() => toggleSceneTypes(types)}>
            <NodeTypeIcon type={types[0]} className="mr-1.5 size-3.5" />
            {NODE_TYPES[types[0]].label}
          </DropdownMenuCheckboxItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuLabel>Node row icons</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={view.icon} onValueChange={(v) => setSceneTreeView({ icon: v as SceneRowIcon })}>
          {SCENE_ROW_ICONS.map((o) => (
            <DropdownMenuRadioItem key={o.value} value={o.value} onSelect={(e) => e.preventDefault()}>
              {o.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function RootRow({ nodes, name, scene, hasLook, open, selected, hasChildren, drop, onClick, onToggle, onDragOver, onDrop }: {
  nodes: readonly SceneNode[]
  name: string
  /** The document is a scene, not a map. */
  scene: boolean
  hasLook: boolean
  open: boolean
  selected: boolean
  hasChildren: boolean
  drop: boolean
  onClick: () => void
  onToggle: () => void
  onDragOver: (e: React.DragEvent) => void
  onDrop: (e: React.DragEvent) => void
}) {
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <div
          className="ed-row gap-1.5"
          style={rowStyle(0)}
          data-testid="scene-root"
          data-selected={selected ? 'true' : undefined}
          data-drop={drop ? 'true' : undefined}
          onClick={(e) => {
            e.stopPropagation()
            onClick()
          }}
          onDragOver={onDragOver}
          onDrop={onDrop}
          title={scene ? 'The scene being edited: its root is below this row' : 'The map: everything in it is below this node'}
        >
          {open && hasChildren && <span aria-hidden className="pointer-events-none absolute bottom-[-1px] top-1/2 w-px" style={{ left: lineX(0), background: LINE }} />}
          <Chevron open={open} show={hasChildren} name={name} onToggle={onToggle} />
          {scene ? <Package className="ed-icon" style={{ color: '#fcd34d' }} /> : <MapIcon className="ed-icon" style={{ color: '#93c5fd' }} />}
          <span className="ed-row-label font-medium" title={name}>
            {name}
          </span>
          <div className="ed-row-actions">
            {hasLook && (
              <span className="ed-badge" title="The map has a look">
                <Palette />
              </span>
            )}
            <SceneViewMenu nodes={nodes} />
          </div>
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent onCloseAutoFocus={(e) => e.preventDefault()}>
        <RootMenu />
      </ContextMenuContent>
    </ContextMenu>
  )
}

export function SceneTree() {
  const ctx = useEditorSelector(selectPanel)
  const { view } = ctx
  const nodes = ctx.nodes ?? NO_NODES
  const [editingId, setEditingId] = useState<string | null>(null)
  const [rootOpen, setRootOpen] = useState(true)
  // What is being dragged and where it would land: refs for the handlers (so the rows' handlers stay the same objects while a
  // drag moves over them) and state for what the rows show.
  const draggedRef = React.useRef<string[] | null>(null)
  const dropRef = React.useRef<{ id: string; where: DropWhere } | null>(null)
  const [dragged, setDragged] = useState<string[] | null>(null)
  const [dropAt, setDropAtState] = useState<{ id: string; where: DropWhere } | null>(null)
  const setDrop = (next: { id: string; where: DropWhere } | null) => {
    dropRef.current = next
    setDropAtState((cur) => (cur?.id === next?.id && cur?.where === next?.where ? cur : next))
  }
  const pickedItem = usePolygonEdit().selectedShapeId

  // A layer or group that was just created opens its name for typing, so Ctrl+N then a name is all it takes.
  useEffect(() => {
    // After a beat: a right-click menu that made the node is still closing and would take the focus from the field.
    if (!ctx.justCreatedLayer) return
    const id = ctx.justCreatedLayer.id
    const timer = setTimeout(() => setEditingId(id), 60)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctx.justCreatedLayer?.n])

  const prevRows = React.useRef<RowInfo[]>([])
  const treeView = useSceneTreeView()
  // An instance with Editable Children shows its scene's nodes under it (they are the expanded tree's, ids `<instance>/<scene node>`).
  const index = sceneIndex(nodes)
  const panelNodes = useMemo(() => (index.instances.size === 0 ? nodes : mapTree(nodes, (n) => (n.type === 'instance' && n.editable ? index.expansions.get(n.id) ?? n : n))), [nodes, index])
  const openIds = useSceneOpen(ctx.openKey)
  // A search looks everywhere, also in closed nodes, and shows what it finds with everything above it.
  const [query, setQuery] = useState('')
  const search = useDeferredValue(query.trim())
  useEffect(() => setQuery(''), [ctx.openKey])
  const rows = useMemo(() => {
    const listed = visibleEntries(walkPanel(panelNodes, search ? {} : { open: openIds }), treeView.hidden)
    return (prevRows.current = reuseRowInfos(prevRows.current, rowInfos(search ? searchedEntries(listed, search) : listed, index)))
  }, [panelNodes, index, treeView.hidden, openIds, search])
  const { shown: shownView, pick } = usePick(view)
  const { selectNode, clearSelection, openKey, toggleNodeLock, toggleNodeVisibility, renameNode, moveNodes } = ctx
  const viewRef = React.useRef(view)
  viewRef.current = view
  const nodesRef = React.useRef(nodes)
  nodesRef.current = nodes
  const openRef = React.useRef(openIds)
  openRef.current = openIds

  const endDrag = () => {
    draggedRef.current = null
    setDragged(null)
    setDrop(null)
  }

  const handlers = useMemo<RowHandlers>(
    () => ({
      onClick: (e, node) => {
        e.stopPropagation()
        if (node.type === 'collisionTiles' || node.type === 'collisionShape') {
          // A collision item picks its StaticBody (or an entity's Area or StaticBody) and becomes the item the Collision panel paints into / edits.
          const owner = sceneIndex(nodesRef.current).byId.get(node.id)?.ancestors.findLast((a) => a.type === 'collision' || a.type === 'scatter' || a.type === 'area' || a.type === 'body')
          if (owner) selectNode(owner.id)
          pickCollisionItem(
            node.type === 'collisionTiles'
              ? { kind: 'tiles', id: node.id, name: node.name, count: 0 }
              : { kind: 'shape', id: node.id, name: node.name, closed: node.closed, count: node.points.length }
          )
          return
        }
        const mode = e.shiftKey ? 'range' : e.metaKey || e.ctrlKey ? 'toggle' : 'replace'
        const v = viewRef.current
        // Clicking the only selected layer again deselects it (the root is selected then).
        if (mode === 'replace' && v.primaryId === node.id && v.ids.length === 1 && (isLayerNode(node) || isBranch(node))) clearSelection()
        else if (mode === 'replace') pick({ ...v, primaryId: node.id, ids: [node.id] }, () => selectNode(node.id))
        else selectNode(node.id, mode)
      },
      onChevron: (id) => toggleNodeOpen(openKey, id),
      onRename: renameNode,
      onStartRename: (id) => setEditingId(id),
      onStopRename: () => setEditingId(null),
      onToggleVisible: toggleNodeVisibility,
      onToggleLock: toggleNodeLock,
      onDragStart: (e, id) => {
        e.stopPropagation()
        const v = viewRef.current
        const ids = v.ids.includes(id) ? v.ids : [id]
        draggedRef.current = ids
        setDragged(ids)
        e.dataTransfer.effectAllowed = 'move'
        e.dataTransfer.setData('text/plain', id)
      },
      onDragOver: (e, node) => {
        const ids = draggedRef.current
        if (!ids) return
        const rect = e.currentTarget.getBoundingClientRect()
        const fraction = (e.clientY - rect.top) / rect.height
        const looks = ids.every((d) => sceneIndex(nodesRef.current).byId.get(d)?.node.type === 'look')
        const where = looks ? lookDropWhere(nodesRef.current, ids, node.id, fraction, openRef.current.has(node.id) && childrenOf(node).length > 0) : dropWhere(node, fraction)
        if (!canDrop(nodesRef.current, ids, node.id, where)) {
          setDrop(null)
          return
        }
        e.preventDefault()
        e.stopPropagation()
        e.dataTransfer.dropEffect = 'move'
        setDrop({ id: node.id, where })
      },
      onDragEnd: endDrag,
      onDrop: (e, node) => {
        e.preventDefault()
        e.stopPropagation()
        const ids = draggedRef.current
        const drop = dropRef.current
        if (ids && drop?.id === node.id) moveNodes(ids, node.id, drop.where)
        endDrag()
      },
      renderMenu: (id) => <RowMenu id={id} onRename={(rid) => void setTimeout(() => setEditingId(rid), 60)} />,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [selectNode, clearSelection, openKey, renameNode, toggleNodeVisibility, toggleNodeLock, moveNodes, pick]
  )

  if (!ctx.hasActiveMap) return <div className="ed-empty">Select a map to view its scene</div>

  const draggedSet = new Set(dragged ?? [])
  return (
    <ContextMenu>
      <ContextMenuTrigger className="block min-h-full h-full w-full">
        <div className="flex min-h-full w-full flex-col" data-testid="scene-tree" onClick={() => ctx.setFocusedDomain('layers')}>
          <div className="sticky -top-2 z-40 -mx-2 -mt-2 bg-sidebar px-2 pb-1.5 pt-2" onClick={(e) => e.stopPropagation()}>
            <SearchField
              placeholder="Search nodes…"
              value={query}
              onChange={setQuery}
              onEnter={() => {
                const first = search ? rows.find((r) => matchesSearch(r.node, search)) : undefined
                if (first) selectNode(first.node.id)
              }}
            />
          </div>
          <StickyRow depth={0}>
          <RootRow
            nodes={nodes}
            name={ctx.mapName}
            scene={ctx.isScene}
            hasLook={!!mapLookNode(nodes)}
            open={rootOpen}
            selected={shownView.ids.length === 0}
            hasChildren={rows.length > 0}
            drop={dropAt?.id === SCENE_ROOT_ID}
            onClick={() => {
              ctx.setFocusedDomain('layers')
              clearSelection()
            }}
            onToggle={() => setRootOpen((o) => !o)}
            onDragOver={(e) => {
              const ids = draggedRef.current
              if (!ids || !canDrop(nodesRef.current, ids, SCENE_ROOT_ID, 'inside')) return setDrop(null)
              e.preventDefault()
              e.dataTransfer.dropEffect = 'move'
              setDrop({ id: SCENE_ROOT_ID, where: 'inside' })
            }}
            onDrop={(e) => {
              e.preventDefault()
              const ids = draggedRef.current
              if (ids && dropRef.current?.id === SCENE_ROOT_ID) moveNodes(ids, SCENE_ROOT_ID, 'inside')
              endDrag()
            }}
          />
          </StickyRow>
          {rootOpen &&
            nestRows(rows, (info) => (
              <SceneRow
                key={info.node.id}
                info={info}
                selected={shownView.primaryId === info.node.id}
                multi={shownView.primaryId !== info.node.id && shownView.ids.includes(info.node.id)}
                editing={editingId === info.node.id}
                dragging={draggedSet.has(info.node.id)}
                drop={dropAt?.id === info.node.id ? dropAt.where : null}
                picked={pickedItem === info.node.id && isCollisionItem(info.node.type)}
                open={search !== '' || openIds.has(info.node.id)}
                handlers={handlers}
              />
            ))}
          {rows.length === 0 && <div className="ed-empty">{search ? `Nothing called "${search}".` : ctx.isScene ? 'Nothing in this scene yet.' : 'Nothing in this map yet: right-click the map to add a node.'}</div>}
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent>
        <RootMenu />
      </ContextMenuContent>
    </ContextMenu>
  )
}
