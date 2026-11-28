// Pieces the table browsers share: list / tiles view mode, thumbnails and the tile button.

import { useEffect, useState } from 'react'
import { ChevronDown, ChevronRight, LayoutGrid, List } from 'lucide-react'
import { useRememberedOpen } from '@/lib/openState'
import { cn } from '@/lib/utils'
import { thumbFrame } from '@/lib/characterThumb'
import { fitZoom } from '@/lib/canvas2d'
import type { CharacterDef } from '../../../../../shared/engine/characters'
import { sheetFrameRect } from '../../../../../shared/engine/characters'
import type { GraphicInfo } from '../../../../../shared/engine/graphics'
import { IconButton } from '../ui/controls'

export type ViewMode = 'list' | 'tiles'

const storageKey = (table: string) => `database.view.${table}`

/** The view mode of a table, remembered in this browser (a convenience: it works without storage too). */
export function useViewMode(table: string): [ViewMode, (mode: ViewMode) => void] {
  const read = (): ViewMode => {
    try {
      return localStorage.getItem(storageKey(table)) === 'tiles' ? 'tiles' : 'list'
    } catch {
      return 'list'
    }
  }
  const [mode, setMode] = useState<ViewMode>(read)
  useEffect(() => setMode(read()), [table]) // eslint-disable-line react-hooks/exhaustive-deps
  const set = (next: ViewMode) => {
    setMode(next)
    try {
      localStorage.setItem(storageKey(table), next)
    } catch {
      /* private window or blocked storage: the choice just is not remembered */
    }
  }
  return [mode, set]
}

export function ViewToggle({ mode, onChange }: { mode: ViewMode; onChange: (mode: ViewMode) => void }) {
  return (
    <div className="flex items-center gap-0.5" role="group" aria-label="View">
      <IconButton title="List view" aria-label="List view" active={mode === 'list'} onClick={() => onChange('list')}><List /></IconButton>
      <IconButton title="Tile view" aria-label="Tile view" active={mode === 'tiles'} onClick={() => onChange('tiles')}><LayoutGrid /></IconButton>
    </div>
  )
}

/** A picture scaled to fit a square box (whole-number zoom when it can be, pixelated). */
export function ImageThumb({ url, size, className }: { url?: string; size: number; className?: string }) {
  return (
    <span className={cn('ed-checker flex shrink-0 items-center justify-center overflow-hidden rounded-sm', className)} style={{ width: size, height: size }} aria-hidden>
      {url && <img src={url} alt="" draggable={false} className="max-h-full max-w-full object-contain" style={{ imageRendering: 'pixelated' }} />}
    </span>
  )
}

/** A graphic's picture in a square box: a GIF shows its first frame (the library holds it as a sheet of frames), anything else scaled to fit. */
export function GraphicThumb({ graphic, url, size }: { graphic?: GraphicInfo; url?: string; size: number }) {
  if (!graphic?.gif || !url) return <ImageThumb url={url} size={size} />
  const { frameWidth: w, frameHeight: h } = graphic.gif
  const zoom = fitZoom(w, h, size)
  return (
    <span className="ed-checker flex shrink-0 items-center justify-center overflow-hidden rounded-sm" style={{ width: size, height: size }} aria-hidden data-testid="gif-thumb">
      <span style={{ width: w * zoom, height: h * zoom, backgroundImage: `url(${url})`, backgroundSize: `${graphic.width * zoom}px ${graphic.height * zoom}px`, backgroundPosition: '0 0', imageRendering: 'pixelated' }} />
    </span>
  )
}

/** The idle frame of a character, centred in a square box. */
export function CharacterThumb({ def, images, sizes, size }: { def: CharacterDef; images: Record<string, string>; sizes: Record<string, { width: number; height: number }>; size: number }) {
  const shown = thumbFrame(def)
  const sheet = shown ? def.sheets[shown.sheet] : undefined
  const url = sheet ? images[sheet.image] : undefined
  const image = sheet ? sizes[sheet.image] : undefined
  const box = 'ed-checker flex shrink-0 items-center justify-center overflow-hidden rounded-sm'
  if (!shown || !sheet || !url || !image) return <span className={box} style={{ width: size, height: size }} aria-hidden />
  const r = sheetFrameRect(sheet, shown.frame, image.width)
  const zoom = fitZoom(r.w, r.h, size)
  return (
    <span className={box} style={{ width: size, height: size }} aria-hidden data-testid="character-thumb">
      <span style={{ width: r.w * zoom, height: r.h * zoom, backgroundImage: `url(${url})`, backgroundSize: `${image.width * zoom}px ${image.height * zoom}px`, backgroundPosition: `-${r.x * zoom}px -${r.y * zoom}px`, imageRendering: 'pixelated' }} />
    </span>
  )
}

/** One entry in the tile view: a picture over its name. */
export function Tile({ selected, title, name, hint, thumb, badge, onClick, dragProps }: { selected: boolean; title?: string; name: string; hint?: React.ReactNode; thumb: React.ReactNode; badge?: React.ReactNode; onClick: (e: React.MouseEvent) => void; dragProps?: React.HTMLAttributes<HTMLButtonElement> }) {
  return (
    <button
      type="button"
      title={title ?? name}
      aria-label={name}
      data-selected={selected ? 'true' : undefined}
      onClick={onClick}
      {...dragProps}
      className="relative flex flex-col items-center gap-1 rounded-md border border-border bg-card/40 p-1.5 text-center hover:bg-muted data-[selected=true]:border-primary data-[selected=true]:bg-primary/15"
    >
      {thumb}
      <span className="w-full truncate text-ed-label text-foreground">{name}</span>
      {hint && <span className="ed-hint w-full truncate">{hint}</span>}
      {badge && <span className="absolute right-1 top-1">{badge}</span>}
    </button>
  )
}

/** Folder name of an id (`characters/hero` -> `characters`); '' at the top level. */
export const folderOf = (id: string): string => (id.includes('/') ? id.slice(0, id.lastIndexOf('/')) : '')

/** Items split by folder, folders sorted; the tile view shows one titled grid per folder. */
export function groupByFolder<T>(items: T[], idOf: (item: T) => string): { folder: string; items: T[] }[] {
  const groups = new Map<string, T[]>()
  for (const item of items) groups.set(folderOf(idOf(item)), [...(groups.get(folderOf(idOf(item))) ?? []), item])
  return [...groups.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([folder, list]) => ({ folder, items: list }))
}

/**
 * A group of a Database list (Characters, Objects...): a heading button with a chevron and the count that opens and closes it.
 * Closed until the author opens it, remembered under `groupKey`; a search (`forceOpen`) shows every match.
 */
export function GroupSection({ groupKey, title, count, forceOpen, children }: { groupKey: string; title: string; count: number; forceOpen?: boolean; children: React.ReactNode }) {
  const [open, setOpen] = useRememberedOpen(`database.group.${groupKey}`)
  const shown = open || !!forceOpen
  return (
    <section aria-label={title}>
      <button type="button" aria-expanded={shown} onClick={() => setOpen(!open)} className="mb-1 flex w-full items-center gap-1 text-left text-muted-foreground hover:text-foreground">
        {shown ? <ChevronDown className="ed-icon shrink-0" /> : <ChevronRight className="ed-icon shrink-0" />}
        <span className="ed-section-title min-w-0 truncate">{title}</span>
        <span className="ed-badge">{count}</span>
      </button>
      {shown ? children : null}
    </section>
  )
}

export function TileGroups<T>({ groups, groupKey, forceOpen, children }: { groups: { folder: string; items: T[] }[]; groupKey?: string; forceOpen?: boolean; children: (item: T) => React.ReactNode }) {
  return (
    <div className="flex flex-col gap-3">
      {groups.map((g) => {
        const tiles = <div className="grid grid-cols-[repeat(auto-fill,minmax(76px,1fr))] gap-1.5">{g.items.map(children)}</div>
        // Without a `groupKey` (a picker dialog, whose groups are its whole content) the groups are plain sections, always open.
        return groupKey ? (
          <GroupSection key={g.folder || '(root)'} groupKey={`${groupKey}.${g.folder}`} title={g.folder} count={g.items.length} forceOpen={forceOpen}>
            {tiles}
          </GroupSection>
        ) : (
          <section key={g.folder || '(root)'}>
            {g.folder && <div className="ed-section-title mb-1">{g.folder}</div>}
            {tiles}
          </section>
        )
      })}
    </div>
  )
}
