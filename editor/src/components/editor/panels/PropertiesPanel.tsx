// The Properties panel (dock panel `inspector`, the top of the right sidebar): everything about the selected node. One
// layout for every node, like Godot's inspector: the node (name, type, visible, locked), its tag, its transform (anchor,
// rotation, origin), how it draws (z, opacity), then what only some nodes have (components, y-sort and the signals it
// sends). A Node gets its Movement, Sight, Event... here (it becomes an entity) instead of as child nodes. A Look node
// shows the look editor instead; the map's look while its Look row in the Scene panel is open.

import React from 'react'
import { Link2, Link2Off, Lock, LockOpen, Plus, RotateCcw, Trash2 } from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { EntityData, ComponentType, type PropBag } from '@/types/editor'
import { NODE_TYPES, childrenOf, effectiveZ, isBranch, isLayerNode, nodeAnchor, walk, type SceneNode, type WalkEntry } from '../../../../../shared/sceneTree'
import { nodeInfoOf, type NodeProp } from '../../../../../shared/nodeTypes'
import { isPluginComponent, pluginComponentType, pluginComponentTypes, pluginOfComponent, type PluginComponentInfo } from '../../../../../shared/plugins/components'
import { pluginNodeType, pluginNodeValues, pluginOfNodeKind } from '../../../../../shared/plugins/pluginNodes'
import type { PluginNodeNode } from '../../../../../shared/sceneTree'
import { entityOf, sceneIndex } from '@/lib/sceneIndex'
import { COMPONENT_REGISTRY } from '@/lib/componentRegistry'
import { COMPONENT_TYPES } from '../../../../../shared/engine/components'
import { entityIconName, summarizeEntity } from '@/lib/entityVisuals'
import { groupsInTree } from '@/lib/sceneOps'
import { groundKinds } from '@/lib/groundKinds'
import type { PluginComponentKind } from '@/hooks/editor/useEntityManager'
import { overriddenPathsOf, revertAllOverrides, revertNodeOverrides, setEditable } from '@/lib/instanceEdits'
import { joinSummary, overriddenSummary, propOverrides, type PropOverrides } from '@/lib/nodeOverrides'
import { enabledManifests, usePluginProject } from '@/plugins/pluginProject'
import { GroupsField } from '../ui/GroupsField'
import type { LookSubjectRef } from '@/lib/look/lookView'
import { ComponentCard } from './entity/ComponentCard'
import { NodePropsFields, storedValue } from './NodePropsCard'
import { SignalsCard } from './entity/SignalsCard'
import { VariablesCard } from './entity/VariablesCard'
import { TerrainKindsCard } from './TerrainKindsCard'
import { TileMapCard } from './TileMapCard'
import { ScatterCard } from './ScatterCard'
import { importFilesInto } from '../database/importFlow'
import { pastedFolder } from '@/lib/pictureTree'
import { LevelCard } from './LevelCard'
import { storedCellSize } from '../../../../../shared/cellKeys'
import { MAP_CELL_ANCHOR } from '../../../../../shared/sceneCells'
import { isRootedSceneDoc, SCENE_DOC_ORIGIN } from '@/lib/sceneDocument'
import { Badge, Card, EdButton, EyeButton, Field, IconButton, InfoTip, NumberField, TextField, Toggle } from '../ui/controls'
import { accentVar, NamedIcon } from '../ui/icons'
import { Slider } from '../ui/fields'
import { SpriteThumb } from '../sprites/SpriteThumb'
import { NodeTypeIcon } from './SceneTree'
import { LookPanel } from '../look/LookPanel'
import { useEditorSelector, type EditorContextValue } from '../layout/EditorContext'

const NO_NODES: SceneNode[] = []

const selectProperties = (c: EditorContextValue) => ({
  nodes: c.activeMap?.nodes ?? NO_NODES,
  hasMap: !!c.activeMap,
  mapWidth: c.activeMap?.width ?? 0,
  // A TileMap's column and row count from the scene's origin in a scene tab, else from the map's first tile.
  cellOrigin: isRootedSceneDoc(c.activeMap) ? SCENE_DOC_ORIGIN : MAP_CELL_ANCHOR,
  primaryId: c.selectionView.primaryId,
  spriteAssets: c.spriteAssets,
  tilesets: c.tilesets,
  editNode: c.editNode,
  previewNode: c.previewNode,
  graphics: c.graphics,
  graphicImages: c.graphicImages,
  importGraphic: c.importGraphic,
  mapName: c.activeMap?.name ?? null,
  cellSize: c.cellSize,
  setCellSize: c.setCellSize,
  editTree: c.editTree,
  addPlacedNode: c.addPlacedNode,
  deleteNodes: c.deleteNodes,
  placeNodeAt: c.placeNodeAt,
  rotateNodeTo: c.rotateNodeTo,
  setNodeGroupsOf: c.setNodeGroupsOf,
  setNodeYSort: c.setNodeYSort,
  toggleNodeVisibility: c.toggleNodeVisibility,
  toggleNodeLock: c.toggleNodeLock,
  entities: c.entities,
  addComponent: c.handleAddComponent,
  removeComponent: c.handleRemoveComponent,
  updateComponentProp: c.handleUpdateComponentProp,
  updateComponentProps: c.handleUpdateComponentProps,
})

/** Entities show their sprite when they have one, else the icon that fits what they are. */
function EntityGlyph({ entity }: { entity: EntityData }) {
  const assets = useEditorSelector((c: EditorContextValue) => c.spriteAssets)
  const asset = entity.components.Sprite?.asset ? assets?.[entity.components.Sprite.asset] : undefined
  return (
    <div className="ed-checker flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-border">
      {asset ? <SpriteThumb asset={asset} size={32} /> : <NamedIcon name={entityIconName(entity)} className="h-4 w-4 text-muted-foreground" />}
    </div>
  )
}

const YSORT_INFO = 'The sprites inside this Node draw sorted by their feet among the characters: a character walking behind a tree is hidden by it, one in front covers its trunk. Everything below it sorts too.'

/** What a Node can be given: every component but its Transform (it has one once it is an entity), and y-sort. */
function AddComponentMenu({ entity, ySort, addComponent, pluginTypes = [], addPlugin }: { entity: EntityData; ySort?: { add: () => void }; addComponent?: (entityId: string, type: ComponentType) => void; pluginTypes?: readonly PluginComponentInfo[]; addPlugin?: (kind: PluginComponentKind) => void }) {
  const available = COMPONENT_TYPES.filter((type) => {
    const schema = COMPONENT_REGISTRY[type]
    return schema && type !== 'Transform' && !(schema.singleton && entity.components[type])
  })
  if (available.length === 0 && !ySort && pluginTypes.length === 0) return null
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <EdButton size="sm" variant="dashed" aria-label="Add component">
          <Plus />
          Add component
        </EdButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72">
        <DropdownMenuLabel className="font-normal normal-case tracking-normal">Components give a node abilities</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {ySort && (
          <DropdownMenuItem onClick={ySort.add} className="flex items-start gap-2 px-2 py-2" aria-label="Add YSort">
            <span className="mt-px flex h-6 w-6 shrink-0 items-center justify-center rounded-md" style={{ background: `hsl(${accentVar('blue')} / 0.16)`, color: `hsl(${accentVar('blue')})` }}>
              <NamedIcon name="arrow-down-wide-narrow" className="ed-icon" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-ed-body text-foreground">YSort</span>
              <span className="block text-ed-label leading-4 text-muted-foreground">Sprites inside draw sorted by their feet</span>
            </span>
          </DropdownMenuItem>
        )}
        {available.map((type) => {
          const schema = COMPONENT_REGISTRY[type]
          return (
            <DropdownMenuItem key={type} onClick={() => addComponent?.(entity.id, type)} className="flex items-start gap-2 px-2 py-2" aria-label={`Add ${schema.label}`}>
              <span
                className="mt-px flex h-6 w-6 shrink-0 items-center justify-center rounded-md"
                style={{ background: `hsl(${accentVar(schema.accent)} / 0.16)`, color: `hsl(${accentVar(schema.accent)})` }}
              >
                <NamedIcon name={schema.icon} className="ed-icon" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-ed-body text-foreground">{schema.label}</span>
                <span className="block text-ed-label leading-4 text-muted-foreground">{schema.description}</span>
              </span>
            </DropdownMenuItem>
          )
        })}
        {pluginTypes.map((t) => (
          <DropdownMenuItem key={t.kind} onClick={() => addPlugin?.(t.kind as PluginComponentKind)} className="flex items-start gap-2 px-2 py-2" aria-label={`Add ${t.label}`}>
            <span className="mt-px flex h-6 w-6 shrink-0 items-center justify-center rounded-md" style={{ background: `${t.accent}29`, color: t.accent }}>
              <NamedIcon name={t.icon} className="ed-icon" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-ed-body text-foreground">{t.label}</span>
              <span className="block text-ed-label leading-4 text-muted-foreground">{t.description}</span>
            </span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** The owner a selected Look node grades: a picture, or a layer / Node. */
function lookSubjectOf(entry: WalkEntry): LookSubjectRef | null {
  const owner = entry.ancestors[entry.ancestors.length - 1]
  if (!owner) return { kind: 'map' }
  if (owner.type === 'picture') {
    const host = entry.ancestors[entry.ancestors.length - 2]
    return host ? { kind: 'picture', layerId: host.id, imageId: owner.id } : null
  }
  return { kind: 'layer', layerId: owner.id }
}

// The 3×3 origin picker of a sprite: where on the picture its anchor sits.
const ORIGINS: readonly [number, number][] = [
  [0, 0], [0.5, 0], [1, 0],
  [0, 0.5], [0.5, 0.5], [1, 0.5],
  [0, 1], [0.5, 1], [1, 1],
]

function OriginPicker({ x, y, disabled, onPick }: { x: number; y: number; disabled?: boolean; onPick: (x: number, y: number) => void }) {
  return (
    <div className="grid w-[52px] shrink-0 grid-cols-3 gap-0.5" role="radiogroup" aria-label="Origin">
      {ORIGINS.map(([ox, oy]) => {
        const on = ox === x && oy === y
        return (
          <button
            key={`${ox},${oy}`}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={`Origin ${ox}, ${oy}`}
            title={`Anchor at ${ox * 100}% across, ${oy * 100}% down`}
            disabled={disabled}
            onClick={() => onPick(ox, oy)}
            className="flex h-4 items-center justify-center rounded-sm border border-border bg-background/40 hover:border-primary/60 aria-checked:border-primary aria-checked:bg-primary/25"
          >
            <span className={on ? 'size-1.5 rounded-full bg-primary' : 'size-1 rounded-full bg-muted-foreground/50'} />
          </button>
        )
      })}
    </div>
  )
}

/** What a component of a plugin that is not installed shows as (it can only be removed). */
const unknownPluginComponent = (kind: string): PluginComponentInfo => ({
  kind,
  plugin: pluginOfComponent(kind) ?? '',
  label: kind,
  description: 'No installed plugin defines this component: the game ignores it.',
  icon: 'puzzle',
  accent: '#a3a3a3',
  props: [],
  defaults: {},
})

/** A plugin's component (`creatures.trainerTeam`), its fields built from the plugin's schema. */
function PluginComponentCard({ info, values, enabled, disabled, overrides, onChange, onRemove }: { info: PluginComponentInfo; values: Record<string, unknown>; enabled: boolean; disabled: boolean; overrides?: PropOverrides; onChange: (prop: NodeProp, value: unknown) => void; onRemove: () => void }) {
  const sprites = useEditorSelector((c: EditorContextValue) => c.spriteAssets)
  const spriteList = React.useMemo(() => Object.entries(sprites ?? {}).map(([id]) => ({ id, name: id })), [sprites])
  return (
    <Card
      collapsible
      defaultOpen
      openKey={`props.card.plugin.${info.kind}`}
      icon={<span style={{ color: info.accent }}><NamedIcon name={info.icon} /></span>}
      title={info.label}
      summary={joinSummary(!enabled && 'plugin off', overriddenSummary(overrides))}
      info={info.help ? `${info.description}. ${info.help}` : info.description}
      className="text-left"
      data-testid={`plugin-component-${info.kind}`}
      actions={
        <>
          {overrides && (
            <IconButton title="Revert to the scene's values" aria-label={`Revert ${info.label} to the scene`} data-testid="revert-plugin-component" onClick={() => overrides.revert()}>
              <RotateCcw />
            </IconButton>
          )}
          <IconButton tone="danger" title={`Remove ${info.label}`} aria-label={`Remove ${info.label}`} disabled={disabled} onClick={onRemove}>
            <Trash2 />
          </IconButton>
        </>
      }
    >
      {!enabled && <div className="text-ed-label text-amber-400" data-testid="plugin-off">The {info.plugin} plugin is off in this project: the game skips this component.</div>}
      <NodePropsFields props={info.props} values={values} disabled={disabled} overrides={overrides} sprites={spriteList} onChange={onChange} />
    </Card>
  )
}

/** A plugin's node type (`weather.rain`): its box in pixels and its props, built from the plugin's schema. */
function PluginNodeCard({ node, enabled, disabled, onEdit }: { node: PluginNodeNode; enabled: boolean; disabled: boolean; onEdit: (patch: Partial<PluginNodeNode>) => void }) {
  const info = pluginNodeType(node.kind)
  const values = pluginNodeValues(node.kind, node.props)
  return (
    <Card
      collapsible
      defaultOpen
      openKey={`props.card.pluginNode.${node.kind}`}
      icon={<span style={{ color: info?.accent }}><NamedIcon name={info?.icon ?? 'puzzle'} /></span>}
      title={info?.label ?? node.kind}
      summary={joinSummary(!enabled && 'plugin off', `${node.width} × ${node.height} px`)}
      info={info ? (info.help ? `${info.description} ${info.help}` : info.description) : 'No installed plugin defines this node type: the export leaves it out.'}
      className="text-left"
      data-testid={`plugin-node-${node.kind}`}
    >
      {!enabled && info && <div className="text-ed-label text-amber-400" data-testid="plugin-off">The {info.plugin} plugin is off in this project: the export leaves this node out.</div>}
      {!info && <div className="text-ed-label text-amber-400" data-testid="unknown-plugin-node">Unknown node type "{node.kind}".</div>}
      <Field label="Size" info="Its box in pixels, bottom-centred on its anchor (a tile is 32 px).">
        <div className="flex gap-1.5">
          <NumberField aria-label="Width" value={node.width} min={1} step={1} disabled={disabled} unit="px" onCommit={(v) => onEdit({ width: Math.max(1, v) })} />
          <NumberField aria-label="Height" value={node.height} min={1} step={1} disabled={disabled} unit="px" onCommit={(v) => onEdit({ height: Math.max(1, v) })} />
        </div>
      </Field>
      {info && <NodePropsFields props={info.props} values={values} disabled={disabled} onChange={(prop, value) => onEdit({ props: { ...node.props, [prop.key]: value } })} />}
    </Card>
  )
}

/** The node's groups (any node may be in groups; an entity's are what the game's event nodes filter by). */
function GroupsRow({ node, groups, setGroups, disabled }: { node: SceneNode; groups: readonly string[]; setGroups: (groups: string[]) => void; disabled?: boolean }) {
  return (
    <Field label="Groups" stack info="Groups it is in, like Godot's groups (npc, guards, pushable...). An event node can react only to someone in a group (On Enter › Who › Someone in a group), and later scripts find nodes by them.">
      <GroupsField groups={node.groups ?? []} suggestions={groups} disabled={disabled} onChange={setGroups} />
    </Field>
  )
}

export function PropertiesPanel() {
  const ctx = useEditorSelector(selectProperties)
  const [carry, setCarry] = React.useState(true)
  const plugins = usePluginProject()

  if (!ctx.hasMap) return <div className="ed-empty select-none">No map open</div>

  const index = sceneIndex(ctx.nodes)
  const entry = ctx.primaryId ? index.byId.get(ctx.primaryId) : undefined

  if (!entry) {
    return (
      <div className="flex flex-col gap-2">
        <LevelCard />
        <div className="ed-empty select-none">Select a node in the Scene panel or on the map to see its properties</div>
      </div>
    )
  }

  if (entry.node.type === 'look') {
    const subject = lookSubjectOf(entry)
    if (subject) return <LookPanel subject={subject} />
  }

  // A component node (AnimatedSprite, Area...) or its shape shows the node it belongs to, with its components.
  const owner = entityOf(index, entry.node.id)
  // An Area (or one of its items) selected: the Signals card shows that Area's own signals.
  const areaNode = entry.node.type === 'area' ? entry.node : entry.ancestors[entry.ancestors.length - 1]?.type === 'area' ? entry.ancestors[entry.ancestors.length - 1] : undefined
  const node: SceneNode = owner && owner.id !== entry.node.id ? owner : entry.node
  const nodeEntry = index.byId.get(node.id)!
  const locked = node.locked === true || nodeEntry.ancestors.some((a) => a.locked === true)
  // Where it draws in the game: its z added to the z of the Nodes above it.
  const zTotal = effectiveZ(node, nodeEntry.ancestors) ?? 0
  const kind = nodeInfoOf(node as { type: SceneNode['type']; kind?: string })
  const anchor = nodeAnchor(node)
  // A node of a scene instance keeps only what differs from its scene: those properties get a revert arrow.
  const revertOf = (targetId: string) => (paths: string[]) => ctx.editTree((n) => revertNodeOverrides(n, targetId, paths))
  const ownPaths = overriddenPathsOf(ctx.nodes, node.id)
  const nodeOv = propOverrides(ownPaths.filter((p) => !p.startsWith('components.')), '', revertOf(node.id))
  const componentOv = (type: string) => propOverrides(ownPaths, `components.${type}.`, revertOf(node.id))
  const keysOverridden = (keys: readonly string[]) => keys.filter((k) => nodeOv?.has(k)).length
  const instance = index.instances.get(node.id)
  const enabledIds = plugins.loaded ? plugins.project.enabled : undefined
  const pluginOn = (kindName: string) => !enabledIds || enabledIds.includes(pluginOfComponent(kindName) ?? '')
  const spriteNode = node.type === 'entity' ? childrenOf(node).find((c) => c.type === 'animatedSprite') : undefined
  const spriteOv = spriteNode ? propOverrides(overriddenPathsOf(ctx.nodes, spriteNode.id), 'props.', revertOf(spriteNode.id)) : undefined
  // The Collider and Area cards show the StaticBody / Area child nodes and their shapes: their overrides, reverted in one step.
  const childOv = (types: readonly SceneNode['type'][]): PropOverrides | undefined => {
    const per = walk(childrenOf(node).filter((c) => types.includes(c.type)))
      .map((e) => ({ id: e.node.id, paths: overriddenPathsOf(ctx.nodes, e.node.id) }))
      .filter((t) => t.paths.length > 0)
    if (per.length === 0) return undefined
    const count = per.reduce((n, t) => n + t.paths.length, 0)
    return { has: () => false, keys: [], count, revert: () => ctx.editTree((n) => per.reduce((acc, t) => revertNodeOverrides(acc, t.id, t.paths), n)) }
  }
  const colliderSolid = (node.type === 'entity' ? (node.components as Record<string, { isSolid?: boolean } | undefined> | undefined) : undefined)?.Collider?.isSolid !== false
  const entity = node.type === 'entity' ? ctx.entities.find((e) => e.id === node.id) : undefined
  // A plain Node has no components yet: giving it one makes it an entity (the same commands act on it).
  const componentOwner: EntityData | undefined = entity ?? (node.type === 'group' ? ({ id: node.id, name: node.name, x: node.x ?? 0, y: node.y ?? 0, components: {} } as unknown as EntityData) : undefined)
  // Plugin components (`creatures.trainerTeam`) sit in the entity's components beside the engine's own.
  const ownComponents = (componentOwner?.components ?? {}) as Record<string, PropBag | undefined>
  const pluginKinds = Object.keys(ownComponents).filter((k) => isPluginComponent(k) && ownComponents[k] !== undefined) as PluginComponentKind[]
  const addablePlugins = pluginComponentTypes(enabledManifests(plugins.project)).filter((t) => !ownComponents[t.kind])
  const addPlugin = (pluginKind: PluginComponentKind) => componentOwner && ctx.addComponent(componentOwner.id, pluginKind)
  const picture = node.type === 'picture' ? node : undefined
  const rotatable = node.type === 'group' || node.type === 'entity' || node.type === 'picture'
  const rotation = rotatable ? ((node as { rotation?: number }).rotation ?? 0) : 0
  const hasLayerZ = isLayerNode(node) && node.type !== 'collision'
  // Where it draws in the game, for the help of its z field.
  const zHelp = kind.props.find((p) => p.key === 'z')?.help
  const dynamicHelp: Record<string, string> = zHelp ? { z: `${zHelp}. It draws at ${zTotal} here.` } : {}
  const drawingKeys = kind.props.filter((p) => !p.custom && (p.section ?? 'drawing') === 'drawing').map((p) => p.key)
  const drawingOverridden = keysOverridden(drawingKeys)
  const drawingSummary = joinSummary(drawingSummaryOf(node, entity), drawingOverridden > 0 && `${drawingOverridden} overridden`)
  const transformKeys = ['x', 'y', 'rotation', ...kind.props.filter((p) => p.section === 'transform').map((p) => p.key)]
  const transformOverridden = keysOverridden(transformKeys)
  const revertKeys = (...keys: string[]) => nodeOv?.revert(keys)
  const overrideOf = (...keys: string[]) => (keys.some((k) => nodeOv?.has(k)) ? { onRevert: () => revertKeys(...keys) } : undefined)

  return (
    <div className="flex w-full flex-col gap-3 text-left" data-testid="node-inspector">
      {/* the node */}
      <section className="ed-card">
        <div className="flex items-center gap-2.5 p-3">
          {entity ? (
            <EntityGlyph entity={entity} />
          ) : (
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-border bg-background/40 [&>svg]:size-4">
              <NodeTypeIcon type={node.type} />
            </div>
          )}
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <TextField value={node.name} disabled={locked} onCommit={(name) => name.trim() && ctx.editNode(node.id, { name: name.trim() })} aria-label="Node name" />
            <div className="flex flex-wrap items-center gap-1">
              <span className="text-ed-label text-muted-foreground">{kind.label}</span>
              <InfoTip label={`About ${kind.label}`} className="-ml-0.5">
                <p data-testid="node-type-help">{kind.description}.</p>
                <p className="mt-1 text-muted-foreground">{kind.help}</p>
              </InfoTip>
              {entity && <EntityBadges entity={entity} />}
              <span className="ml-auto truncate font-mono text-[10px] text-muted-foreground/70" title={node.id}>
                {node.id.slice(0, 8)}
              </span>
            </div>
          </div>
          <div className="flex shrink-0 flex-col items-center gap-0.5">
            <EyeButton name={node.name || kind.label} visible={node.visible !== false} onToggle={() => ctx.toggleNodeVisibility(node.id)} />
            <IconButton aria-label={node.locked ? 'Unlock' : 'Lock'} title={node.locked ? 'Locked: click to unlock' : 'Lock it so the map cannot change it'} active={node.locked === true} onClick={() => ctx.toggleNodeLock(node.id)}>
              {node.locked ? <Lock /> : <LockOpen />}
            </IconButton>
          </div>
        </div>
        {isBranch(node) && (
          <div className="flex flex-col gap-2 border-t border-border/40 bg-background/30 p-3">
            <GroupsRow node={node} groups={groupsInTree(ctx.nodes)} disabled={locked} setGroups={(groups) => ctx.setNodeGroupsOf(node.id, groups)} />
          </div>
        )}
      </section>

      {/* transform */}
      {anchor && (
        <Card
          caps
          collapsible
          openKey="props.card.Transform"
          summary={joinSummary(`x ${anchor.x}, y ${anchor.y}${rotation ? ` · ${rotation}°` : ''}`, transformOverridden > 0 && `${transformOverridden} overridden`)}
          title="Transform"
          info={
            picture
              ? 'Position: where the sprite\'s anchor stands, in map pixels. Origin: where on the picture the anchor sits (bottom centre by default); the picture turns around it.'
              : 'Position: the node\'s anchor, in map pixels. Moving or turning a node carries everything inside it along, like Godot. Unlink to move only the anchor (its origin) and leave the children where they are; Alt-drag on the map does the same.'
          }
          actions={
            !picture ? (
              <IconButton
                aria-label={carry ? 'Children follow' : 'Anchor only'}
                aria-pressed={!carry}
                title={carry ? 'Children follow the node (click to move only its anchor)' : 'Only the anchor moves: the children stay (click to move them along again)'}
                active={!carry}
                onClick={() => setCarry((c) => !c)}
              >
                {carry ? <Link2 /> : <Link2Off />}
              </IconButton>
            ) : undefined
          }
        >
          <Field label={!picture && !carry ? 'Origin' : 'Position'} override={overrideOf('x', 'y')}>
            <div className="grid w-full grid-cols-2 gap-1">
              <NumberField value={anchor.x} unit="x" disabled={locked} aria-label="Position X" onCommit={(x) => ctx.placeNodeAt(node.id, x, anchor.y, carry)} />
              <NumberField value={anchor.y} unit="y" disabled={locked} aria-label="Position Y" onCommit={(y) => ctx.placeNodeAt(node.id, anchor.x, y, carry)} />
            </div>
          </Field>
          {rotatable && (
            <Field label="Rotation" override={overrideOf('rotation')} info={picture ? 'Degrees, clockwise, around the origin' : 'Degrees, clockwise, around the anchor: turns its AnimatedSprite and the sprites and nodes inside it'}>
              <div className="flex w-full items-center gap-2">
                <Slider
                  aria-label="Rotation slider"
                  className="min-w-0"
                  min={-180}
                  max={180}
                  step={1}
                  origin={0}
                  value={Math.max(-180, Math.min(180, rotation))}
                  disabled={locked}
                  onChange={() => {}}
                  onRelease={(r) => ctx.rotateNodeTo(node.id, r, carry)}
                />
                <NumberField value={rotation} min={-360} max={360} unit="°" size="sm" disabled={locked} aria-label="Rotation" onCommit={(r) => ctx.rotateNodeTo(node.id, r, carry)} />
              </div>
            </Field>
          )}
          {picture && (
            <>
              <Field label="Origin" override={overrideOf('originX', 'originY')} info="Where on the picture its anchor sits, as fractions of its size: 0.5, 1 is the bottom centre">
                <div className="flex w-full items-center gap-2">
                  <OriginPicker x={picture.originX ?? 0.5} y={picture.originY ?? 1} disabled={locked} onPick={(ox, oy) => ctx.editNode(picture.id, { originX: ox === 0.5 ? undefined : ox, originY: oy === 1 ? undefined : oy })} />
                  <div className="grid min-w-0 flex-1 grid-cols-2 gap-1">
                    <NumberField value={picture.originX ?? 0.5} min={0} max={1} step={0.05} unit="x" disabled={locked} aria-label="Origin X" onCommit={(ox) => ctx.editNode(picture.id, { originX: ox === 0.5 ? undefined : ox })} />
                    <NumberField value={picture.originY ?? 1} min={0} max={1} step={0.05} unit="y" disabled={locked} aria-label="Origin Y" onCommit={(oy) => ctx.editNode(picture.id, { originY: oy === 1 ? undefined : oy })} />
                  </div>
                </div>
              </Field>
              <Field label="Flip" override={overrideOf('flipX', 'flipY')}>
                <div className="flex items-center gap-3">
                  <label className="flex items-center gap-1.5 text-ed-label">
                    <Toggle checked={!!picture.flipX} disabled={locked} aria-label="Flip horizontally" onChange={(flipX) => ctx.editNode(picture.id, { flipX: flipX || undefined })} /> X
                  </label>
                  <label className="flex items-center gap-1.5 text-ed-label">
                    <Toggle checked={!!picture.flipY} disabled={locked} aria-label="Flip vertically" onChange={(flipY) => ctx.editNode(picture.id, { flipY: flipY || undefined })} /> Y
                  </label>
                </div>
              </Field>
            </>
          )}
        </Card>
      )}

      {/* drawing */}
      {(isBranch(node) || picture || hasLayerZ) && (
        <Card caps collapsible openKey="props.card.Drawing" summary={drawingSummary} title="Drawing">
          {entity && (
            <Field label="Depth" info="Where this entity draws among the characters in the game (the player is 20): higher draws on top, equal depths sort by feet. It applies to its AnimatedSprite and, when it has none, to its y-sorted sprites. Plain Nodes use Z-index and YSort instead">
              <NumberField
                value={typeof entity.components.Transform?.depth === 'number' ? entity.components.Transform.depth : 10}
                integer
                disabled={locked}
                aria-label="Depth"
                onCommit={(d) => ctx.updateComponentProp(entity.id, 'Transform', 'depth', d)}
              />
            </Field>
          )}
          <NodePropsFields props={kind.props} values={node as unknown as Record<string, unknown>} disabled={locked} overrides={nodeOv} help={dynamicHelp} onChange={(prop, value) => ctx.editNode(node.id, { [prop.key]: storedValue(prop, value) })} />
        </Card>
      )}

      {/* components */}
      {componentOwner && isBranch(node) && (
        <div className="flex flex-col gap-2" data-testid="components-section">
          <div className="flex h-row items-center justify-between">
            <span className="ed-section-title">Components</span>
            <AddComponentMenu entity={componentOwner} ySort={node.ySort ? undefined : { add: () => ctx.setNodeYSort(node.id, true) }} addComponent={ctx.addComponent} pluginTypes={addablePlugins} addPlugin={addPlugin} />
          </div>
          {node.ySort && (
            <Card
              accent={accentVar('blue')}
              icon={<NamedIcon name="arrow-down-wide-narrow" />}
              title="YSort"
              info={YSORT_INFO}
              className="text-left"
              data-testid="ysort-card"
              actions={
                <IconButton tone="danger" title="Remove YSort" aria-label="Remove YSort" disabled={locked} onClick={() => ctx.setNodeYSort(node.id, undefined)}>
                  <Trash2 />
                </IconButton>
              }
            />
          )}
          {/* Transform is the node's own field above */}
          {COMPONENT_TYPES.filter((t) => t !== 'Transform' && componentOwner.components?.[t]).map((type) => (
            <ComponentCard
              key={type}
              type={type}
              props={componentOwner.components[type] || {}}
              entityId={componentOwner.id}
              components={componentOwner.components as Record<string, PropBag>}
              onUpdateProp={(key, val) => ctx.updateComponentProp(componentOwner.id, type, key, val)}
              onUpdateProps={(patch) => ctx.updateComponentProps(componentOwner.id, type, patch)}
              onRemove={() => ctx.removeComponent(componentOwner.id, type)}
              overrides={type === 'Sprite' ? spriteOv : type === 'Collider' ? childOv(colliderSolid ? ['body'] : ['body', 'area']) : type === 'Area' ? childOv(['area']) : componentOv(type)}
            />
          ))}
          {pluginKinds.map((pk) => (
            <PluginComponentCard
              key={pk}
              info={pluginComponentType(pk) ?? unknownPluginComponent(pk)}
              values={ownComponents[pk] ?? {}}
              enabled={pluginOn(pk)}
              disabled={locked}
              overrides={componentOv(pk)}
              onChange={(prop, value) => ctx.updateComponentProps(componentOwner.id, pk, { [prop.key]: value })}
              onRemove={() => ctx.removeComponent(componentOwner.id, pk)}
            />
          ))}
        </div>
      )}

      {/* the instance: whose scene this is */}
      {instance && (
        <Card
          collapsible
          defaultOpen
          openKey="props.card.Instance"
          icon={<NamedIcon name="package" />}
          title="Instance"
          summary={joinSummary(instance.scene, instance.editable && 'editable children')}
          info="A placed copy of a scene: editing the scene updates it here, and what you change on this copy is kept as an override (marked with a revert arrow)."
          data-testid="instance-card"
          actions={
            instance.overrides || instance.added ? (
              <IconButton title="Revert all overrides of this instance" aria-label="Revert all overrides" disabled={locked} onClick={() => ctx.editTree((n) => revertAllOverrides(n, instance.id))}>
                <RotateCcw />
              </IconButton>
            ) : undefined
          }
        >
          <NodePropsFields props={NODE_TYPES.instance.props} values={{ editable: instance.editable === true }} disabled={locked} onChange={(_prop, value) => ctx.editTree((n) => setEditable(n, instance.id, value === true))} />
        </Card>
      )}

      {/* signals: what it sends and who reacts */}
      {entity && <SignalsCard entity={entity} entities={ctx.entities} disabled={locked} area={areaNode ? { id: areaNode.id, name: areaNode.name } : undefined} updateComponentProps={ctx.updateComponentProps} />}

      {/* a TileMap: where its grid starts, what is painted on it */}
      {node.type === 'tile' && <TileMapCard node={node} mapWidth={ctx.mapWidth} origin={ctx.cellOrigin} disabled={locked} onMove={(cellAnchor) => ctx.editNode(node.id, { cellAnchor })} onCellSize={(size) => ctx.editNode(node.id, { cellSize: storedCellSize(size) })} />}

      {/* a Scatter: what grows in its area */}
      {node.type === 'scatter' && (
        <ScatterCard
          key={node.id}
          node={node}
          tilesets={ctx.tilesets}
          graphics={ctx.graphics}
          graphicImages={ctx.graphicImages}
          grounds={groundKinds(ctx.nodes, ctx.tilesets)}
          brush={ctx.cellSize ?? 32}
          onBrush={ctx.setCellSize}
          importTo={pastedFolder(ctx.mapName)}
          onImport={async (files) => {
            const r = await importFilesInto(files, pastedFolder(ctx.mapName), ctx.graphics.map((g) => g.id), ctx.importGraphic)
            return r.ok ? { ok: true, picks: r.ids.map((graphicId) => ({ graphicId })) } : r
          }}
          disabled={locked}
          onEdit={(recipe, done) => (done ? ctx.editNode : ctx.previewNode)(node.id, { recipe })}
        />
      )}

      {/* terrain kinds: which painted tile is which ground (On Terrain) */}
      {node.type === 'terrain' && <TerrainKindsCard node={node} tilesets={ctx.tilesets} disabled={locked} onChange={(kinds) => ctx.editNode(node.id, { kinds })} />}

      {/* a plugin's node type: its box and props */}
      {node.type === 'pluginNode' && <PluginNodeCard node={node} enabled={!enabledIds || enabledIds.includes(pluginOfNodeKind(node.kind) ?? '')} disabled={locked} onEdit={(patch) => ctx.editNode(node.id, patch)} />}

      {/* variables: what its events remember (Godot's exported vars; self switches are bools here) */}
      {node.type === 'entity' && <VariablesCard scope="node" openKey="props.card.Variables" vars={node.vars} entities={ctx.entities} disabled={locked} onChange={(vars) => ctx.editNode(node.id, { vars })} />}
    </div>
  )
}

/** "z 2 · opacity 0.5" for the closed Drawing card: what it holds that is not the default. */
function drawingSummaryOf(node: SceneNode, entity: EntityData | undefined): string {
  const z = (node as { z?: number }).z
  const opacity = (node as { opacity?: number }).opacity
  const depth = entity?.components.Transform?.depth
  const parts = [`z ${z ?? 0}`]
  if (typeof depth === 'number') parts.push(`depth ${depth}`)
  if (opacity !== undefined && opacity !== 1) parts.push(`opacity ${opacity}`)
  if (node.type !== 'picture' && (node as { pickAsOne?: boolean }).pickAsOne) parts.push('pick as one')
  return parts.join(' · ')
}

function EntityBadges({ entity }: { entity: EntityData }) {
  const summary = summarizeEntity(entity)
  return (
    <>
      {summary.hasEvent && <Badge tone="event">Event</Badge>}
      {summary.controller && summary.controller !== 'none' && <Badge tone="move">{summary.controller}</Badge>}
      {entity.components.Collider && summary.solid === true && <Badge tone="solid">solid</Badge>}
      {entity.components.Collider && summary.solid === false && <Badge tone="trigger">trigger</Badge>}
    </>
  )
}
