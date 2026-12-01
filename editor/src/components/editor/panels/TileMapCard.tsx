// The Properties panel's TileMap card (docs/scenes-and-maps-plan.md phase 2): where its grid starts and what is painted on it.
// The editor keeps a TileMap's cells as offsets from the tile its `cellAnchor` stands on (shared/cellKeys.ts), so moving that
// tile moves every painted tile with it, like the position of Godot's TileMapLayer; a Node above it carries it the same way.
// The painted area is Godot's `get_used_rect()`. Columns and rows count from the map's top-left tile (in a scene, from the
// scene's origin tile).

import type { TileLayerNode } from '../../../../../shared/sceneTree'
import { anchorTile, cellOrigin } from '../../../../../shared/cellKeys'
import { usedCells } from '../../../../../shared/sceneCells'
import { Card, Field, FieldRow, NumberField } from '../ui/controls'

/** The anchor of a tile (its bottom-centre). */
const tileAnchor = (col: number, row: number) => ({ x: col * 32 + 16, y: (row + 1) * 32 })

export function TileMapCard({
  node,
  mapWidth,
  origin,
  disabled,
  onMove,
}: {
  node: TileLayerNode
  mapWidth: number
  /** The anchor columns and rows count from: the map's first tile, or a scene document's origin. */
  origin: { x: number; y: number }
  disabled?: boolean
  onMove: (cellAnchor: { x: number; y: number }) => void
}) {
  const zero = anchorTile(origin)
  const at = cellOrigin(node)
  const col = at.col - zero.col
  const row = at.row - zero.row
  const used = usedCells(node, mapWidth)
  const move = (c: number, r: number) => {
    if (c !== col || r !== row) onMove(tileAnchor(c + zero.col, r + zero.row))
  }
  return (
    <Card
      caps
      collapsible
      defaultOpen
      openKey="props.card.TileMap"
      title="TileMap"
      summary={used ? `${used.count} tile${used.count === 1 ? '' : 's'}` : 'empty'}
      info="Where the TileMap's grid starts, in tiles from the map's top-left tile (from the origin in a scene). Changing it moves every tile painted on it; moving a Node above it carries it too, like a Godot TileMapLayer's position. Painted shows the area its tiles cover, like Godot's get_used_rect(). Tiles past the map's bounds are kept and drawn (the infinite canvas), but not exported."
      data-testid="tilemap-card"
    >
      <FieldRow>
        <Field label="Column">
          <NumberField value={col} integer step={1} disabled={!node.cellAnchor || disabled} aria-label="TileMap column" onCommit={(c) => move(c, row)} />
        </Field>
        <Field label="Row">
          <NumberField value={row} integer step={1} disabled={!node.cellAnchor || disabled} aria-label="TileMap row" onCommit={(r) => move(col, r)} />
        </Field>
      </FieldRow>
      <Field label="Painted">
        <span className="text-ed-label text-muted-foreground" data-testid="tilemap-used">
          {used
            ? `${used.maxCol - used.minCol + 1} × ${used.maxRow - used.minRow + 1} tiles, from (${used.minCol - zero.col}, ${used.minRow - zero.row}) to (${used.maxCol - zero.col}, ${used.maxRow - zero.row})`
            : 'Nothing painted yet'}
        </span>
      </Field>
    </Card>
  )
}
