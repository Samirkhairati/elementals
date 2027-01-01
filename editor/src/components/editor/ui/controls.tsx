// Small shared editor controls. They only compose the design-token classes from src/index.css
// (.ed-field, .ed-input, .ed-seg, ...), so every panel gets the same heights, paddings and label column.

import { Slider } from './fields'
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown, ChevronRight, Eye, EyeOff, Info, Magnet, Maximize, Minus, Plus, RotateCcw } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useDismiss } from '@/hooks/useDismiss'
import { useRememberedOpen } from '@/lib/openState'
import { MAX_ZOOM, MIN_ZOOM, sliderToZoom, zoomLabel, zoomToSlider } from '@/lib/zoom'
import { startFrameLoop } from '@/lib/frameLoop'

// ── Field row ───────────────────────────────────────────────────────────────────────────────────

interface FieldProps {
  label: React.ReactNode
  /** Tooltip with a longer explanation. */
  hint?: string
  /** Longer explanation shown in an info popover next to the label (click the "i"). */
  info?: React.ReactNode
  /** Put the label above the control instead of in the 88px label column. */
  stack?: boolean
  htmlFor?: string
  className?: string
  /** The field differs from the scene it belongs to (a node of an instance): the label gets the overridden accent and a revert arrow. */
  override?: FieldOverride
  children: React.ReactNode
}

/** An overridden field: what reverting it does. */
export interface FieldOverride {
  onRevert: () => void
  /** What it is put back to (absent = the scene's value). */
  title?: string
}

/** The little arrow that puts an overridden property back to the scene's value. */
export function RevertButton({ onRevert, label, title = "Revert to the scene's value" }: { onRevert: () => void; label?: string; title?: string }) {
  return (
    <button
      type="button"
      className="inline-flex size-4 shrink-0 items-center justify-center rounded-sm text-teal-400 hover:bg-teal-400/15"
      title={title}
      aria-label={label ? `Revert ${label}` : title}
      data-testid="revert-override"
      onClick={onRevert}
    >
      <RotateCcw className="size-3" />
    </button>
  )
}

/** `label | control` row on the shared 88px label column. */
export function Field({ label, hint, info, stack, htmlFor, className, override, children }: FieldProps) {
  return (
    <div className={cn('ed-field', className)} data-stack={stack ? 'true' : undefined} data-overridden={override ? 'true' : undefined}>
      <div className="flex min-w-0 items-center gap-1">
        <label className={cn('ed-label', override && 'text-teal-400')} htmlFor={htmlFor} title={hint}>
          {label}
        </label>
        {info ? <InfoTip>{info}</InfoTip> : null}
        {override ? <RevertButton onRevert={override.onRevert} title={override.title} label={typeof label === 'string' ? label : undefined} /> : null}
      </div>
      {/* Controls sit on the right edge so switches, segmented controls and inputs line up; stacked fields start at the left. */}
      <div className={cn('flex min-w-0 items-center gap-2', stack ? 'justify-start' : 'justify-end')}>{children}</div>
    </div>
  )
}

// ── Info popover ────────────────────────────────────────────────────────────────────────────────

/**
 * A small "i" that opens an explanation on click (closes on outside click, Escape or scroll). Keeps long help
 * text out of the layout: put it next to the label or title it explains.
 */
/** `width`: the bubble's width in pixels (a longer guide may take more than the usual 260). */
export function InfoTip({ children, label = 'More info', className, width = 260 }: { children: React.ReactNode; label?: string; className?: string; width?: number }) {
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)
  const button = useRef<HTMLButtonElement>(null)
  const bubble = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    if (!open || !button.current) return
    const r = button.current.getBoundingClientRect()
    const left = Math.max(8, Math.min(window.innerWidth - width - 8, r.left + r.width / 2 - width / 2))
    setPos({ left, top: r.bottom + 6 })
  }, [open, width])

  useDismiss(open, [bubble, button], () => setOpen(false), { onResize: true, onScroll: 'any' })

  return (
    <>
      <button
        ref={button}
        type="button"
        aria-label={label}
        aria-expanded={open}
        data-active={open ? 'true' : undefined}
        onClick={(e) => {
          e.stopPropagation()
          setOpen((o) => !o)
        }}
        className={cn('inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-muted-foreground/70 hover:text-foreground data-[active=true]:text-primary', className)}
      >
        <Info className="h-3 w-3" />
      </button>
      {open && pos
        ? createPortal(
            <div
              ref={bubble}
              role="tooltip"
              style={{ position: 'fixed', left: pos.left, top: pos.top, width }}
              className="z-[200] rounded-md border border-border bg-popover p-2 text-ed-label leading-4 text-popover-foreground shadow-lg"
            >
              {children}
            </div>,
            document.body,
          )
        : null}
    </>
  )
}

// ── Zoom controls ───────────────────────────────────────────────────────────────────────────────

interface ZoomControlsProps {
  /** Current zoom factor (1 = 100%). */
  zoom: number
  onZoomIn: () => void
  onZoomOut: () => void
  /** Back to the fitted view. */
  onFit: () => void
  /** True while the view already is the fitted one. */
  fitted?: boolean
  className?: string
  /** Adds a slider between the buttons (log scale): called with the new zoom factor. */
  onZoomTo?: (zoom: number) => void
  /** Adds a "100%" button. */
  onActualSize?: () => void
  /** Range of the slider (defaults to the image viewers' 25% - 3200%). */
  minZoom?: number
  maxZoom?: number
  /** Tooltip of the fit button. */
  fitLabel?: string
  /** Narrower slider and read-out, for side panels. */
  compact?: boolean
}

export function ZoomControls({ zoom, onZoomIn, onZoomOut, onFit, fitted, className, onZoomTo, onActualSize, minZoom = MIN_ZOOM, maxZoom = MAX_ZOOM, fitLabel = 'Reset the view to fit', compact = false }: ZoomControlsProps) {
  const readout = (
    <span className={cn('ed-mono text-center text-ed-label text-muted-foreground', compact ? 'w-11' : 'w-14')} data-testid="zoom-readout">
      {zoomLabel(zoom)}
    </span>
  )
  return (
    <div className={cn('flex items-center gap-0.5 rounded-md border border-border bg-background/80 p-0.5 backdrop-blur', className)} data-testid="zoom-controls" onMouseDown={(e) => e.stopPropagation()}>
      <IconButton title="Zoom out" aria-label="Zoom out" onClick={onZoomOut}>
        <Minus />
      </IconButton>
      {onZoomTo ? (
        <>
          <Slider aria-label="Zoom" className={cn('flex-none', compact ? 'w-14' : 'w-28')} min={Math.log2(minZoom)} max={Math.log2(maxZoom)} step={0.01} value={zoomToSlider(zoom, minZoom, maxZoom)} onChange={(v) => onZoomTo(sliderToZoom(v, minZoom, maxZoom))} />
          <IconButton title="Zoom in" aria-label="Zoom in" onClick={onZoomIn}>
            <Plus />
          </IconButton>
          {readout}
        </>
      ) : (
        <>
          {readout}
          <IconButton title="Zoom in" aria-label="Zoom in" onClick={onZoomIn}>
            <Plus />
          </IconButton>
        </>
      )}
      {onActualSize && (
        <IconButton title="Actual size (100%)" aria-label="Actual size" active={Math.abs(zoom - 1) < 1e-6} onClick={onActualSize}>
          <span className="text-[10px] font-medium leading-none">1:1</span>
        </IconButton>
      )}
      <IconButton title={fitLabel} aria-label="Fit view" active={fitted} onClick={onFit}>
        <Maximize />
      </IconButton>
    </div>
  )
}

/** Section heading with an optional info popover. */
export function SectionTitle({ children, info, actions }: { children: React.ReactNode; info?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="flex h-row items-center justify-between gap-2">
      <div className="flex items-center gap-1">
        <span className="ed-section-title">{children}</span>
        {info ? <InfoTip>{info}</InfoTip> : null}
      </div>
      {actions}
    </div>
  )
}

/** A read-only value in a label column row (derived values such as the pixel anchor). */
export function ReadoutField({ label, info, testId = 'readout-value', children }: { label: React.ReactNode; info?: React.ReactNode; testId?: string; children: React.ReactNode }) {
  return (
    <Field label={label} info={info}>
      <span className="ed-mono truncate text-right text-ed-body text-muted-foreground" data-testid={testId}>
        {children}
      </span>
    </Field>
  )
}

// ── Number field ────────────────────────────────────────────────────────────────────────────────

interface NumberFieldProps {
  value: number
  onCommit: (value: number) => void
  min?: number
  max?: number
  step?: number
  unit?: string
  /** Round to whole numbers (default true when step >= 1). */
  integer?: boolean
  disabled?: boolean
  id?: string
  'aria-label'?: string
  className?: string
  align?: 'left' | 'right'
  /** Compact widths (spec §8.8): xs 56px for 1-2 digit integers, sm 72px for numbers with units. Default fills the row. */
  size?: 'xs' | 'sm'
}

/** Right padding that leaves room for a unit label drawn at 10px (about 6.5px per character) plus gaps. */
function unitPadding(unit: string): number {
  return Math.ceil(unit.length * 6.5) + 16
}

function formatNumber(v: number): string {
  if (!Number.isFinite(v)) return ''
  return String(Math.round(v * 1000) / 1000)
}

/**
 * Numeric input that keeps a text draft while typing and commits ONCE on Enter / blur / arrow keys
 * (ArrowUp/Down add the step, Shift = x10), so typing "128" is not three undo steps.
 */
export function NumberField({
  value,
  onCommit,
  min,
  max,
  step = 1,
  unit,
  integer,
  disabled,
  id,
  className,
  align = 'left',
  size,
  ...rest
}: NumberFieldProps) {
  const [draft, setDraft] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const whole = integer ?? step >= 1

  const clamp = (n: number) => {
    let v = whole ? Math.round(n) : Math.round(n * 1000) / 1000
    if (min !== undefined) v = Math.max(min, v)
    if (max !== undefined) v = Math.min(max, v)
    return v
  }

  const commit = (text: string) => {
    setDraft(null)
    if (text.trim() === '') return
    const n = Number(text)
    if (!Number.isFinite(n)) return
    const next = clamp(n)
    if (next !== value) onCommit(next)
  }

  return (
    <div className={cn('ed-input-wrap', size === 'xs' ? 'w-14' : size === 'sm' ? 'w-[72px]' : 'w-full', className)}>
      <input
        ref={inputRef}
        id={id}
        type="text"
        inputMode="decimal"
        className="ed-input"
        data-align={align}
        data-unit={unit ? 'true' : undefined}
        // Keep the number clear of the unit label whatever its length ("px" vs "tiles").
        style={unit ? { paddingRight: unitPadding(unit) } : undefined}
        disabled={disabled}
        aria-label={rest['aria-label']}
        value={draft ?? formatNumber(value)}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={(e) => {
          if (draft !== null) commit(e.target.value)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            commit(e.currentTarget.value)
            e.currentTarget.blur()
          } else if (e.key === 'Escape') {
            setDraft(null)
            e.currentTarget.blur()
          } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault()
            const base = draft !== null && Number.isFinite(Number(draft)) ? Number(draft) : value
            const delta = (e.key === 'ArrowUp' ? 1 : -1) * step * (e.shiftKey ? 10 : 1)
            const next = clamp(base + delta)
            setDraft(null)
            if (next !== value) onCommit(next)
          }
        }}
      />
      {unit ? <span className="ed-input-unit">{unit}</span> : null}
    </div>
  )
}

// ── Text field ──────────────────────────────────────────────────────────────────────────────────

interface TextFieldProps {
  value: string
  onCommit: (value: string) => void
  placeholder?: string
  id?: string
  disabled?: boolean
  'aria-label'?: string
  className?: string
}

/** Text input that commits on Enter / blur (one history step per edit, not per keystroke). */
export function TextField({ value, onCommit, placeholder, id, disabled, className, ...rest }: TextFieldProps) {
  const [draft, setDraft] = useState<string | null>(null)
  const commit = (text: string) => {
    setDraft(null)
    if (text !== value) onCommit(text)
  }
  return (
    <input
      id={id}
      type="text"
      className={cn('ed-input', className)}
      placeholder={placeholder}
      disabled={disabled}
      aria-label={rest['aria-label']}
      value={draft ?? value}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={(e) => {
        if (draft !== null) commit(e.target.value)
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          commit(e.currentTarget.value)
          e.currentTarget.blur()
        } else if (e.key === 'Escape') {
          setDraft(null)
          e.currentTarget.blur()
        }
      }}
    />
  )
}

// ── Segmented control ───────────────────────────────────────────────────────────────────────────

export interface SegmentedOption<T extends string> {
  value: T
  label?: React.ReactNode
  icon?: React.ReactNode
  title?: string
  /** Accessible name when the visible label is only a symbol (arrows ...). */
  ariaLabel?: string
  tone?: 'solid' | 'trigger'
}

interface SegmentedProps<T extends string> {
  value: T
  options: SegmentedOption<T>[]
  onChange: (value: T) => void
  'aria-label'?: string
  className?: string
}

export function Segmented<T extends string>({ value, options, onChange, className, ...rest }: SegmentedProps<T>) {
  return (
    <div className={cn('ed-seg', className)} role="radiogroup" aria-label={rest['aria-label']}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          aria-label={o.ariaLabel ?? (typeof o.label === 'string' ? undefined : o.title)}
          title={o.title}
          data-active={o.value === value ? 'true' : undefined}
          data-tone={o.tone}
          onClick={() => onChange(o.value)}
        >
          {o.icon}
          {o.label}
        </button>
      ))}
    </div>
  )
}

// ── Switch ──────────────────────────────────────────────────────────────────────────────────────

interface ToggleProps {
  checked: boolean
  onChange: (checked: boolean) => void
  disabled?: boolean
  id?: string
  'aria-label'?: string
}

export function Toggle({ checked, onChange, disabled, id, ...rest }: ToggleProps) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={rest['aria-label']}
      disabled={disabled}
      className="ed-switch"
      onClick={() => onChange(!checked)}
    />
  )
}

// ── Buttons ─────────────────────────────────────────────────────────────────────────────────────

interface EdButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'default' | 'primary' | 'danger' | 'destructive' | 'dashed'
  size?: 'default' | 'sm'
}

export const EdButton = React.forwardRef<HTMLButtonElement, EdButtonProps>(function EdButton(
  { variant = 'default', size = 'default', className, type = 'button', ...props },
  ref,
) {
  return <button ref={ref} type={type} className={cn('ed-btn', className)} data-variant={variant} data-size={size} {...props} />
})

interface IconButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  active?: boolean
  tone?: 'danger'
}

export const IconButton = React.forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { active, tone, className, type = 'button', ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={cn('ed-iconbtn', className)}
      data-active={active ? 'true' : undefined}
      data-tone={tone}
      {...props}
    />
  )
})

/** The eye of a row or card: shows / hides what it belongs to (`name` goes into its label: "Hide trees"). */
export function EyeButton({ visible, onToggle, name, title, disabled }: { visible: boolean; onToggle: () => void; name: string; title?: string; disabled?: boolean }) {
  return (
    <IconButton
      aria-label={`${visible ? 'Hide' : 'Show'} ${name}`}
      aria-pressed={visible}
      title={title ?? (visible ? `Hide ${name}` : `Show ${name}`)}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation()
        onToggle()
      }}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      {visible ? <Eye /> : <EyeOff />}
    </IconButton>
  )
}

/** Puts something back to its defaults. */
export function ResetButton({ name, onReset, disabled }: { name: string; onReset: () => void; disabled?: boolean }) {
  return (
    <IconButton
      aria-label={`Reset ${name}`}
      title={`Reset ${name}`}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation()
        onReset()
      }}
    >
      <RotateCcw />
    </IconButton>
  )
}

/** The magnet: when on, sizes and offsets snap to whole tiles (hold Shift while dragging to place freely). */
export function SnapToggle({ on, onChange, step }: { on: boolean; onChange: (on: boolean) => void; step: number }) {
  return (
    <IconButton
      title={on ? `Snapping to ${step} px tiles (hold Shift to place freely)` : `Snap to ${step} px tiles`}
      aria-label="Snap to tiles"
      aria-pressed={on}
      active={on}
      onClick={() => onChange(!on)}
    >
      <Magnet />
    </IconButton>
  )
}

// ── Misc ────────────────────────────────────────────────────────────────────────────────────────

export function Badge({
  tone,
  children,
  title,
  className,
}: {
  tone?: 'solid' | 'trigger' | 'event' | 'move' | 'warn'
  children: React.ReactNode
  title?: string
  className?: string
}) {
  return (
    <span className={cn('ed-badge', className)} data-tone={tone} title={title}>
      {children}
    </span>
  )
}

/** Animation clock in ms: advances every frame while `running`, holds its value while paused. */
export function useAnimationClock(running: boolean): number {
  const [tick, setTick] = useState(0)
  const tickRef = useRef(0)
  useEffect(() => {
    if (!running) return
    let t0: number | null = null
    const base = tickRef.current
    // capped (a re-render per display frame, 120-165 Hz, while a preview played), see lib/frameLoop
    return startFrameLoop((t) => {
      if (t0 === null) t0 = t
      tickRef.current = base + (t - t0)
      setTick(tickRef.current)
    })
  }, [running])
  return tick
}

// ── Compact layout helpers (spec §8.8) ──────────────────────────────────────────────────────────

/** Related values on one line: `W [32] × H [48]`. */
export function FieldRow({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn('flex flex-wrap items-center gap-x-2 gap-y-1', className)}>{children}</div>
}

/** A field with two numbers side by side (width and height, x and y), each half of the control column: give them a `unit`. */
export function PairField({ children, ...field }: Omit<FieldProps, 'stack'>) {
  return (
    <Field {...field}>
      <div className="grid min-w-0 flex-1 grid-cols-2 gap-1.5">{children}</div>
    </Field>
  )
}

/** A slider and its number together (fps, speed, scale). */
export function SliderNumber({ value, onCommit, min, max, step = 1, unit, label }: { value: number; onCommit: (v: number) => void; min: number; max: number; step?: number; unit?: string; label: string }) {
  return (
    <div className="flex min-w-0 flex-1 items-center gap-1.5">
      <Slider aria-label={`${label} slider`} className="min-w-8" min={min} max={max} step={step} value={Math.min(max, Math.max(min, value))} onChange={onCommit} />
      <NumberField aria-label={label} className={unit ? 'w-[60px] shrink-0' : 'w-[50px] shrink-0'} value={value} min={min} step={step} unit={unit} onCommit={onCommit} />
    </div>
  )
}

// ── Card ────────────────────────────────────────────────────────────────────────────────────────

interface CardProps {
  title: React.ReactNode
  /** Small uppercase heading (a panel's own card: "LAYER", "IMAGES · trees") instead of a normal title (an item). */
  caps?: boolean
  icon?: React.ReactNode
  /** CSS colour of the head's left stripe (default slate). */
  accent?: string
  /** Muted one-line text after the title. */
  summary?: React.ReactNode
  info?: React.ReactNode
  /** Accessible name of the info button. */
  infoLabel?: string
  /** Buttons and badges at the right of the head (clicks on them never toggle the card). */
  actions?: React.ReactNode
  /** Collapsible when given: controlled by `open` + `onOpenChange`, or uncontrolled from `defaultOpen`. */
  collapsible?: boolean
  open?: boolean
  /** Closed unless given. */
  defaultOpen?: boolean
  /** Remembers what the author opened under this key (`lib/openState.ts`), shared by every card with the same key. */
  openKey?: string
  onOpenChange?: (open: boolean) => void
  /** Hide the body while closed instead of unmounting it (it holds state or listeners that must live on). */
  keepMounted?: boolean
  /** Dims the body (a switched-off section). */
  dim?: boolean
  className?: string
  bodyClassName?: string
  'data-testid'?: string
  children?: React.ReactNode
}

/** The one card of the editor: accent-striped head (title, icon, summary, actions), then a padded body. */
export function Card({ title, caps, icon, accent, summary, info, infoLabel, actions, collapsible, open: openProp, defaultOpen = false, openKey, onOpenChange, keepMounted, dim, className, bodyClassName, children, ...rest }: CardProps) {
  const [own, setOwn] = useRememberedOpen(openKey ?? null, defaultOpen)
  const open = !collapsible || (openProp ?? own)
  const toggle = () => {
    setOwn(!open)
    onOpenChange?.(!open)
  }
  const Chevron = open ? ChevronDown : ChevronRight
  return (
    <section className={cn('ed-card', className)} style={accent ? { ['--card-accent' as string]: accent } : undefined} data-testid={rest['data-testid']}>
      <div className="ed-card-head">
        {collapsible ? (
          <button type="button" aria-expanded={open} className="flex h-full min-w-0 flex-1 items-center gap-1.5 text-left" onClick={toggle}>
            <Chevron className="ed-icon text-muted-foreground" />
            <CardTitle title={title} caps={caps} icon={icon} summary={summary} />
          </button>
        ) : (
          <div className="flex min-w-0 flex-1 items-center gap-1.5">
            <CardTitle title={title} caps={caps} icon={icon} summary={summary} />
          </div>
        )}
        {info ? <InfoTip label={infoLabel}>{info}</InfoTip> : null}
        {actions ? <div className="flex shrink-0 items-center gap-0.5">{actions}</div> : null}
      </div>
      {(open || keepMounted) && children !== undefined && children !== null && children !== false ? (
        <div className={cn('ed-card-body', dim && 'opacity-40', bodyClassName)} hidden={!open}>
          {children}
        </div>
      ) : null}
    </section>
  )
}

function CardTitle({ title, caps, icon, summary }: { title: React.ReactNode; caps?: boolean; icon?: React.ReactNode; summary?: React.ReactNode }) {
  return (
    <>
      {icon ? <span className="flex shrink-0 text-muted-foreground [&>svg]:size-3.5">{icon}</span> : null}
      <span className={cn('min-w-0 truncate', caps ? 'ed-section-title' : 'text-ed-body font-medium text-foreground')}>{title}</span>
      {summary ? <span className="min-w-0 flex-1 truncate text-ed-label text-muted-foreground">{summary}</span> : null}
    </>
  )
}

/** Collapsible card that shows a one-line summary while closed. */
export function Section({ title, summary, info, defaultOpen = false, openKey, children }: { title: React.ReactNode; summary?: React.ReactNode; info?: React.ReactNode; defaultOpen?: boolean; openKey?: string; children: React.ReactNode }) {
  return (
    <Card collapsible defaultOpen={defaultOpen} openKey={openKey} title={title} summary={summary} info={info}>
      {children}
    </Card>
  )
}
