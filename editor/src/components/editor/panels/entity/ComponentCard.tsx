import React from 'react'
import { RotateCcw, Trash2 } from 'lucide-react'
import { ComponentType, type PropBag } from '@/types/editor'
import { COMPONENT_REGISTRY, isFieldVisible } from '@/lib/componentRegistry'
import { normalizeProps } from '../../../../../../shared/engine/components'
import { normalizeSight } from '../../../../../../shared/engine/sight'
import type { LightProps, SoundProps, SoundZoneProps } from '../../../../../../shared/engine/types'
import { ECHO_LABELS } from '../../../../../../shared/audio'
import { leafOfId } from '@/lib/assetOps'
import { hourLabel } from '../../../../../../shared/sun'
import { ComponentFieldEditor } from './ComponentFieldEditor'
import { CUSTOM_EDITORS } from '../../inspector/customEditors'
import { LightFields } from './LightFields'
import { ShadowPreviewHour } from './ShadowPreviewHour'
import { TransformFields } from '../../inspector/TransformFields'
import { Card, IconButton } from '../../ui/controls'
import { joinSummary, overriddenSummary, type PropOverrides } from '@/lib/nodeOverrides'
import { accentVar, NamedIcon } from '../../ui/icons'

interface ComponentCardProps {
  type: ComponentType
  props: PropBag
  onUpdateProp: (key: string, value: unknown) => void
  /** Several props as one history step (custom editors use it). Falls back to per-key updates. */
  onUpdateProps?: (patch: PropBag) => void
  entityId?: string
  /** All components of the entity (custom editors may need siblings, e.g. Sprite + Collider). */
  components?: Record<string, PropBag>
  onRemove: () => void
  /** The component's properties that differ from the scene it comes from (a node of an instance): a revert arrow each. */
  overrides?: PropOverrides
}

/** One-line summary shown in the collapsed header (and next to the title). */
export function componentSummary(type: ComponentType, props: PropBag): string {
  switch (type) {
    case 'Sprite':
      return props.asset ? String(props.asset) : 'no sprite'
    case 'Collider':
      return `${props.width ?? 32}×${props.height ?? 32} ${props.isSolid === false ? 'trigger' : 'solid'}`
    case 'Movement':
      return String(props.controller ?? 'none')
    case 'Script':
      return props.script ? String(props.script) : 'no script'
    case 'Area': {
      const areas = Array.isArray(props.areas) ? props.areas.length : 0
      return areas > 0 ? `${areas} area${areas === 1 ? '' : 's'}` : `${props.width ?? 32}×${props.height ?? 32}`
    }
    case 'Sight': {
      const s = normalizeSight(props)
      return `${s.range} tiles · ${s.spread > 0 ? `cone ${s.spread}°` : s.width > 1 ? `${s.width} wide` : 'beam'}`
    }
    case 'ShadowBody':
      if (props.shape === 'none') return 'no shadow'
      if (props.shape === 'oval') return `oval, ${props.width ?? 64}×${props.depth ?? 32} px`
      return props.shape === 'outline' ? 'sprite outline' : `${props.width ?? 64}×${props.height ?? 64} px, ${props.depth ?? 32} deep`
    case 'Light': {
      const p = normalizeProps('Light', props) as LightProps
      if (p.type === 'sun') return !p.shines ? 'no sun' : p.clock ? 'sun, by the clock' : `sun at ${hourLabel(p.hour)}`
      return `${p.type === 'cone' ? 'cone' : 'lamp'}, ${p.radius} px`
    }
    case 'ClimbWall':
      return `${props.way === 'up' ? 'up' : props.way === 'down' ? 'down' : 'up and down'}, ${props.start === 'action' ? 'by the action key' : 'by walking'}`
    case 'Bridge':
      return `height ${props.level ?? 1}`
    case 'Sound': {
      const p = normalizeProps('Sound', props) as SoundProps
      return p.sound ? `${leafOfId(p.sound)}, ${p.outer} tiles` : 'no sound'
    }
    case 'SoundZone': {
      const p = normalizeProps('SoundZone', props) as SoundZoneProps
      const parts = [p.echo !== 'none' && ECHO_LABELS[p.echo].toLowerCase(), p.muffle > 0 && 'muffled', p.music && leafOfId(p.music), p.ambience && leafOfId(p.ambience)]
      return parts.filter(Boolean).join(', ') || 'nothing yet'
    }
    case 'Transform':
      return `x ${props.x ?? 0}, y ${props.y ?? 0}`
    case 'Event': {
      const states = Array.isArray(props.states) ? props.states.length : 0
      return `${states} state${states === 1 ? '' : 's'}`
    }
    default:
      return ''
  }
}

export function ComponentCard({ type, props: saved, onUpdateProp, onUpdateProps, entityId = '', components = {}, onRemove, overrides }: ComponentCardProps) {
  // A Sight shows what the game reads: old data (a line / a cone) fills the new fields the way the game takes it.
  const props = type === 'Sight' ? (normalizeSight(saved) as unknown as PropBag) : saved
  const schema = COMPONENT_REGISTRY[type]
  const CustomEditor = CUSTOM_EDITORS[type]

  if (!schema) return null

  const changeMany = (patch: PropBag) =>
    onUpdateProps ? onUpdateProps(patch) : Object.entries(patch).forEach(([k, v]) => onUpdateProp(k, v))
  const summary = joinSummary(componentSummary(type, props), overriddenSummary(overrides))

  return (
    <Card
      collapsible
      openKey={`props.card.component.${type}`}
      // The Event card stays mounted while collapsed: its dialog opens from window events (double-click on the canvas, "Edit event").
      keepMounted={type === 'Event'}
      accent={accentVar(schema.accent)}
      icon={<NamedIcon name={schema.icon} />}
      title={schema.label}
      summary={summary}
      className="text-left"
      data-testid={`component-card-${type}`}
      actions={
        <>
          {overrides && (
            <IconButton title="Revert to the scene's values" aria-label={`Revert ${schema.label} to the scene`} data-testid={`revert-component-${type}`} onClick={() => overrides.revert()}>
              <RotateCcw />
            </IconButton>
          )}
          {!schema.required && (
            <IconButton tone="danger" title={`Remove ${schema.label}`} aria-label={`Remove ${schema.label}`} onClick={onRemove}>
              <Trash2 />
            </IconButton>
          )}
        </>
      }
    >
      {CustomEditor ? (
        <CustomEditor entityId={entityId} value={props} components={components} onChange={onUpdateProp} onChangeMany={changeMany} />
      ) : type === 'Light' ? (
        <LightFields stored={props} onChange={changeMany} overrides={overrides} />
      ) : type === 'Transform' ? (
        <TransformFields value={props} onChange={onUpdateProp} onChangeMany={changeMany} />
      ) : (
        schema.fields
          .filter((field) => isFieldVisible(field, props))
          .map((field) => (
            <ComponentFieldEditor
              key={field.key}
              field={field}
              value={props[field.key]}
              onChange={(val) => onUpdateProp(field.key, val)}
              override={overrides?.has(field.key) ? { onRevert: () => overrides.revert([field.key]) } : undefined}
            />
          ))
      )}
      {type === 'ShadowBody' && props.shape !== 'none' && props.shape !== 'oval' && <ShadowPreviewHour />}
    </Card>
  )
}
