// The Patterns tab of the TileMap panel (Godot's TileMap › Patterns, docs/tilesets.md "Patterns"): saved arrangements of
// tiles for the whole project. Pick tiles in the tileset or right-drag over the map to take them into the brush, then save
// the brush here; a click on a pattern paints it with the brush, line, rectangle and bucket. Its empty cells keep what is
// under them.

import { useEffect, useRef, useState } from 'react'
import { Save, Trash2 } from 'lucide-react'
import type { TileSelection, TilesetData } from '@/types/editor'
import type { CellSize } from '../../../../../shared/cellKeys'
import { CELL, type TilePattern } from '../../../../../shared/tileset'
import { prepareCanvas } from '@/lib/canvas2d'
import { drawTile } from '@/lib/tileDraw'
import { usePictures } from '@/lib/tilesetPictures'
import { newPatternId, patternTileCount, selectionToPattern } from '@/lib/tilePatterns'
import { updateTilesetSettings, useTilesetSettings } from '@/lib/tilesetSettings'
import { offeredPatterns } from '@/lib/cellSizeLayers'
import { LeftOutNote } from '../ui/cellSize'
import { EdButton, SectionTitle } from '../ui/controls'
import { useAskDelete } from '../ui/InlineConfirm'
import { RenameInput } from '../ui/RenameInput'
import { Tree, TreeItem, TreeRowButton } from '../ui/tree'
import { NamedIcon } from '../ui/icons'
import type { SceneEntry } from '../../../../../shared/scenes'

const THUMB = 40

/** A pattern drawn small, every tile the way the map draws it. */
export function PatternThumb({ pattern, tilesets, size = THUMB }: { pattern: TilePattern; tilesets: readonly TilesetData[]; size?: number }) {
  const ref = useRef<HTMLCanvasElement | null>(null)
  const urls = [...new Set(Object.values(pattern.cells).map((c) => tilesets.find((t) => t.fileName === c.tilesetId)?.dataUrl).filter((u): u is string => !!u))]
  const pictures = usePictures(urls)
  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const ctx = prepareCanvas(canvas, size, size)
    if (!ctx) return
    ctx.imageSmoothingEnabled = false
    const fit = size / (CELL * Math.max(pattern.size.w, pattern.size.h))
    ctx.scale(fit, fit)
    for (const [key, ref] of Object.entries(pattern.cells)) {
      const [x, y] = key.split(',').map(Number)
      const ts = tilesets.find((t) => t.fileName === ref.tilesetId)
      const img = ts && pictures.get(ts.dataUrl)
      if (!img) continue
      // a big tile is drawn from its cell up, like on the map
      drawTile(ctx, img, ref, x, y)
    }
  }, [pattern, tilesets, pictures, size])
  return <canvas ref={ref} className="block shrink-0 rounded-sm border border-border/60" style={{ width: size, height: size, imageRendering: 'pixelated' }} />
}

interface PatternsPanelProps {
  tilesets: readonly TilesetData[]
  /** The active TileMap's cells: only patterns whose tilesets are all enabled for them are listed (null = every pattern). */
  cellSize?: CellSize | null
  /** The project's scenes (not levels): Godot's scene tiles, placed on every click while picked. */
  scenes?: readonly SceneEntry[]
  /** The scene being placed as a scene tile (its id), if any. */
  placingScene?: string | null
  onPlaceScene?: (scene: SceneEntry | null) => void
  /** The tile brush (picked in the tileset or right-dragged from the map): what Save as pattern saves. */
  brush: TileSelection | null
  picked: string | null
  onPick: (id: string | null) => void
}

export function PatternsPanel({ tilesets, cellSize = null, brush, picked, onPick, scenes = [], placingScene = null, onPlaceScene }: PatternsPanelProps) {
  const { patterns } = useTilesetSettings()
  const listed = offeredPatterns(patterns, tilesets, cellSize)
  const [renaming, setRenaming] = useState<string | null>(null)
  const { ask, box } = useAskDelete()
  const canSave = !!brush && brush.tiles.some((t) => t && t.tilesetId !== '__collision__')
  const save = () => {
    if (!brush) return
    const id = newPatternId(patterns)
    const pattern = selectionToPattern(brush, id, `Pattern ${patterns.length + 1}`)
    if (!pattern) return
    updateTilesetSettings((s) => ({ ...s, patterns: [...s.patterns, pattern] }))
    onPick(id)
    setRenaming(id)
  }
  const rename = (id: string, name: string) => updateTilesetSettings((s) => ({ ...s, patterns: s.patterns.map((p) => (p.id === id ? { ...p, name } : p)) }))
  const remove = (id: string) => {
    updateTilesetSettings((s) => ({ ...s, patterns: s.patterns.filter((p) => p.id !== id) }))
    if (picked === id) onPick(null)
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-1 px-[var(--side-panel-pad)] py-3 text-xs" data-testid="patterns-panel">
      <EdButton size="sm" disabled={!canSave} onClick={save} title={canSave ? 'Save the tiles in the brush as a pattern' : 'Pick tiles in the Tiles tab, or right-drag over the map, then save them here'}>
        <Save /> Save brush as pattern
      </EdButton>
      <LeftOutNote count={patterns.length - listed.length} what="pattern" size={cellSize} />
      {listed.length === 0 ? (
        <div className="ed-empty">{patterns.length === 0 ? 'No patterns yet.' : 'No patterns for this cell size.'}</div>
      ) : (
        <Tree label="Patterns" className="min-h-0 flex-1 overflow-y-auto">
          {listed.map((p) => (
            <TreeItem
              key={p.id}
              depth={0}
              label={p.name}
              name={renaming === p.id ? <RenameInput initial={p.name} label="Pattern name" onRename={(n) => rename(p.id, n)} onClose={() => setRenaming(null)} /> : p.name}
              sub={`${p.size.w}×${p.size.h} · ${patternTileCount(p)} tile${patternTileCount(p) === 1 ? '' : 's'}`}
              selected={picked === p.id}
              title={`Paint ${p.name} (double-click to rename)`}
              icon={<PatternThumb pattern={p} tilesets={tilesets} />}
              onClick={() => onPick(p.id)}
              onDoubleClick={() => setRenaming(p.id)}
              actions={<TreeRowButton title={`Delete ${p.name}`} danger onClick={() => ask({ name: p.name, text: 'Tiles painted with it stay.', confirm: () => remove(p.id) })}><Trash2 /></TreeRowButton>}
            />
          ))}
        </Tree>
      )}
      {box}
      {onPlaceScene && scenes.length > 0 && (
        <div className="flex max-h-[45%] shrink-0 flex-col border-t border-border/50 pt-1" data-testid="scene-tiles">
          <SectionTitle info="Godot's scene tiles: pick a scene, then every click on the map places an instance of it (snapped with the magnet). Esc or a right-click stops.">Scene tiles</SectionTitle>
          <Tree label="Scene tiles" className="min-h-0 overflow-y-auto">
            {scenes.map((s) => (
              <TreeItem
                key={s.id}
                depth={0}
                label={s.id}
                name={s.name}
                sub={s.folder || undefined}
                selected={placingScene === s.id}
                title={placingScene === s.id ? 'Placing: click the map for each one; Esc or right-click stops' : `Place ${s.name} on every click`}
                icon={<NamedIcon name={s.icon ?? 'box'} className="ed-icon" />}
                onClick={() => onPlaceScene(placingScene === s.id ? null : s)}
              />
            ))}
          </Tree>
        </div>
      )}
    </div>
  )
}
