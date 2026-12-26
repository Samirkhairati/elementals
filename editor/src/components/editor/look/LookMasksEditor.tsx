// The masks of a look: the list (Global first, which is the whole subject and always there, then the author's masks) and
// the shape of the one picked: its parts, which add to, subtract from or intersect what the ones before them select. What
// a mask does (colours, shaders) is edited below by the same editors Global uses (LookPanel). The part being edited shows
// its handles on the canvas (konva/KonvaMaskEditor) and, when the overlay is on, what the mask selects.

import { ArrowDown, ArrowUp, Brush, Circle, Cloudy, Copy, Droplet, FlipHorizontal2, Globe, Lamp, Layers, Minus, MoreHorizontal, Mountain, Pencil, Pipette, Plus, Square, SquareDashed, SunDim, Sunrise, Trash2, X } from 'lucide-react'
import React, { useState } from 'react'
import { LIGHT_HEIGHT_MAX, MAX_COMPONENTS, MAX_MASKS } from '../../../../../shared/look/schema'
import type { LookMask, MaskComponent, MaskComponentType, MaskMode } from '../../../../../shared/look/types'
import { canAddComponent, canAddMask, COMPONENT_GROUPS, COMPONENT_LABELS, MODE_LABELS, moveBy, newComponent, newMask, updateComponent } from '@/lib/look/lookEdit'
import { getLookView, setLookView, useLookView, type LookViewState } from '@/lib/look/lookView'
import { cn } from '@/lib/utils'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Card, EdButton, EyeButton, Field, IconButton, InfoTip, NumberField, Segmented } from '../ui/controls'
import { ColorField } from '../ui/fields'
import { RenameInput } from '../ui/RenameInput'
import { TreeLeafRow } from '../ui/tree'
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

function AddMenu({ label, mode, disabled, onAdd, children }: { label: string; mode: MaskMode | 'new'; disabled?: boolean; onAdd: (type: MaskComponentType) => void; children: React.ReactNode }) {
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
            {g.types.filter((t) => mode === 'new' || t !== 'all').map((t) => (
              <DropdownMenuItem key={t} onSelect={() => onAdd(t)}>
                {COMPONENT_ICONS[t]}
                {COMPONENT_LABELS[t]}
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
          <Segmented<'paint' | 'erase'>
            aria-label="Brush or eraser"
            value={b.erase ? 'erase' : 'paint'}
            options={[
              { value: 'paint', label: 'Paint', icon: <Brush /> },
              { value: 'erase', label: 'Erase', icon: <X /> },
            ]}
            onChange={(v) => setBrush({ erase: v === 'erase' })}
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

export interface LookMaskListProps {
  masks: readonly LookMask[]
  /** The look's subject key (lookView.mask.subject). */
  subject: string
  scope: LookScope
  /** Something is set on Global (a dot on its row). */
  globalUsed: boolean
  /** Where new geometric components go (the mask space). */
  box: Box
  onChange: Change<LookMask[]>
}

/** Picks what the panel edits: a mask (and one of its parts), or Global (null). */
export const selectMask = (subject: string, maskId: string | null, componentId: string | null = null): void =>
  setLookView({ mask: maskId ? { subject, maskId, componentId } : null, tuning: false })

const isUsed = (m: LookMask) => Object.keys(m.adjust).length > 0 || !!m.shaders?.length

const Used = () => <span className="size-1.5 rounded-full bg-primary" title="Changes something" />

/** Global and the masks, in the order they are applied. */
export function LookMaskList({ masks, subject, scope, globalUsed, box, onChange }: LookMaskListProps) {
  const view = useLookView()
  const [renaming, setRenaming] = useState<string | null>(null)
  const picked = view.mask?.subject === subject && masks.some((m) => m.id === view.mask!.maskId) ? view.mask.maskId : null
  const full = !canAddMask({ masks: [...masks] })
  const setMask = (id: string, next: LookMask | null, done = true) => onChange(masks.flatMap((m) => (m.id !== id ? [m] : next ? [next] : [])), done)
  const add = (type: MaskComponentType) => {
    const m = newMask(masks, type, box)
    onChange([...masks, m], true)
    selectMask(subject, m.id, m.components[0].id)
  }
  return (
    <Card
      caps
      title="Masks"
      info={`Everything a look does happens inside one of these. Global is ${SCOPE_TEXT[scope]} and is always there; a mask is a part of it (a brush stroke, a gradient, a colour, the god rays, the shadows...). Pick one, then set its colours and shaders below. They are applied from top to bottom. Up to ${MAX_MASKS} masks and ${MAX_COMPONENTS} mask parts per look.`}
      actions={
        <AddMenu label="New mask" mode="new" disabled={full} onAdd={add}>
          <IconButton aria-label="New mask" title={full ? `No more than ${MAX_MASKS} masks` : 'New mask'} disabled={full}>
            <Plus />
          </IconButton>
        </AddMenu>
      }
    >
      <div role="listbox" aria-label="Masks" className="flex flex-col gap-0.5">
        <TreeLeafRow
          flat
          depth={0}
          role="option"
          aria-selected={picked === null}
          aria-label="Global"
          icon={<Globe className="h-3.5 w-3.5 shrink-0 text-sky-400" />}
          name="Global"
          badges={<span className="truncate text-ed-label text-muted-foreground">{SCOPE_TEXT[scope]}</span>}
          trailing={globalUsed ? <Used /> : undefined}
          selected={picked === null}
          onClick={() => selectMask(subject, null)}
        />
        {masks.map((m, i) => {
          const hidden = m.visible === false
          if (renaming === m.id) return <RenameInput key={m.id} initial={m.name} label="Mask name" onRename={(name) => setMask(m.id, { ...m, name })} onClose={() => setRenaming(null)} />
          return (
            <div key={m.id} className="flex items-center gap-0.5">
              <TreeLeafRow
                className={cn('min-w-0 flex-1', hidden && 'opacity-50')}
                flat
                depth={0}
                role="option"
                aria-selected={picked === m.id}
                aria-label={m.name}
                icon={<span className="flex h-3.5 w-3.5 shrink-0 text-muted-foreground [&>svg]:h-3.5 [&>svg]:w-3.5">{m.components[0] ? COMPONENT_ICONS[m.components[0].type] : <Layers />}</span>}
                name={m.name}
                badges={m.invert ? <span className="text-ed-label text-muted-foreground">inverted</span> : null}
                trailing={isUsed(m) ? <Used /> : undefined}
                selected={picked === m.id}
                onClick={() => selectMask(subject, m.id)}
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
                    <FlipHorizontal2 /> {m.invert ? 'Not inverted' : 'Invert'}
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
                      if (picked === m.id) selectMask(subject, null)
                    }}
                  >
                    <Trash2 /> Delete
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          )
        })}
      </div>
    </Card>
  )
}

export interface LookMaskShapeProps {
  mask: LookMask
  /** Parts used by every mask of the look (the limit counts them all). */
  masks: readonly LookMask[]
  subject: string
  box: Box
  /** Masks of a picture's own look are in its pixels; of a layer / the map in map pixels. */
  spaceLabel: string
  onChange: Change<LookMask>
}

/** Where a mask is: its amount, its parts, and the settings of the part being edited. */
export function LookMaskShape({ mask: m, masks, subject, box, spaceLabel, onChange }: LookMaskShapeProps) {
  const view = useLookView()
  const editing = view.mask?.subject === subject && view.mask.maskId === m.id ? view.mask : null
  const full = !canAddComponent({ masks: [...masks] })
  const change: Change<LookMask> = (next, done) => {
    if (view.tuning) setLookView({ tuning: false })
    onChange(next, done)
  }
  const addPart = (mode: MaskMode, type: MaskComponentType) => {
    const c = newComponent(type, mode, box)
    change({ ...m, components: [...m.components, c] }, true)
    selectMask(subject, m.id, c.id)
  }
  return (
    <Card
      caps
      collapsible
      openKey="look.shape"
      defaultOpen
      title="Where"
      summary={m.components.map((c) => COMPONENT_LABELS[c.type]).join(', ')}
      info={`The parts of the mask, combined from top to bottom: Add extends the selection, Subtract takes away from it, Intersect keeps only what both select. Pick a part to edit it here and with its handles on the canvas (the arrow keys move it; a brush part paints). Positions are in ${spaceLabel}.`}
      actions={
        <Segmented<LookViewState['overlay']>
          aria-label="Mask overlay"
          value={view.overlay}
          options={[
            { value: 'off', label: 'Off', title: 'Show the result only' },
            { value: 'overlay', label: 'Red', title: 'Show what the mask selects in red while its shape is edited' },
            { value: 'bw', label: 'B/W', title: 'Show the mask in black and white while its shape is edited' },
          ]}
          onChange={(overlay) => setLookView({ overlay, tuning: false })}
        />
      }
    >
      <LookSlider label="Amount" value={Math.round((m.amount ?? 1) * 100)} defaultValue={100} min={0} max={100} step={1} onChange={(v, done) => onChange({ ...m, amount: v >= 100 ? undefined : v / 100 }, done)} />
      <div className="flex flex-col gap-0.5">
        {m.components.map((c) => {
          const sel = editing?.componentId === c.id
          const off = c.visible === false
          return (
            <div key={c.id}>
              <div className="ed-row h-7" data-selected={sel ? 'true' : undefined}>
                <span className={cn('inline-flex size-4 shrink-0 items-center justify-center rounded-sm [&>svg]:size-3', c.mode === 'subtract' ? 'bg-red-500/30' : c.mode === 'intersect' ? 'bg-amber-500/30' : 'bg-primary/30')} title={MODE_LABELS[c.mode]}>
                  {MODE_ICONS[c.mode]}
                </span>
                {COMPONENT_ICONS[c.type]}
                <button type="button" className={cn('ed-row-label flex-1 truncate text-left', off && 'opacity-50')} onClick={() => selectMask(subject, m.id, sel ? null : c.id)}>
                  {COMPONENT_LABELS[c.type]}
                  {c.invert ? <span className="ml-1 text-muted-foreground">(inverted)</span> : null}
                </button>
                <IconButton aria-label={`Invert ${COMPONENT_LABELS[c.type]}`} title="Invert" active={c.invert} onClick={() => change(updateComponent(m, c.id, (x) => ({ ...x, invert: x.invert ? undefined : true })), true)}>
                  <FlipHorizontal2 />
                </IconButton>
                <EyeButton visible={!off} name={COMPONENT_LABELS[c.type].toLowerCase()} onToggle={() => change(updateComponent(m, c.id, (x) => ({ ...x, visible: off ? undefined : false })), true)} />
                <IconButton aria-label="Delete component" title={m.components.length > 1 ? 'Delete this part' : 'A mask has at least one part'} disabled={m.components.length === 1} tone="danger" onClick={() => change(updateComponent(m, c.id, () => null), true)}>
                  <Trash2 />
                </IconButton>
              </div>
              {sel ? (
                <div className="flex flex-col gap-1.5 py-1.5 pl-6">
                  <Segmented<MaskMode>
                    aria-label="Combine"
                    value={c.mode}
                    options={(['add', 'subtract', 'intersect'] as const).map((mode) => ({ value: mode, label: MODE_LABELS[mode] }))}
                    onChange={(mode) => change(updateComponent(m, c.id, (x) => ({ ...x, mode })), true)}
                  />
                  <ComponentSettings c={c} view={view} onChange={(next, done) => change(updateComponent(m, c.id, () => next), done)} />
                </div>
              ) : null}
            </div>
          )
        })}
      </div>
      <div className="flex gap-1">
        {(['add', 'subtract', 'intersect'] as const).map((mode) => (
          <AddMenu key={mode} label={MODE_LABELS[mode]} mode={mode} disabled={full} onAdd={(t) => addPart(mode, t)}>
            <EdButton size="sm" variant="dashed" className="flex-1" disabled={full} aria-label={`${MODE_LABELS[mode]} component`}>
              {MODE_ICONS[mode]} {MODE_LABELS[mode]}
            </EdButton>
          </AddMenu>
        ))}
      </div>
    </Card>
  )
}
