// Database › Tilesets › a tileset › Autotiles (docs/autotiles.md "Using it"): the tileset's autotile sets, their terrains, and
// the labels of each tile, painted on the picture. Saves as you work (a moment after the last change); Undo / Redo cover the
// session. Label from pixels sorts the parts of the selected tiles into two colours and labels them in one go.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowUp, BoxSelect, Paintbrush, PaintBucket, Plus, Redo2, Trash2, Undo2, Wand2, X } from 'lucide-react'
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
import { applyPixelLabels, isClear, labelFromPixels, partAt, partRect, rgbaHex, type PixelImage, type PixelLabels } from '@/lib/autotileLabel'
import { Badge, EdButton, Field, IconButton, InfoTip, NumberField, Segmented, SectionTitle, TextField } from '../ui/controls'
import { ColorField, Select } from '../ui/fields'
import { Tree, TreeLeafRow, TreeRowButton } from '../ui/tree'
import { TileSwatch } from '../ui/TileSwatch'
import { ZoomPane } from '../ui/ZoomPane'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'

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
  'Corners and sides: each tile has its own terrain in the middle and looks at all 8 neighbours (the 47-tile set; ground drawn over another layer, cliffs). Sides: the middle and the 4 sides (16 tiles; one-tile-wide paths, rivers, fences). Corners: the 4 corners only (16 tiles for two terrains; blends such as grass↔path drawn across the tile). The first terrain of a Corners set is its background.'
const CANVAS_INFO =
  'Label: pick a terrain on the left, then click or drag over the parts of the tiles (the corners, the sides and, except in Corners sets, the middle); Shift+click labels the whole tile. Right-click clears a part (Shift+right-click takes the tile out of the set). Select: drag over tiles, then label them from their pixels, set their weight (how often a tile is picked among equal ones) or take them out. Saved as you go.'

/** The pixels of a picture (for Label from pixels), read once per picture. */
function loadPixels(url: string): Promise<PixelImage> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      const canvas = document.createElement('canvas')
      canvas.width = img.naturalWidth
      canvas.height = img.naturalHeight
      const ctx = canvas.getContext('2d')
      if (!ctx) return reject(new Error('No 2D canvas'))
      ctx.drawImage(img, 0, 0)
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height)
      resolve({ width: data.width, height: data.height, data: data.data })
    }
    img.onerror = () => reject(new Error('The picture could not be read'))
    img.src = url
  })
}

interface Props {
  tileset: TilesetData
  width: number
  height: number
  onSave: (sets: AutotileSet[]) => Promise<{ ok: boolean; error?: string }>
}

export function AutotileEditor({ tileset, width, height, onSave }: Props) {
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
  const [pixels, setPixels] = useState<PixelLabels | null>(null)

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
  save.current = onSave
  useEffect(() => {
    if (sets === saved.current) return
    const timer = setTimeout(() => {
      saved.current = sets
      void save.current(sets).then((r) => setError(r.ok ? '' : r.error ?? 'Could not save'))
    }, SAVE_DELAY)
    return () => clearTimeout(timer)
  }, [sets])
  // Leaving the page saves what is pending.
  useEffect(() => () => {
    if (setsRef.current !== saved.current) void save.current(setsRef.current)
  }, [])

  // ── sets and terrains ──
  const addSet = () => {
    const id = crypto.randomUUID().slice(0, 8)
    change((list) => [...list, newAutotileSet(id, freeName('Autotiles', list.map((s) => s.name)), 'blob')])
    setSetId(id)
    setTerrainId(null)
  }
  const removeSet = (id: string) => {
    change((list) => list.filter((s) => s.id !== id))
    if (set?.id === id) setSetId(null)
  }
  const pickSet = (id: string) => {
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
  const columns = Math.floor(width / T)
  const rows = Math.floor(height / T)
  const at = (e: { clientX: number; clientY: number }) => {
    const r = overlay.current?.getBoundingClientRect()
    if (!r || !set) return null
    const px = (e.clientX - r.left) / zoomRef.current
    const py = (e.clientY - r.top) / zoomRef.current
    const x = Math.floor(px / T)
    const y = Math.floor(py / T)
    if (x < 0 || y < 0 || x >= columns || y >= rows) return null
    return { x, y, part: partAt(set.mode, px - x * T, py - y * T, T) }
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

  const startPixels = async () => {
    if (!set || selected.length === 0) return
    try {
      setPixels(labelFromPixels(await loadPixels(tileset.dataUrl), selected, set.mode, T))
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  const parts = set ? partsOfMode(set.mode) : []
  return (
    <div className="flex min-h-[420px] flex-1 gap-4" data-testid="autotile-editor">
      {/* sets and terrains */}
      <div className="flex w-60 shrink-0 flex-col gap-3">
        <div className="flex flex-col gap-1">
          <SectionTitle
            info="An autotile set is a group of tiles of this tileset that join each other: its terrains (Grass, Path, Water...) and, for each tile, the terrain on its corners, sides and middle. The map editor paints a set's terrains from the Tileset Preview panel."
            actions={<IconButton title="New autotile set" aria-label="New autotile set" onClick={addSet}><Plus /></IconButton>}
          >
            Sets
          </SectionTitle>
          {sets.length === 0 ? (
            <span className="ed-hint">No autotile sets yet.</span>
          ) : (
            <Tree label="Autotile sets">
              {sets.map((s) => (
                <TreeLeafRow
                  key={s.id}
                  flat
                  depth={0}
                  name={s.name}
                  sub={`${AUTOTILE_MODE_LABELS[s.mode]} · ${s.tiles.length} tile${s.tiles.length === 1 ? '' : 's'}`}
                  selected={s.id === set?.id}
                  onClick={() => pickSet(s.id)}
                  actions={<TreeRowButton title={`Delete ${s.name}`} danger onClick={() => removeSet(s.id)}><Trash2 /></TreeRowButton>}
                />
              ))}
            </Tree>
          )}
        </div>

        {set && (
          <>
            <Field label="Name" stack><TextField aria-label="Set name" value={set.name} onCommit={(name) => name.trim() && change(onSet(set.id, (s) => ({ ...s, name: name.trim() })))} /></Field>
            <Field label="Joins by" stack info={MODE_INFO}>
              <Select<AutotileMode>
                aria-label="Joins by"
                value={set.mode}
                options={AUTOTILE_MODES.map((m) => ({ value: m, label: AUTOTILE_MODE_LABELS[m] }))}
                onChange={(mode) => change(onSet(set.id, (s) => ({ ...s, mode })))}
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
                            <TreeRowButton title={`Delete ${t.name} (its labels go too)`} danger onClick={() => change(onSet(set.id, (s) => removeTerrain(s, t.id)))}><Trash2 /></TreeRowButton>
                          </>
                        }
                      />
                    )
                  })}
                </Tree>
              )}
            </div>

            {terrain && (
              <div className="flex flex-col gap-2">
                <Field label="Terrain name" stack><TextField aria-label="Terrain name" value={terrain.name} onCommit={(name) => change(onSet(set.id, (s) => updateTerrain(s, terrain.id, { name })))} /></Field>
                <Field label="Colour" stack info="The colour of this terrain's labels on the picture (the map never shows it).">
                  <ColorField aria-label="Terrain colour" value={terrain.color} onChange={(color) => change(onSet(set.id, (s) => updateTerrain(s, terrain.id, { color })))} />
                </Field>
              </div>
            )}
          </>
        )}
      </div>

      {/* the picture with the labels */}
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        {set ? (
          <ZoomPane
            width={width}
            height={height}
            hint={false}
            toolbar={
              <>
                <Segmented<Tool>
                  aria-label="Autotile tool"
                  value={tool}
                  onChange={(t) => { setTool(t); setSelection(null) }}
                  options={[
                    { value: 'label', icon: <Paintbrush className="h-3.5 w-3.5" />, label: 'Label', title: 'Label the parts of tiles with the picked terrain' },
                    { value: 'select', icon: <BoxSelect className="h-3.5 w-3.5" />, label: 'Select', title: 'Select tiles: label them from their pixels, set their weight, take them out' },
                  ]}
                />
                <IconButton title="Undo" aria-label="Undo" disabled={history.current.past.length === 0} onClick={undo}><Undo2 /></IconButton>
                <IconButton title="Redo" aria-label="Redo" disabled={history.current.future.length === 0} onClick={redo}><Redo2 /></IconButton>
                <InfoTip>{CANVAS_INFO}</InfoTip>
                {tool === 'label' && terrain && (
                  <span className="ed-hint flex items-center gap-1" data-testid="label-terrain">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ background: terrain.color }} />
                    {terrain.name}
                  </span>
                )}
              </>
            }
          >
            {(zoom) => {
              zoomRef.current = zoom
              return (
                <div className="relative" style={{ width: width * zoom, height: height * zoom }}>
                  <img src={tileset.dataUrl} alt={tileset.name} width={width * zoom} height={height * zoom} draggable={false} style={{ imageRendering: 'pixelated' }} />
                  <svg className="pointer-events-none absolute inset-0" width={width * zoom} height={height * zoom} data-testid="autotile-labels" aria-hidden>
                    {Array.from({ length: columns + 1 }, (_, i) => <line key={`c${i}`} x1={i * T * zoom + 0.5} x2={i * T * zoom + 0.5} y1={0} y2={height * zoom} stroke="rgba(0,0,0,.35)" />)}
                    {Array.from({ length: rows + 1 }, (_, i) => <line key={`r${i}`} y1={i * T * zoom + 0.5} y2={i * T * zoom + 0.5} x1={0} x2={width * zoom} stroke="rgba(0,0,0,.35)" />)}
                    {set.tiles.map((t) => (
                      <g key={`${t.x},${t.y}`} data-tile={`${t.x},${t.y}`}>
                        <rect x={t.x * T * zoom + 1} y={t.y * T * zoom + 1} width={T * zoom - 2} height={T * zoom - 2} fill="none" stroke="rgba(255,255,255,.55)" strokeDasharray="3 2" />
                        {parts.map((p) => {
                          const id = p === 'center' ? t.center : t.bits[p]
                          const color = id && set.terrains.find((x) => x.id === id)?.color
                          if (!color) return null
                          const r = partRect(set.mode, p, T)
                          const inset = Math.min(r.w, r.h) * 0.14
                          return <rect key={p} x={(t.x * T + r.x + inset) * zoom} y={(t.y * T + r.y + inset) * zoom} width={(r.w - 2 * inset) * zoom} height={(r.h - 2 * inset) * zoom} rx={2} fill={color} fillOpacity={0.6} stroke="rgba(0,0,0,.45)" />
                        })}
                        {t.weight !== undefined && zoom * T >= 40 && (
                          <text x={(t.x * T + T - 2) * zoom} y={(t.y * T + T - 2) * zoom} textAnchor="end" fontSize={10} fill="white" stroke="black" strokeWidth={2.5} paintOrder="stroke" fontFamily="ui-monospace, monospace">×{t.weight}</text>
                        )}
                      </g>
                    ))}
                    {hover && tool === 'label' && hover.part && (() => {
                      const r = partRect(set.mode, hover.part, T)
                      return <rect x={(hover.x * T + r.x) * zoom} y={(hover.y * T + r.y) * zoom} width={r.w * zoom} height={r.h * zoom} fill="none" stroke="#facc15" strokeWidth={1.5} />
                    })()}
                    {selection && (
                      <rect
                        x={Math.min(selection.x0, selection.x1) * T * zoom}
                        y={Math.min(selection.y0, selection.y1) * T * zoom}
                        width={(Math.abs(selection.x1 - selection.x0) + 1) * T * zoom}
                        height={(Math.abs(selection.y1 - selection.y0) + 1) * T * zoom}
                        fill="rgba(59,130,246,.18)"
                        stroke="#3b82f6"
                        strokeWidth={2}
                      />
                    )}
                  </svg>
                  <div
                    ref={overlay}
                    className={cn('absolute inset-0', tool === 'label' ? 'cursor-crosshair' : 'cursor-cell')}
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

        {set && tool === 'select' && selected.length > 0 && (
          <div className="flex flex-wrap items-center gap-2" data-testid="autotile-selection">
            <span className="ed-hint">
              {selected.length} tile{selected.length === 1 ? '' : 's'} selected, {selectedInSet.length} in the set
            </span>
            <EdButton size="sm" onClick={() => void startPixels()} disabled={set.terrains.length === 0} title={set.terrains.length ? 'Read the colours of the parts of these tiles and label them' : 'Add a terrain first'}>
              <Wand2 /> Label from pixels…
            </EdButton>
            <EdButton size="sm" disabled={!terrain} onClick={() => change(onSet(set.id, (s) => selected.reduce((acc, c) => partsOfMode(s.mode).reduce((a, p) => labelTile(a, c.x, c.y, p, terrain?.id ?? null), acc), s)))} title={terrain ? `Label every part of these tiles ${terrain.name} (full tiles and their variants)` : 'Pick a terrain first'}>
              <PaintBucket /> Fill with {terrain?.name ?? 'terrain'}
            </EdButton>
            {selectedInSet.length > 0 && (
              <>
                <label className="ed-hint flex items-center gap-1" title="How often these tiles are picked among the tiles that fit equally well (1 = as often as the others, 0 = only when nothing else fits)">
                  Weight
                  <NumberField aria-label="Tile weight" size="xs" min={0} max={1000} step={0.5} value={weights.length === 1 ? weights[0] : 1} onCommit={(w) => change(onSet(set.id, (s) => setTileWeight(s, selectedInSet, w)))} />
                </label>
                <EdButton size="sm" variant="danger" onClick={() => change(onSet(set.id, (s) => removeTiles(s, selectedInSet)))}>
                  <X /> Remove from set
                </EdButton>
              </>
            )}
          </div>
        )}
      </div>

      {pixels && set && (
        <PixelLabelDialog
          labels={pixels}
          set={set}
          picked={terrain?.id ?? null}
          onApply={(terrains) => {
            change(onSet(set.id, (s) => applyPixelLabels(s, pixels, terrains)))
            setPixels(null)
          }}
          onClose={() => setPixels(null)}
        />
      )}
    </div>
  )
}

const NOTHING = '__nothing__'

/** Which terrain each of the two colours found is (or nothing), then label the tiles. */
function PixelLabelDialog({ labels, set, picked, onApply, onClose }: { labels: PixelLabels; set: AutotileSet; picked: string | null; onApply: (terrains: [string | null, string | null]) => void; onClose: () => void }) {
  const first = picked ?? set.terrains[0]?.id ?? NOTHING
  const other = isClear(labels.colours[1]) ? NOTHING : set.terrains.find((t) => t.id !== first)?.id ?? NOTHING
  const [choice, setChoice] = useState<[string, string]>([first, other])
  const counts = [0, 1].map((k) => labels.parts.filter((p) => p.colour === k).length)
  const options = [...set.terrains.map((t) => ({ value: t.id, label: t.name })), { value: NOTHING, label: 'Nothing' }]
  const tiles = new Set(labels.parts.map((p) => `${p.x},${p.y}`)).size
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-sm" aria-describedby="pixel-labels-desc">
        <DialogHeader className="text-left">
          <DialogTitle>Label from pixels</DialogTitle>
          <DialogDescription id="pixel-labels-desc" className="ed-hint">
            The parts of the {tiles} tile{tiles === 1 ? '' : 's'} fall into two colours. Say which terrain each colour is; their labels are replaced.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-2">
          {[0, 1].map((k) => (
            <div key={k} className="flex items-center gap-2" data-testid={`pixel-colour-${k}`}>
              <span className="ed-checker h-7 w-7 shrink-0 rounded border border-border">
                <span className="block h-full w-full rounded" style={{ background: rgbaHex(labels.colours[k]), opacity: labels.colours[k][3] / 255 }} />
              </span>
              <span className="ed-hint w-16 shrink-0">{counts[k]} part{counts[k] === 1 ? '' : 's'}</span>
              <Select aria-label={`Colour ${k + 1} is`} className="flex-1" value={choice[k]} options={options} onChange={(v) => setChoice((c) => (k === 0 ? [v, c[1]] : [c[0], v]))} />
            </div>
          ))}
        </div>
        <div className="flex justify-end gap-2">
          <EdButton onClick={onClose}>Cancel</EdButton>
          <EdButton variant="primary" data-dialog-confirm onClick={() => onApply([choice[0] === NOTHING ? null : choice[0], choice[1] === NOTHING ? null : choice[1]])}>
            Label {tiles} tile{tiles === 1 ? '' : 's'}
          </EdButton>
        </div>
      </DialogContent>
    </Dialog>
  )
}
