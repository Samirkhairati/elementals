// Everything about a state except its commands: name, its event nodes (what starts its graph), conditions, solidity
// and appearance override.

import { Select } from '../ui/fields'
import React, { useMemo } from 'react'
import { useRememberedOpen } from '@/lib/openState'
import { ChevronDown, ChevronRight } from 'lucide-react'
import type { EventState, StateAppearance, SummaryContext } from '../../../../../shared/engine/types'
import { EVENT_NODE_DEFS } from '../../../../../shared/engine/eventNodes'
import { entryNodes } from '../../../../../shared/engine/graph'
import { getCommandDef, summarizeCommand } from '../../../../../shared/engine/commands'
import { ConditionsEditor } from './ConditionsEditor'
import { FacingPicker, SpritePicker } from './pickers'
import { CheckRow, DraftNumber, DraftText, FieldRow, Group } from './primitives'
import { useEventEnv } from './eventEnv'
import { addCommandNode } from './graphModel'
import { CommandIcon } from './commandStyle'
import { InfoTip } from '../ui/controls'

const ADD_EVENT_OPTIONS = [
  { value: '', label: 'Add event node…' },
  ...Object.values(EVENT_NODE_DEFS).map((d) => ({ value: d.type, label: d.label })),
]

/** The state's event nodes ("When ..."): each starts a run of the nodes wired after it. Click one to select it in the graph. */
function EventNodeList({ state, summaryContext, onChange, onSelectNode }: { state: EventState; summaryContext?: SummaryContext; onChange: (patch: Partial<EventState>) => void; onSelectNode?: (id: string) => void }) {
  const entries = useMemo(() => entryNodes(state.graph), [state.graph])
  return (
    <div className="space-y-1" data-testid="event-node-list">
      <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
        Starts when
        <InfoTip label="About event nodes">
          Event nodes (the rose “When” nodes) start this state’s graph: each one runs the nodes wired after it, so one state can react to
          several things (talking to it, stepping in, a timer...). They work while the state is active. Add them here or from the graph’s node
          menu; their settings are in the Node tab.
        </InfoTip>
      </div>
      {entries.length === 0 ? (
        <p className="text-[11px] text-amber-400">No event node: nothing starts this state.</p>
      ) : (
        <ul className="space-y-0.5">
          {entries.map((n) => {
            const def = getCommandDef(n.type)
            return (
              <li key={n.id}>
                <button
                  type="button"
                  onClick={() => onSelectNode?.(n.id)}
                  className="flex w-full items-center gap-1.5 rounded px-1 py-0.5 text-left hover:bg-accent/50"
                  title="Select it in the graph"
                >
                  <CommandIcon icon={def?.icon} category="when" />
                  <span className="shrink-0 text-xs font-medium">{def?.label ?? n.type}</span>
                  <span className="min-w-0 truncate text-[11px] text-muted-foreground">{summarizeCommand(n, summaryContext)}</span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
      <Select
        aria-label="Add event node"
        value=""
        options={ADD_EVENT_OPTIONS}
        onChange={(type) => {
          if (!type) return
          const result = addCommandNode(state.graph, type)
          if (!result.id) return
          onChange({ graph: result.graph })
          onSelectNode?.(result.id)
        }}
      />
    </div>
  )
}

function OverrideRow({ label, active, onToggle, children }: { label: string; active: boolean; onToggle: (on: boolean) => void; children: React.ReactNode }) {
  return (
    <div className="space-y-1 py-1" data-override={label}>
      <CheckRow checked={active} onChange={onToggle} label={`Override ${label.toLowerCase()}`} />
      {active && <div className="pl-5">{children}</div>}
    </div>
  )
}

function AppearanceEditor({ appearance, onChange }: { appearance: StateAppearance; onChange: (a: StateAppearance) => void }) {
  const env = useEventEnv()
  const ap = appearance ?? {}
  const set = <K extends keyof StateAppearance>(key: K, value: StateAppearance[K] | undefined) => {
    const next = { ...ap }
    if (value === undefined) delete next[key]
    else next[key] = value
    onChange(next)
  }
  const info = ap.asset ? env.getSpriteAsset(ap.asset) : undefined
  const animations = info?.meta.animations ? Object.keys(info.meta.animations) : []
  return (
    <div className="space-y-0.5" data-testid="appearance-editor">
      <OverrideRow label="Visibility" active={ap.visible !== undefined} onToggle={(on) => set('visible', on ? true : undefined)}>
        <Select aria-label="Visibility while active" value={ap.visible === false ? 'hidden' : 'visible'} options={[{ value: 'visible', label: 'Visible' }, { value: 'hidden', label: 'Hidden' }]} onChange={(v) => set('visible', v === 'visible')} />
      </OverrideRow>
      <OverrideRow label="Sprite" active={ap.asset !== undefined} onToggle={(on) => set('asset', on ? '' : undefined)}>
        <SpritePicker value={ap.asset ?? ''} onChange={(asset) => set('asset', asset)} facing={ap.facing} frame={ap.frame} animation={ap.animation} />
      </OverrideRow>
      <OverrideRow label="Animation" active={ap.animation !== undefined} onToggle={(on) => set('animation', on ? '' : undefined)}>
        {animations.length > 0 ? (
          <Select aria-label="Animation" value={ap.animation ?? ''} options={[{ value: '', label: '(static frame)' }, ...animations.map((a) => ({ value: a }))]} onChange={(v) => set('animation', v)} />
        ) : (
          <DraftText aria-label="Animation" value={ap.animation ?? ''} placeholder="animation name, empty = static frame" onCommit={(v) => set('animation', v)} />
        )}
      </OverrideRow>
      <OverrideRow label="Frame" active={ap.frame !== undefined} onToggle={(on) => set('frame', on ? 0 : undefined)}>
        <div className="w-24">
          <DraftNumber aria-label="Frame" min={0} step={1} value={ap.frame ?? 0} onCommit={(v) => set('frame', Math.max(0, Math.round(v)))} />
        </div>
      </OverrideRow>
      <OverrideRow label="Facing" active={ap.facing !== undefined} onToggle={(on) => set('facing', on ? 'down' : undefined)}>
        <FacingPicker value={ap.facing ?? 'down'} onChange={(f) => set('facing', f)} />
      </OverrideRow>
    </div>
  )
}

export interface StateSettingsProps {
  state: EventState
  onChange: (patch: Partial<EventState>) => void
  /** Selects a node of the state's graph (an event node clicked in the list, or the one just added). */
  onSelectNode?: (id: string) => void
  summaryContext?: SummaryContext
}

export function StateSettings({ state, onChange, onSelectNode, summaryContext }: StateSettingsProps) {
  const [appearanceOpen, setAppearanceOpen] = useRememberedOpen('event.appearance')
  const overrides = Object.keys(state.appearance ?? {}).length
  return (
    <div className="grid gap-3 p-3 md:grid-cols-2 2xl:grid-cols-3" data-testid="state-settings">
      <Group title="State">
        <FieldRow label="State name">{(id) => <DraftText id={id} value={state.name} placeholder="e.g. After the quest" onCommit={(name) => onChange({ name })} />}</FieldRow>
        <EventNodeList state={state} summaryContext={summaryContext} onChange={onChange} onSelectNode={onSelectNode} />
      </Group>

      <Group title="Behaviour">
        <FieldRow label="Solid" help="Whether it blocks movement while this state is active. “Inherit” keeps its StaticBody (no StaticBody = not solid). Solid only blocks: what starts events is its Areas.">
          {(id) => (
            <Select id={id} value={state.solid === null ? 'inherit' : state.solid ? 'solid' : 'nonsolid'} options={[{ value: 'inherit', label: 'Inherit from the StaticBody' }, { value: 'solid', label: 'Solid (blocks movement)' }, { value: 'nonsolid', label: 'Not solid (walk through)' }]} onChange={(v) => onChange({ solid: v === 'inherit' ? null : v === 'solid' })} />
          )}
        </FieldRow>
        <div className="border-t border-border/50 pt-1.5">
          <div className="flex items-center gap-1">
          <button
            type="button"
            aria-expanded={appearanceOpen}
            onClick={() => setAppearanceOpen(!appearanceOpen)}
            className="flex w-full items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
          >
            {appearanceOpen ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
            Appearance override{overrides > 0 && <span className="rounded bg-primary/20 px-1 text-primary">{overrides}</span>}
          </button>
          <InfoTip label="How appearance overrides work">While this state is active, these replace the entity’s own Sprite settings. Anything not overridden stays as it is.</InfoTip>
          </div>
          {appearanceOpen && (
            <div className="mt-1">
              <AppearanceEditor appearance={state.appearance} onChange={(appearance) => onChange({ appearance })} />
            </div>
          )}
        </div>
      </Group>

      <Group
        title="Conditions"
        className="md:col-span-2 2xl:col-span-1"
        hint={state.conditions.length > 0 ? 'The state is used while these hold. If a later state also qualifies, the later state wins.' : undefined}
      >
        <ConditionsEditor
          conditions={state.conditions}
          onChange={(conditions) => onChange({ conditions })}
          emptyHint="No conditions: this state is always eligible. When several states qualify, the last one runs."
        />
      </Group>
    </div>
  )
}
