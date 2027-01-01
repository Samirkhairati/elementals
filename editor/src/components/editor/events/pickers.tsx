// Searchable pickers for things that live elsewhere in the project: switches, variables, maps, sprites,
// targets and facings. They show names (never raw ids alone) and can create switches/variables inline.

import { addDialogue, useTexts } from '@/lib/textProject'
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ChevronsUpDown, Plus, Search, X } from 'lucide-react'
import type { CommandTarget, Facing } from '../../../../../shared/engine/types'
import { previewFrame } from '../../../../../shared/engine/sprites'
import { BUILT_IN_SIGNALS, SIGNAL_FROM_ANY, SIGNAL_FROM_SELF, cleanSignalName } from '../../../../../shared/engine/signals'
import { cn } from '@/lib/utils'
import { entityLabel, useEventEnv } from './eventEnv'
import { numberRepeats } from '@/lib/listNames'
import { Select } from '../ui/fields'
import { DraftText, Popover, inputClass } from './primitives'
import type { EventEnv } from './eventEnv'

// ── generic list picker ─────────────────────────────────────────────────────────────────────────

export interface PickerItem {
  id: string
  label: string
  /** Muted text after the label (usually the id). */
  sub?: string
  description?: string
  group?: string
  leading?: React.ReactNode
  trailing?: React.ReactNode
  /** Extra searchable text. */
  keywords?: string
}

export interface ListPickerProps {
  items: PickerItem[]
  value?: string | null
  onSelect: (id: string) => void
  placeholder?: string
  emptyText?: string
  /** Rendered under the list; gets the query and a way to close the popover. */
  footer?: (api: { query: string; close: () => void }) => React.ReactNode
  /** An extra first row that clears the value. */
  clearLabel?: string
  onClear?: () => void
  close: () => void
  groups?: { id: string; label: string }[]
}

function matches(item: PickerItem, q: string): boolean {
  if (!q) return true
  const hay = `${item.label} ${item.sub ?? ''} ${item.id} ${item.keywords ?? ''} ${item.description ?? ''}`.toLowerCase()
  return q
    .toLowerCase()
    .split(/\s+/)
    .every((w) => hay.includes(w))
}

export function ListPicker({ items, value, onSelect, placeholder = 'Search…', emptyText = 'Nothing matches.', footer, clearLabel, onClear, close, groups }: ListPickerProps) {
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const listRef = useRef<HTMLDivElement>(null)
  const focused = useRef(false)

  const filtered = useMemo(() => items.filter((i) => matches(i, query.trim())), [items, query])
  // Rows in display order: optional clear row, then items (grouped when groups are given).
  const rows = useMemo(() => {
    const out: ({ kind: 'clear' } | { kind: 'item'; item: PickerItem } | { kind: 'header'; label: string })[] = []
    if (clearLabel && onClear && !query) out.push({ kind: 'clear' })
    if (groups) {
      for (const g of groups) {
        const inGroup = filtered.filter((i) => i.group === g.id)
        if (inGroup.length === 0) continue
        out.push({ kind: 'header', label: g.label })
        for (const item of inGroup) out.push({ kind: 'item', item })
      }
    } else {
      for (const item of filtered) out.push({ kind: 'item', item })
    }
    return out
  }, [filtered, groups, clearLabel, onClear, query])
  const selectable = rows.filter((r) => r.kind !== 'header')
  const activeIndex = Math.min(active, Math.max(0, selectable.length - 1))
  const activeRow = selectable[activeIndex]

  useEffect(() => {
    listRef.current?.querySelector('[data-active="true"]')?.scrollIntoView?.({ block: 'nearest' })
  }, [activeIndex, query])

  const choose = (row: (typeof selectable)[number] | undefined) => {
    if (!row) return
    if (row.kind === 'clear') onClear?.()
    else if (row.kind === 'item') onSelect(row.item.id)
    close()
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActive(Math.min(selectable.length - 1, activeIndex + 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive(Math.max(0, activeIndex - 1))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      choose(activeRow)
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col" onKeyDown={onKeyDown}>
      <div className="flex items-center gap-1.5 border-b border-border px-2 py-1.5">
        <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />
        <input
          ref={(el) => {
            // focus without scrolling anything (autoFocus would scroll the dialog to it)
            if (el && !focused.current) {
              focused.current = true
              el.focus({ preventScroll: true })
            }
          }}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setActive(0)
          }}
          placeholder={placeholder}
          aria-label="Search"
          className="h-6 w-full min-w-0 bg-transparent text-xs font-mono outline-none placeholder:text-muted-foreground/60"
        />
      </div>
      <div ref={listRef} role="listbox" className="min-h-0 flex-1 overflow-y-auto py-1">
        {selectable.length === 0 && <div className="px-3 py-3 text-center text-[11px] text-muted-foreground">{items.length === 0 ? emptyText : 'Nothing matches.'}</div>}
        {rows.map((row, i) => {
          if (row.kind === 'header') {
            return (
              <div key={`h-${row.label}-${i}`} className="px-3 pb-0.5 pt-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                {row.label}
              </div>
            )
          }
          const isActive = row === activeRow
          if (row.kind === 'clear') {
            return (
              <button
                key="clear"
                type="button"
                role="option"
                aria-selected={!value}
                data-active={isActive}
                onMouseEnter={() => setActive(selectable.indexOf(row))}
                onClick={() => choose(row)}
                className={cn('flex w-full items-center gap-2 px-3 py-1 text-left text-xs italic text-muted-foreground', isActive && 'bg-accent')}
              >
                <X className="h-3 w-3" aria-hidden />
                {clearLabel}
              </button>
            )
          }
          const { item } = row
          return (
            <button
              key={item.id}
              type="button"
              role="option"
              aria-selected={item.id === value}
              data-active={isActive}
              onMouseEnter={() => setActive(selectable.indexOf(row))}
              onClick={() => choose(row)}
              className={cn('flex w-full items-start gap-2 px-3 py-1 text-left', isActive && 'bg-accent', item.id === value && 'text-primary')}
            >
              {item.leading}
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline gap-1.5">
                  <span className="truncate text-xs">{item.label}</span>
                  {item.sub && <span className="truncate text-[10px] text-muted-foreground">{item.sub}</span>}
                </span>
                {item.description && <span className="block text-[10px] font-normal leading-snug text-muted-foreground">{item.description}</span>}
              </span>
              {item.trailing}
            </button>
          )
        })}
      </div>
      {footer && <div className="border-t border-border p-1.5">{footer({ query, close })}</div>}
    </div>
  )
}

/** Trigger button + popover + list: the shape of every picker field. */
export interface PickerFieldProps extends Omit<ListPickerProps, 'close' | 'footer'> {
  id?: string
  display?: React.ReactNode
  placeholder: string
  invalid?: boolean
  title?: string
  width?: number
  footer?: ListPickerProps['footer']
  label: string
  disabled?: boolean
}

export function PickerField({ id, display, placeholder, invalid, title, width = 280, label, disabled, ...list }: PickerFieldProps) {
  const [open, setOpen] = useState(false)
  const anchor = useRef<HTMLButtonElement>(null)
  return (
    <>
      <button
        ref={anchor}
        id={id}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        // Field label first, then what is chosen (a <label for> alone would hide the value from screen readers).
        aria-labelledby={id ? `${id}-label ${id}-value` : undefined}
        aria-label={id ? undefined : typeof (display ?? placeholder) === 'string' ? `${label}: ${display ?? placeholder}` : label}
        title={title}
        onClick={() => setOpen((o) => !o)}
        className={cn(
          'flex h-7 w-full min-w-0 items-center gap-1.5 rounded border bg-background/60 px-2 text-left text-xs font-mono outline-none focus-visible:ring-1 focus-visible:ring-primary disabled:opacity-50',
          invalid ? 'border-red-500/60 text-red-400' : 'border-input',
        )}
      >
        <span id={id ? `${id}-value` : undefined} className={cn('min-w-0 flex-1 truncate', !display && 'text-muted-foreground/70')}>
          {display ?? placeholder}
        </span>
        <ChevronsUpDown className="h-3 w-3 shrink-0 opacity-50" aria-hidden />
      </button>
      <Popover open={open} onClose={() => setOpen(false)} anchorRef={anchor} width={width} label={label}>
        <ListPicker {...list} close={() => setOpen(false)} />
      </Popover>
    </>
  )
}

// ── inline creation ─────────────────────────────────────────────────────────────────────────────

function NewEntry({ noun, query, suggestion = '', onCreate }: { noun: 'switch' | 'variable' | 'stage' | 'dialogue'; query: string; /** The name offered while nothing was searched. */ suggestion?: string; onCreate: (name: string) => void }) {
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState('')
  if (!editing) {
    return (
      <button
        type="button"
        onClick={() => {
          setName(query.trim() || suggestion)
          setEditing(true)
        }}
        className="flex w-full items-center gap-1.5 rounded px-2 py-1 text-left text-xs text-primary hover:bg-accent"
      >
        <Plus className="h-3 w-3" aria-hidden />
        New {noun}…
      </button>
    )
  }
  const submit = () => {
    const n = name.trim()
    if (n) onCreate(n)
  }
  return (
    <div className="flex items-center gap-1">
      <input
        autoFocus
        value={name}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            e.stopPropagation()
            submit()
          }
        }}
        placeholder={`${noun[0].toUpperCase()}${noun.slice(1)} name`}
        aria-label={`New ${noun} name`}
        className={inputClass}
      />
      <button
        type="button"
        onClick={submit}
        disabled={!name.trim()}
        className="h-7 shrink-0 rounded bg-primary px-2 text-[11px] text-primary-foreground disabled:opacity-50"
      >
        Create
      </button>
    </div>
  )
}

// ── switches, variables ─────────────────────────────────────────────────────────────────────────

interface IdPickerProps {
  value: string
  onChange: (id: string) => void
  id?: string
  disabled?: boolean
}

/** `noneLabel`: it may also be none ('' = what that reads). */
export function SwitchPicker({ value, onChange, id, disabled, noneLabel }: IdPickerProps & { noneLabel?: string }) {
  const env = useEventEnv()
  const items = useMemo<PickerItem[]>(() => env.switches.map((s) => ({ id: s.id, label: s.name, sub: s.folder ? `${s.folder} · ${s.id}` : s.id })), [env.switches])
  const found = env.switches.find((s) => s.id === value)
  return (
    <PickerField
      id={id}
      label="Choose a switch"
      disabled={disabled}
      items={items}
      value={value}
      onSelect={onChange}
      placeholder={noneLabel ?? 'Choose switch…'}
      clearLabel={noneLabel}
      onClear={noneLabel ? () => onChange('') : undefined}
      emptyText="No switches yet. Create one below."
      display={value ? (found ? found.name : `Missing: ${value}`) : undefined}
      invalid={!!value && !found}
      title={value && !found ? `Switch "${value}" does not exist` : found ? found.id : undefined}
      footer={({ query, close }) => (
        <NewEntry
          noun="switch"
          query={query}
          onCreate={(name) => {
            const created = env.addSwitch(name)
            if (created) {
              onChange(created)
              close()
            }
          }}
        />
      )}
    />
  )
}

export function VariablePicker({ value, onChange, id, disabled }: IdPickerProps) {
  const env = useEventEnv()
  const items = useMemo<PickerItem[]>(() => env.variables.map((v) => ({ id: v.id, label: v.name, sub: v.folder ? `${v.folder} · ${v.id}` : v.id })), [env.variables])
  const found = env.variables.find((v) => v.id === value)
  return (
    <PickerField
      id={id}
      label="Choose a variable"
      disabled={disabled}
      items={items}
      value={value}
      onSelect={onChange}
      placeholder="Choose variable…"
      emptyText="No variables yet. Create one below."
      display={value ? (found ? found.name : `Missing: ${value}`) : undefined}
      invalid={!!value && !found}
      title={value && !found ? `Variable "${value}" does not exist` : found ? found.id : undefined}
      footer={({ query, close }) => (
        <NewEntry
          noun="variable"
          query={query}
          onCreate={(name) => {
            const created = env.addVariable(name)
            if (created) {
              onChange(created)
              close()
            }
          }}
        />
      )}
    />
  )
}

/** Picks a global stage (quest / story progress). */
export function StagePicker({ value, onChange, id, disabled }: IdPickerProps) {
  const env = useEventEnv()
  const items = useMemo<PickerItem[]>(() => env.stages.map((st) => ({ id: st.id, label: st.name, sub: st.folder ? `${st.folder} · ${st.id}` : st.id })), [env.stages])
  const found = env.stages.find((st) => st.id === value)
  return (
    <PickerField
      id={id}
      label="Choose a stage"
      disabled={disabled}
      items={items}
      value={value}
      onSelect={onChange}
      placeholder="Choose stage…"
      emptyText="No stages yet. Create one below."
      display={value ? (found ? found.name : `Missing: ${value}`) : undefined}
      invalid={!!value && !found}
      title={value && !found ? `Stage "${value}" does not exist` : found ? found.id : undefined}
      footer={({ query, close }) => (
        <NewEntry
          noun="stage"
          query={query}
          onCreate={(name) => {
            const created = env.addStage(name)
            if (created) {
              onChange(created)
              close()
            }
          }}
        />
      )}
    />
  )
}

/** Picks one value of a stage. With no stage chosen yet it says so instead of listing anything. */
export function StageValuePicker({ stageId, value, onChange, id, disabled }: IdPickerProps & { stageId: string }) {
  const env = useEventEnv()
  const stage = env.stages.find((st) => st.id === stageId)
  const items = useMemo<PickerItem[]>(() => (stage ? stage.values.map((v, i) => ({ id: v.id, label: v.name, sub: `#${i + 1}` })) : []), [stage])
  const found = stage?.values.find((v) => v.id === value)
  return (
    <PickerField
      id={id}
      label="Choose a stage value"
      disabled={disabled || !stage}
      items={items}
      value={value}
      onSelect={onChange}
      placeholder={stage ? 'Choose value…' : 'Choose a stage first'}
      emptyText="This stage has no values."
      display={value ? (found ? found.name : `Missing: ${value}`) : undefined}
      invalid={!!value && !!stage && !found}
      title={value && stage && !found ? `Stage "${stage.name}" has no value "${value}"` : found ? found.id : undefined}
    />
  )
}

// ── maps ────────────────────────────────────────────────────────────────────────────────────────

export function MapPicker({ value, onChange, id }: IdPickerProps) {
  const env = useEventEnv()
  const items = useMemo<PickerItem[]>(() => env.maps.map((m) => ({ id: m.id, label: m.name, sub: m.id === m.name ? undefined : m.id })), [env.maps])
  const found = env.maps.find((m) => m.id === value)
  return (
    <PickerField
      id={id}
      label="Choose a map"
      items={items}
      value={value}
      onSelect={onChange}
      placeholder="Choose map…"
      emptyText="No maps in the project."
      display={value ? (found ? found.name : `Missing: ${value}`) : undefined}
      invalid={!!value && !found}
      title={value && !found ? `Map "${value}" does not exist` : undefined}
    />
  )
}

// ── common events ───────────────────────────────────────────────────────────────────────────────

export function CommonEventPicker({ value, onChange, id }: IdPickerProps) {
  const env = useEventEnv()
  const events = useMemo(() => env.commonEvents ?? [], [env.commonEvents])
  const items = useMemo<PickerItem[]>(() => events.map((e) => ({ id: e.id, label: e.name, sub: e.id === e.name ? undefined : e.id })), [events])
  const found = events.find((e) => e.id === value)
  return (
    <PickerField
      id={id}
      label="Choose a common event"
      items={items}
      value={value}
      onSelect={onChange}
      placeholder="Choose common event…"
      emptyText="No common events yet. Create one in the Database panel."
      display={value ? (found ? found.name : `Missing: ${value}`) : undefined}
      invalid={!!value && !found}
      title={value && !found ? `Common event "${value}" does not exist` : undefined}
    />
  )
}

/** A dialogue of Database › Dialogues, found by its name, folder or what is said in it; New makes one without leaving the event. */
export function DialoguePicker({ value, onChange, id }: IdPickerProps) {
  const env = useEventEnv()
  const { dialogues, loaded } = useTexts()
  const items = useMemo<PickerItem[]>(
    () => dialogues.map((d) => ({ id: d.id, label: d.name, sub: d.folder, keywords: [...d.lines.map((l) => l.text), ...d.choices.map((c) => c.label)].join(' ') })),
    [dialogues],
  )
  const found = dialogues.find((d) => d.id === value)
  const missing = !!value && loaded && !found
  return (
    <PickerField
      id={id}
      label="Choose a dialogue"
      items={items}
      value={value}
      onSelect={onChange}
      placeholder="Choose dialogue…"
      emptyText="No dialogues yet. Create one below."
      display={value ? (found ? found.name : missing ? `Missing: ${value}` : value) : undefined}
      invalid={missing}
      title={missing ? `Dialogue "${value}" does not exist` : found?.id}
      footer={({ query, close }) => (
        <NewEntry
          noun="dialogue"
          query={query}
          suggestion={env.entityName}
          onCreate={(name) => {
            onChange(addDialogue(name))
            close()
          }}
        />
      )}
    />
  )
}

/** A scene of the project (Spawn Scene); unknown ids are flagged once the library is known. */
export function ScenePicker({ value, onChange, id }: IdPickerProps) {
  const env = useEventEnv()
  const scenes = useMemo(() => env.scenes ?? [], [env.scenes])
  const items = useMemo<PickerItem[]>(() => scenes.map((s) => ({ id: s.id, label: s.name, sub: s.id === s.name ? undefined : s.id })), [scenes])
  const found = scenes.find((s) => s.id === value)
  const missing = !!value && env.scenes !== undefined && !found
  return (
    <PickerField
      id={id}
      label="Choose a scene"
      items={items}
      value={value}
      onSelect={onChange}
      placeholder="Choose a scene…"
      emptyText="No scenes yet. Save a branch as a scene (right-click a node in the Scene panel)."
      display={value ? (found ? found.name : missing ? `Missing: ${value}` : value) : undefined}
      invalid={missing}
      title={missing ? `Scene "${value}" does not exist` : undefined}
    />
  )
}

// ── sprites ─────────────────────────────────────────────────────────────────────────────────────

const imageCache = new Map<string, HTMLImageElement>()

/** First/idle frame of a sprite asset drawn small (pixelated). Falls back to an empty box without a graphic. */
export function SpriteThumb({
  asset,
  facing = 'down',
  frame = 0,
  animation = '',
  size = 24,
}: {
  asset: string
  facing?: Facing
  frame?: number
  animation?: string
  size?: number
}) {
  const env = useEventEnv()
  const info = asset ? env.getSpriteAsset(asset) : undefined
  const canvas = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    if (!info) return
    const sheet = info.sheets
    let cancelled = false
    const draw = (img: HTMLImageElement) => {
      if (cancelled) return
      const el = canvas.current
      const ctx = el?.getContext('2d')
      if (!el || !ctx) return
      const pf = previewFrame(info.meta, { facing, animation, frame }, 0, img.naturalWidth)
      const url = sheet[pf.sheetFile]
      if (!url || !pf.rect) return
      ctx.clearRect(0, 0, el.width, el.height)
      ctx.imageSmoothingEnabled = false
      const scale = Math.min(el.width / pf.rect.w, el.height / pf.rect.h)
      const w = pf.rect.w * scale
      const h = pf.rect.h * scale
      ctx.drawImage(img, pf.rect.x, pf.rect.y, pf.rect.w, pf.rect.h, (el.width - w) / 2, el.height - h, w, h)
    }
    const first = previewFrame(info.meta, { facing, animation, frame }, 0, 1)
    const url = sheet[first.sheetFile]
    if (!url) return
    const cached = imageCache.get(url)
    if (cached?.complete && cached.naturalWidth > 0) {
      draw(cached)
    } else {
      const img = cached ?? new Image()
      imageCache.set(url, img)
      img.addEventListener('load', () => draw(img), { once: true })
      if (!cached) img.src = url
    }
    return () => {
      cancelled = true
    }
  }, [info, facing, frame, animation])

  return (
    <canvas
      ref={canvas}
      width={size}
      height={size}
      aria-hidden
      style={{ width: size, height: size, imageRendering: 'pixelated' }}
      className={cn('shrink-0 rounded-sm bg-muted/60', !info && 'opacity-40')}
      data-testid={info ? 'sprite-thumb' : 'sprite-thumb-empty'}
    />
  )
}

export function SpritePicker({
  value,
  onChange,
  id,
  clearLabel,
  facing,
  frame,
  animation,
}: IdPickerProps & { clearLabel?: string; facing?: Facing; frame?: number; animation?: string }) {
  const env = useEventEnv()
  const items = useMemo<PickerItem[]>(
    () =>
      env.sprites.map((s) => ({
        id: s.id,
        label: s.name,
        sub: s.id,
        group: s.kind,
        leading: <SpriteThumb asset={s.id} size={28} />,
      })),
    [env.sprites],
  )
  const found = env.sprites.find((s) => s.id === value)
  return (
    <PickerField
      id={id}
      label="Choose a sprite"
      items={items}
      value={value}
      onSelect={onChange}
      placeholder={clearLabel ?? 'Choose sprite…'}
      emptyText="No sprite assets in the project."
      groups={[
        { id: 'character', label: 'Characters' },
        { id: 'object', label: 'Objects' },
        { id: 'animated', label: 'Animated props' },
      ]}
      clearLabel={clearLabel}
      onClear={clearLabel ? () => onChange('') : undefined}
      display={
        value ? (
          <span className="flex items-center gap-1.5">
            <SpriteThumb asset={value} facing={facing} frame={frame} animation={animation} size={20} />
            <span className="truncate">{found ? found.name : `Missing: ${value}`}</span>
          </span>
        ) : undefined
      }
      invalid={!!value && !found}
      title={value && !found ? `Sprite "${value}" does not exist` : value || undefined}
      width={300}
    />
  )
}

// ── animation (clip) of a sprite ─────────────────────────────────────────────────────────────────

/** The sprite a target shows, when the editor can tell (this event's entity or another entity of the map); the player's outfit can change, so it is not guessed. */
export function characterOfTarget(target: CommandTarget | undefined, env: Pick<EventEnv, 'entityId' | 'entityCharacters'>): string | undefined {
  if (target === undefined || target === 'self') return env.entityCharacters?.[env.entityId]
  if (typeof target === 'object' && target && typeof target.entity === 'string') return env.entityCharacters?.[target.entity]
  return undefined
}

const OTHER_CLIP = '__other__'

/**
 * Picks one of the animations of `characterId`. Without a known sprite (the player, an unknown entity, a host without
 * sprites) it is a free text box, and "Other name…" turns the list into one for names the sprite does not list.
 */
export function ClipPicker({ id, value, onChange, characterId, optional, noneLabel = '(none)' }: { id?: string; value: string; onChange: (clip: string) => void; characterId?: string; optional?: boolean; noneLabel?: string }) {
  const env = useEventEnv()
  const clips = characterId ? env.characterClips?.(characterId) : undefined
  const [typing, setTyping] = useState(false)
  if (!clips || typing || (value !== '' && !clips.some((c) => c.id === value))) {
    return (
      <div className="flex items-center gap-1.5">
        <div className="min-w-0 flex-1">
          <DraftText id={id} value={value} placeholder={optional ? 'optional' : 'e.g. open'} onCommit={onChange} />
        </div>
        {clips && (
          <button type="button" className="shrink-0 text-[11px] text-muted-foreground underline-offset-2 hover:underline" onClick={() => { setTyping(false); if (!clips.some((c) => c.id === value)) onChange('') }}>
            Pick from the list
          </button>
        )}
      </div>
    )
  }
  return (
    <Select
      id={id}
      value={value}
      onChange={(v) => (v === OTHER_CLIP ? setTyping(true) : onChange(v))}
      options={[
        { value: '', label: optional ? noneLabel : 'Choose an animation…' },
        ...clips.map((c) => ({ value: c.id, label: c.loop ? c.id : `${c.id} (plays once)` })),
        { value: OTHER_CLIP, label: 'Other name…' },
      ]}
    />
  )
}

// ── targets ─────────────────────────────────────────────────────────────────────────────────────

function encodeTarget(t: CommandTarget | undefined): string {
  if (t === undefined || t === 'self') return 'self'
  if (t === 'player') return 'player'
  if (t === 'other') return 'other'
  if (typeof t === 'object' && t && typeof t.entity === 'string') return `entity:${t.entity}`
  return 'self'
}

export function TargetPicker({ value, onChange, id, withComponent }: { value: CommandTarget | undefined; onChange: (t: CommandTarget) => void; id?: string; withComponent?: string }) {
  const env = useEventEnv()
  // Only the nodes with a component (Set Current Camera: Cameras): This event and the player too only when they have one (the
  // player's come from its scene; not known = offered).
  const has = useCallback((e: { components?: readonly string[] } | undefined) => !withComponent || !!e?.components?.includes(withComponent), [withComponent])
  const selfHas = !withComponent || has(env.entities.find((e) => e.id === env.entityId))
  const playerHas = !withComponent || !env.playerComponents || env.playerComponents.includes(withComponent)
  const items = useMemo<PickerItem[]>(
    () => [
      ...(selfHas ? [{ id: 'self', label: 'This event', description: 'The entity that owns this event.', group: 'special' }] : []),
      ...(playerHas ? [{ id: 'player', label: 'Player', description: withComponent ? `The player's ${withComponent} (from its scene).` : 'The player character.', group: 'special' }] : []),
      ...(withComponent ? [] : [{ id: 'other', label: 'Other (who started it)', description: 'Whoever caused this run: the one who stepped in, bumped into it, came near or sent the signal. The player when nobody else did.', group: 'special' }]),
      ...env.entities
        .filter((e) => e.id !== env.entityId && has(e))
        .map((e) => ({ id: `entity:${e.id}`, label: e.name || e.id, sub: e.at ?? 'on this map', group: 'entities' })),
    ],
    [env.entities, env.entityId, has, selfHas, playerHas, withComponent],
  )
  const encoded = encodeTarget(value)
  const missing = encoded.startsWith('entity:') && !env.entities.some((e) => `entity:${e.id}` === encoded)
  const target = encoded === 'self' ? env.entities.find((e) => e.id === env.entityId) : encoded.startsWith('entity:') ? env.entities.find((e) => `entity:${e.id}` === encoded) : undefined
  // A node chosen before it lost the component (or This event without one).
  const lacking = !!withComponent && !missing && (encoded === 'player' ? !playerHas : (encoded === 'self' || encoded.startsWith('entity:')) && !!target && !has(target))
  const display =
    encoded === 'self' ? 'This event' : encoded === 'player' ? 'Player' : encoded === 'other' ? 'Other (who started it)' : missing ? `Missing: ${encoded.slice(7)}` : target ? entityLabel(target, env.entities) : encoded.slice(7)
  return (
    <PickerField
      id={id}
      label="Choose a target"
      items={items}
      value={encoded}
      onSelect={(sel) => onChange(sel === 'self' || sel === 'player' || sel === 'other' ? sel : { entity: sel.slice(7) })}
      placeholder="Choose target…"
      groups={[
        { id: 'special', label: 'Special' },
        { id: 'entities', label: withComponent ? `Nodes with a ${withComponent}` : 'Entities on this map' },
        { id: 'areas', label: 'Areas' },
      ]}
      display={display}
      invalid={missing || lacking}
      title={missing ? 'That entity is no longer on this map' : lacking ? (encoded === 'player' ? `The player scene has no ${withComponent} component` : `It has no ${withComponent} component`) : undefined}
    />
  )
}

// ── facing ──────────────────────────────────────────────────────────────────────────────────────

const FACING_BUTTONS: { value: Facing; label: string; Icon: typeof ArrowUp }[] = [
  { value: 'up', label: 'Up', Icon: ArrowUp },
  { value: 'left', label: 'Left', Icon: ArrowLeft },
  { value: 'down', label: 'Down', Icon: ArrowDown },
  { value: 'right', label: 'Right', Icon: ArrowRight },
]

export function FacingPicker({ value, onChange, id }: { value: string; onChange: (f: Facing) => void; id?: string }) {
  return (
    <div id={id} role="radiogroup" aria-label="Direction" className="inline-flex overflow-hidden rounded border border-input">
      {FACING_BUTTONS.map(({ value: f, label, Icon }) => (
        <button
          key={f}
          type="button"
          role="radio"
          aria-checked={value === f}
          aria-label={label}
          title={label}
          onClick={() => onChange(f)}
          className={cn('flex h-7 w-8 items-center justify-center border-r border-input last:border-r-0 hover:bg-accent', value === f && 'bg-primary text-primary-foreground hover:bg-primary')}
        >
          <Icon className="h-3.5 w-3.5" />
        </button>
      ))}
    </div>
  )
}

// ── signals ─────────────────────────────────────────────────────────────────────────────────────

/** A signal name: the built-in ones and those sent or heard on this map, or a new name typed in the search. */
export function SignalPicker({ value, onChange, id }: { value: string; onChange: (name: string) => void; id?: string }) {
  const env = useEventEnv()
  const items = useMemo<PickerItem[]>(() => {
    const known = env.signals ?? BUILT_IN_SIGNALS.map((s) => s.name)
    return known.map((name) => {
      const builtIn = BUILT_IN_SIGNALS.find((s) => s.name === name)
      return builtIn
        ? { id: name, label: name, sub: builtIn.label, description: builtIn.help, group: 'builtIn' }
        : { id: name, label: name, sub: 'on this map', group: 'custom' }
    })
  }, [env.signals])
  return (
    <PickerField
      id={id}
      label="Choose a signal"
      items={items}
      value={value}
      onSelect={onChange}
      placeholder="Choose or type a signal…"
      emptyText="No signal matches. Use the name typed below."
      groups={[
        { id: 'builtIn', label: 'Built in (from an Area)' },
        { id: 'custom', label: 'Sent by Emit Signal' },
      ]}
      display={value || undefined}
      footer={({ query, close }) => {
        const name = cleanSignalName(query)
        if (!name || items.some((i) => i.id === name)) return null
        return (
          <button
            type="button"
            onClick={() => {
              onChange(name)
              close()
            }}
            className="flex w-full items-center gap-1.5 rounded px-2 py-1 text-left text-xs text-primary hover:bg-accent"
          >
            <Plus className="h-3 w-3" aria-hidden />
            Use “{name}”
          </button>
        )
      }}
    />
  )
}

/** Who must send a signal: anyone, this entity, or one entity of the map ('' / 'self' / an editor id). */
export function SignalSenderPicker({ value, onChange, id }: { value: string; onChange: (from: string) => void; id?: string }) {
  const env = useEventEnv()
  // Each Area of a Node with several (or of tiles / shapes) sends its own body signals: "Node › Area" listens to one.
  const areas = useMemo(
    () =>
      (env.signalAreas ?? []).map((a) => {
        const node = env.entities.find((e) => e.id === a.entityId)
        const owner = a.entityId === env.entityId ? 'This entity' : node ? entityLabel(node, env.entities) : a.entityId
        return { id: a.id, label: `${owner} › ${a.name || 'Area'}` }
      }),
    [env.signalAreas, env.entities, env.entityId],
  )
  const items = useMemo<PickerItem[]>(
    () => [
      { id: SIGNAL_FROM_ANY, label: 'Anyone', description: 'Any entity on this map that sends it.', group: 'special' },
      { id: SIGNAL_FROM_SELF, label: 'This entity', description: 'Only when this entity sends it (its own Area, its own Emit Signal).', group: 'special' },
      ...env.entities.filter((e) => e.id !== env.entityId).map((e) => ({ id: e.id, label: e.name || e.id, sub: e.at ?? 'on this map', group: 'entities' })),
      ...numberRepeats(areas, (a) => a.label, (a, label) => ({ ...a, label })).map((a) => ({ id: a.id, label: a.label, description: 'Only body_entered / body_exited of this Area.', group: 'areas' })),
    ],
    [env.entities, env.entityId, areas],
  )
  const area = areas.find((a) => a.id === value)
  const sender = env.entities.find((e) => e.id === value)
  const missing = value !== SIGNAL_FROM_ANY && value !== SIGNAL_FROM_SELF && !env.entities.some((e) => e.id === value) && !area
  const display =
    value === SIGNAL_FROM_ANY ? 'Anyone' : value === SIGNAL_FROM_SELF ? 'This entity' : missing ? `Missing: ${value}` : (area?.label ?? (sender ? entityLabel(sender, env.entities) : value))
  return (
    <PickerField
      id={id}
      label="Choose who sends it"
      items={items}
      value={value}
      onSelect={onChange}
      placeholder="Anyone"
      groups={[
        { id: 'special', label: 'Special' },
        { id: 'entities', label: 'Entities on this map' },
        { id: 'areas', label: 'Areas' },
      ]}
      display={display}
      invalid={missing}
      title={missing ? 'That entity is no longer on this map' : undefined}
    />
  )
}

// ── areas and groups (event nodes) ──────────────────────────────────────────────────────────────

/** Which of the owner's Areas an event node is about: '' = any of them, or one Area (a Node with several). */
export function AreaPicker({ value, onChange, id }: { value: string; onChange: (area: string) => void; id?: string }) {
  const env = useEventEnv()
  const areas = env.areas ?? []
  const missing = value !== '' && !areas.some((a) => a.id === value)
  const options = [
    { value: '', label: env.hasArea === false ? 'Any of its Areas (it has none yet)' : 'Any of its Areas' },
    ...numberRepeats(
      areas.map((a) => ({ value: a.id, label: a.name || 'Area' })),
      (o) => o.label,
      (o, label) => ({ ...o, label }),
    ),
    ...(missing ? [{ value, label: 'Missing Area' }] : []),
  ]
  return <Select id={id} value={value} options={options} onChange={onChange} />
}

/** A group name: one used on this map, or a new one typed in the search. */
export function GroupPicker({ value, onChange, id }: { value: string; onChange: (group: string) => void; id?: string }) {
  const env = useEventEnv()
  const items = useMemo<PickerItem[]>(() => (env.groups ?? []).map((g) => ({ id: g, label: g, sub: 'on this map' })), [env.groups])
  return (
    <PickerField
      id={id}
      label="Choose a group"
      items={items}
      value={value}
      onSelect={onChange}
      placeholder="Choose or type a group…"
      emptyText="No group matches. Use the name typed below."
      display={value || undefined}
      footer={({ query, close }) => {
        const name = query.trim()
        if (!name || items.some((i) => i.id === name)) return null
        return (
          <button
            type="button"
            onClick={() => {
              onChange(name)
              close()
            }}
            className="flex w-full items-center gap-1.5 rounded px-2 py-1 text-left text-xs text-primary hover:bg-accent"
          >
            <Plus className="h-3 w-3" aria-hidden />
            Use “{name}”
          </button>
        )
      }}
    />
  )
}

/** A terrain kind: the tiles' `ground` data, the names an old Terrain node gives its tiles, or a new one typed in. */
export function TerrainPicker({ value, onChange, id }: { value: string; onChange: (kind: string) => void; id?: string }) {
  const env = useEventEnv()
  const items = useMemo<PickerItem[]>(() => (env.terrainKinds ?? []).map((k) => ({ id: k, label: k, sub: 'a terrain kind' })), [env.terrainKinds])
  return (
    <PickerField
      id={id}
      label="Choose a terrain kind"
      items={items}
      value={value}
      onSelect={onChange}
      placeholder="Choose or type a terrain kind…"
      emptyText="No kind matches. Use the name typed below."
      display={value || undefined}
      footer={({ query, close }) => {
        const name = query.trim()
        if (!name || items.some((i) => i.id === name)) return null
        return (
          <button
            type="button"
            onClick={() => {
              onChange(name)
              close()
            }}
            className="flex w-full items-center gap-1.5 rounded px-2 py-1 text-left text-xs text-primary hover:bg-accent"
          >
            <Plus className="h-3 w-3" aria-hidden />
            Use “{name}”
          </button>
        )
      }}
    />
  )
}
