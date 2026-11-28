// The generic card of the Properties panel: a node's own fields built from its type's property schema
// (shared/nodeTypes.ts `props`), the same way for every node type and for the node types plugins add. Number, text,
// switch and choice fields use the inspector's controls; the richer kinds a plugin may use (a record of its database,
// a list of entries) use the schema form of the Database page. The caller says how a change is stored (`onChange`),
// which fields of an instance's node are overridden (a revert arrow beside each) and whether the node is locked.

import React from 'react'
import type { NodeProp } from '../../../../../shared/nodeTypes'
import { isFieldVisible, toEditorField } from '@/lib/componentRegistry'
import type { PropOverrides } from '@/lib/nodeOverrides'
import { SchemaFields } from '@/plugins/SchemaFields'
import { ComponentFieldEditor } from './entity/ComponentFieldEditor'
import { RevertButton } from '../ui/controls'

/** Kinds the inspector's own controls edit. */
const INSPECTOR_KINDS: ReadonlySet<NodeProp['kind']> = new Set(['number', 'text', 'textarea', 'boolean', 'select', 'flags', 'facing'])

export interface NodePropsFieldsProps {
  props: readonly NodeProp[]
  /** The node's stored values (a field that is not there shows its `default`). */
  values: Record<string, unknown>
  /** Stores one field (`prop.omitDefault` is the caller's to honour: see `storedValue`). */
  onChange: (prop: NodeProp, value: unknown) => void
  disabled?: boolean
  overrides?: PropOverrides
  /** Help texts that depend on the node (the z a node ends up with), by field key; they replace the schema's `help`. */
  help?: Record<string, string>
  /** Which section's fields to show (the card of that section); custom-edited fields are always left to their editors. */
  section?: 'drawing' | 'transform'
  /** Sprites and characters the plugin forms may pick. */
  sprites?: readonly { id: string; name: string }[]
}

/** The value to store for a field: nothing when it equals the default and the field is stored only when it differs. */
export const storedValue = (prop: NodeProp, value: unknown): unknown => (prop.omitDefault && value === prop.default ? undefined : value)

/** The rows of the generic fields. */
export function NodePropsFields({ props, values, onChange, disabled, overrides, help, section = 'drawing', sprites }: NodePropsFieldsProps) {
  const current = { ...Object.fromEntries(props.filter((p) => p.default !== undefined).map((p) => [p.key, p.default])), ...values }
  return (
    <>
      {props
        .filter((p) => !p.custom && (p.section ?? 'drawing') === section)
        .map((prop) => {
          const field = toEditorField(prop)
          if (help?.[prop.key]) field.help = help[prop.key]
          if (!isFieldVisible(field, current)) return null
          const override = overrides?.has(prop.key) ? { onRevert: () => overrides.revert([prop.key]) } : undefined
          if (INSPECTOR_KINDS.has(prop.kind)) {
            return (
              <ComponentFieldEditor
                key={prop.key}
                field={field}
                value={current[prop.key]}
                disabled={disabled}
                override={override}
                ariaLabel={prop.ariaLabel}
                integer={prop.kind === 'number' && prop.step === 1}
                onChange={(value) => onChange(prop, value)}
              />
            )
          }
          // A record or a list: the form of the Database page, with the revert arrow above it.
          return (
            <div key={prop.key} data-testid={`node-prop-${prop.key}`} className={disabled ? 'pointer-events-none opacity-60' : undefined} aria-disabled={disabled || undefined}>
              {override && (
                <div className="flex items-center gap-1 text-ed-label text-teal-400">
                  {prop.label} overridden
                  <RevertButton onRevert={override.onRevert} label={prop.label} />
                </div>
              )}
              <SchemaFields fields={[prop]} values={current} sprites={sprites} idPrefix={`node-${prop.key}`} onPatch={(patch) => onChange(prop, patch[prop.key])} />
            </div>
          )
        })}
    </>
  )
}
