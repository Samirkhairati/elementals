// The masks of a look, like Lightroom's: Global on top (the whole subject, always there), then the author's masks, each with a picture of
// what it selects. The picked mask opens and shows its parts, which add to, subtract from or intersect what the ones before them select;
// the picked part shows its settings here and its handles on the canvas (konva/KonvaMaskEditor). What a mask does (colours, shaders) is
// edited below by the same editors Global uses (LookPanel).

import { ArrowDown, ArrowUp, Brush, Circle, Cloudy, Contrast, Copy, Crosshair, Droplet, Eraser, Globe, Lamp, Layers, Minus, MoreHorizontal, Mountain, Pencil, Pipette, Plus, Square, SquareDashed, SunDim, Sunrise, Trash2, X } from 'lucide-react'
import React, { useCallback, useEffect, useRef, useState } from 'react'
import { LIGHT_HEIGHT_MAX, MAX_COMPONENTS, MAX_MASKS } from '../../../../../shared/look/schema'
import type { LookMask, MaskComponent, MaskComponentType, MaskMode } from '../../../../../shared/look/types'
import { canAddComponent, canAddMask, COMPONENT_GROUPS, COMPONENT_LABELS, type MaskChoice, MODE_LABELS, moveBy, newComponent, newMask, updateComponent } from '@/lib/look/lookEdit'
import { drawThumbs, type ThumbScene } from '@/lib/look/maskThumbs'
import { getLookView, setLookView, setMaskEraser, useLookView, type LookViewState } from '@/lib/look/lookView'
import { describeBindings } from '@/lib/shortcuts'
import { useBindings } from '@/store/shortcutStore'
import { cn } from '@/lib/utils'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Card, EdButton, EyeButton, Field, IconButton, NumberField, Segmented } from '../ui/controls'
import { ColorField } from '../ui/fields'
import { RenameInput } from '../ui/RenameInput'
import { TreeChevron, TreeLeafRow } from '../ui/tree'
import { LookSlider, type Change } from './lookControls'

type Box = { x: number; y: number; w: number; h: number }

export const COMPONENT_ICONS: Record<MaskComponentType, React.ReactNode> = {
  all: <Layers />,
  linear: <SquareDashed />,
  radial: <Circle />,
  rect: <Square />,
  brush: <Brush />,
  color: <Droplet />,
  luminance: <SunDim />,
  rays: <Sunrise />,
  shadow: <Cloudy />,
  lamps: <Lamp />,
  height: <Mountain />,
}

const MODE_ICONS: Record<MaskMode, React.ReactNode> = {
  add: <Plus />,
  subtract: <Minus />,
  intersect: <X />,
}

/** Samples a colour from the screen with looks switched off (the colour range compares against the original). */
async function pickScreenColor(): Promise<string | null> {
  const Picker = (window as unknown as { EyeDropper?: new () => { open: () => Promise<{ sRGBHex: string }> } }).EyeDropper
  if (!Picker) return null
  const was = getLookView()
  setLookView({ enabled: false })
  try {
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    const r = await new Picker().open()
    return r.sRGBHex
  } catch {
    return null
  } finally {
    setLookView({ enabled: was.enabled })
  }
}

function AddMenu({ label, mode, disabled, onAdd, children }: { label: string; mode: MaskMode | 'new'; disabled?: boolean; onAdd: (choice: MaskChoice) => void; children: React.ReactNode }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild disabled={disabled}>
        {children}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        {COMPONENT_GROUPS.map((g, i) => (
          <React.Fragment key={g.label}>
            {i > 0 ? <DropdownMenuSeparator /> : null}
            <DropdownMenuLabel>{i === 0 ? `${label}: ${g.label.toLowerCase()}` : g.label}</DropdownMenuLabel>
            {g.items.filter((c) => mode === 'new' || c.type !== 'all').map((c) => (
              <DropdownMenuItem key={c.label} title={c.title} onSelect={() => onAdd(c)}>
                {COMPONENT_ICONS[c.type]}
                {c.label}
              </DropdownMenuItem>
            ))}
          </React.Fragment>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

const num = (label: string, value: number, onCommit: (v: number) => void, opts: { min?: number; max?: number; step?: number; unit?: string } = {}) => (
  <label className="flex min-w-0 items-center gap-1 text-ed-label text-muted-foreground">
    <span className="w-5 shrink-0">{label}</span>
    <NumberField aria-label={label} size="sm" value={Math.round(value * 100) / 100} step={opts.step ?? 1} min={opts.min} max={opts.max} unit={opts.unit} onCommit={onCommit} />
  </label>
)

/** The settings of one component (geometry as numbers; the canvas handles do the same by dragging). */
function ComponentSettings({ c, onChange, view }: { c: MaskComponent; onChange: Change<MaskComponent>; view: LookViewState }) {
  const bindings = useBindings()
  const keys = (action: string) => {
    const shown = describeBindings(action, bindings)
    return shown ? ` (${shown})` : ''
  }
  const set = (patch: Partial<MaskComponent>, done = true) => onChange({ ...c, ...patch } as MaskComponent, done)
  const strength = <LookSlider label="Strength" value={Math.round((c.strength ?? 1) * 100)} defaultValue={100} min={0} max={100} step={1} onChange={(v, done) => set({ strength: v >= 100 ? undefined : v / 100 }, done)} />
  switch (c.type) {
    case 'all':
      return strength
    case 'linear':
      return (
        <>
          <div className="grid grid-cols-2 gap-1">
            {num('X1', c.x1, (x1) => set({ x1 }))}
            {num('Y1', c.y1, (y1) => set({ y1 }))}
            {num('X2', c.x2, (x2) => set({ x2 }))}
            {num('Y2', c.y2, (y2) => set({ y2 }))}
          </div>
          {strength}
        </>
      )
    case 'radial':
      return (
        <>
          <div className="grid grid-cols-2 gap-1">
            {num('X', c.cx, (cx) => set({ cx }))}
            {num('Y', c.cy, (cy) => set({ cy }))}
            {num('RX', c.rx, (rx) => set({ rx }), { min: 1 })}
            {num('RY', c.ry, (ry) => set({ ry }), { min: 1 })}
          </div>
          <LookSlider label="Feather" value={Math.round((c.feather ?? 0.5) * 100)} defaultValue={50} min={0} max={100} step={1} onChange={(v, done) => set({ feather: v / 100 }, done)} />
          <LookSlider label="Rotation" value={c.rotation ?? 0} min={-180} max={180} step={1} unit="°" onChange={(rotation, done) => set({ rotation }, done)} />
          {strength}
        </>
      )
    case 'rect':
      return (
        <>
          <div className="grid grid-cols-2 gap-1">
            {num('X', c.x, (x) => set({ x }))}
            {num('Y', c.y, (y) => set({ y }))}
            {num('W', c.w, (w) => set({ w }), { min: 1 })}
            {num('H', c.h, (h) => set({ h }), { min: 1 })}
          </div>
          <LookSlider label="Feather" value={c.feather ?? 0} min={0} max={Math.max(8, Math.round(Math.min(c.w, c.h) / 2))} step={1} unit="px" onChange={(feather, done) => set({ feather }, done)} />
          <LookSlider label="Corner radius" value={c.radius ?? 0} min={0} max={Math.max(8, Math.round(Math.min(c.w, c.h) / 2))} step={1} unit="px" onChange={(radius, done) => set({ radius }, done)} />
          {strength}
        </>
      )
    case 'brush': {
      const b = view.brush
      const setBrush = (patch: Partial<LookViewState['brush']>) => setLookView((s) => ({ brush: { ...s.brush, ...patch } }))
      return (
        <>
          <Segmented<'brush' | 'eraser'>
            aria-label="Brush or eraser"
            value={b.erase ? 'eraser' : 'brush'}
            options={[
              { value: 'brush', label: 'Brush', icon: <Brush />, title: `Paint what the mask selects${keys('tool.brush')}` },
              { value: 'eraser', label: 'Eraser', icon: <Eraser />, title: `Rub out what was painted${keys('tool.eraser')}; or hold Alt with the brush` },
            ]}
            onChange={(v) => setMaskEraser(v === 'eraser')}
          />
          <LookSlider label="Size" value={b.size} defaultValue={24} min={1} max={400} step={1} unit="px" onChange={(size) => setBrush({ size })} />
          <LookSlider label="Feather" value={Math.round(b.feather * 100)} defaultValue={60} min={0} max={100} step={1} onChange={(v) => setBrush({ feather: v / 100 })} />
          <LookSlider label="Flow" value={Math.round(b.flow * 100)} defaultValue={80} min={1} max={100} step={1} onChange={(v) => setBrush({ flow: v / 100 })} />
          <div className="flex items-center justify-between ed-hint">
            <span>{c.strokes.length} stroke{c.strokes.length === 1 ? '' : 's'}</span>
            <EdButton size="sm" disabled={c.strokes.length === 0} onClick={() => set({ strokes: [] })}>
              Clear
            </EdButton>
          </div>
          {strength}
        </>
      )
    }
    case 'color':
      return (
        <>
          <Field label="Color">
            <ColorField aria-label="Colour to select" value={c.color} onChange={(color) => set({ color })} />
            <IconButton
              aria-label="Pick a colour on screen"
              title="Pick a colour on screen (looks are hidden while picking)"
              onClick={async () => {
                const color = await pickScreenColor()
                if (color) set({ color })
              }}
            >
              <Pipette />
            </IconButton>
          </Field>
          <LookSlider label="Range" value={c.range ?? 30} defaultValue={30} min={0} max={100} step={1} onChange={(range, done) => set({ range }, done)} />
          <LookSlider label="Softness" value={c.softness ?? 50} defaultValue={50} min={0} max={100} step={1} onChange={(softness, done) => set({ softness }, done)} />
          {strength}
        </>
      )
    case 'height': {
      const px = (v: number | undefined) => Math.round((v ?? 0) * LIGHT_HEIGHT_MAX)
      return (
        <>
          <LookSlider label="From" value={px(c.low)} defaultValue={16} min={0} max={LIGHT_HEIGHT_MAX} step={1} unit="px" onChange={(v, done) => set({ low: Math.min(v / LIGHT_HEIGHT_MAX, c.high) }, done)} />
          <LookSlider label="To" value={px(c.high)} defaultValue={LIGHT_HEIGHT_MAX} min={0} max={LIGHT_HEIGHT_MAX} step={1} unit="px" onChange={(v, done) => set({ high: Math.max(v / LIGHT_HEIGHT_MAX, c.low) }, done)} />
          <LookSlider label="Soft below" value={px(c.featherLow)} min={0} max={LIGHT_HEIGHT_MAX} step={1} unit="px" onChange={(v, done) => set({ featherLow: v / LIGHT_HEIGHT_MAX }, done)} />
          <LookSlider label="Soft above" value={px(c.featherHigh)} min={0} max={LIGHT_HEIGHT_MAX} step={1} unit="px" onChange={(v, done) => set({ featherHigh: v / LIGHT_HEIGHT_MAX }, done)} />
          {strength}
        </>
      )
    }
    case 'rays':
    case 'shadow':
    case 'lamps':
      return (
        <>
          <LookSlider label="Starts at" value={Math.round(c.low * 100)} defaultValue={50} min={0} max={100} step={1} onChange={(v, done) => set({ low: Math.min(v / 100, c.high) }, done)} />
          <LookSlider label="Soft edge" value={Math.round((c.featherLow ?? 0) * 100)} min={0} max={100} step={1} onChange={(v, done) => set({ featherLow: v / 100 }, done)} />
          {strength}
        </>
      )
    case 'luminance':
      return (
        <>
          <LookSlider label="From" value={Math.round(c.low * 100)} defaultValue={50} min={0} max={100} step={1} track="linear-gradient(90deg, #000, #fff)" onChange={(v, done) => set({ low: Math.min(v / 100, c.high) }, done)} />
          <LookSlider label="To" value={Math.round(c.high * 100)} defaultValue={100} min={0} max={100} step={1} track="linear-gradient(90deg, #000, #fff)" onChange={(v, done) => set({ high: Math.max(v / 100, c.low) }, done)} />
          <LookSlider label="Soft below" value={Math.round((c.featherLow ?? 0) * 100)} min={0} max={100} step={1} onChange={(v, done) => set({ featherLow: v / 100 }, done)} />
          <LookSlider label="Soft above" value={Math.round((c.featherHigh ?? 0) * 100)} min={0} max={100} step={1} onChange={(v, done) => set({ featherHigh: v / 100 }, done)} />
          {strength}
        </>
      )
  }
}

/** What a look grades, for the Global row. */
export type LookScope = 'map' | 'layer' | 'picture'
const SCOPE_TEXT: Record<LookScope, string> = { map: 'the whole map', layer: 'everything in it', picture: 'the whole picture' }

/** Picks what the panel edits: a mask (and one of its parts), or Global (null). `draw`: the part is laid out by the next drag on the canvas. */
export const selectMask = (subject: string, maskId: string | null, componentId: string | null = null, draw = false): void =>
  setLookView({ mask: maskId ? { subject, maskId, componentId, ...(draw ? { draw } : {}) } : null, tuning: false })

const isUsed = (m: LookMask) => Object.keys(m.adjust).length > 0 || !!m.shaders?.length
/** The parts laid out by dragging on the canvas. */
const DRAWN: ReadonlySet<MaskComponentType> = new Set(['linear', 'radial', 'rect'])

const Used = () => <span className="size-1.5 rounded-full bg-primary" title="Changes something" />

// ── previews ───────────────────────────────────────────────────────────────────────────────────────

const THUMB_WAIT_MS = 120

/**
 * Keeps the previews of masks and parts up to date: at most every `THUMB_WAIT_MS` while something is dragged, and once after.
 * Returns the ref for the canvas of one of them.
 */
function useThumbs(things: readonly (LookMask | MaskComponent)[], scene: () => ThumbScene | null) {
  const canvases = useRef(new Map<string, HTMLCanvasElement>())
  const latest = useRef({ things, scene })
  latest.current = { things, scene }
  const timer = useRef(0)
  useEffect(() => {
    if (timer.current) return
    timer.current = window.setTimeout(() => {
      timer.current = 0
      const jobs = latest.current.things.flatMap((thing) => {
        const target = canvases.current.get(thing.id)
        return target ? [{ target, thing }] : []
      })
      const at = jobs.length > 0 ? latest.current.scene() : null
      if (at) drawThumbs(at, jobs)
    }, THUMB_WAIT_MS)
  })
  useEffect(
    () => () => {
      window.clearTimeout(timer.current)
      timer.current = 0
    },
    []
  )
  return useCallback((id: string) => (el: HTMLCanvasElement | null) => void (el ? canvases.current.set(id, el) : canvases.current.delete(id)), [])
}

/** A preview with what it is in its corner: the kind of the part, or how it joins the ones before it. */
function Thumb({ canvas, corner, dim }: { canvas: (el: HTMLCanvasElement | null) => void; corner?: React.ReactNode; dim?: boolean }) {
  return (
    <span className={cn('relative flex h-7 w-10 shrink-0 items-center justify-center overflow-hidden rounded-sm border border-border bg-black', dim && 'opacity-40')}>
      <canvas ref={canvas} aria-hidden className="max-h-full max-w-full" width={1} height={1} />
      {corner}
    </span>
  )
}

const MODE_TONE: Record<MaskMode, string> = { add: 'bg-primary', subtract: 'bg-red-600', intersect: 'bg-amber-600' }
const ModeCorner = ({ mode }: { mode: MaskMode }) => (
  <span className={cn('absolute bottom-0 left-0 inline-flex size-3 items-center justify-center rounded-tr-sm text-white [&>svg]:size-2.5', MODE_TONE[mode])} title={MODE_LABELS[mode]}>
    {MODE_ICONS[mode]}
  </span>
)

// ── the list ───────────────────────────────────────────────────────────────────────────────────────

export interface LookMaskListProps {
  masks: readonly LookMask[]
  /** The look's subject key (lookView.mask.subject). */
  subject: string
  scope: LookScope
  /** Something is set on Global (a dot on its row). */
  globalUsed: boolean
  /** Where new geometric components go (the mask space). */
  box: Box
  /** The subject, small, for the previews. */
  scene: () => ThumbScene | null
  onChange: Change<LookMask[]>
}

/** Global and the masks, in the order they are applied; the picked one with its parts. */
export function LookMaskList({ masks, subject, scope, globalUsed, box, scene, onChange }: LookMaskListProps) {
  const view = useLookView()
  const [renaming, setRenaming] = useState<string | null>(null)
  const picked = view.mask?.subject === subject ? masks.find((m) => m.id === view.mask!.maskId) : undefined
  const full = !canAddMask({ masks: [...masks] })
  const canvasOf = useThumbs([...masks, ...(picked?.components ?? [])], scene)
  const setMask = (id: string, next: LookMask | null, done = true) => onChange(masks.flatMap((m) => (m.id !== id ? [m] : next ? [next] : [])), done)
  const add = ({ type, range }: MaskChoice) => {
    const m = newMask(masks, type, box, range)
    onChange([...masks, m], true)
    selectMask(subject, m.id, m.components[0].id, DRAWN.has(type))
  }
  return (
    <Card
      caps
      title="Masks"
      info={`Everything a look does happens inside one of these. Global is ${SCOPE_TEXT[scope]} and is always there; a mask is a part of it (a brush stroke, a gradient, a colour, the god rays, the shadows...). Pick one, then set its colours and shaders below. A mask can have several parts that add to it, take away from it or keep only what both select. They are applied from top to bottom. Up to ${MAX_MASKS} masks and ${MAX_COMPONENTS} mask parts per look.`}
      actions={
        <AddMenu label="New mask" mode="new" disabled={full} onAdd={add}>
          <EdButton size="sm" aria-label="New mask" title={full ? `No more than ${MAX_MASKS} masks` : undefined} disabled={full}>
            <Plus /> New
          </EdButton>
        </AddMenu>
      }
    >
      <div role="listbox" aria-label="Masks" className="flex flex-col gap-0.5">
        <TreeLeafRow
          flat
          depth={0}
          role="option"
          aria-selected={!picked}
          aria-label="Global"
          className="h-8"
          icon={<Globe className="mx-[13px] h-3.5 w-3.5 shrink-0 text-sky-400" />}
          name="Global"
          badges={<span className="truncate text-ed-label text-muted-foreground">{SCOPE_TEXT[scope]}</span>}
          trailing={globalUsed ? <Used /> : undefined}
          selected={!picked}
          onClick={() => selectMask(subject, null)}
        />
        {masks.map((m, i) => {
          const hidden = m.visible === false
          const open = picked?.id === m.id
          if (renaming === m.id) return <RenameInput key={m.id} initial={m.name} label="Mask name" onRename={(name) => setMask(m.id, { ...m, name })} onClose={() => setRenaming(null)} />
          return (
            <React.Fragment key={m.id}>
              <div className="flex items-center gap-0.5">
                <TreeLeafRow
                  className={cn('h-9 min-w-0 flex-1', hidden && 'opacity-50')}
                  flat
                  depth={0}
                  role="option"
                  aria-selected={open}
                  aria-label={m.name}
                  icon={
                    <>
                      <TreeChevron open={open} />
                      <Thumb canvas={canvasOf(m.id)} />
                    </>
                  }
                  name={m.name}
                  badges={m.invert ? <span className="text-ed-label text-muted-foreground">inverted</span> : null}
                  trailing={isUsed(m) ? <Used /> : undefined}
                  selected={open && !m.components.some((c) => c.id === view.mask?.componentId)}
                  onClick={() => selectMask(subject, m.id, m.components.length === 1 ? m.components[0].id : null)}
                  onDoubleClick={() => setRenaming(m.id)}
                />
                <EyeButton visible={!hidden} name={m.name} onToggle={() => setMask(m.id, { ...m, visible: hidden ? undefined : false })} />
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <IconButton aria-label={`${m.name} menu`} title="More">
                      <MoreHorizontal />
                    </IconButton>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onSelect={() => setRenaming(m.id)}>
                      <Pencil /> Rename
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => setMask(m.id, { ...m, invert: m.invert ? undefined : true })}>
                      <Contrast /> {m.invert ? 'Not inverted' : 'Invert'}
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => onChange([...masks, { ...structuredClone(m), id: `${m.id}_${Date.now().toString(36)}`, name: `${m.name} copy` }], true)} disabled={full}>
                      <Copy /> Duplicate
                    </DropdownMenuItem>
                    <DropdownMenuItem disabled={i === 0} onSelect={() => onChange(moveBy(masks, m.id, -1), true)}>
                      <ArrowUp /> Move up
                    </DropdownMenuItem>
                    <DropdownMenuItem disabled={i === masks.length - 1} onSelect={() => onChange(moveBy(masks, m.id, 1), true)}>
                      <ArrowDown /> Move down
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      destructive
                      onSelect={() => {
                        setMask(m.id, null)
                        if (open) selectMask(subject, null)
                      }}
                    >
                      <Trash2 /> Delete
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
              {open ? <MaskParts mask={m} masks={masks} subject={subject} box={box} picked={view.mask?.componentId ?? null} canvasOf={canvasOf} onChange={(next, done) => setMask(m.id, next, done)} /> : null}
            </React.Fragment>
          )
        })}
      </div>
      {masks.length > 0 ? (
        <Field label="Show mask" info="How the picked mask is shown on the map while its shape is edited. It goes away while its colours and shaders change, so the result shows.">
          <Segmented<LookViewState['overlay']>
            aria-label="Mask overlay"
            value={view.overlay}
            options={[
              { value: 'off', label: 'Off', title: 'Show the result only' },
              { value: 'overlay', label: 'Red', title: 'What the mask selects in red' },
              { value: 'bw', label: 'B/W', title: 'The mask in black and white' },
            ]}
            onChange={(overlay) => setLookView({ overlay, tuning: false })}
          />
        </Field>
      ) : null}
    </Card>
  )
}

/** The parts of the picked mask, and the buttons that add one or turn the mask inside out. */
function MaskParts({ mask: m, masks, subject, box, picked, canvasOf, onChange }: { mask: LookMask; masks: readonly LookMask[]; subject: string; box: Box; picked: string | null; canvasOf: (id: string) => (el: HTMLCanvasElement | null) => void; onChange: Change<LookMask> }) {
  const full = !canAddComponent({ masks: [...masks] })
  const change = useShapeChange(onChange)
  const addPart = (mode: MaskMode, { type, range }: MaskChoice) => {
    const c = newComponent(type, mode, box, range)
    change({ ...m, components: [...m.components, c] }, true)
    selectMask(subject, m.id, c.id, DRAWN.has(type))
  }
  return (
    <div role="group" aria-label={`Parts of ${m.name}`} className="flex flex-col gap-0.5">
      {m.components.map((c) => {
        const off = c.visible === false
        const label = COMPONENT_LABELS[c.type]
        return (
          <TreeLeafRow
            key={c.id}
            className="h-9"
            flat
            depth={1}
            role="option"
            aria-selected={picked === c.id}
            aria-label={label}
            title={`${MODE_LABELS[c.mode]}: ${label}${c.invert ? ', inverted' : ''}`}
            icon={<Thumb canvas={canvasOf(c.id)} dim={off} corner={<ModeCorner mode={c.mode} />} />}
            name={<span className={cn(off && 'opacity-50')}>{label.replace(' gradient', '')}</span>}
            selected={picked === c.id}
            onClick={() => selectMask(subject, m.id, c.id)}
            actions={
              <>
                <IconButton aria-label={`Invert ${label}`} title="Invert" active={c.invert} onClick={() => change(updateComponent(m, c.id, (x) => ({ ...x, invert: x.invert ? undefined : true })), true)}>
                  <Contrast />
                </IconButton>
                <EyeButton visible={!off} name={label.toLowerCase()} onToggle={() => change(updateComponent(m, c.id, (x) => ({ ...x, visible: off ? undefined : false })), true)} />
                <IconButton
                  aria-label="Delete component"
                  title={m.components.length > 1 ? 'Delete this part' : 'A mask has at least one part'}
                  disabled={m.components.length === 1}
                  tone="danger"
                  onClick={() => {
                    change(updateComponent(m, c.id, () => null), true)
                    if (picked === c.id) selectMask(subject, m.id)
                  }}
                >
                  <Trash2 />
                </IconButton>
              </>
            }
          />
        )
      })}
      <div className="flex items-center gap-1 py-1 pl-1">
        {(['add', 'subtract', 'intersect'] as const).map((mode) => (
          <AddMenu key={mode} label={MODE_LABELS[mode]} mode={mode} disabled={full} onAdd={(choice) => addPart(mode, choice)}>
            <EdButton size="sm" variant="dashed" className="min-w-0 flex-auto gap-1 px-1.5" disabled={full} aria-label={`${MODE_LABELS[mode]} component`} title={MODE_HELP[mode]}>
              {MODE_ICONS[mode]} {MODE_LABELS[mode]}
            </EdButton>
          </AddMenu>
        ))}
        <IconButton aria-label={`Invert ${m.name}`} title="Invert the whole mask" active={m.invert} onClick={() => change({ ...m, invert: m.invert ? undefined : true }, true)}>
          <Contrast />
        </IconButton>
      </div>
    </div>
  )
}

const MODE_HELP: Record<MaskMode, string> = {
  add: 'Add a part to what the mask selects',
  subtract: 'Take a part away from what the mask selects',
  intersect: 'Keep only what both select',
}

const HEIGHT_INFO =
  'What lies between two heights above the ground, in pixels: From 0 To 0 is the ground, the top of a tree is as high as its picture. Trees, houses and other things have a height once their Node has a Shadow Body; characters have one by themselves. Soft below and Soft above fade the ends.'

/** A change of what a mask selects: its overlay comes back. */
function useShapeChange(onChange: Change<LookMask>): Change<LookMask> {
  const { tuning } = useLookView()
  return (next, done) => {
    if (tuning) setLookView({ tuning: false })
    onChange(next, done)
  }
}

export interface LookMaskShapeProps {
  mask: LookMask
  /** The part being edited, if any. */
  part: MaskComponent | undefined
  subject: string
  /** Masks of a picture's own look are in its pixels; of a layer / the map in map pixels. */
  spaceLabel: string
  onChange: Change<LookMask>
}

/** How strong a mask is, and the settings of the part being edited. */
export function LookMaskShape({ mask: m, part: c, subject, spaceLabel, onChange }: LookMaskShapeProps) {
  const view = useLookView()
  const change = useShapeChange(onChange)
  const drawing = !!view.mask?.draw
  return (
    <>
      <LookSlider label="Amount" value={Math.round((m.amount ?? 1) * 100)} defaultValue={100} min={0} max={100} step={1} onChange={(v, done) => onChange({ ...m, amount: v >= 100 ? undefined : v / 100 }, done)} />
      {c ? (
        <Card
          caps
          collapsible
          openKey="look.shape"
          defaultOpen
          title={COMPONENT_LABELS[c.type]}
          info={c.type === 'height' ? HEIGHT_INFO : `Edit it here or with its handles on the canvas (the arrow keys move it; a brush part paints). Positions are in ${spaceLabel}.`}
          actions={
            DRAWN.has(c.type) ? (
              <IconButton aria-label="Draw it on the canvas" title="Draw it anew: drag on the canvas" active={drawing} onClick={() => selectMask(subject, m.id, c.id, !drawing)}>
                <Crosshair />
              </IconButton>
            ) : undefined
          }
        >
          <Segmented<MaskMode>
            aria-label="Combine"
            value={c.mode}
            options={(['add', 'subtract', 'intersect'] as const).map((mode) => ({ value: mode, label: MODE_LABELS[mode], title: MODE_HELP[mode] }))}
            onChange={(mode) => change(updateComponent(m, c.id, (x) => ({ ...x, mode })), true)}
          />
          <ComponentSettings c={c} view={view} onChange={(next, done) => change(updateComponent(m, c.id, () => next), done)} />
        </Card>
      ) : null}
    </>
  )
}
