// Database › Tilesets › a tileset › Terrains (docs/tilesets.md "Using it"): the tileset's terrain sets (autotile sets), their terrains, and
// the labels of each tile, painted on the picture. Saves as you work (a moment after the last change); Undo / Redo cover the
// session. Tiles are labelled by hand, part by part, like Tiled's terrain sets and Godot's peering bits (hovering a tile shows
// its parts as shapes; the canvas's info icon is the guide). The Patterns column lists every tile the set needs and the
// missing ones; a picked pattern labels the tiles you click as it.

import { useAskDelete } from '../ui/InlineConfirm'
import { createSaveQueue } from '@/lib/saveQueue'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowDownToLine, ArrowUp, BoxSelect, Paintbrush, PaintBucket, Plus, Redo2, Stamp, Trash2, Undo2, X } from 'lucide-react'
import type { TilesetData } from '@/types/editor'
import { trackWindowDrag } from '@/lib/windowDrag'
import { cn } from '@/lib/utils'
import {
  AUTOTILE_MODES,
  AUTOTILE_MODE_LABELS,
  addTerrain,
  freeName,
  labelTile,
  moveTerrain,
  newAutotileSet,
  partsOfMode,
  removeTerrain,
  removeTiles,
  setTileWeight,
  terrainSwatchTile,
  tileAt,
  updateTerrain,
  type AutotileMode,
  type AutotilePart,
  type AutotileSet,
  type Cell,
} from '../../../../../shared/autotile'
import { TILE_SIZE } from '../../../../../shared/engine/constants'
import { DEFAULT_ATLAS, atlasCellAt, atlasGrid, atlasRect, atlasScale, parseTileKey, sizeOf, type TileData } from '../../../../../shared/tileset'
import { partAt } from '@/lib/autotileLabel'
import { hangWalls, wallsDrawnUp } from '@/lib/autotileWalls'
import { patchTilesetLook } from '@/lib/tileDraw'
import { applyPattern, autotilePatterns, type AutotilePattern } from '@/lib/autotilePatterns'
import { useViewActiveRef } from '@/lib/viewActive'
import { PartShapes, PatternIcon } from './AutotileShapes'
import { Badge, EdButton, Field, IconButton, InfoTip, NumberField, Segmented, SectionTitle, TextField } from '../ui/controls'
import { ColorField, Select } from '../ui/fields'
import { Tree, TreeLeafRow, TreeRowButton } from '../ui/tree'
import { TileSwatch } from '../ui/TileSwatch'
import { ZoomPane } from '../ui/ZoomPane'

const T = TILE_SIZE
const SAVE_DELAY = 350
const HISTORY = 100

type Tool = 'label' | 'select'
interface TileRect { x0: number; y0: number; x1: number; y1: number }
const cellsIn = (r: TileRect): Cell[] => {
  const out: Cell[] = []
  for (let y = Math.min(r.y0, r.y1); y <= Math.max(r.y0, r.y1); y++) for (let x = Math.min(r.x0, r.x1); x <= Math.max(r.x0, r.x1); x++) out.push({ x, y })
  return out
}

const MODE_INFO =
  'Godot\'s terrain set modes. Match corners and sides: each tile has its own terrain in the middle and looks at all 8 neighbours (the 47-tile blob set; ground drawn over another layer, cliffs). Match sides: the middle and the 4 sides (16 tiles; one-tile-wide paths, rivers, fences). Match corners: the 4 corners only (16 tiles for two terrains; blends such as grass↔path drawn across the tile). The first terrain of a Match corners set is its background.'
/** The labelling guide behind the canvas's info icon. */
const LABEL_GUIDE = (
  <div className="flex flex-col gap-1.5" data-testid="label-guide">
    <b>Labelling tiles</b>
    <span>A label says which terrain one part of a tile shows. The brush on the map picks the tile whose labels match what the neighbours need, so label what you see.</span>
    <ol className="ml-4 list-decimal space-y-1">
      <li>Pick a terrain on the left (add one with + first) and keep the <b>Label</b> tool.</li>
      <li>Move over a tile: its parts come up as shapes, the square in the middle, the sides and the corners around it. The ringed one is the part you would label. Match corners sets have 4 corners; Match sides sets the 4 sides and the middle; Match corners and sides all 9.</li>
      <li>Click every part of the tile that shows the terrain. Drag to label many parts in one go; <b>Shift</b>+click labels the whole tile.</li>
      <li>Leave the other parts empty: empty means "not this terrain". In a Corners set label every corner instead, with the background terrain where the other one is not.</li>
      <li>Do the same for every tile of the set. A pond's top edge, say: the middle, left, right and the bottom row are Water, the top row stays empty.</li>
    </ol>
    <span><b>Patterns</b> (right) shows every tile the set needs: the tile that fits, or a red box where one is missing. Pick one and click a tile on the picture to label it that way at once (Esc stops).</span>
    <span><b>Right-click</b> clears a part; <b>Shift</b>+right-click takes the tile out of the set.</span>
    <span><b>Select</b>: drag over tiles to <b>Fill</b> them with the terrain (solid tiles and their variants), set their <b>Probability</b> (how often one of equal tiles is picked) or take them out.</span>
    <span>Undo / Redo cover your changes; everything saves as you go.</span>
  </div>
)

interface Props {
  tileset: TilesetData
  width: number
  height: number
  onSave: (sets: AutotileSet[]) => Promise<{ ok: boolean; error?: string }>
  /** Stores the tiles' data (the texture origin of tall edges). */
  onSaveTiles: (tiles: Record<string, TileData>) => Promise<{ ok: boolean; error?: string }>
}

export function AutotileEditor({ tileset, width, height, onSave, onSaveTiles }: Props) {
  const [sets, setSets] = useState<AutotileSet[]>(() => tileset.autotiles ?? [])
  const setsRef = useRef(sets)
  setsRef.current = sets
  const history = useRef<{ past: AutotileSet[][]; future: AutotileSet[][] }>({ past: [], future: [] })
  const [, bump] = useState(0)
  const [setId, setSetId] = useState<string | null>(() => tileset.autotiles?.[0]?.id ?? null)
  const set = sets.find((s) => s.id === setId) ?? sets[0] ?? null
  const [terrainId, setTerrainId] = useState<string | null>(() => tileset.autotiles?.[0]?.terrains[0]?.id ?? null)
  const terrain = set?.terrains.find((t) => t.id === terrainId) ?? null
  const [tool, setTool] = useState<Tool>('label')
  const [selection, setSelection] = useState<TileRect | null>(null)
  const [hover, setHover] = useState<{ x: number; y: number; part: AutotilePart | null } | null>(null)
  const [error, setError] = useState('')
  const { ask, box } = useAskDelete()
  /** The pattern the next clicks label tiles as, and the one under the pointer in the list (its tiles light up). */
  const [stamp, setStamp] = useState<AutotilePattern | null>(null)
  const [peekKey, setPeekKey] = useState<string | null>(null)
  const [missingOnly, setMissingOnly] = useState(false)
  const patterns = useMemo(() => (set ? autotilePatterns(set) : []), [set])
  const peek = peekKey ? patterns.flatMap((g) => g.patterns).find((p) => p.key === peekKey) ?? null : null
  // Tall edges that would cover the row above when painted (lib/autotileWalls.ts), and the tiles before they were hung.
  const walls = useMemo(() => (set ? wallsDrawnUp(set, tileset.tiles ?? {}) : []), [set, tileset.tiles])
  const [beforeHang, setBeforeHang] = useState<Record<string, TileData> | null>(null)
  const saveTiles = (tiles: Record<string, TileData>) => {
    patchTilesetLook(tileset.fileName, tileset.atlas ?? DEFAULT_ATLAS, tiles) // painted maps follow at once
    void onSaveTiles(tiles).then((r) => setError(r.ok ? '' : r.error ?? 'Could not save'))
  }
  const shownRef = useViewActiveRef()
  useEffect(() => {
    if (!stamp) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && shownRef.current) setStamp(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [stamp, shownRef])

  // ── changes, history and saving ──
  /** A step of history before a change (a drag is one step: `begin` once, then `live` changes). */
  const begin = useCallback(() => {
    history.current.past = [...history.current.past.slice(-HISTORY + 1), setsRef.current]
    history.current.future = []
    bump((n) => n + 1)
  }, [])
  const live = useCallback((fn: (sets: AutotileSet[]) => AutotileSet[]) => setSets((prev) => fn(prev)), [])
  const change = useCallback((fn: (sets: AutotileSet[]) => AutotileSet[]) => {
    begin()
    live(fn)
  }, [begin, live])
  const onSet = (id: string, fn: (s: AutotileSet) => AutotileSet) => (list: AutotileSet[]) => list.map((s) => (s.id === id ? fn(s) : s))
  const undo = () => {
    const past = history.current.past
    if (past.length === 0) return
    history.current.future = [setsRef.current, ...history.current.future]
    history.current.past = past.slice(0, -1)
    setSets(past[past.length - 1])
  }
  const redo = () => {
    const [next, ...rest] = history.current.future
    if (!next) return
    history.current.past = [...history.current.past, setsRef.current]
    history.current.future = rest
    setSets(next)
  }

  const saved = useRef(sets)
  const save = useRef(onSave)
  // A queue, so an undo writes what is pending before it takes anything back (lib/saveQueue.ts).
  const [queue] = useState(() => createSaveQueue({ delayMs: SAVE_DELAY }))
  save.current = onSave
  useEffect(() => {
    if (sets === saved.current) return
    queue.schedule('autotiles', () => {
      if (setsRef.current === saved.current) return
      saved.current = setsRef.current
      return save.current(setsRef.current).then((r) => setError(r.ok ? '' : r.error ?? 'Could not save'))
    })
  }, [sets, queue])
  // Leaving the page saves what is pending.
  useEffect(() => () => {
    void queue.flushAll()
  }, [queue])

  // ── sets and terrains ──
  const addSet = () => {
    const id = crypto.randomUUID().slice(0, 8)
    change((list) => [...list, newAutotileSet(id, freeName('Terrain set', list.map((s) => s.name)), 'blob')])
    setSetId(id)
    setTerrainId(null)
  }
  const removeSet = (id: string) => {
    change((list) => list.filter((s) => s.id !== id))
    if (set?.id === id) setSetId(null)
  }
  const pickSet = (id: string) => {
    setStamp(null)
    setSetId(id)
    setTerrainId(sets.find((s) => s.id === id)?.terrains[0]?.id ?? null)
  }
  const newTerrain = () => {
    if (!set) return
    const made = addTerrain(set, set.terrains.length === 0 ? 'Grass' : 'Terrain')
    change(onSet(set.id, () => made.set))
    setTerrainId(made.id)
  }

  // ── the canvas ──
  const zoomRef = useRef(1)
  const overlay = useRef<HTMLDivElement>(null)
  // The picture is shown with every tile 32 units wide (16 px art twice as big), cut by the tileset's atlas.
  const atlas = tileset.atlas ?? DEFAULT_ATLAS
  const scale = atlasScale(atlas)
  const { cols: columns, rows } = atlasGrid(atlas, width, height)
  const shownW = width * scale.x
  const shownH = height * scale.y
  /** Left / top of atlas column / row in shown units (zoom 1). */
  const cellLeft = (x: number) => atlasRect(atlas, x, 0).x * scale.x
  const cellTop = (y: number) => atlasRect(atlas, 0, y).y * scale.y
  const at = (e: { clientX: number; clientY: number }) => {
    const r = overlay.current?.getBoundingClientRect()
    if (!r || !set) return null
    const px = (e.clientX - r.left) / zoomRef.current
    const py = (e.clientY - r.top) / zoomRef.current
    const cell = atlasCellAt(atlas, px / scale.x, py / scale.y)
    if (!cell || cell.x >= columns || cell.y >= rows) return null
    const { x, y } = cell
    return { x, y, part: partAt(set.mode, px - cellLeft(x), py - cellTop(y), T) }
  }

  /** Labels (or clears) what the pointer is on: one part, or the whole tile with Shift. */
  const labelAt = (hit: { x: number; y: number; part: AutotilePart | null }, clear: boolean, whole: boolean) => {
    if (!set) return
    if (clear && whole) return live(onSet(set.id, (s) => removeTiles(s, [hit]))) // Shift+right-click: out of the set
    const parts = whole ? partsOfMode(set.mode) : hit.part ? [hit.part] : []
    live(onSet(set.id, (s) => parts.reduce((acc, p) => labelTile(acc, hit.x, hit.y, p, clear ? null : terrain?.id ?? null), s)))
  }

  const onMouseDown = (e: React.MouseEvent) => {
    if (e.button === 1) return // the middle button pans the view
    e.stopPropagation()
    e.preventDefault()
    const hit = at(e)
    if (!hit || !set) return
    if (stamp && e.button === 0) {
      // A picked pattern: the tiles clicked (or dragged over) are labelled as it.
      setError('')
      begin()
      live(onSet(set.id, (s) => applyPattern(s, hit.x, hit.y, stamp)))
      let tile = `${hit.x},${hit.y}`
      trackWindowDrag({
        move: (m) => {
          const h = at(m)
          if (!h || `${h.x},${h.y}` === tile) return
          tile = `${h.x},${h.y}`
          live(onSet(set.id, (s) => applyPattern(s, h.x, h.y, stamp)))
        },
      })
      return
    }
    if (tool === 'select') {
      if (e.button !== 0) return
      setSelection({ x0: hit.x, y0: hit.y, x1: hit.x, y1: hit.y })
      trackWindowDrag({ move: (m) => { const h = at(m); if (h) setSelection((s) => (s ? { ...s, x1: h.x, y1: h.y } : s)) } })
      return
    }
    const clear = e.button === 2
    if (!clear && !terrain) {
      setError(set.terrains.length ? 'Pick a terrain on the left first.' : 'Add a terrain on the left first.')
      return
    }
    setError('')
    const whole = e.shiftKey
    begin()
    labelAt(hit, clear, whole)
    let last = `${hit.x},${hit.y},${hit.part}`
    trackWindowDrag({
      move: (m) => {
        const h = at(m)
        if (!h || `${h.x},${h.y},${h.part}` === last) return
        last = `${h.x},${h.y},${h.part}`
        labelAt(h, clear, whole)
      },
      endButton: e.button,
    })
  }

  const selected = useMemo(() => (selection ? cellsIn(selection) : []), [selection])
  const selectedInSet = set ? selected.filter((c) => tileAt(set, c.x, c.y)) : []
  const weights = [...new Set(selectedInSet.map((c) => tileAt(set!, c.x, c.y)?.weight ?? 1))]

  const hoverTile = hover && set ? tileAt(set, hover.x, hover.y) : undefined
  const total = patterns.reduce((n, g) => n + g.patterns.length, 0)
  const missing = patterns.reduce((n, g) => n + g.missing, 0)
  const nameOf = (id: string) => set?.terrains.find((t) => t.id === id)?.name ?? id
  const colourOf = (id: string) => set?.terrains.find((t) => t.id === id)?.color ?? '#888'
  return (
    // Three columns (sets and terrains, the picture, the patterns) that wrap under each other on a narrow page.
    <div className="flex min-h-[460px] flex-[1_0_auto] flex-wrap gap-4" data-testid="autotile-editor">
      {/* sets and terrains */}
      <div className="flex w-56 shrink-0 flex-col gap-3">
        <div className="flex flex-col gap-1">
          <SectionTitle
            info="A terrain set (Godot) is a group of tiles of this tileset that join each other: its terrains (Grass, Path, Water...) and, for each tile, the terrain on its corners, sides and middle (its peering bits). The map editor paints a set's terrains from the TileMap panel's Terrains tab."
            actions={<IconButton title="New terrain set" aria-label="New terrain set" onClick={addSet}><Plus /></IconButton>}
          >
            Terrain sets
          </SectionTitle>
          {sets.length === 0 ? (
            <span className="ed-hint">No terrain sets yet.</span>
          ) : (
            <Tree label="Terrain sets">
              {sets.map((s) => (
                <TreeLeafRow
                  key={s.id}
                  flat
                  depth={0}
                  name={s.name}
                  sub={AUTOTILE_MODE_LABELS[s.mode]}
                  selected={s.id === set?.id}
                  onClick={() => pickSet(s.id)}
                  actions={<TreeRowButton title={`Delete ${s.name}`} danger onClick={() => ask({ name: s.name, text: 'Its terrains and labels go with it; painted tiles stay.', confirm: () => removeSet(s.id) })}><Trash2 /></TreeRowButton>}
                />
              ))}
            </Tree>
          )}
          {box}
        </div>

        {set && (
          <>
            <Field label="Name" stack><TextField aria-label="Set name" value={set.name} onCommit={(name) => name.trim() && change(onSet(set.id, (s) => ({ ...s, name: name.trim() })))} /></Field>
            <Field label="Mode" stack info={MODE_INFO}>
              <Select<AutotileMode>
                aria-label="Terrain set mode"
                value={set.mode}
                options={AUTOTILE_MODES.map((m) => ({ value: m, label: AUTOTILE_MODE_LABELS[m] }))}
                onChange={(mode) => { setStamp(null); change(onSet(set.id, (s) => ({ ...s, mode }))) }}
              />
            </Field>

            <div className="flex flex-col gap-1">
              <SectionTitle
                info="Pick a terrain to label tiles with it. Every terrain gets a colour for the labels; the arrow moves a terrain up (in a Corners set the first one is the background a rim on empty cells blends into)."
                actions={<IconButton title="New terrain" aria-label="New terrain" onClick={newTerrain}><Plus /></IconButton>}
              >
                Terrains
              </SectionTitle>
              {set.terrains.length === 0 ? (
                <span className="ed-hint">No terrains yet.</span>
              ) : (
                <Tree label="Terrains">
                  {set.terrains.map((t, i) => {
                    const swatch = terrainSwatchTile(set, t.id)
                    return (
                      <TreeLeafRow
                        key={t.id}
                        flat
                        depth={0}
                        name={t.name}
                        icon={
                          <span className="flex items-center gap-1">
                            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: t.color }} />
                            <TileSwatch tileset={tileset} x={swatch?.x} y={swatch?.y} size={18} />
                          </span>
                        }
                        badges={set.mode === 'corners' && i === 0 ? <Badge title="A rim drawn on empty cells blends into this terrain">background</Badge> : undefined}
                        selected={t.id === terrain?.id}
                        onClick={() => setTerrainId(t.id)}
                        actions={
                          <>
                            {i > 0 && <TreeRowButton title={`Move ${t.name} up`} onClick={() => change(onSet(set.id, (s) => moveTerrain(s, t.id, i - 1)))}><ArrowUp /></TreeRowButton>}
                            <TreeRowButton title={`Delete ${t.name} (its labels go too)`} danger onClick={() => ask({ name: t.name, text: 'Its labels go with it; painted tiles stay.', confirm: () => change(onSet(set.id, (s) => removeTerrain(s, t.id))) })}><Trash2 /></TreeRowButton>
                          </>
                        }
                      />
                    )
                  })}
                </Tree>
              )}
            </div>

            {terrain && (
              <Field label="Terrain" stack info="Its name, and the colour of its labels on the picture (the map never shows it).">
                <div className="flex items-center gap-1">
                  <ColorField aria-label="Terrain colour" value={terrain.color} onChange={(color) => change(onSet(set.id, (s) => updateTerrain(s, terrain.id, { color })))} />
                  <TextField aria-label="Terrain name" value={terrain.name} onCommit={(name) => change(onSet(set.id, (s) => updateTerrain(s, terrain.id, { name })))} />
                </div>
              </Field>
            )}
          </>
        )}
      </div>

      {/* the picture with the labels */}
      <div className="flex min-h-[380px] min-w-[300px] flex-1 basis-[360px] flex-col gap-2">
        {set ? (
          <ZoomPane
            width={shownW}
            height={shownH}
            hint={false}
            toolbar={
              <>
                <Segmented<Tool>
                  aria-label="Autotile tool"
                  value={tool}
                  onChange={(t) => { setTool(t); setSelection(null); setStamp(null) }}
                  options={[
                    { value: 'label', icon: <Paintbrush className="h-3.5 w-3.5" />, label: 'Label', title: 'Label the parts of tiles with the picked terrain' },
                    { value: 'select', icon: <BoxSelect className="h-3.5 w-3.5" />, label: 'Select', title: 'Select tiles: fill them with the terrain, set their probability, take them out' },
                  ]}
                />
                <IconButton title="Undo" aria-label="Undo" disabled={history.current.past.length === 0} onClick={undo}><Undo2 /></IconButton>
                <IconButton title="Redo" aria-label="Redo" disabled={history.current.future.length === 0} onClick={redo}><Redo2 /></IconButton>
                <InfoTip label="How to label tiles" width={340}>{LABEL_GUIDE}</InfoTip>
                {stamp ? (
                  <span className="flex items-center gap-1 rounded-md border border-primary/60 bg-primary/15 py-0.5 pl-1 pr-0.5 text-ed-body" data-testid="stamp-chip" title="Click tiles on the picture to label them as this pattern (Esc stops)">
                    <Stamp className="h-3.5 w-3.5" />
                    <PatternIcon mode={set.mode} center={stamp.center} bits={stamp.bits} terrains={set.terrains} size={16} />
                    Click tiles
                    <IconButton title="Stop (Esc)" aria-label="Stop labelling as the pattern" onClick={() => setStamp(null)}><X /></IconButton>
                  </span>
                ) : (
                  tool === 'label' && terrain && (
                    <span className="ed-hint flex items-center gap-1" data-testid="label-terrain">
                      <span className="h-2.5 w-2.5 rounded-full" style={{ background: terrain.color }} />
                      {terrain.name}
                    </span>
                  )
                )}
              </>
            }
          >
            {(zoom) => {
              zoomRef.current = zoom
              const S = T * zoom
              const X = (x: number) => cellLeft(x) * zoom
              const Y = (y: number) => cellTop(y) * zoom
              return (
                <div className="relative" style={{ width: shownW * zoom, height: shownH * zoom }}>
                  <img src={tileset.dataUrl} alt={tileset.name} width={shownW * zoom} height={shownH * zoom} draggable={false} style={{ imageRendering: 'pixelated' }} />
                  <svg className="pointer-events-none absolute inset-0" width={shownW * zoom} height={shownH * zoom} data-testid="autotile-labels" aria-hidden>
                    {Array.from({ length: columns }, (_, i) => <line key={`c${i}`} x1={X(i) + 0.5} x2={X(i) + 0.5} y1={0} y2={shownH * zoom} stroke="rgba(0,0,0,.35)" />)}
                    {Array.from({ length: rows }, (_, i) => <line key={`r${i}`} y1={Y(i) + 0.5} y2={Y(i) + 0.5} x1={0} x2={shownW * zoom} stroke="rgba(0,0,0,.35)" />)}
                    {set.tiles.map((t) => (
                      <g key={`${t.x},${t.y}`} data-tile={`${t.x},${t.y}`}>
                        <rect x={X(t.x) + 1} y={Y(t.y) + 1} width={S - 2} height={S - 2} fill="none" stroke="rgba(255,255,255,.55)" strokeDasharray="3 2" />
                        <PartShapes mode={set.mode} tile={t} terrains={set.terrains} x={X(t.x)} y={Y(t.y)} size={S} opacity={0.45} />
                        {t.weight !== undefined && S >= 40 && (
                          <text x={X(t.x) + S - 2} y={Y(t.y) + S - 2} textAnchor="end" fontSize={10} fill="white" stroke="black" strokeWidth={2.5} paintOrder="stroke" fontFamily="ui-monospace, monospace">×{t.weight}</text>
                        )}
                      </g>
                    ))}
                    {walls.map((key) => {
                      const at = parseTileKey(key)
                      return at && <rect key={`w${key}`} x={X(at.x) + 1} y={Y(at.y) + 1} width={S - 2} height={S * sizeOf(tileset.tiles?.[key]).h - 2} fill="none" stroke="#fbbf24" strokeWidth={2} data-testid="wall-outline" />
                    })}
                    {/* the tiles that fit the pattern under the pointer in the list */}
                    {peek?.tiles.map((t) => <rect key={`p${t.x},${t.y}`} x={X(t.x) + 1} y={Y(t.y) + 1} width={S - 2} height={S - 2} fill="none" stroke="#22c55e" strokeWidth={3} data-testid="pattern-fit" />)}
                    {/* the tile under the pointer: its parts come up (Godot's peering bits), the one you would label ringed */}
                    {hover && tool === 'label' && (
                      <g data-testid="hover-parts">
                        <rect x={X(hover.x)} y={Y(hover.y)} width={S} height={S} fill="rgba(0,0,0,.2)" stroke="#facc15" />
                        {stamp ? (
                          <PartShapes mode={set.mode} tile={stamp} terrains={set.terrains} x={X(hover.x)} y={Y(hover.y)} size={S} all opacity={0.6} />
                        ) : (
                          <PartShapes mode={set.mode} tile={hoverTile ?? { bits: {} }} terrains={set.terrains} x={X(hover.x)} y={Y(hover.y)} size={S} all hot={hover.part} hotColor={terrain?.color} opacity={0.55} />
                        )}
                      </g>
                    )}
                    {selection && (
                      <rect
                        x={X(Math.min(selection.x0, selection.x1))}
                        y={Y(Math.min(selection.y0, selection.y1))}
                        width={X(Math.max(selection.x0, selection.x1)) + S - X(Math.min(selection.x0, selection.x1))}
                        height={Y(Math.max(selection.y0, selection.y1)) + S - Y(Math.min(selection.y0, selection.y1))}
                        fill="rgba(59,130,246,.18)"
                        stroke="#3b82f6"
                        strokeWidth={2}
                      />
                    )}
                  </svg>
                  <div
                    ref={overlay}
                    className={cn('absolute inset-0', stamp ? 'cursor-copy' : tool === 'label' ? 'cursor-crosshair' : 'cursor-cell')}
                    data-testid="autotile-canvas"
                    onMouseDown={onMouseDown}
                    onMouseMove={(e) => setHover(at(e))}
                    onMouseLeave={() => setHover(null)}
                    onContextMenu={(e) => e.preventDefault()}
                  />
                </div>
              )
            }}
          </ZoomPane>
        ) : (
          <div className="ed-empty">Make a set with + to start.</div>
        )}

        {error && <p role="alert" className="text-destructive">{error}</p>}

        {(walls.length > 0 || beforeHang) && (
          <div className="flex flex-wrap items-center gap-2" data-testid="walls-notice">
            {walls.length > 0 ? (
              <>
                <span className="text-ed-body text-amber-400">
                  {walls.length} tall edge{walls.length === 1 ? '' : 's'} cover{walls.length === 1 ? 's' : ''} the row above when painted
                </span>
                <InfoTip label="About tall edges" width={300}>
                  A big tile draws up from the cell it is painted on. A cliff edge is the other way around: its top cell belongs on the painted cell and the wall below it, or the edges cover the tiles above and the inner corners no longer meet. Hanging them sets their texture origin (Select › Rendering) one cell down for every extra cell. They are ringed in amber on the picture.
                </InfoTip>
                <EdButton size="sm" onClick={() => { setBeforeHang(tileset.tiles ?? {}); saveTiles(hangWalls(tileset.tiles ?? {}, walls)) }}><ArrowDownToLine /> Hang them below</EdButton>
              </>
            ) : (
              beforeHang && (
                <>
                  <span className="text-ed-body text-emerald-400">The tall edges hang below their cell now</span>
                  <EdButton size="sm" onClick={() => { saveTiles(beforeHang); setBeforeHang(null) }}><Undo2 /> Put back</EdButton>
                </>
              )
            )}
          </div>
        )}

        {set && tool === 'select' && selected.length > 0 && (
          <div className="flex flex-wrap items-center gap-2" data-testid="autotile-selection">
            <span className="ed-hint">
              {selected.length} tile{selected.length === 1 ? '' : 's'} selected, {selectedInSet.length} in the set
            </span>
            <EdButton size="sm" disabled={!terrain} onClick={() => change(onSet(set.id, (s) => selected.reduce((acc, c) => partsOfMode(s.mode).reduce((a, p) => labelTile(a, c.x, c.y, p, terrain?.id ?? null), acc), s)))} title={terrain ? `Label every part of these tiles ${terrain.name} (full tiles and their variants)` : 'Pick a terrain first'}>
              <PaintBucket /> Fill with {terrain?.name ?? 'terrain'}
            </EdButton>
            {selectedInSet.length > 0 && (
              <>
                <label className="ed-hint flex items-center gap-1" title="How often these tiles are picked among the tiles that fit equally well (1 = as often as the others, 0 = only when nothing else fits)">
                  Probability
                  <NumberField aria-label="Tile probability" size="xs" min={0} max={1000} step={0.5} value={weights.length === 1 ? weights[0] : 1} onCommit={(w) => change(onSet(set.id, (s) => setTileWeight(s, selectedInSet, w)))} />
                </label>
                <EdButton size="sm" variant="danger" onClick={() => change(onSet(set.id, (s) => removeTiles(s, selectedInSet)))}>
                  <X /> Remove from set
                </EdButton>
              </>
            )}
          </div>
        )}
      </div>

      {/* every tile the set needs: what fits, what is missing */}
      {set && (
        <div className="flex max-h-[720px] w-64 shrink-0 flex-col gap-2" data-testid="autotile-patterns">
          <SectionTitle info="Every tile this set can ask for. A tile of yours that fits shows in its place (a number = that many variants); a red box is missing, and the brush makes do with the closest tile there. Pick one, then click a tile on the picture to label it as the pattern. Hovering one lights up its tiles on the picture.">
            Patterns
          </SectionTitle>
          <div className="flex items-center gap-2">
            <span className={cn('text-ed-body', missing > 0 ? 'text-amber-400' : 'text-emerald-400')} data-testid="patterns-summary">
              {total === 0 ? 'Add a terrain first' : missing === 0 ? `All ${total} tiles there` : `${missing} of ${total} missing`}
            </span>
            <Segmented<'all' | 'missing'>
              aria-label="Patterns shown"
              className="ml-auto"
              value={missingOnly ? 'missing' : 'all'}
              onChange={(v) => setMissingOnly(v === 'missing')}
              options={[
                { value: 'all', label: 'All', title: 'Every pattern' },
                { value: 'missing', label: 'Missing', title: 'Only the patterns no tile fits yet' },
              ]}
            />
          </div>
          <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pr-1" onMouseLeave={() => setPeekKey(null)}>
            {patterns.map((g) => {
              const shown = missingOnly ? g.patterns.filter((p) => p.tiles.length === 0) : g.patterns
              return (
                <div key={g.key} className="flex flex-col gap-1" role="group" aria-label={g.terrains.map(nameOf).join(' and ')}>
                  <div className="flex items-center gap-1 text-ed-label text-muted-foreground">
                    {g.terrains.map((id, i) => (
                      <span key={id} className="flex items-center gap-1">
                        {i > 0 && <span>+</span>}
                        <span className="h-2 w-2 rounded-full" style={{ background: colourOf(id) }} />
                        {nameOf(id)}
                      </span>
                    ))}
                    <span className={cn('ml-auto', g.missing ? 'text-amber-400' : 'text-emerald-400')}>{g.missing ? `${g.missing} missing` : 'complete'}</span>
                  </div>
                  {shown.length === 0 ? (
                    <span className="ed-hint">Nothing missing.</span>
                  ) : (
                    <div className="flex flex-wrap gap-1">
                      {shown.map((p) => {
                        const fit = p.tiles[0]
                        const picked = stamp?.key === p.key
                        return (
                          <button
                            key={p.key}
                            type="button"
                            aria-pressed={picked}
                            aria-label={fit ? `Pattern with ${p.tiles.length} tile${p.tiles.length === 1 ? '' : 's'}` : 'Missing pattern'}
                            title={fit ? `${p.tiles.length} tile${p.tiles.length === 1 ? '' : 's'} fit${p.tiles.length === 1 ? 's' : ''}: click, then click a tile to label it this way too` : 'Missing: click, then click the tile on the picture that looks like this'}
                            data-missing={fit ? undefined : 'true'}
                            className={cn(
                              'relative rounded-sm border p-px',
                              picked ? 'border-primary ring-2 ring-primary' : fit ? 'border-sidebar-border hover:border-foreground/60' : 'border-dashed border-red-500/80 hover:border-red-400'
                            )}
                            onMouseEnter={() => setPeekKey(p.key)}
                            onClick={() => { setStamp(picked ? null : p); setTool('label'); setSelection(null) }}
                          >
                            {fit ? <TileSwatch tileset={tileset} x={fit.x} y={fit.y} size={32} /> : <PatternIcon mode={set.mode} center={p.center} bits={p.bits} terrains={set.terrains} size={32} />}
                            {p.tiles.length > 1 && <span className="absolute bottom-0 right-0 rounded-sm bg-black/70 px-0.5 font-mono text-[9px] leading-tight text-white">{p.tiles.length}</span>}
                          </button>
                        )
                      })}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
