// The Signals card of the Properties panel, like Godot's Node › Signals tab: the signals an entity sends (the built-in
// ones its components give it, see builtInSignalsOf, plus the names its own Emit Signal nodes send), the event states of
// the map whose On Signal nodes start on each, and Connect, which adds a state starting from an On Signal node to the
// entity chosen to react.
// A Node with several Areas (or an Area of tiles or shapes) lists the body signals of each Area on its own; an Area
// node shows just its own pair.

import React from 'react'
import { ArrowRight, Plus, RadioTower } from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import type { EntityData, PropBag } from '@/types/editor'
import type { EventState } from '../../../../../../shared/engine/types'
import { createDefaultEventState } from '../../../../../../shared/engine/components'
import { entryNodes, updateNodeParams } from '../../../../../../shared/engine/graph'
import { BUILT_IN_SIGNALS, PER_AREA_SIGNALS, SIGNAL_FROM_SELF, builtInSignalsOf, connectionsTo, eventStatesOf, signalAreasOf, signalsEmittedBy } from '../../../../../../shared/engine/signals'
import { openEventEditor } from '@/lib/openEventEditor'
import { metaOf, useScriptProject } from '@/scripts/scriptProject'
import type { SignalMeta } from '../../../../../../shared/script/types'
import { Card, EdButton } from '../../ui/controls'

const statesOf = (e: EntityData): EventState[] => eventStatesOf(e)

/** The signals `entity` sends: the built-in ones (an Area's, a Sight's), then its own Emit Signal names, then the ones its script declares. */
export function signalsSentBy(entity: EntityData, scriptSignals: readonly string[] = []): string[] {
  const out = [...builtInSignalsOf(entity.components)]
  for (const n of [...signalsEmittedBy(statesOf(entity)), ...scriptSignals]) if (!out.includes(n)) out.push(n)
  return out
}

/** The signals the script of `entity` declares, with their data (none while the script's details are not known). */
export function useScriptSignals(entity: EntityData): SignalMeta[] {
  const project = useScriptProject()
  const id = typeof entity.components.Script?.script === 'string' ? (entity.components.Script.script as string) : ''
  const meta = id ? metaOf(id, project) : null
  if (!meta) return []
  return meta.signalData ?? meta.signals.map((name) => ({ name, data: [] }))
}

/** One Area a body signal comes from (its node id, which a state listens to as `signalFrom`). */
export interface SignalVia {
  id: string
  name: string
}

/** A new state of `receiver` whose On Signal node starts on `signal` sent by `sender` (by its Area `via` only, when given). */
export function connectState(receiver: EntityData, sender: EntityData, signal: string, via?: SignalVia): EventState {
  const n = statesOf(receiver).length
  const from = [receiver.id === sender.id ? '' : sender.name || 'entity', via?.name ?? ''].filter(Boolean).join(' › ')
  const state = createDefaultEventState(`On ${signal}${from ? ` (${from})` : ''}`.slice(0, 48) || `State ${n + 1}`, 'onSignal')
  const entry = entryNodes(state.graph)[0]
  if (!entry) return state
  return {
    ...state,
    graph: updateNodeParams(state.graph, entry.id, { signal, from: via ? via.id : receiver.id === sender.id ? SIGNAL_FROM_SELF : sender.id, blocks: true }),
  }
}

/** A run of the card's signals: those of one Area, or the Node's own. */
interface SignalGroup {
  key: string
  /** Shown above the group when there are several. */
  title?: string
  via?: SignalVia
  names: string[]
}

/** What each Area of a node sends on its own (a state can listen to one Area). */
const AREA_SIGNAL_NAMES = PER_AREA_SIGNALS.map((s) => s.name)

/**
 * What the card lists: for an Area node, its own body signals; for a Node whose Areas each send their own (several
 * Areas, or one of tiles / shapes), one group per Area and then its Emit Signal names; otherwise one list.
 */
export function signalGroups(entity: EntityData, area?: SignalVia, scriptSignals: readonly string[] = []): SignalGroup[] {
  const areas = signalAreasOf(entity.components)
  if (area) {
    // A single plain Area is the entity itself in the game: its states listen to the entity.
    const listed = areas.some((a) => a.id === area.id)
    return [{ key: area.id, title: area.name || 'Area', via: listed ? area : undefined, names: AREA_SIGNAL_NAMES }]
  }
  if (areas.length === 0) return [{ key: 'node', names: signalsSentBy(entity, scriptSignals) }]
  // What the Areas do not send one by one: near, sight, bump, animation and the Emit Signal names.
  const rest = signalsSentBy(entity, scriptSignals).filter((n) => !AREA_SIGNAL_NAMES.includes(n))
  return [
    ...areas.map((a) => ({ key: a.id, title: a.name || 'Area', via: a, names: AREA_SIGNAL_NAMES })),
    ...(rest.length > 0 ? [{ key: 'node', title: 'This node', names: rest }] : []),
  ]
}

interface SignalsCardProps {
  entity: EntityData
  entities: EntityData[]
  disabled?: boolean
  /** The Area node selected (the card shows only its signals). */
  area?: SignalVia
  updateComponentProps: (entityId: string, type: 'Event', props: PropBag) => void
}

export function SignalsCard({ entity, entities, disabled, area, updateComponentProps }: SignalsCardProps) {
  const scriptSignals = useScriptSignals(entity)
  const groups = signalGroups(entity, area, scriptSignals.map((s) => s.name))
  const empty = groups.every((g) => g.names.length === 0)
  const nameOf = (id: string) => entities.find((e) => e.id === id)?.name || id
  const connect = (signal: string, receiver: EntityData, via?: SignalVia) => {
    updateComponentProps(receiver.id, 'Event', { states: [...statesOf(receiver), connectState(receiver, entity, signal, via)] })
    openEventEditor(receiver.id, 60)
  }
  // This entity first, then the others of the map.
  const receivers = [entity, ...entities.filter((e) => e.id !== entity.id)]

  const sent = groups.reduce((n, g) => n + g.names.length, 0)
  const connected = groups.reduce((n, g) => n + g.names.reduce((m, name) => m + connectionsTo(entities, entity.id, [name], g.via?.id).length, 0), 0)
  return (
    <Card
      caps
      collapsible
      openKey="props.card.Signals"
      summary={`${sent} sent · ${connected} connected`}
      title={area ? `Signals · ${area.name || 'Area'}` : 'Signals'}
      info="What this node sends when something happens to it; the state that reacts gets the one who caused it as Other. With an Area (a CollisionShape or painted tiles): body_entered / body_exited (a character steps into or out of it), area_entered / area_exited (another node's Area starts or stops touching it), interacted (the player presses the action key at it) and near_entered / near_exited (the player comes within 4 tiles). Each Area of a node sends its own, and a state can listen to one Area or to the whole node. With a Sight: spotted / lost. With a solid body or Movement: bumped (it walked into something, or something into it). With a Sprite: animation_finished (an animation that does not loop ended). Other names: sent by an Emit Signal node in its event, or declared by its script (with the data it carries). Connect adds a state that starts on the signal to the entity that should react."
      data-testid="signals-card"
    >
      {empty ? (
        <div className="text-ed-label text-muted-foreground">Sends no signals. Add an Area, a Sight, a solid body, a Sprite, an Emit Signal node to its event, or a script that declares signals.</div>
      ) : (
        <div className="flex flex-col gap-3">
          {groups.map((group) => (
            <div key={group.key} className="flex flex-col gap-1.5" data-testid={`signal-group-${group.key}`}>
              {groups.length > 1 && group.title && <div className="text-ed-label font-medium uppercase tracking-wide text-sky-400/90">{group.title}</div>}
              <ul className="flex flex-col gap-2">
                {group.names.map((signal) => {
                  const builtIn = BUILT_IN_SIGNALS.find((s) => s.name === signal)
                  const declared = scriptSignals.find((s) => s.name === signal)
                  const data = declared?.data.map((d) => `${d.name}: ${d.kind}`).join(', ')
                  const links = connectionsTo(entities, entity.id, [signal], group.via?.id)
                  return (
                    <li key={signal} className="flex flex-col gap-1" data-testid={groups.length > 1 ? `signal-${group.key}-${signal}` : `signal-${signal}`}>
                      <div className="flex items-center gap-1.5">
                        <RadioTower className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                        <span
                          className="min-w-0 flex-1 truncate font-mono text-ed-body"
                          title={builtIn?.help ?? (declared ? `Sent by the script with emit('${signal}'${data ? ', { ... }' : ''})${data ? `; its data: ${data}` : ''}` : 'Sent by an Emit Signal node of this entity')}
                        >
                          {signal}
                          {data && <span className="ml-1 text-ed-label text-muted-foreground">({data})</span>}
                        </span>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <EdButton size="sm" disabled={disabled} aria-label={`Connect ${signal}`} title="Add a state that starts on this signal to the entity that should react">
                              <Plus />
                              Connect
                            </EdButton>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="max-h-72">
                            <DropdownMenuLabel>Who reacts to {signal}?</DropdownMenuLabel>
                            <DropdownMenuSeparator />
                            {receivers.map((r) => (
                              <DropdownMenuItem key={r.id} onSelect={() => connect(signal, r, group.via)}>
                                {r.id === entity.id ? `This entity (${r.name || 'unnamed'})` : r.name || r.id}
                              </DropdownMenuItem>
                            ))}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                      {links.length > 0 && (
                        <ul className="ml-5 flex flex-col gap-0.5">
                          {links.map((l) => (
                            <li key={`${l.entityId}/${l.stateId}`}>
                              <button
                                type="button"
                                className="flex w-full min-w-0 items-center gap-1 rounded px-1 py-0.5 text-left text-ed-label text-muted-foreground hover:bg-accent hover:text-foreground"
                                title="Open this event"
                                onClick={() => openEventEditor(l.entityId, 0)}
                              >
                                <ArrowRight className="size-3 shrink-0" aria-hidden />
                                <span className="truncate">
                                  {l.entityId === entity.id ? 'This entity' : nameOf(l.entityId)} › {l.stateName}
                                </span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </li>
                  )
                })}
              </ul>
            </div>
          ))}
        </div>
      )}
    </Card>
  )
}
