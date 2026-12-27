import React from 'react'
import { Clock, Pin } from 'lucide-react'
import type { PropBag } from '@/types/editor'
import { normalizeProps } from '../../../../../../shared/engine/components'
import { LIGHT_SECTIONS, lightFieldShown, lightIn } from '../../../../../../shared/engine/light'
import type { LightProps, LightValues } from '../../../../../../shared/engine/types'
import { hourLabel } from '../../../../../../shared/sun'
import { COMPONENT_REGISTRY } from '@/lib/componentRegistry'
import type { PropOverrides } from '@/lib/nodeOverrides'
import { lightEdit, useTimeProfile } from '@/lib/timeProfile'
import { Field, Section, Segmented, SliderNumber, Toggle, type FieldOverride } from '../../ui/controls'
import { ColorField } from '../../ui/fields'
import { PreviewAnimationField } from '../../look/PreviewAnimation'
import { TimeProfileList } from '../../look/TimeProfileList'
import { ComponentFieldEditor } from './ComponentFieldEditor'
import { ShadowPreviewHour } from './ShadowPreviewHour'

const FIELDS = new Map(COMPONENT_REGISTRY.Light.fields.map((f) => [f.key, f]))

/** What a closed section says about itself. */
function summaryOf(id: string, p: LightProps): string {
  const pct = (n: number) => `${Math.round(n * 100)}%`
  switch (id) {
    case 'sun':
      return !p.shines ? 'off' : p.clock ? 'follows the clock' : hourLabel(p.hour)
    case 'lamp':
      return p.lit ? `${p.radius} px, ${p.height} px high` : 'off'
    case 'shadows':
      return p.type !== 'sun' && !p.shadows ? 'none' : pct(p.darkness)
    case 'edges':
      return p.rim > 0 ? `rim ${pct(p.rim)}` : 'no rim'
    case 'clouds':
      return p.clouds > 0 ? pct(p.clouds) : 'clear sky'
    case 'air':
      return [p.mist > 0 && 'mist', p.dust > 0 && 'dust'].filter(Boolean).join(', ') || 'none'
    case 'level':
      return pct(p.level)
    case 'rays':
      return p.rays ? `${p.rayCount} rays` : 'off'
    case 'flicker':
      return p.flicker > 0 ? pct(p.flicker) : 'none'
    default:
      return `${p.offsetX}, ${p.offsetY}`
  }
}

/**
 * The fields of a Light as it is in the time profile in view: what kind it is, then a section per subject with only the fields that
 * say something for that kind. A change belongs to the profile; its arrow gives the field Default's value again.
 */
export function LightFields({ stored, onChange: save, overrides }: { stored: PropBag; onChange: (patch: PropBag) => void; overrides?: PropOverrides }) {
  const kind = FIELDS.get('type')!
  const profile = useTimeProfile()
  const props = normalizeProps('Light', stored) as LightProps
  const p = lightIn(props, profile)
  const onChange = (patch: PropBag) => save(lightEdit(stored, profile, patch as LightValues))
  const overrideOf = (key: keyof LightProps): FieldOverride | undefined => {
    if (profile === null) return overrides?.has(key) ? { onRevert: () => overrides.revert([key]) } : undefined
    const own = key as keyof LightValues
    return props.profiles[profile]?.[own] !== undefined ? { onRevert: () => save(lightEdit(stored, profile, {}, [own])), title: 'The same as in Default again' } : undefined
  }
  const field = (key: keyof LightProps) => {
    if (key === 'clock') return <SunHour key={key} clock={p.clock} onChange={onChange} override={overrideOf('clock')} />
    const f = FIELDS.get(key)!
    const override = overrideOf(key)
    const set = (v: unknown) => onChange({ [key]: v })
    if (f.type === 'number' && f.min !== undefined && f.max !== undefined) {
      const label = key === 'hour' ? hourLabel(p.hour) : f.label
      return (
        <Field key={key} label={label} info={f.help} override={override}>
          <SliderNumber label={f.label} value={p[key] as number} min={SLIDER_MIN[key] ?? f.min} max={SLIDER_MAX[key] ?? f.max} step={f.step} unit={f.unit} onCommit={set} />
        </Field>
      )
    }
    if (f.kind === 'color') {
      return (
        <Field key={key} label={f.label} info={f.help} override={override}>
          <ColorField aria-label={f.label} value={String(p[key])} onChange={set} />
        </Field>
      )
    }
    return <ComponentFieldEditor key={key} field={f} value={p[key]} onChange={set} override={override} />
  }
  return (
    <>
      <TimeProfileList profile={profile} hasOwn={(id) => id in props.profiles} what="values" />
      <Field label={kind.label} info={kind.help} override={overrides?.has('type') ? { onRevert: () => overrides.revert(['type']) } : undefined}>
        <Segmented aria-label="Kind of light" value={p.type} options={(kind.options ?? []).map((o) => ({ value: String(o.value) as LightProps['type'], label: o.label }))} onChange={(type) => onChange({ type })} />
      </Field>
      {LIGHT_SECTIONS.map(({ id, label, types, keys }) => {
        const shown = types.includes(p.type) ? keys.filter((k) => lightFieldShown(k, p)) : []
        if (shown.length === 0) return null
        return (
          <Section key={id} title={label} summary={summaryOf(id, p)} openKey={`light.${id}`} defaultOpen={id === 'sun' || id === 'lamp'}>
            {shown.map((key) =>
              key === 'rays' ? (
                <Field key={key} label="Shown" info={FIELDS.get('rays')!.help} override={overrideOf('rays')}>
                  <Toggle aria-label="God rays" checked={p.rays} onChange={(rays) => onChange({ rays })} />
                </Field>
              ) : (
                field(key)
              )
            )}
            {animates(id, p) && <PreviewAnimationField />}
          </Section>
        )
      })}
      {p.type === 'sun' && p.shines && p.clock && <ShadowPreviewHour />}
    </>
  )
}

/** Whether what a section says moves by itself, so it can be played on the map. */
function animates(id: string, p: LightProps): boolean {
  if (id === 'rays') return p.rays && p.rayAnimate
  if (id === 'clouds') return p.clouds > 0 && p.cloudSpeed > 0
  if (id === 'air') return p.mist > 0 || p.dust > 0
  return id === 'flicker' && p.flicker > 0
}

/** Where the sun gets its hour from. */
function SunHour({ clock, onChange, override }: { clock: boolean; onChange: (patch: PropBag) => void; override?: FieldOverride }) {
  return (
    <Field stack label="Hour" info={FIELDS.get('clock')!.help} override={override}>
      <Segmented
        aria-label="Where the sun gets its hour from"
        className="w-full"
        value={clock ? 'clock' : 'fixed'}
        options={[
          { value: 'clock', label: 'Follow the clock', icon: <Clock /> },
          { value: 'fixed', label: 'Fixed', icon: <Pin /> },
        ]}
        onChange={(v) => onChange({ clock: v === 'clock' })}
      />
    </Field>
  )
}

/** Sliders end where values stay useful; the number field beside them takes more. */
const SLIDER_MAX: Partial<Record<keyof LightProps, number>> = { radius: 640, height: 320, offsetX: 256, offsetY: 256, direction: 360, rayCount: 60, rayThickness: 2.5, rayHeight: 800, rayOffsetX: 512, rayOffsetY: 512, cloudSize: 1000, mistHeight: 160 }
const SLIDER_MIN: Partial<Record<keyof LightProps, number>> = { rayOffsetX: -512, rayOffsetY: -512 }
