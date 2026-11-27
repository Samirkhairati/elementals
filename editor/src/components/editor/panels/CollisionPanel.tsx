import { useState } from 'react'
import { Eye, EyeOff, Grid3x3, Pentagon, Plus, Spline, Trash2 } from 'lucide-react'
import { minPoints } from '../../../../../shared/collisionShapes'
import type { CollisionItem } from '../../../../../shared/collisionLayers'
import { collisionItemsOf, collisionShapeNodes } from '../../../../../shared/sceneTree'
import { lockedNode, sceneIndex } from '@/lib/sceneIndex'
import { collisionTargetOf } from '@/lib/areaView'
import { polygonEditStore, usePolygonEdit } from '@/lib/polygonEditStore'
import { canvasToolStore, isPaintTool, isShapeTool, TOOL_INFO } from '@/lib/canvasTools'
import { useEditorSelector, type EditorContextValue } from '../layout/EditorContext'
import { Card, EdButton, Field, IconButton, Segmented } from '../ui/controls'
import { RenameInput } from '../ui/RenameInput'
import { ShapeEditorHelp } from './ShapeEditorHelp'

const selectCollision = (c: EditorContextValue) => ({
  nodes: c.activeMap?.nodes,
  mapWidth: c.activeMap?.width ?? 0,
  activeLayerId: c.activeLayerId,
  addCollisionTiles: c.addCollisionTiles,
  editNode: c.editNode,
  deleteNodes: c.deleteNodes,
  toggleNodeVisibility: c.toggleNodeVisibility,
  selectedEntityId: c.selectedEntityId,
  activeTool: c.activeTool,
})

/** The icon of an item: painted tiles, a closed polygon or an open line. */
export function CollisionItemIcon({ item, className, area = false }: { item: Pick<CollisionItem, 'kind'> & { closed?: boolean }; className?: string; area?: boolean }) {
  // Red on a StaticBody, light blue on an entity's Area (as on the map).
  const tint = className ?? (area ? 'text-sky-400' : 'text-red-400')
  if (item.kind === 'tiles') return <Grid3x3 className={tint} />
  return item.closed ? <Pentagon className={tint} /> : <Spline className={tint} />
}

/**
 * Picks an item of the list. The collision tool follows when it cannot work on the item: a tiles item keeps a paint tool
 * (painting goes into it) or Move, a shape keeps Move, Resize or Edit points; anything else becomes Move.
 */
export function pickCollisionItem(item: CollisionItem | null): void {
  polygonEditStore.set({ selectedShapeId: item?.id ?? null })
  if (!item) return
  // The collision tools and an entity's StaticBody tools (the item may be in either).
  for (const context of ['collision', 'body'] as const) {
    const tool = canvasToolStore.get()[context]
    // An empty shape (just added, nothing drawn yet) keeps the Pen or Rectangle shape: the drawing fills it.
    const drawTool = tool === 'pen' || tool === 'rectShape'
    const fits = item.kind === 'tiles' ? isPaintTool(tool) || tool === 'move' : tool === 'move' || tool === 'resize' || tool === 'points' || (item.count === 0 && drawTool)
    if (!fits) canvasToolStore.set(context, 'move')
  }
}

/**
 * The right sidebar while a collision layer is active (see useDockviewLayout): new items, the list of its items (sets of
 * painted tiles and shapes, also rows of the Scene panel: click picks, double-click renames, eye hides in the editor) and
 * the picked item. What a click on the map does is
 * the toolbar's tool: the paint tools paint the picked tiles item, Move / Edit points / Pen work on shapes (lib/canvasTools).
 */
export function CollisionPanel() {
  const { nodes, mapWidth, activeLayerId, addCollisionTiles, editNode, deleteNodes, toggleNodeVisibility, selectedEntityId, activeTool } = useEditorSelector(selectCollision)
  const [renaming, setRenaming] = useState<string | null>(null)
  const { selectedShapeId, drawing } = usePolygonEdit()
  const index = sceneIndex(nodes ?? [])
  // A StaticBody, or an entity's Area seen as one (its tiles and shapes in map pixels).
  const layer = collisionTargetOf(index, activeLayerId, mapWidth)
  if (!layer) return <div className="ed-empty">Select a collision layer</div>
  const isArea = index.byId.get(layer.id)?.node.type === 'area'
  // An entity's own StaticBody: one shape, no painted tiles.
  const isBody = index.byId.get(layer.id)?.node.type === 'body'
  const tools = isBody ? 'body' : 'collision'

  const items = collisionItemsOf(layer)
  const picked = items.find((i) => i.id === selectedShapeId) ?? null
  const pickedShape = picked?.kind === 'shape' ? collisionShapeNodes(layer).find((s) => s.id === picked.id) ?? null : null
  const locked = lockedNode(index, layer.id)
  const itemNodes = new Map(layer.children.map((c) => [c.id, c]))

  const addTiles = () => {
    const id = addCollisionTiles(layer.id)
    if (id) polygonEditStore.set({ selectedShapeId: id })
    canvasToolStore.set('collision', 'brush')
  }
  // A picked shape that is still empty (just added in the Scene panel) is the one the drawing fills.
  const keepEmpty = () => {
    const empty = pickedShape && pickedShape.points.length === 0
    if (!empty) polygonEditStore.set({ selectedShapeId: null })
  }
  const addShape = () => {
    keepEmpty()
    canvasToolStore.set(tools, 'pen')
  }
  const addRect = () => {
    keepEmpty()
    canvasToolStore.set(tools, 'rectShape')
  }
  const remove = (item: CollisionItem) => {
    deleteNodes([item.id])
    if (selectedShapeId === item.id) polygonEditStore.set({ selectedShapeId: null })
  }
  const toolName = TOOL_INFO[activeTool].label
  const status =
    selectedEntityId !== null
      ? 'A Node is selected: click an empty spot of the map (or press Esc) to edit this layer.'
      : isPaintTool(activeTool)
        ? picked?.kind === 'tiles'
          ? `${toolName}: painting into ${picked.name}`
          : `${toolName}: painting makes a new tiles item`
        : activeTool === 'pen'
          ? drawing
            ? 'Pen: drawing a shape…'
            : 'Pen: click on the map to draw a shape'
          : activeTool === 'rectShape'
            ? 'Rectangle shape: drag on the map to draw one'
            : activeTool === 'resize'
            ? 'Resize: drag a handle of the rectangle shape'
            : activeTool === 'points'
            ? 'Edit points: drag a point of a shape'
            : isShapeTool(activeTool)
              ? picked
                ? `Move: drag ${picked.name} to move it`
                : 'Move: click a shape or painted tiles to pick them'
              : `${toolName}`

  return (
    <div className="flex w-full flex-col gap-3 text-left" data-testid="collision-panel">
      <Card
        caps
        title={<span title={`${isArea ? 'Area' : isBody ? 'StaticBody' : 'Collision'} · ${layer.name}`}>{isArea ? 'Area' : isBody ? 'StaticBody' : 'Collision'} · {layer.name}</span>}
        infoLabel={isArea ? 'How Areas work' : isBody ? 'How a StaticBody works' : 'How collision layers work'}
        info={
          isBody ? (
            <>
              A StaticBody makes its entity solid: nothing walks through its CollisionShape, and walking into it fires On
              Bump. It holds one shape and moves with the entity. Move drags the shape, Resize drags the edges of a
              rectangle, Edit points moves points, and Pen or Rectangle shape draw a new shape in place of the old one.
            </>
          ) : isArea ? (
            <>
              An Area is where its entity&apos;s events trigger and where its signals (body entered / exited) come from;
              it never blocks movement. Its items are sets of painted tiles and single shapes, drawn light blue, and they
              move with the entity. The tools are the collision ones: Move picks and drags items (or the whole Area with
              the round handle), Edit points moves points, Pen draws a shape, Rectangle shape drags one out and the paint tools paint tiles into the
              picked tiles item. An entity can have several Areas.
            </>
          ) : (
          <>
            Everything on a collision layer blocks movement in the game, shown or hidden. Its items are sets of painted
            tiles and single shapes. The top toolbar has the tools: Move picks and drags whole shapes and tiles items, Edit
            points moves the points of a shape, Pen draws a new shape, Rectangle shape drags out a rectangle, and the paint tools (brush, eraser, rectangle,
            bucket) paint tiles into the picked tiles item. A map can have several collision layers.
          </>
          )
        }
        actions={
          <>
            <ShapeEditorHelp />
          </>
        }
        bodyClassName="flex flex-col gap-2"
      >
        <div className="flex items-center gap-2">
          <div className="flex-1" />
          {!isBody && (
            <EdButton size="sm" disabled={locked} onClick={addTiles} title="A new set of painted tiles: paint on the map to fill it" aria-label="New tiles item">
              <Plus /> Tiles
            </EdButton>
          )}
          <EdButton size="sm" disabled={locked} onClick={addShape} title={isBody ? 'Draw a polygon or line on the map in place of the shape' : 'Draw a new polygon or line on the map'} aria-label="New shape">
            <Plus /> Shape
          </EdButton>
          <EdButton size="sm" disabled={locked} onClick={addRect} title="Drag a new rectangle on the map" aria-label="New rectangle">
            <Plus /> Rect
          </EdButton>
        </div>
        <div className="text-xs text-muted-foreground" data-testid="collision-status">
          {status}
          {locked && ' · locked'}
        </div>
      </Card>
      <Card caps title="Items" actions={<span className="ed-badge">{items.length}</span>} bodyClassName="flex flex-col gap-0.5" data-testid="collision-items">
        {items.length === 0 && <div className="ed-empty">No items yet: paint tiles or draw a shape on the map</div>}
        {items.map((item) => {
          const hidden = itemNodes.get(item.id)?.visible === false
          return (
            <div
              key={item.id}
              className="ed-row group cursor-pointer"
              data-selected={item.id === selectedShapeId}
              data-dim={hidden}
              data-testid={`collision-item-${item.id}`}
              title={item.kind === 'tiles' ? 'Painted tiles: pick it, then paint to add tiles or drag it with Move' : 'Pick it to move it (Move) or edit its points (Edit points)'}
              onClick={() => pickCollisionItem(item.id === selectedShapeId ? null : item)}
              onDoubleClick={() => setRenaming(item.id)}
            >
              <CollisionItemIcon item={item} area={isArea} />
              {renaming === item.id ? (
                <RenameInput initial={item.name} label="Item name" onRename={(name) => editNode(item.id, { name })} onClose={() => setRenaming(null)} />
              ) : (
                <span className="ed-row-label">{item.name}</span>
              )}
              <span className="ed-badge" title={item.kind === 'tiles' ? 'Tiles' : 'Points'}>
                {item.count}
                {item.kind === 'tiles' ? ' tiles' : ' pts'}
              </span>
              <div className="ed-row-actions">
                <IconButton
                  className={hidden ? '' : 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100'}
                  title={hidden ? 'Show (in the editor)' : 'Hide (in the editor only; it still collides)'}
                  aria-label={hidden ? `Show ${item.name}` : `Hide ${item.name}`}
                  onClick={(e) => {
                    e.stopPropagation()
                    toggleNodeVisibility(item.id)
                  }}
                >
                  {hidden ? <EyeOff className="text-amber-400/90" /> : <Eye />}
                </IconButton>
                <IconButton
                  className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                  title="Delete"
                  aria-label={`Delete ${item.name}`}
                  disabled={locked}
                  onClick={(e) => {
                    e.stopPropagation()
                    remove(item)
                  }}
                >
                  <Trash2 />
                </IconButton>
              </div>
            </div>
          )
        })}
      </Card>
      {picked && (
        <Card caps icon={<CollisionItemIcon item={picked} area={isArea} />} title={picked.name} bodyClassName="flex flex-col gap-2" data-testid="collision-picked">
          {pickedShape && (
            <Field label="Shape">
              <Segmented<'closed' | 'open'>
                aria-label="Shape kind"
                value={pickedShape.closed ? 'closed' : 'open'}
                options={[
                  { value: 'closed', label: 'Closed' },
                  { value: 'open', label: 'Open line' },
                ]}
                onChange={(v) => {
                  const toClosed = v === 'closed'
                  if (locked || (toClosed && pickedShape.points.length < minPoints(true))) return
                  editNode(pickedShape.id, { closed: toClosed })
                }}
              />
            </Field>
          )}
          <div className="text-xs text-muted-foreground" data-testid="collision-picked-count">
            {picked.kind === 'tiles' ? `${picked.count} tiles` : `${picked.count} points`}
          </div>
          <EdButton variant="danger" disabled={locked} onClick={() => remove(picked)}>
            <Trash2 /> {picked.kind === 'tiles' ? 'Delete tiles item' : 'Delete shape'}
          </EdButton>
        </Card>
      )}
    </div>
  )
}
