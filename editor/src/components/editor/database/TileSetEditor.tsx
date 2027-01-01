// Database › Tilesets › a tileset › Setup / Select / Paint (docs/tilesets.md): Godot's TileSet editor for one atlas source.
// Setup cuts the picture (tile size, margins, separation), merges cells into big tiles and holds the project's custom data
// layers; Select edits one tile's TileData (rendering, probability, physics, animation, custom data, alternatives); Paint
// puts one property on many tiles with clicks and drags. Saves as you work (a moment after the last change); Undo / Redo
// cover the session. The terrains (peering bits) are the Terrains tab (AutotileEditor).

import { useAskDelete } from '../ui/InlineConfirm'
import { createSaveQueue } from '@/lib/saveQueue'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Combine, FlipHorizontal2, FlipVertical2, Lock, Plus, Redo2, RotateCw, Scissors, Trash2, Undo2 } from 'lucide-react'
import type { TilesetData } from '@/types/editor'
import { trackWindowDrag } from '@/lib/windowDrag'
import { cn } from '@/lib/utils'
import {
  CELL,
  CUSTOM_DATA_TYPES,
  DEFAULT_ATLAS,
  GROUND_LAYER,
  TILE_ANIMATION_MODES,
  animationCells,
  atlasCellAt,
  atlasGrid,
  atlasRect,
  atlasScale,
  cleanAtlas,
  cleanCellSizes,
  dataLayersOf,
  isDefaultAtlas,
  mergeTiles,
  nextAlternativeId,
  parseTileKey,
  patchTileData,
  sizeOf,
  tileKey,
  tileOwnerAt,
  type CustomDataLayer,
  type CustomDataType,
  type Point,
  type TileAlternative,
  type TileAnimation,
  type TileAtlas,
  type TileCollision,
  type TileData,
  type TileDataValue,
  type TilePolygon,
  type TilesetMetaPatch,
} from '../../../../../shared/tileset'
import type { CellSize } from '../../../../../shared/cellKeys'
import { patchTilesetLook } from '@/lib/tileDraw'
import { updateTilesetSettings, useTilesetSettings } from '@/lib/tilesetSettings'
import { Card, EdButton, Field, IconButton, PairField, InfoTip, NumberField, Segmented, SectionTitle, TextField, useAnimationClock } from '../ui/controls'
import { Checkbox, ColorField, Select } from '../ui/fields'
import { CellSizeChecks } from '../ui/cellSize'
import { DetailSplit } from './parts'
import { ZoomPane } from '../ui/ZoomPane'
import { TileCanvas } from '../panels/AlternativesStrip'
import { TextureOriginField } from './TextureOriginField'
import { MOVEMENT_INFO, MovementMark, TileMovementFields } from './TileMovementFields'
import { DEFAULT_TILE_MOVEMENT, type TileMovement } from '../../../../../shared/tileMovement'

const SAVE_DELAY = 350
const HISTORY = 100

export type TileSetMode = 'setup' | 'select' | 'paint'
type PaintProp = 'collision' | 'movement' | 'probability' | 'z' | 'modulate' | `data:${string}`
interface Rect { x0: number; y0: number; x1: number; y1: number }
/** Whether a tile of `size` cells at `at` lies on the picture. */
const fitsAtlas = (at: Point, size: { w: number; h: number }, cols: number, rows: number) => at.x + size.w <= cols && at.y + size.h <= rows
const norm = (r: Rect) => ({ x: Math.min(r.x0, r.x1), y: Math.min(r.y0, r.y1), w: Math.abs(r.x1 - r.x0) + 1, h: Math.abs(r.y1 - r.y0) + 1 })

interface Props {
  tileset: TilesetData
  width: number
  height: number
  mode: TileSetMode
  onSave: (patch: TilesetMetaPatch) => Promise<{ ok: boolean; error?: string }>
}

interface State {
  atlas: TileAtlas
  tiles: Record<string, TileData>
  /** undefined = every size */
  cellSizes: CellSize[] | undefined
}

const SETUP_GUIDE = (
  <div className="flex flex-col gap-1.5">
    <b>Setting up the atlas</b>
    <span>Like Godot's atlas source: say how big one tile is in the picture and how far apart they are. A tile fills the cell it is painted on: 16 px tiles are drawn twice as big on 32 px cells and at their own size on 16 px ones.</span>
    <span><b>Cell sizes</b> says which TileMaps the tileset is listed for while painting.</span>
    <span>Drag over cells on the picture and press <b>Merge into one tile</b> to make a big tile (a 2×2 tree, a 3×3 house): it is painted from one cell and drawn up and to the right from there. <b>Split</b> undoes it.</span>
    <span>Custom data layers are shared by every tileset: give a tile a value in Select or Paint and the game reads it wherever the tile is painted (<code>ground</code> is the kind of ground: On Terrain, wild encounters).</span>
  </div>
)
const SELECT_GUIDE = (
  <div className="flex flex-col gap-1.5">
    <b>A tile's data</b>
    <span>Click a tile to edit what it is, like Godot's TileData: where and how it draws, how often the brush picks it, its collision, animation, custom data and alternative tiles (flipped, turned or tinted copies of it).</span>
  </div>
)
const PAINT_GUIDE = (
  <div className="flex flex-col gap-1.5">
    <b>Painting a property</b>
    <span>Pick a property and its value, then click or drag over tiles to give it to all of them. Right-click clears it. The picture shows every tile's value.</span>
  </div>
)

export function TileSetEditor({ tileset, width, height, mode, onSave }: Props) {
  const [state, setState] = useState<State>(() => ({ atlas: tileset.atlas ?? DEFAULT_ATLAS, tiles: tileset.tiles ?? {}, cellSizes: tileset.cellSizes }))
  const stateRef = useRef(state)
  stateRef.current = state
  const history = useRef<{ past: State[]; future: State[] }>({ past: [], future: [] })
  const [, bump] = useState(0)
  const [error, setError] = useState('')
  const [rect, setRect] = useState<Rect | null>(null)
  const [picked, setPicked] = useState<Point | null>(null)
  const [hover, setHover] = useState<Point | null>(null)
  const [prop, setProp] = useState<PaintProp>('collision')
  const [value, setValue] = useState<TileDataValue>('full')
  const [movement, setMovement] = useState<TileMovement>(DEFAULT_TILE_MOVEMENT.slope)
  const settings = useTilesetSettings()
  const layers = useMemo(() => dataLayersOf(settings), [settings])
  const { atlas, tiles, cellSizes } = state

  // ── history and saving ──
  const begin = useCallback(() => {
    history.current.past = [...history.current.past.slice(-HISTORY + 1), stateRef.current]
    history.current.future = []
    bump((n) => n + 1)
  }, [])
  const live = useCallback((fn: (s: State) => State) => setState((prev) => fn(prev)), [])
  const change = useCallback((fn: (s: State) => State) => {
    begin()
    live(fn)
  }, [begin, live])
  const undo = () => {
    const past = history.current.past
    if (past.length === 0) return
    history.current.future = [stateRef.current, ...history.current.future]
    history.current.past = past.slice(0, -1)
    setState(past[past.length - 1])
  }
  const redo = () => {
    const [next, ...rest] = history.current.future
    if (!next) return
    history.current.past = [...history.current.past, stateRef.current]
    history.current.future = rest
    setState(next)
  }
  const saved = useRef(state)
  const save = useRef(onSave)
  // A queue, so an undo writes what is pending before it takes anything back (lib/saveQueue.ts).
  const [queue] = useState(() => createSaveQueue({ delayMs: SAVE_DELAY }))
  save.current = onSave
  const patchOf = (s: State, prev: State): TilesetMetaPatch => ({
    ...(s.atlas !== prev.atlas ? { atlas: isDefaultAtlas(s.atlas) ? null : s.atlas } : {}),
    ...(s.tiles !== prev.tiles ? { tiles: Object.keys(s.tiles).length ? s.tiles : null } : {}),
    ...(s.cellSizes !== prev.cellSizes ? { cellSizes: s.cellSizes ?? null } : {}),
  })
  useEffect(() => {
    // the map editor's drawings and the previews follow at once
    patchTilesetLook(tileset.fileName, state.atlas, state.tiles)
    if (state === saved.current) return
    queue.schedule('tileset', () => {
      if (stateRef.current === saved.current) return
      const patch = patchOf(stateRef.current, saved.current)
      saved.current = stateRef.current
      return save.current(patch).then((r) => setError(r.ok ? '' : r.error ?? 'Could not save'))
    })
  }, [state, tileset.fileName, queue])
  useEffect(() => () => {
    void queue.flushAll()
  }, [queue])

  // ── geometry of the shown picture (every tile 32 units wide) ──
  const scale = atlasScale(atlas)
  const { cols, rows } = atlasGrid(atlas, width, height)
  const shownW = width * scale.x
  const shownH = height * scale.y
  const box = (x: number, y: number, size = { w: 1, h: 1 }) => {
    const r = atlasRect(atlas, x, y, size)
    return { x: r.x * scale.x, y: r.y * scale.y, w: r.w * scale.x, h: r.h * scale.y }
  }
  const zoomRef = useRef(1)
  const overlay = useRef<HTMLDivElement>(null)
  const cellOf = (e: { clientX: number; clientY: number }): Point | null => {
    const r = overlay.current?.getBoundingClientRect()
    if (!r) return null
    const c = atlasCellAt(atlas, (e.clientX - r.left) / zoomRef.current / scale.x, (e.clientY - r.top) / zoomRef.current / scale.y)
    return c && c.x < cols && c.y < rows ? c : null
  }

  // ── painting a property ──
  const layerOf = (p: PaintProp): CustomDataLayer | undefined => (p.startsWith('data:') ? layers.find((l) => `data:${l.name}` === p) : undefined)
  const paintPatch = (data: TileData | undefined, clear: boolean): Partial<TileData> => {
    if (prop === 'collision') return { collision: clear || value !== 'full' ? undefined : 'full' }
    if (prop === 'movement') return { movement: clear ? undefined : movement }
    if (prop === 'probability') return { probability: clear ? undefined : Number(value) }
    if (prop === 'z') return { z: clear ? undefined : Number(value) }
    if (prop === 'modulate') return { modulate: clear || !value ? undefined : String(value) }
    const layer = layerOf(prop)
    if (!layer) return {}
    const next = { ...(data?.data ?? {}) }
    if (clear || value === '' || value === undefined) delete next[layer.name]
    else next[layer.name] = value
    return { data: Object.keys(next).length ? next : undefined }
  }
  const paintAt = (c: Point, clear: boolean) =>
    live((s) => {
      const owner = tileOwnerAt(s.tiles, c.x, c.y)
      return { ...s, tiles: patchTileData(s.tiles, owner.x, owner.y, paintPatch(owner.data, clear)) }
    })

  const onMouseDown = (e: React.MouseEvent) => {
    const c = cellOf(e)
    if (!c) return
    if (mode === 'select') {
      if (e.button !== 0) return
      const owner = tileOwnerAt(tiles, c.x, c.y)
      setPicked({ x: owner.x, y: owner.y })
      return
    }
    if (mode === 'setup') {
      if (e.button !== 0) return
      setRect({ x0: c.x, y0: c.y, x1: c.x, y1: c.y })
      trackWindowDrag({
        move: (m) => {
          const at = cellOf(m)
          if (at) setRect((r) => (r ? { ...r, x1: at.x, y1: at.y } : r))
        },
        up: () => undefined,
      })
      return
    }
    // paint: one history step per stroke
    const clear = e.button === 2
    begin()
    paintAt(c, clear)
    let last = tileKey(c.x, c.y)
    trackWindowDrag({
      move: (m) => {
        const at = cellOf(m)
        if (!at || tileKey(at.x, at.y) === last) return
        last = tileKey(at.x, at.y)
        paintAt(at, clear)
      },
      up: () => undefined,
    })
  }

  // ── setup ──
  const sel = rect ? norm(rect) : null
  const selOwner = sel && sel.w === 1 && sel.h === 1 ? tileOwnerAt(tiles, sel.x, sel.y) : null
  const isBig = !!(selOwner?.data?.size || (sel && tiles[tileKey(sel.x, sel.y)]?.size && sel.w === sizeOf(tiles[tileKey(sel.x, sel.y)]).w && sel.h === sizeOf(tiles[tileKey(sel.x, sel.y)]).h))
  const splitAt = selOwner?.data?.size ? selOwner : sel && tiles[tileKey(sel.x, sel.y)]?.size ? { x: sel.x, y: sel.y } : null
  const setAtlas = (fn: (a: TileAtlas) => TileAtlas) => change((s) => ({ ...s, atlas: cleanAtlas(fn(s.atlas)) }))

  // ── the tile picked in Select ──
  const pickedData = picked ? tiles[tileKey(picked.x, picked.y)] : undefined
  const patchPicked = (patch: Partial<TileData>) => {
    if (!picked) return
    change((s) => ({ ...s, tiles: patchTileData(s.tiles, picked.x, picked.y, patch) }))
  }
  const liveTileset = useMemo(() => ({ dataUrl: tileset.dataUrl, fileName: tileset.fileName, tiles }), [tileset.dataUrl, tileset.fileName, tiles])

  const toolbar = (
    <>
      <IconButton title="Undo" aria-label="Undo" disabled={history.current.past.length === 0} onClick={undo}><Undo2 /></IconButton>
      <IconButton title="Redo" aria-label="Redo" disabled={history.current.future.length === 0} onClick={redo}><Redo2 /></IconButton>
      <InfoTip label="How it works" width={320}>{mode === 'setup' ? SETUP_GUIDE : mode === 'select' ? SELECT_GUIDE : PAINT_GUIDE}</InfoTip>
      <span className="ed-hint">{cols}×{rows} tiles of {atlas.tileSize.w}×{atlas.tileSize.h} px</span>
    </>
  )

  return (
    <DetailSplit
      data-testid="tileset-editor"
      sidePage={mode}
      side={
        <>
          {mode === 'setup' && (
            <>
              <Card title="Atlas" info="Godot's atlas source: the size of one tile in the picture, the empty border and the gap between tiles.">
                <PairField label="Tile size" info="One tile in the picture's pixels. 16 px tiles are drawn twice as big on 32 px cells, at their own size on 16 px ones.">
                  <NumberField aria-label="Tile width" unit="w" min={1} max={1024} integer value={atlas.tileSize.w} onCommit={(w) => setAtlas((a) => ({ ...a, tileSize: { ...a.tileSize, w } }))} />
                  <NumberField aria-label="Tile height" unit="h" min={1} max={1024} integer value={atlas.tileSize.h} onCommit={(h) => setAtlas((a) => ({ ...a, tileSize: { ...a.tileSize, h } }))} />
                </PairField>
                <PairField label="Margins" info="Empty pixels left of and above the first tile.">
                  <NumberField aria-label="Margin x" unit="x" min={0} max={256} integer value={atlas.margin.x} onCommit={(x) => setAtlas((a) => ({ ...a, margin: { ...a.margin, x } }))} />
                  <NumberField aria-label="Margin y" unit="y" min={0} max={256} integer value={atlas.margin.y} onCommit={(y) => setAtlas((a) => ({ ...a, margin: { ...a.margin, y } }))} />
                </PairField>
                <PairField label="Separation" info="Empty pixels between two tiles.">
                  <NumberField aria-label="Separation x" unit="x" min={0} max={256} integer value={atlas.separation.x} onCommit={(x) => setAtlas((a) => ({ ...a, separation: { ...a.separation, x } }))} />
                  <NumberField aria-label="Separation y" unit="y" min={0} max={256} integer value={atlas.separation.y} onCommit={(y) => setAtlas((a) => ({ ...a, separation: { ...a.separation, y } }))} />
                </PairField>
                <Field label="Cell sizes" info="The TileMaps this tileset is listed for in the map editor's Tiles and Terrains tabs, by the size of their cells. What is painted already stays as it is.">
                  <CellSizeChecks value={cellSizes} onChange={(sizes) => change((s) => ({ ...s, cellSizes: cleanCellSizes(sizes) }))} />
                </Field>
              </Card>

              <Card title="Big tiles" info="Drag over cells on the picture first. A big tile is one tile: painted from one cell, drawn up and to the right from there (trees, houses, tall cliff pieces).">
                <span className="ed-hint" data-testid="setup-selection">{sel ? `${sel.w}×${sel.h} cells from ${sel.x}, ${sel.y}` : 'No cells selected'}</span>
                <div className="flex gap-1.5">
                  <EdButton size="sm" className="flex-1" disabled={!sel || (sel.w === 1 && sel.h === 1) || isBig} onClick={() => sel && change((s) => ({ ...s, tiles: mergeTiles(s.tiles, sel.x, sel.y, sel.w, sel.h) }))} title="Make the selected cells one tile (drag over them on the picture first)">
                    <Combine /> Merge into one tile
                  </EdButton>
                  <EdButton size="sm" disabled={!splitAt} onClick={() => splitAt && change((s) => ({ ...s, tiles: mergeTiles(s.tiles, splitAt.x, splitAt.y, 1, 1) }))} title="Make the big tile single cells again">
                    <Scissors /> Split
                  </EdButton>
                </div>
              </Card>

              <CustomDataLayers />
            </>
          )}

          {mode === 'select' && (
            picked ? (
              <TileInspector
                key={tileKey(picked.x, picked.y)}
                tileset={liveTileset}
                at={picked}
                data={pickedData}
                layers={layers}
                cols={cols}
                rows={rows}
                onPatch={patchPicked}
              />
            ) : (
              <div className="ed-empty">Click a tile on the picture.</div>
            )
          )}

          {mode === 'paint' && (
            <PaintControls layers={layers} prop={prop} value={value} onProp={(p, v) => { setProp(p); setValue(v) }} onValue={setValue} movement={movement} onMovement={setMovement} />
          )}
        </>
      }
    >
      <ZoomPane width={shownW} height={shownH} hint={false} toolbar={toolbar}>
        {(zoom) => {
          zoomRef.current = zoom
          const Z = (b: { x: number; y: number; w: number; h: number }) => ({ x: b.x * zoom, y: b.y * zoom, width: b.w * zoom, height: b.h * zoom })
          return (
            <div className="relative" style={{ width: shownW * zoom, height: shownH * zoom }}>
              <img src={tileset.dataUrl} alt={tileset.name} width={shownW * zoom} height={shownH * zoom} draggable={false} style={{ imageRendering: 'pixelated' }} />
              <svg className="pointer-events-none absolute inset-0" width={shownW * zoom} height={shownH * zoom} data-testid="tileset-overlay" aria-hidden>
                {Array.from({ length: cols * rows }, (_, i) => {
                  const x = i % cols
                  const y = Math.floor(i / cols)
                  if (tileOwnerAt(tiles, x, y).x !== x || tileOwnerAt(tiles, x, y).y !== y) return null
                  return <rect key={i} {...Z(box(x, y, sizeOf(tiles[tileKey(x, y)])))} fill="none" stroke="rgba(0,0,0,.35)" />
                })}
                {Object.entries(tiles).map(([key, d]) => {
                  const at = parseTileKey(key)
                  if (!at) return null
                  const b = Z(box(at.x, at.y, sizeOf(d)))
                  return (
                    <g key={key} data-tile={key}>
                      {d.size && <rect {...b} fill="none" stroke="#7dd3fc" strokeWidth={2} data-testid="big-tile-outline" />}
                      {mode === 'paint' && <PaintOverlay prop={prop} data={d} b={b} zoom={zoom} />}
                      {mode !== 'paint' && d.movement && <MovementMark movement={d.movement} box={{ x: b.x, y: b.y, w: b.width, h: b.height }} />}
                      {mode !== 'paint' && d.collision && <rect x={b.x + 2} y={b.y + 2} width={6} height={6} fill="#ef4444" />}
                      {mode !== 'paint' && d.animation && <circle cx={b.x + b.width - 5} cy={b.y + 5} r={3} fill="#a855f7" />}
                    </g>
                  )
                })}
                {hover && <rect {...Z(box(tileOwnerAt(tiles, hover.x, hover.y).x, tileOwnerAt(tiles, hover.x, hover.y).y, sizeOf(tileOwnerAt(tiles, hover.x, hover.y).data)))} fill="rgba(250,204,21,.12)" stroke="#facc15" />}
                {mode === 'select' && picked && <rect {...Z(box(picked.x, picked.y, sizeOf(pickedData)))} fill="none" stroke="#3b82f6" strokeWidth={3} data-testid="picked-tile" />}
                {mode === 'select' && picked && <AnimationFrames data={pickedData} at={picked} cols={cols} rows={rows} place={(c) => Z(box(c.x, c.y, sizeOf(pickedData)))} />}
                {mode === 'setup' && sel && <rect {...Z(box(sel.x, sel.y, { w: sel.w, h: sel.h }))} fill="rgba(59,130,246,.18)" stroke="#3b82f6" strokeWidth={2} />}
              </svg>
              <div
                ref={overlay}
                className={cn('absolute inset-0', mode === 'paint' ? 'cursor-crosshair' : 'cursor-cell')}
                data-testid="tileset-canvas"
                onMouseDown={onMouseDown}
                onMouseMove={(e) => setHover(cellOf(e))}
                onMouseLeave={() => setHover(null)}
                onContextMenu={(e) => e.preventDefault()}
              />
            </div>
          )
        }}
      </ZoomPane>
      {error && <p role="alert" className="text-destructive">{error}</p>}
    </DetailSplit>
  )
}

// ── Paint ─────────────────────────────────────────────────────────────────────────────────────────

function PaintControls({ layers, prop, value, onProp, onValue, movement, onMovement }: { movement: TileMovement; onMovement: (m: TileMovement) => void; layers: CustomDataLayer[]; prop: PaintProp; value: TileDataValue; onProp: (p: PaintProp, v: TileDataValue) => void; onValue: (v: TileDataValue) => void }) {
  const options = [
    { value: 'collision' as PaintProp, label: 'Physics: collision', group: 'Tile' },
    { value: 'movement' as PaintProp, label: 'Movement', group: 'Tile' },
    { value: 'probability' as PaintProp, label: 'Probability', group: 'Tile' },
    { value: 'z' as PaintProp, label: 'Z index', group: 'Tile' },
    { value: 'modulate' as PaintProp, label: 'Modulate', group: 'Tile' },
    ...layers.map((l) => ({ value: `data:${l.name}` as PaintProp, label: `${l.name} (${l.type})`, group: 'Custom data' })),
  ]
  const layer = prop.startsWith('data:') ? layers.find((l) => `data:${l.name}` === prop) : undefined
  const defaults: Record<string, TileDataValue> = { collision: 'full', probability: 0.5, z: 1, modulate: '#ff8080', movement: '' }
  const pick = (p: PaintProp) => {
    const l = p.startsWith('data:') ? layers.find((x) => `data:${x.name}` === p) : undefined
    onProp(p, l ? (l.type === 'bool' ? true : l.type === 'string' ? '' : 0) : defaults[p])
  }
  return (
    <div className="flex flex-col gap-3" data-testid="paint-controls">
      <SectionTitle info="Pick a property and its value, then click or drag over tiles. Right-click clears it.">Paint</SectionTitle>
      <Field label="Property" stack>
        <Select<PaintProp> aria-label="Paint property" value={prop} options={options} onChange={pick} />
      </Field>
      <Field label="Value" stack>
        {prop === 'collision' ? (
          <Segmented<string> aria-label="Collision value" value={String(value)} onChange={onValue} options={[{ value: 'full', label: 'Solid' }, { value: 'none', label: 'None' }]} />
        ) : prop === 'movement' ? (
          <TileMovementFields value={movement} onChange={(m) => m && onMovement(m)} allowNone={false} />
        ) : prop === 'modulate' ? (
          <ColorField aria-label="Modulate value" value={String(value)} onChange={onValue} />
        ) : prop === 'probability' || prop === 'z' || layer?.type === 'int' || layer?.type === 'float' ? (
          <NumberField aria-label="Paint value" size="xs" step={prop === 'probability' || layer?.type === 'float' ? 0.1 : 1} integer={prop === 'z' || layer?.type === 'int'} value={Number(value) || 0} onCommit={onValue} />
        ) : layer?.type === 'bool' ? (
          <Checkbox aria-label="Paint value" checked={value === true} onChange={onValue} label={value === true ? 'true' : 'false'} />
        ) : (
          <TextField aria-label="Paint value" value={String(value)} placeholder={layer?.name === GROUND_LAYER ? 'tall grass, water, sand…' : 'value'} onCommit={onValue} />
        )}
      </Field>
    </div>
  )
}

/** What a painted property looks like on a tile of the picture. */
function PaintOverlay({ prop, data, b, zoom }: { prop: PaintProp; data: TileData; b: { x: number; y: number; width: number; height: number }; zoom: number }) {
  const text = (t: string) => (
    <text x={b.x + b.width / 2} y={b.y + b.height / 2 + 4} textAnchor="middle" fontSize={Math.max(9, Math.min(13, 11 * zoom))} fill="white" stroke="black" strokeWidth={2.5} paintOrder="stroke" fontFamily="ui-monospace, monospace">{t}</text>
  )
  if (prop === 'collision') {
    if (data.collision === 'full') return <rect {...b} fill="rgba(239,68,68,.35)" stroke="#ef4444" data-testid="collision-full" />
    if (data.collision) {
      const k = b.width / (CELL * sizeOf(data).w)
      return <>{data.collision.polygons.map((p, i) => <polygon key={i} points={p.map((q) => `${b.x + q.x * k},${b.y + q.y * k}`).join(' ')} fill="rgba(239,68,68,.35)" stroke="#ef4444" />)}</>
    }
    return null
  }
  if (prop === 'movement') return data.movement ? <MovementMark movement={data.movement} box={{ x: b.x, y: b.y, w: b.width, h: b.height }} /> : null
  if (prop === 'probability') return data.probability !== undefined ? text(`×${data.probability}`) : null
  if (prop === 'z') return data.z ? text(`z${data.z}`) : null
  if (prop === 'modulate') return data.modulate ? <rect x={b.x + 3} y={b.y + 3} width={10} height={10} fill={data.modulate} stroke="black" /> : null
  const v = data.data?.[prop.slice(5)]
  return v !== undefined ? text(String(v).slice(0, 8)) : null
}

/** The frames of the picked tile's animation on the picture, numbered in the order they play; red = past the picture. */
function AnimationFrames({ data, at, cols, rows, place }: { data: TileData | undefined; at: Point; cols: number; rows: number; place: (cell: Point) => { x: number; y: number; width: number; height: number } }) {
  const size = sizeOf(data)
  return (
    <g data-testid="animation-frames">
      {animationCells(data, at.x, at.y).map((c, i) => {
        const b = place(c)
        const color = fitsAtlas(c, size, cols, rows) ? '#a855f7' : '#ef4444'
        const label = String(i + 1)
        const w = 6 + label.length * 7
        return (
          <g key={i} data-frame={i + 1}>
            {i > 0 && <rect x={b.x + 1.5} y={b.y + 1.5} width={b.width - 3} height={b.height - 3} fill={color} fillOpacity={0.14} stroke={color} strokeWidth={2} />}
            <rect x={b.x + 2} y={b.y + b.height - 15} width={w} height={13} rx={3} fill={color} />
            <text x={b.x + 2 + w / 2} y={b.y + b.height - 5} textAnchor="middle" fontSize={11} fontWeight={600} fill="white" fontFamily="ui-monospace, monospace">{label}</text>
          </g>
        )
      })}
    </g>
  )
}

// ── Custom data layers (project-wide) ─────────────────────────────────────────────────────────────

/** A layer's row: its name, its type, a button. */
const DATA_ROW = 'grid h-row grid-cols-[minmax(0,1fr)_88px_24px] items-center gap-1.5 text-ed-body'

function CustomDataLayers() {
  const settings = useTilesetSettings()
  const [name, setName] = useState('')
  const { ask, box } = useAskDelete()
  const taken = dataLayersOf(settings).some((l) => l.name === name.trim())
  const add = () => {
    const n = name.trim()
    if (!n || taken) return
    updateTilesetSettings((s) => ({ ...s, customData: [...s.customData, { name: n, type: 'string' }] }))
    setName('')
  }
  const setType = (i: number, type: CustomDataType) => updateTilesetSettings((s) => ({ ...s, customData: s.customData.map((l, j) => (j === i ? { ...l, type } : l)) }))
  const remove = (i: number) => updateTilesetSettings((s) => ({ ...s, customData: s.customData.filter((_, j) => j !== i) }))
  return (
    <Card title="Custom data layers" data-testid="custom-data-layers" info="Godot's custom data layers, for every tileset of the project: a name and a type. Give tiles values in Select or Paint; the game reads them where the tiles are painted (scripts: game.map.tileData). ground is built in: the kind of ground (On Terrain, wild encounters).">
      <ul className="flex flex-col gap-1" aria-label="Custom data layers">
        <li className={DATA_ROW}>
          <code className="truncate">{GROUND_LAYER}</code>
          <span className="truncate px-2 font-mono text-muted-foreground">string</span>
          <Lock className="mx-auto h-3 w-3 text-muted-foreground/70" aria-label="Built in"><title>Built in: every project has it</title></Lock>
        </li>
        {settings.customData.map((l, i) => (
          <li key={l.name} className={DATA_ROW}>
            <code className="truncate" title={l.name}>{l.name}</code>
            <Select<CustomDataType> aria-label={`${l.name} type`} value={l.type} options={CUSTOM_DATA_TYPES.map((t) => ({ value: t }))} onChange={(t) => setType(i, t)} />
            <IconButton tone="danger" title={`Delete ${l.name}`} aria-label={`Delete ${l.name}`} onClick={() => ask({ name: l.name, text: 'The values tiles have in it are not read any more.', confirm: () => remove(i) })}><Trash2 /></IconButton>
          </li>
        ))}
      </ul>
      {box}
      <div className="flex items-center gap-1.5 border-t border-border/40 pt-2">
        <input className="ed-input min-w-0 flex-1" aria-label="New data layer name" placeholder="New layer, e.g. footsteps" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
        <EdButton size="sm" title={taken ? `There is a layer called ${name.trim()} already` : 'Add data layer'} aria-label="Add data layer" disabled={!name.trim() || taken} onClick={add}><Plus /> Add</EdButton>
      </div>
    </Card>
  )
}

// ── Select: one tile's data ───────────────────────────────────────────────────────────────────────

function TileInspector({ tileset, at, data, layers, cols, rows, onPatch }: { cols: number; rows: number; tileset: Pick<TilesetData, 'dataUrl' | 'tiles' | 'fileName'>; at: Point; data: TileData | undefined; layers: CustomDataLayer[]; onPatch: (patch: Partial<TileData>) => void }) {
  const size = sizeOf(data)
  const anim = data?.animation
  const time = useAnimationClock(!!anim)
  const outside = animationCells(data, at.x, at.y).filter((c) => !fitsAtlas(c, size, cols, rows)).length
  const setAnim = (patch: Partial<TileAnimation> | null) => onPatch({ animation: patch === null ? undefined : { ...(anim ?? { frames: 2, columns: 0, fps: 6, mode: 'loop' }), ...patch } })
  const alts = data?.alternatives ?? []
  const addAlt = (alt: Omit<TileAlternative, 'id'>) => onPatch({ alternatives: [...alts, { id: nextAlternativeId(data), ...alt }] })
  const patchAlt = (id: number, patch: Partial<TileAlternative>) =>
    onPatch({ alternatives: alts.map((a) => (a.id === id ? (Object.fromEntries(Object.entries({ ...a, ...patch }).filter(([, v]) => v !== undefined && v !== false && v !== '')) as unknown as TileAlternative) : a)) })
  const removeAlt = (id: number) => onPatch({ alternatives: alts.filter((a) => a.id !== id).length ? alts.filter((a) => a.id !== id) : undefined })
  const setData = (name: string, v: TileDataValue | undefined) => {
    const next = { ...(data?.data ?? {}) }
    if (v === undefined || v === '') delete next[name]
    else next[name] = v
    onPatch({ data: Object.keys(next).length ? next : undefined })
  }
  // by file name, so the drawing uses this tileset's atlas (16 px tiles, margins) and its tile data
  const tile = { tilesetId: tileset.fileName, x: at.x, y: at.y }
  return (
    <div className="flex flex-col gap-2" data-testid="tile-inspector">
      <div className="flex items-center gap-2">
        <TileCanvas tileset={tileset} tile={tile} size={48} timeMs={time} version={data} className="rounded-sm border border-border/60" />
        <div className="flex flex-col">
          <span className="font-medium">Tile {at.x}, {at.y}</span>
          <span className="ed-hint">{size.w}×{size.h} cell{size.w * size.h === 1 ? '' : 's'}</span>
        </div>
      </div>

      <Card title="Rendering" collapsible defaultOpen openKey="tileset.rendering">
        <TextureOriginField tileset={tileset} tile={tile} data={data} timeMs={time} onChange={(o) => onPatch({ origin: o.x || o.y ? o : undefined })} />
        <Field label="Modulate" info="Tints the tile (white = as drawn).">
          <ColorField aria-label="Tile modulate" allowEmpty value={data?.modulate ?? ''} onChange={(c) => onPatch({ modulate: c || undefined })} />
        </Field>
        <Field label="Z index" info="Its order inside its layer: higher draws over the other tiles of the layer.">
          <NumberField aria-label="Tile z index" size="xs" integer value={data?.z ?? 0} onCommit={(z) => onPatch({ z: z || undefined })} />
        </Field>
        <Field label="Y-sort origin" info="While its layer y-sorts: where it sorts with the characters, in map pixels from the bottom of its cell (+ = lower, - = higher). A tree sorts by its trunk: 0.">
          <NumberField aria-label="Tile y-sort origin" size="xs" value={data?.ySortOrigin ?? 0} onCommit={(v) => onPatch({ ySortOrigin: v || undefined })} />
        </Field>
      </Card>

      <Card title="Probability" collapsible defaultOpen openKey="tileset.probability" info="How often the brush picks it among tiles that fit as well (random painting and terrains): 1 = as often as the others, 0 = only when nothing else fits.">
        <NumberField aria-label="Tile probability" size="xs" min={0} max={1000} step={0.1} value={data?.probability ?? 1} onCommit={(p) => onPatch({ probability: p === 1 ? undefined : p })} />
      </Card>

      <Card title="Physics" collapsible defaultOpen openKey="tileset.physics" info="Godot's physics layer: what of the tile blocks the player wherever it is painted (unless its layer's Collision is off).">
        <CollisionEditor tileset={tileset} tile={tile} size={size} collision={data?.collision} onChange={(collision) => onPatch({ collision })} />
      </Card>

      <Card title="Movement" collapsible defaultOpen openKey="tileset.movement" info={MOVEMENT_INFO}>
        <TileMovementFields value={data?.movement} onChange={(movement) => onPatch({ movement })} />
      </Card>

      <Card title="Animation" collapsible defaultOpen openKey="tileset.animation" info="Godot's atlas animation: frame 1 is this tile, the next frames are the tiles to its right (wrapping every Columns frames to the next row). The picture shows them numbered in purple; red = past its edge.">
        {anim ? (
          <div className="flex flex-col gap-1.5">
            <Field label="Frames"><NumberField aria-label="Animation frames" size="xs" min={2} max={256} integer value={anim.frames} onCommit={(frames) => setAnim({ frames })} /></Field>
            <Field label="Columns" info="Frames in a row of the picture; 0 = all in one row."><NumberField aria-label="Animation columns" size="xs" min={0} max={256} integer value={anim.columns} onCommit={(columns) => setAnim({ columns })} /></Field>
            <Field label="Speed" info="Frames per second."><NumberField aria-label="Animation fps" size="xs" min={0.1} max={60} step={0.5} value={anim.fps} onCommit={(fps) => setAnim({ fps })} /></Field>
            <Field label="Mode" info="Loop: every painted cell shows the same frame. Random: each cell starts at another frame (water that does not pulse in step).">
              <Select aria-label="Animation mode" value={anim.mode} options={TILE_ANIMATION_MODES.map((m) => ({ value: m, label: m === 'loop' ? 'Loop' : 'Random start' }))} onChange={(mode) => setAnim({ mode })} />
            </Field>
            {outside > 0 && <span role="alert" className="text-ed-label text-destructive">{outside} frame{outside === 1 ? ' is' : 's are'} past the picture&apos;s edge.</span>}
            <EdButton size="sm" variant="danger" onClick={() => setAnim(null)}><Trash2 /> No animation</EdButton>
          </div>
        ) : (
          <EdButton size="sm" onClick={() => setAnim({})}><Plus /> Animate</EdButton>
        )}
      </Card>

      <Card title="Custom data" collapsible defaultOpen openKey="tileset.customdata" info="The tile's values of the custom data layers (Setup). The game reads them where the tile is painted.">
        <div className="flex flex-col gap-1.5">
          {layers.map((l) => (
            <DataField key={l.name} layer={l} value={data?.data?.[l.name]} onChange={(v) => setData(l.name, v)} />
          ))}
        </div>
      </Card>

      <Card title={`Alternatives${alts.length ? ` (${alts.length})` : ''}`} collapsible defaultOpen openKey="tileset.alternatives" info="Godot's alternative tiles: the same picture flipped, turned or tinted. Pick one under the Tileset panel's atlas to paint it.">
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap gap-1">
            <EdButton size="sm" onClick={() => addAlt({ flipH: true })} title="Add a copy flipped left-right"><FlipHorizontal2 /> Flip H</EdButton>
            <EdButton size="sm" onClick={() => addAlt({ flipV: true })} title="Add a copy flipped upside down"><FlipVertical2 /> Flip V</EdButton>
            <EdButton size="sm" onClick={() => addAlt({ transpose: true, flipH: true })} title="Add a copy turned 90° clockwise"><RotateCw /> Turn 90°</EdButton>
            <EdButton size="sm" onClick={() => addAlt({ modulate: '#c0c0ff' })} title="Add a tinted copy"><Plus /> Tinted</EdButton>
          </div>
          {alts.map((a) => (
            <div key={a.id} className="flex flex-wrap items-center gap-1.5 rounded-md border border-border/50 p-1" data-testid="alternative-row">
              <TileCanvas tileset={tileset} tile={{ ...tile, alt: a.id }} size={28} version={data} />
              <span className="ed-hint w-4">{a.id}</span>
              <Checkbox aria-label={`Alternative ${a.id} flip H`} checked={!!a.flipH} onChange={(v) => patchAlt(a.id, { flipH: v })} label="H" />
              <Checkbox aria-label={`Alternative ${a.id} flip V`} checked={!!a.flipV} onChange={(v) => patchAlt(a.id, { flipV: v })} label="V" />
              <Checkbox aria-label={`Alternative ${a.id} transpose`} checked={!!a.transpose} onChange={(v) => patchAlt(a.id, { transpose: v })} label="T" title="Transpose: swap x and y (with a flip, a 90° turn)" />
              <ColorField aria-label={`Alternative ${a.id} modulate`} allowEmpty value={a.modulate ?? ''} onChange={(c) => patchAlt(a.id, { modulate: c || undefined })} />
              <IconButton title={`Delete alternative ${a.id}`} aria-label={`Delete alternative ${a.id}`} onClick={() => removeAlt(a.id)}><Trash2 /></IconButton>
            </div>
          ))}
        </div>
      </Card>
    </div>
  )
}

function DataField({ layer, value, onChange }: { layer: CustomDataLayer; value: TileDataValue | undefined; onChange: (v: TileDataValue | undefined) => void }) {
  const label = `${layer.name} value`
  return (
    <Field label={layer.name}>
      <div className="flex items-center gap-1">
        {layer.type === 'bool' ? (
          <Checkbox aria-label={label} checked={value === true} onChange={(v) => onChange(v ? true : undefined)} />
        ) : layer.type === 'string' ? (
          <TextField aria-label={label} value={value === undefined ? '' : String(value)} placeholder={layer.name === GROUND_LAYER ? 'tall grass, water…' : '—'} onCommit={(v) => onChange(v.trim() || undefined)} />
        ) : (
          <NumberField aria-label={label} size="xs" integer={layer.type === 'int'} step={layer.type === 'float' ? 0.1 : 1} value={typeof value === 'number' ? value : 0} onCommit={(v) => onChange(v)} />
        )}
        {value !== undefined && layer.type !== 'bool' && <IconButton title={`Clear ${layer.name}`} aria-label={`Clear ${layer.name}`} onClick={() => onChange(undefined)}><Trash2 /></IconButton>}
      </div>
    </Field>
  )
}

// ── Physics: the collision of a tile ──────────────────────────────────────────────────────────────

/** Every tile is shown this big (its longer side), whatever its size. */
const EDIT_SIZE = 160

/**
 * A tile's collision, like Godot's physics layer editor: None, Solid (the whole cell) or polygons drawn on the tile. Click
 * adds a point to the polygon being drawn, drag moves a point, right-click removes one.
 */
export function CollisionEditor({ tileset, tile, size, collision, onChange }: { tileset: Pick<TilesetData, 'dataUrl' | 'tiles'>; tile: { tilesetId: string; x: number; y: number }; size: { w: number; h: number }; collision: TileCollision | undefined; onChange: (c: TileCollision | undefined) => void }) {
  const kind = collision === 'full' ? 'full' : collision ? 'polygon' : 'none'
  const polys = collision && collision !== 'full' ? collision.polygons : []
  const W = size.w * CELL
  const H = size.h * CELL
  const k = EDIT_SIZE / Math.max(W, H)
  const svg = useRef<SVGSVGElement>(null)
  const [drawing, setDrawing] = useState<TilePolygon>([])
  const point = (e: { clientX: number; clientY: number }): Point => {
    const r = svg.current?.getBoundingClientRect()
    const x = r ? (e.clientX - r.left) / k : 0
    const y = r ? (e.clientY - r.top) / k : 0
    return { x: Math.max(0, Math.min(W, Math.round(x))), y: Math.max(0, Math.min(H, Math.round(y))) }
  }
  const commit = (next: TilePolygon[]) => onChange(next.length ? { polygons: next } : undefined)
  const dragPoint = (pi: number, qi: number) => (e: React.MouseEvent) => {
    e.stopPropagation()
    if (e.button === 2) {
      const next = polys.map((p, i) => (i === pi ? p.filter((_, j) => j !== qi) : p)).filter((p) => p.length >= 3)
      return commit(next)
    }
    let last = polys
    trackWindowDrag({
      move: (m) => {
        const q = point(m)
        last = last.map((p, i) => (i === pi ? p.map((v, j) => (j === qi ? q : v)) : p))
        commit(last)
      },
      up: () => undefined,
    })
  }
  const onDown = (e: React.MouseEvent) => {
    if (kind !== 'polygon' || e.button !== 0) return
    const next = [...drawing, point(e)]
    setDrawing(next)
  }
  const finish = () => {
    if (drawing.length >= 3) commit([...polys, drawing])
    setDrawing([])
  }
  return (
    <div className="flex flex-col gap-1.5" data-testid="collision-editor">
      <Segmented<string>
        aria-label="Tile collision"
        value={kind}
        onChange={(v) => {
          setDrawing([])
          if (v === 'none') onChange(undefined)
          else if (v === 'full') onChange('full')
          else onChange({ polygons: [[{ x: 0, y: H / 2 }, { x: W, y: H / 2 }, { x: W, y: H }, { x: 0, y: H }]] })
        }}
        options={[{ value: 'none', label: 'None' }, { value: 'full', label: 'Solid' }, { value: 'polygon', label: 'Polygon' }]}
      />
      {/* the tile shows without a collision too, so the card keeps its height from tile to tile */}
      <div className="relative self-start" style={{ width: W * k, height: H * k }}>
        <TileCanvas tileset={tileset} tile={tile} size={Math.max(W, H) * k} className="absolute left-0 top-0" />
        <svg ref={svg} className={cn('absolute left-0 top-0', kind === 'polygon' && 'cursor-crosshair')} width={W * k} height={H * k} onMouseDown={onDown} onDoubleClick={finish} onContextMenu={(e) => e.preventDefault()} data-testid="collision-canvas">
          {kind === 'full' && <rect x={0} y={0} width={W * k} height={H * k} fill="rgba(239,68,68,.35)" stroke="#ef4444" />}
          {polys.map((p, pi) => (
            <g key={pi}>
              <polygon points={p.map((q) => `${q.x * k},${q.y * k}`).join(' ')} fill="rgba(239,68,68,.35)" stroke="#ef4444" />
              {p.map((q, qi) => <circle key={qi} cx={q.x * k} cy={q.y * k} r={4} fill="white" stroke="#ef4444" className="cursor-move" onMouseDown={dragPoint(pi, qi)} />)}
            </g>
          ))}
          {drawing.length > 0 && <polyline points={drawing.map((q) => `${q.x * k},${q.y * k}`).join(' ')} fill="none" stroke="#facc15" strokeDasharray="3 2" />}
          {drawing.map((q, i) => <circle key={`d${i}`} cx={q.x * k} cy={q.y * k} r={3} fill="#facc15" />)}
        </svg>
      </div>
      {kind === 'polygon' && (
        <div className="flex flex-wrap items-center gap-1">
          <EdButton size="sm" disabled={drawing.length < 3} onClick={finish} title="Close the polygon being drawn (or double-click)">Close polygon</EdButton>
          <EdButton size="sm" onClick={() => { setDrawing([]); commit([]) }} title="Remove every polygon">Clear</EdButton>
          <span className="ed-hint">{drawing.length ? `${drawing.length} points: click on, double-click to close` : 'Click to draw a new polygon; drag points; right-click removes one'}</span>
        </div>
      )}
    </div>
  )
}
