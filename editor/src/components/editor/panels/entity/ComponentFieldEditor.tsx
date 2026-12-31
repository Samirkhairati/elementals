import { Select } from '../../ui/fields'
import React from 'react'
import { ComponentFieldDef } from '@/types/editor'
import { SoundPicker } from '../../audio/SoundPicker'
import { Field, NumberField, TextField, Toggle, type FieldOverride } from '../../ui/controls'

interface ComponentFieldEditorProps {
  field: ComponentFieldDef
  value: unknown
  onChange: (val: unknown) => void
  /** Set when the field differs from the instance's scene: shows the revert arrow. */
  override?: FieldOverride
  /** The aria-label of the control (default: the label). */
  ariaLabel?: string
  /** Whole numbers only. */
  integer?: boolean
  disabled?: boolean
}

/** Generic schema-driven field (used for components without a custom editor, e.g. Tag). */
export function ComponentFieldEditor({ field, value, onChange, override, ariaLabel, integer, disabled }: ComponentFieldEditorProps) {
  const label = field.label
  const hint = field.help
  const aria = ariaLabel ?? label

  switch (field.type) {
    case 'number':
      return (
        <Field label={label} info={hint} override={override}>
          <NumberField
            value={typeof value === 'number' ? value : Number(value) || 0}
            min={field.min}
            max={field.max}
            step={field.step ?? 1}
            unit={field.unit}
            integer={integer}
            onCommit={onChange}
            aria-label={aria} disabled={disabled}
          />
        </Field>
      )

    case 'string':
      return (
        <Field label={label} info={hint} override={override}>
          <TextField value={String(value ?? '')} placeholder={field.placeholder} onCommit={onChange} aria-label={aria} disabled={disabled} />
        </Field>
      )

    case 'boolean':
      return (
        <Field label={label} info={hint} override={override}>
          <Toggle checked={Boolean(value)} onChange={onChange} aria-label={aria} disabled={disabled} />
        </Field>
      )

    case 'select':
      return (
        <Field label={label} info={hint} override={override}>
          <Select aria-label={aria} disabled={disabled} value={String(value ?? '')} options={(field.options || []).map((opt) => ({ value: String(opt.value), label: opt.label }))} onChange={onChange} />
        </Field>
      )

    case 'flags': {
      // Several of the options at once, in the order of the options (a small row of toggles).
      const chosen = Array.isArray(value) ? value.map(String) : []
      const toggle = (v: string) => onChange((field.options ?? []).map((o) => o.value).filter((o) => (o === v ? !chosen.includes(o) : chosen.includes(o))))
      return (
        <Field label={label} info={hint} override={override}>
          <div className="ed-seg" role="group" aria-label={aria}>
            {(field.options ?? []).map((o) => (
              <button key={o.value} type="button" disabled={disabled} aria-pressed={chosen.includes(o.value)} data-active={chosen.includes(o.value) ? 'true' : undefined} onClick={() => toggle(o.value)}>
                {o.label}
              </button>
            ))}
          </div>
        </Field>
      )
    }

    case 'textarea':
      return (
        <Field label={label} info={hint} stack override={override}>
          <textarea
            value={String(value ?? '')}
            placeholder={field.placeholder}
            onChange={(e) => onChange(e.target.value)}
            rows={2}
            aria-label={aria} disabled={disabled}
            className="ed-input min-h-[56px] resize-y py-1"
            style={{ height: 'auto' }}
          />
        </Field>
      )

    case 'sound':
      return (
        <Field label={label} info={hint} stack override={override}>
          <SoundPicker label={aria} value={String(value ?? '')} placeholder={field.placeholder} clearLabel={field.placeholder ?? 'None'} disabled={disabled} onChange={onChange} />
        </Field>
      )

    default:
      return null
  }
}
