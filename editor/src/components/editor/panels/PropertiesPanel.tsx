// The Properties panel (dock panel `inspector`, the top of the right sidebar): everything about the selected node. One
// layout for every node, like Godot's inspector: the node (name, type, visible, locked), its tag, its transform (anchor,
// rotation, origin), how it draws (z, opacity), then what only some nodes have (components, y-sort and the signals it
// sends). A Node gets its Movement, Sight, Event... here (it becomes an entity) instead of as child nodes. A Look node
// shows the look editor instead; the map's look while its Look row in the Scene panel is open.

import React, { useEffect } from 'react'
import { Link2, Link2Off, Lock, LockOpen, Plus, Trash2 } from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { EntityData, ComponentType, type PropBag } from '@/types/editor'
import { NODE_TYPES, effectiveZ, isBranch, isLayerNode, nodeAnchor, type SceneNode, type WalkEntry } from '../../../../../shared/sceneTree'
import { entityOf, sceneIndex } from '@/lib/sceneIndex'
import { COMPONENT_REGISTRY } from '@/lib/componentRegistry'
import { COMPONENT_TYPES } from '../../../../../shared/engine/components'
import { entityIconName, summarizeEntity } from '@/lib/entityVisuals'
import { groupsInTree } from '@/lib/sceneOps'
import { GroupsField } from '../ui/GroupsField'
import { getLookView, setLookView, useLookView, type LookSubjectRef } from '@/lib/look/lookView'
import { ComponentCard } from './entity/ComponentCard'
import { SignalsCard } from './entity/SignalsCard'
import { VariablesCard } from './entity/VariablesCard'
import { TerrainKindsCard } from './TerrainKindsCard'
import { Badge, Card, EdButton, EyeButton, Field, IconButton, NumberField, TextField, Toggle } from '../ui/controls'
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
  primaryId: c.selectionView.primaryId,
  spriteAssets: c.spriteAssets,
  tilesets: c.tilesets,
  editNode: c.editNode,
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
function AddComponentMenu({ entity, ySort, addComponent }: { entity: EntityData; ySort?: { add: () => void }; addComponent?: (entityId: string, type: ComponentType) => void }) {
  const available = COMPONENT_TYPES.filter((type) => {
    const schema = COMPONENT_REGISTRY[type]
    return schema && type !== 'Transform' && !(schema.singleton && entity.components[type])
  })
  if (available.length === 0 && !ySort) return null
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
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** The owner a selected Look node grades: a picture, or a layer / Node. */
function lookSubjectOf(entry: WalkEntry): LookSubjectRef | null {
  const owner = entry.ancestors[entry.ancestors.length - 1]
  if (!owner) return null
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
  const lookView = useLookView()
  const [carry, setCarry] = React.useState(true)

  // Picking a node closes the map's look.
  useEffect(() => {
    if (ctx.primaryId && getLookView().pinned?.kind === 'map') setLookView({ pinned: null })
  }, [ctx.primaryId])

  if (!ctx.hasMap) return <div className="ed-empty select-none">No map open</div>

  const index = sceneIndex(ctx.nodes)
  const entry = ctx.primaryId ? index.byId.get(ctx.primaryId) : undefined

  if (!entry) {
    if (lookView.pinned?.kind === 'map') return <LookPanel subject={{ kind: 'map' }} />
    return <div className="ed-empty select-none">Select a node in the Scene panel or on the map to see its properties</div>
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
  const kind = NODE_TYPES[node.type]
  const anchor = nodeAnchor(node)
  const entity = node.type === 'entity' ? ctx.entities.find((e) => e.id === node.id) : undefined
  // A plain Node has no components yet: giving it one makes it an entity (the same commands act on it).
  const componentOwner: EntityData | undefined = entity ?? (node.type === 'group' ? ({ id: node.id, name: node.name, x: node.x ?? 0, y: node.y ?? 0, components: {} } as unknown as EntityData) : undefined)
  const picture = node.type === 'picture' ? node : undefined
  const rotatable = node.type === 'group' || node.type === 'entity' || node.type === 'picture'
  const rotation = rotatable ? ((node as { rotation?: number }).rotation ?? 0) : 0
  const hasLayerZ = isLayerNode(node) && node.type !== 'collision'
  const drawingSummary = drawingSummaryOf(node, entity)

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
              <span className="text-ed-label text-muted-foreground" title={kind.description}>
                {kind.label}
              </span>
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
          summary={`x ${anchor.x}, y ${anchor.y}${rotation ? ` · ${rotation}°` : ''}`}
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
          <Field label={!picture && !carry ? 'Origin' : 'Position'}>
            <div className="grid w-full grid-cols-2 gap-1">
              <NumberField value={anchor.x} unit="x" disabled={locked} aria-label="Position X" onCommit={(x) => ctx.placeNodeAt(node.id, x, anchor.y, carry)} />
              <NumberField value={anchor.y} unit="y" disabled={locked} aria-label="Position Y" onCommit={(y) => ctx.placeNodeAt(node.id, anchor.x, y, carry)} />
            </div>
          </Field>
          {rotatable && (
            <Field label="Rotation" info={picture ? 'Degrees, clockwise, around the origin' : 'Degrees, clockwise, around the anchor: turns its AnimatedSprite and the sprites and nodes inside it'}>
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
              <Field label="Origin" info="Where on the picture its anchor sits, as fractions of its size: 0.5, 1 is the bottom centre">
                <div className="flex w-full items-center gap-2">
                  <OriginPicker x={picture.originX ?? 0.5} y={picture.originY ?? 1} disabled={locked} onPick={(ox, oy) => ctx.editNode(picture.id, { originX: ox === 0.5 ? undefined : ox, originY: oy === 1 ? undefined : oy })} />
                  <div className="grid min-w-0 flex-1 grid-cols-2 gap-1">
                    <NumberField value={picture.originX ?? 0.5} min={0} max={1} step={0.05} unit="x" disabled={locked} aria-label="Origin X" onCommit={(ox) => ctx.editNode(picture.id, { originX: ox === 0.5 ? undefined : ox })} />
                    <NumberField value={picture.originY ?? 1} min={0} max={1} step={0.05} unit="y" disabled={locked} aria-label="Origin Y" onCommit={(oy) => ctx.editNode(picture.id, { originY: oy === 1 ? undefined : oy })} />
                  </div>
                </div>
              </Field>
              <Field label="Flip">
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
          {hasLayerZ && (
            <Field label="Z-index" info={`Draw order of the layer in the game: higher draws on top, equal keeps the list order. It adds to the z of the Nodes above it (like Godot): this layer draws at ${zTotal}`}>
              <NumberField value={(node as { z?: number }).z ?? 0} integer disabled={locked} aria-label="Layer z-index" onCommit={(z) => ctx.editNode(node.id, { z })} />
            </Field>
          )}
          {picture && (
            <>
              <Field label="Z-index" info="Draw order among the sprites next to it; higher draws on top">
                <NumberField value={picture.z ?? 0} integer disabled={locked} aria-label="Sprite z-index" onCommit={(z) => ctx.editNode(picture.id, { z })} />
              </Field>
              <Field label="Opacity">
                <NumberField value={picture.opacity ?? 1} min={0} max={1} step={0.05} disabled={locked} aria-label="Sprite opacity" onCommit={(o) => ctx.editNode(picture.id, { opacity: o === 1 ? undefined : o })} />
              </Field>
            </>
          )}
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
          {isBranch(node) && (
            <>
              <Field label="Z-index" info={`Game depth of what is inside: higher draws on top. It adds to the z of the Nodes above it, and the z of the Nodes and layers inside adds to it (like Godot): this Node draws at ${zTotal}`}>
                <NumberField value={node.z ?? 0} integer disabled={locked} aria-label="Node z-index" onCommit={(z) => ctx.editNode(node.id, { z })} />
              </Field>
              <Field label="Opacity" info="Multiplies the opacity of the sprites inside (1 = opaque)">
                <NumberField value={node.opacity ?? 1} min={0} max={1} step={0.05} disabled={locked} aria-label="Node opacity" onCommit={(o) => ctx.editNode(node.id, { opacity: o === 1 ? undefined : o })} />
              </Field>
              <Field label="Pick as one" info="A click on one of its sprites on the map picks all of them (select this node in the Scene panel to pick single ones)">
                <Toggle aria-label="Pick sprites as one" checked={node.pickAsOne === true} onChange={(on) => ctx.editNode(node.id, { pickAsOne: on ? true : undefined })} />
              </Field>
            </>
          )}
        </Card>
      )}

      {/* components */}
      {componentOwner && isBranch(node) && (
        <div className="flex flex-col gap-2" data-testid="components-section">
          <div className="flex h-row items-center justify-between">
            <span className="ed-section-title">Components</span>
            <AddComponentMenu entity={componentOwner} ySort={node.ySort ? undefined : { add: () => ctx.setNodeYSort(node.id, true) }} addComponent={ctx.addComponent} />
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
            />
          ))}
        </div>
      )}

      {/* signals: what it sends and who reacts */}
      {entity && <SignalsCard entity={entity} entities={ctx.entities} disabled={locked} area={areaNode ? { id: areaNode.id, name: areaNode.name } : undefined} updateComponentProps={ctx.updateComponentProps} />}

      {/* terrain kinds: which painted tile is which ground (On Terrain) */}
      {node.type === 'terrain' && <TerrainKindsCard node={node} tilesets={ctx.tilesets} disabled={locked} onChange={(kinds) => ctx.editNode(node.id, { kinds })} />}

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
