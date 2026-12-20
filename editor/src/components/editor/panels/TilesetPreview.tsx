import { useRef, useCallback } from 'react'
import { usePanZoom } from '@/hooks/usePanZoom'
import { trackWindowDrag } from '@/lib/windowDrag'
import { getBoundingBox } from '../canvas/canvasUtils'
import { TilesetData, TileSelection, CopiedTile, Pos } from '@/types/editor'
import { DEFAULT_ATLAS, atlasCellAt, atlasGrid, atlasRect, atlasScale, isDefaultAtlas, parseTileKey, sizeOf, tileKey, tileOwnerAt } from '../../../../../shared/tileset'
import { AlternativesStrip } from './AlternativesStrip'

interface TilesetPreviewProps {
  activeTileset: TilesetData | null
  tilesetDimensions: { width: number; height: number } | null
  setTilesetDimensions: (d: { width: number; height: number } | null) => void
  tileSelection: TileSelection | null
  setTileSelection: (s: TileSelection | null) => void
  tilesetSelectionStart: Pos | null
  setTilesetSelectionStart: (v: Pos | null) => void
  tilesetSelectionCurrent: Pos | null
  setTilesetSelectionCurrent: (v: Pos | null) => void
  hoverTile: Pos | null
  setHoverTile: (v: Pos | null) => void
  isDisabled?: boolean
  activeLayerType?: string | null
}


export function TilesetPreview({
  activeTileset,
  tilesetDimensions,
  setTilesetDimensions,
  tileSelection,
  setTileSelection,
  tilesetSelectionStart,
  setTilesetSelectionStart,
  tilesetSelectionCurrent,
  setTilesetSelectionCurrent,
  hoverTile,
  setHoverTile,
  isDisabled,
  activeLayerType,
}: TilesetPreviewProps) {
  const { zoom, isPanning, transform, onWheel, onMouseDown } = usePanZoom()

  const imageContainerRef = useRef<HTMLDivElement | null>(null)
  const dragStartRef = useRef<Pos | null>(null)
  // The atlas (Godot's atlas source): how the picture is cut. Its tiles are shown 32 px wide whatever their size in the picture.
  const atlas = activeTileset?.atlas ?? DEFAULT_ATLAS
  const tileData = activeTileset?.tiles
  const scale = atlasScale(atlas)
  const grid = tilesetDimensions ? atlasGrid(atlas, tilesetDimensions.width, tilesetDimensions.height) : { cols: 0, rows: 0 }
  /** Where atlas cells `x, y` (spanning `size`) show in the preview (its own pixels). */
  const shown = (x: number, y: number, size = { w: 1, h: 1 }) => {
    const r = atlasRect(atlas, x, y, size)
    return { left: r.x * scale.x, top: r.y * scale.y, width: r.w * scale.x, height: r.h * scale.y }
  }

  const getClampedTileCoords = useCallback((clientX: number, clientY: number): Pos | null => {
    if (!imageContainerRef.current || grid.cols <= 0 || grid.rows <= 0) return null
    const rect = imageContainerRef.current.getBoundingClientRect()
    // Position relative to the container, in picture pixels (zoom and the atlas scale undone)
    const currentZoom = zoom || 1
    const px = (clientX - rect.left) / currentZoom / scale.x
    const py = (clientY - rect.top) / currentZoom / scale.y
    const cell = atlasCellAt(atlas, Math.max(0, px), Math.max(0, py)) ?? {
      x: Math.floor((px - atlas.margin.x) / (atlas.tileSize.w + atlas.separation.x)),
      y: Math.floor((py - atlas.margin.y) / (atlas.tileSize.h + atlas.separation.y)),
    }
    return { x: Math.max(0, Math.min(grid.cols - 1, cell.x)), y: Math.max(0, Math.min(grid.rows - 1, cell.y)) }
  }, [grid.cols, grid.rows, zoom, atlas, scale.x, scale.y])

  const commitSelection = useCallback((endPos?: Pos) => {
    const start = dragStartRef.current || tilesetSelectionStart
    const current = endPos || tilesetSelectionCurrent || start
    const box = getBoundingBox(start, current)
    if (box && activeTileset && tilesetDimensions) {
      const maxTilesX = grid.cols
      const maxTilesY = grid.rows

      // One click on a cell of a big tile picks the big tile (Godot's merged cells).
      if (box.minX === box.maxX && box.minY === box.maxY) {
        const owner = tileOwnerAt(tileData ?? {}, box.minX, box.minY)
        setTileSelection({ width: 1, height: 1, tiles: [{ tilesetId: activeTileset.fileName, x: owner.x, y: owner.y }] })
        setTilesetSelectionStart(null)
        setTilesetSelectionCurrent(null)
        dragStartRef.current = null
        return
      }

      const minX = Math.max(0, Math.min(maxTilesX - 1, box.minX))
      const maxX = Math.max(0, Math.min(maxTilesX - 1, box.maxX))
      const minY = Math.max(0, Math.min(maxTilesY - 1, box.minY))
      const maxY = Math.max(0, Math.min(maxTilesY - 1, box.maxY))

      const width = maxX - minX + 1
      const height = maxY - minY + 1

      const tiles: (CopiedTile | null)[] = []
      for (let dy = 0; dy < height; dy++) {
        for (let dx = 0; dx < width; dx++) {
          // a cell covered by a big tile is no tile of its own: the big tile is painted from its own cell
          const owner = tileOwnerAt(tileData ?? {}, minX + dx, minY + dy)
          const covered = owner.x !== minX + dx || owner.y !== minY + dy
          tiles.push(covered ? null : { tilesetId: activeTileset.fileName, x: minX + dx, y: minY + dy })
        }
      }
      setTileSelection({ width, height, tiles })
      setTilesetSelectionStart(null)
      setTilesetSelectionCurrent(null)
      dragStartRef.current = null
    }
  }, [
    activeTileset,
    tilesetDimensions,
    grid.cols,
    grid.rows,
    tileData,
    tilesetSelectionStart,
    tilesetSelectionCurrent,
    setTileSelection,
    setTilesetSelectionStart,
    setTilesetSelectionCurrent,
  ])

  if (activeLayerType === 'group') {
    return (
      <div className="ed-empty">
        <p>Node: no tiles to paint</p>
        <p>Add a TileMap child to paint, or a Sprite (Add Child Node › Sprite in the Scene panel).</p>
      </div>
    )
  }

  if (activeLayerType === 'collision') {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-3">
        <div className="ed-section-title text-red-400">Collision Block</div>
        <div 
          className="relative w-16 h-16 border-2 border-red-500 bg-red-500/20 overflow-hidden ring-2 ring-primary cursor-pointer hover:bg-red-500/30"
          onClick={() => {
            setTileSelection({ width: 1, height: 1, tiles: [{ tilesetId: '__collision__', x: 0, y: 0 }] })
          }}
        >
          <div className="absolute w-[100px] h-[3px] bg-red-500 origin-center left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rotate-45" />
          <div className="absolute w-[100px] h-[3px] bg-red-500 origin-center left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 -rotate-45" />
        </div>
      </div>
    )
  }

  if (isDisabled) {
    return (
      <div className="ed-empty">yet to implement</div>
    )
  }

  if (!activeTileset) {
    return (
      <div className="ed-empty">Select a tileset to preview</div>
    )
  }

  const handleSelectionMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0 || !activeTileset || !tilesetDimensions) return
    const coords = getClampedTileCoords(e.clientX, e.clientY)
    if (!coords) return

    dragStartRef.current = coords
    setTilesetSelectionStart(coords)
    setTilesetSelectionCurrent(coords)

    trackWindowDrag({
      move: (moveEvent) => {
        const moveCoords = getClampedTileCoords(moveEvent.clientX, moveEvent.clientY)
        if (moveCoords) {
          setTilesetSelectionCurrent(moveCoords)
          setHoverTile(moveCoords)
        }
      },
      up: (upEvent) => commitSelection(getClampedTileCoords(upEvent.clientX, upEvent.clientY) || undefined),
    })
  }

  const box = getBoundingBox(tilesetSelectionStart, tilesetSelectionCurrent)
  const plainGrid = isDefaultAtlas(atlas) || (atlas.margin.x === 0 && atlas.margin.y === 0 && atlas.separation.x === 0 && atlas.separation.y === 0)
  const cellW = atlas.tileSize.w * scale.x
  const cellH = atlas.tileSize.h * scale.y
  // The picked tile, when one tile is picked: its alternatives show under the atlas.
  const picked = tileSelection && tileSelection.width === 1 && tileSelection.height === 1 ? tileSelection.tiles[0] : null
  const bigTiles = Object.entries(tileData ?? {}).filter(([, d]) => d.size)

  return (
    <div className="flex h-full w-full flex-col">
      <div
        className={`w-full min-h-0 flex-1 overflow-hidden flex items-center justify-center p-3 ${isPanning ? 'cursor-grabbing' : ''}`}
        onWheel={onWheel}
        onMouseDown={onMouseDown}
      >
        <div style={{ transform, transformOrigin: 'center' }}>
          <div
            ref={imageContainerRef}
            className="relative inline-block border shadow-sm cursor-crosshair select-none"
          >
            <div
              className="absolute inset-0 opacity-10"
              style={{
                backgroundImage: 'linear-gradient(45deg, #808080 25%, transparent 25%), linear-gradient(-45deg, #808080 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #808080 75%), linear-gradient(-45deg, transparent 75%, #808080 75%)',
                backgroundSize: '10px 10px',
                backgroundPosition: '0 0, 0 5px, 5px -5px, -5px 0px'
              }}
            ></div>
            <img
              src={activeTileset.dataUrl}
              onLoad={(e) => setTilesetDimensions({ width: e.currentTarget.naturalWidth, height: e.currentTarget.naturalHeight })}
              alt={activeTileset.name}
              className="relative z-10 block max-w-none pointer-events-none select-none"
              style={{ imageRendering: 'pixelated', ...(tilesetDimensions ? { width: tilesetDimensions.width * scale.x, height: tilesetDimensions.height * scale.y } : {}) }}
              draggable={false}
            />

            {tilesetDimensions && plainGrid && (
              <div className="absolute inset-0 z-20 pointer-events-none" style={{ backgroundImage: 'linear-gradient(to right, rgba(255,255,255,0.2) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.2) 1px, transparent 1px)', backgroundSize: `${cellW}px ${cellH}px` }}></div>
            )}
            {tilesetDimensions && !plainGrid && (
              <svg className="absolute inset-0 z-20 pointer-events-none" width="100%" height="100%" aria-hidden>
                {Array.from({ length: grid.cols * grid.rows }, (_, i) => {
                  const r = shown(i % grid.cols, Math.floor(i / grid.cols))
                  return <rect key={i} x={r.left + 0.5} y={r.top + 0.5} width={r.width - 1} height={r.height - 1} fill="none" stroke="rgba(255,255,255,0.25)" />
                })}
              </svg>
            )}
            {/* Big tiles (merged cells) are outlined as one */}
            {bigTiles.map(([key, d]) => {
              const at = parseTileKey(key)
              return at ? <div key={key} data-testid="big-tile" className="absolute z-20 border-2 border-sky-300/80 pointer-events-none" style={shown(at.x, at.y, sizeOf(d))} /> : null
            })}

            {/* Interactive Selection & Hover Layer */}
            <div
              className="absolute inset-0 z-30 select-none cursor-crosshair"
              onMouseDown={handleSelectionMouseDown}
              onMouseMove={(e) => {
                if (dragStartRef.current || tilesetSelectionStart) return
                const coords = getClampedTileCoords(e.clientX, e.clientY)
                setHoverTile(coords)
              }}
              onMouseLeave={() => {
                if (!dragStartRef.current && !tilesetSelectionStart) {
                  setHoverTile(null)
                }
              }}
            >
              {hoverTile && !tilesetSelectionStart && (
                <div
                  className="absolute border border-yellow-400 bg-yellow-400/20 pointer-events-none"
                  style={(() => {
                    const owner = tileOwnerAt(tileData ?? {}, hoverTile.x, hoverTile.y)
                    return shown(owner.x, owner.y, sizeOf(owner.data))
                  })()}
                />
              )}
              {(() => {
                if (box) {
                  return (
                    <div
                      className="absolute border-2 border-primary bg-primary/30 pointer-events-none shadow-[0_0_10px_rgba(59,130,246,0.5)]"
                      style={shown(box.minX, box.minY, { w: box.width, h: box.height })}
                    />
                  )
                }
                if (tileSelection) {
                  return tileSelection.tiles.map((t, i) => {
                    if (!t || t.tilesetId !== activeTileset.fileName) return null
                    return (
                      <div
                        key={i}
                        className="absolute border border-primary bg-primary/30 pointer-events-none"
                        style={shown(t.x, t.y, sizeOf(tileData?.[tileKey(t.x, t.y)]))}
                      />
                    )
                  })
                }
                return null
              })()}
            </div>
          </div>
        </div>
      </div>
      {picked && picked.tilesetId === activeTileset.fileName && (
        <AlternativesStrip
          tileset={activeTileset}
          tile={picked}
          onPick={(alt) => setTileSelection({ width: 1, height: 1, tiles: [{ tilesetId: picked.tilesetId, x: picked.x, y: picked.y, ...(alt ? { alt } : {}) }] })}
        />
      )}
    </div>
  )
}
