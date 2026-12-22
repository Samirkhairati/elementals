// The Terrains panel (docs/tilesets.md "Painting"): every terrain of the project's autotile sets, by tileset and set. Picking
// one paints terrains (the right sidebar shows this panel instead of the tileset panels); the brush, rectangle, bucket and
// eraser then choose each tile from its neighbours. Tiles and terrains are two ways of painting a TileMap, switched in the
// top toolbar.

import { useNavigate } from '@tanstack/react-router'
import { Settings2 } from 'lucide-react'
import type { TilesetData } from '@/types/editor'
import type { AutotileBrush } from '@/lib/autotiles'
import { usePersistedSet } from '@/lib/openState'
import { AUTOTILE_MODE_LABELS, terrainSwatchTile } from '../../../../../shared/autotile'
import { EdButton } from '../ui/controls'
import { Tree, TreeFolder, TreeItem, TreeRowButton } from '../ui/tree'
import { TileSwatch } from '../ui/TileSwatch'

interface TerrainsPanelProps {
  tilesets: readonly TilesetData[]
  /** The tileset shown in the tileset panels: its sets come first. */
  activeTileset: TilesetData | null
  picked: AutotileBrush | null
  onPick: (brush: AutotileBrush) => void
}

export function TerrainsPanel({ tilesets, activeTileset, picked, onPick }: TerrainsPanelProps) {
  const navigate = useNavigate()
  const [closed, setClosed] = usePersistedSet('elementals.terrains.closed')
  const toggle = (key: string) =>
    setClosed((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  const setUp = (tileset: TilesetData | null) =>
    void navigate({ to: '/database', search: (tileset ? { table: 'tilesets', id: tileset.fileName, tab: 'terrains' } : { table: 'tilesets' }) as never })

  const withSets = tilesets.filter((t) => (t.autotiles?.length ?? 0) > 0)
  const ordered = activeTileset && withSets.includes(activeTileset) ? [activeTileset, ...withSets.filter((t) => t !== activeTileset)] : withSets

  return (
    <div className="flex h-full min-h-0 flex-col gap-1 px-[var(--side-panel-pad)] py-3 text-xs" data-testid="terrains-panel">
      {ordered.length === 0 ? (
        <div className="ed-empty gap-2">
          <p>No terrains yet.</p>
          <EdButton size="sm" onClick={() => setUp(activeTileset)}><Settings2 /> Set up autotiles</EdButton>
        </div>
      ) : (
        <Tree label="Terrains" className="min-h-0 flex-1 overflow-y-auto">
          {ordered.map((tileset) => {
            const tsKey = tileset.fileName
            return (
              <TreeFolder
                key={tsKey}
                depth={0}
                name={tileset.name}
                open={!closed.has(tsKey)}
                onToggle={() => toggle(tsKey)}
                title={tileset.fileName}
                actions={<TreeRowButton title={`Set up the autotiles of ${tileset.name} (Database › Tilesets)`} onClick={() => setUp(tileset)}><Settings2 /></TreeRowButton>}
              >
                {(tileset.autotiles ?? []).map((set) => {
                  const setKey = `${tsKey}/${set.id}`
                  return (
                    <TreeFolder
                      key={setKey}
                      depth={1}
                      name={set.name}
                      label={`${tileset.name} / ${set.name}`}
                      open={!closed.has(setKey)}
                      onToggle={() => toggle(setKey)}
                      title={`${set.name}: ${AUTOTILE_MODE_LABELS[set.mode]}`}
                      empty="No terrains in this set."
                    >
                      {set.terrains.map((terrain, i) => {
                        const swatch = terrainSwatchTile(set, terrain.id)
                        const isPicked = picked?.tilesetId === tileset.fileName && picked.setId === set.id && picked.terrain === terrain.id
                        return (
                          <TreeItem
                            key={terrain.id}
                            depth={2}
                            name={terrain.name}
                            label={terrain.name}
                            selected={isPicked}
                            className="h-auto min-h-row py-0.5"
                            title={`Paint ${terrain.name} (${set.name}, ${AUTOTILE_MODE_LABELS[set.mode].toLowerCase()})${set.mode === 'corners' && i === 0 ? ': the ground the set\'s other terrains blend into' : ''}`}
                            icon={
                              <span className="flex items-center gap-1">
                                <TileSwatch tileset={tileset} x={swatch?.x} y={swatch?.y} size={24} />
                                <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: terrain.color }} />
                              </span>
                            }
                            onClick={() => onPick({ tilesetId: tileset.fileName, setId: set.id, terrain: terrain.id })}
                          />
                        )
                      })}
                    </TreeFolder>
                  )
                })}
              </TreeFolder>
            )
          })}
        </Tree>
      )}
    </div>
  )
}
