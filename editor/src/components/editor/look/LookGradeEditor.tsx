// The colour grading of Global or of one mask: the preset it is (None, one of the list, or Custom once anything is changed) and
// every adjustment. Global also has what only works on a whole subject: vignette, grain, texture / clarity / dehaze.

import { Aperture, ChevronDown, CircleSlash2, Save, Sparkles, Wand2 } from 'lucide-react'
import { LOOK_PRESETS, presetOf } from '../../../../../shared/look/presets'
import type { Grain, Look, LookAdjust, Vignette } from '../../../../../shared/look/types'
import { useLookLibrary } from '@/lib/look/lookLibrary'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { EdButton, Field, SectionTitle, Toggle } from '../ui/controls'
import { ColorField } from '../ui/fields'
import { SearchMenuItems, type SearchMenuItem } from '../ui/SearchMenu'
import { LookAdjustEditor } from './LookAdjustEditor'
import { LookSection, LookSlider, type Change } from './lookControls'

/** What the editor changes: a mask has the colours only. */
export type Grade = Pick<Look, 'adjust' | 'vignette' | 'grain'>

/** The grade with a field replaced (undefined = taken out). */
function put<K extends keyof Grade>(grade: Grade, key: K, value: Grade[K]): Grade {
  const { [key]: _old, ...rest } = grade
  return (value ? { ...rest, [key]: value } : rest) as Grade
}

function VignetteSection({ value: v, onChange }: { value: Vignette | undefined; onChange: Change<Vignette | undefined> }) {
  const set = (patch: Partial<Vignette>, done: boolean) => {
    const next: Vignette = { amount: v?.amount ?? 0, ...v, ...patch }
    onChange(next.amount !== 0 || next.color ? next : undefined, done)
  }
  return (
    <LookSection title="Vignette" icon={<Aperture />} summary={v?.amount ? `${v.amount > 0 ? '+' : ''}${v.amount}` : undefined} onReset={v ? () => onChange(undefined, true) : undefined}>
      <LookSlider label="Amount" value={v?.amount ?? 0} min={-100} max={100} step={1} track="linear-gradient(90deg, #000, #888, #fff)" onChange={(amount, done) => set({ amount }, done)} />
      <LookSlider label="Midpoint" value={v?.midpoint ?? 50} defaultValue={50} min={0} max={100} step={1} onChange={(midpoint, done) => set({ midpoint }, done)} />
      <LookSlider label="Roundness" value={v?.roundness ?? 0} min={-100} max={100} step={1} onChange={(roundness, done) => set({ roundness }, done)} />
      <LookSlider label="Feather" value={v?.feather ?? 50} defaultValue={50} min={0} max={100} step={1} onChange={(feather, done) => set({ feather }, done)} />
      <Field label="Colour">
        <ColorField aria-label="Vignette colour" allowEmpty value={v?.color ?? ''} onChange={(color) => set({ color: color || undefined }, true)} />
      </Field>
    </LookSection>
  )
}

function GrainSection({ value: g, onChange }: { value: Grain | undefined; onChange: Change<Grain | undefined> }) {
  const set = (patch: Partial<Grain>, done: boolean) => {
    const next: Grain = { amount: g?.amount ?? 0, ...g, ...patch }
    onChange(next.amount > 0 ? next : undefined, done)
  }
  return (
    <LookSection title="Grain" icon={<Sparkles />} summary={g?.amount ? `${g.amount}` : undefined} onReset={g ? () => onChange(undefined, true) : undefined}>
      <LookSlider label="Amount" value={g?.amount ?? 0} min={0} max={100} step={1} onChange={(amount, done) => set({ amount }, done)} />
      <LookSlider label="Size" value={g?.size ?? 1} defaultValue={1} min={1} max={8} step={0.5} unit="px" onChange={(size, done) => set({ size }, done)} />
      <Field label="Animated (game)">
        <Toggle aria-label="Animated grain" checked={!!g?.animated} onChange={(animated) => set({ animated: animated || undefined }, true)} />
      </Field>
    </LookSection>
  )
}

const NONE = 'none'
const CUSTOM = 'custom'

/** The preset in use, in a menu with a search field. `onPick(null)` = None. */
function PresetPicker({ grade, from, mask, onPick, onSave }: { grade: Grade; from?: string; mask: boolean; onPick: (preset: { id: string; look: Look } | null) => void; onSave?: () => void }) {
  const lib = useLookLibrary()
  const own = lib.file.presets ?? []
  const all = [...LOOK_PRESETS, ...own]
  const current = presetOf(grade, all, from, mask)
  const items: SearchMenuItem[] = [
    ...own.map((p) => ({ id: p.id, label: p.name, group: 'Your presets', picked: p.id === current })),
    ...LOOK_PRESETS.map((p) => ({ id: p.id, label: p.name, group: p.group, picked: p.id === current })),
  ]
  const label = current === NONE ? 'None' : current === CUSTOM ? 'Custom' : (all.find((p) => p.id === current)?.name ?? 'Custom')
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <EdButton size="sm" className="max-w-44 min-w-0" aria-label="Preset" title={current === CUSTOM ? 'Changed by hand: pick a preset to start again from it' : 'The preset these colours are'}>
          <Wand2 /> <span className="truncate">{label}</span> <ChevronDown className="opacity-60" />
        </EdButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-52">
        <SearchMenuItems
          items={items}
          placeholder="Search presets…"
          onPick={(id) => onPick(all.find((p) => p.id === id) ?? null)}
          footer={
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem disabled={current === NONE} onSelect={() => onPick(null)}>
                <CircleSlash2 /> None
              </DropdownMenuItem>
              {onSave ? (
                <DropdownMenuItem disabled={current !== CUSTOM} onSelect={onSave}>
                  <Save /> Save as a preset…
                </DropdownMenuItem>
              ) : null}
            </>
          }
        />
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export interface LookGradeEditorProps {
  grade: Grade
  /** The preset it was started from. */
  from?: string
  /** The colours of a mask: no vignette, grain or local contrast. */
  mask?: boolean
  onChange: Change<Grade>
  onPreset: (preset: { id: string; look: Look } | null) => void
  onSavePreset?: () => void
}

export function LookGradeEditor({ grade, from, mask = false, onChange, onPreset, onSavePreset }: LookGradeEditorProps) {
  return (
    <div className="flex flex-col gap-1.5">
      <SectionTitle actions={<PresetPicker grade={grade} from={from} mask={mask} onPick={onPreset} onSave={onSavePreset} />}>Colour grading</SectionTitle>
      <LookAdjustEditor detail={!mask} adjust={grade.adjust} onChange={(adjust: LookAdjust | undefined, done) => onChange(put(grade, 'adjust', adjust), done)} />
      {mask ? null : (
        <>
          <VignetteSection value={grade.vignette} onChange={(v, done) => onChange(put(grade, 'vignette', v), done)} />
          <GrainSection value={grade.grain} onChange={(v, done) => onChange(put(grade, 'grain', v), done)} />
        </>
      )}
    </div>
  )
}
