// Signals (Godot-style): something happens to an entity and it sends a named signal; events of any entity on the map can
// start on it (an On Signal event node, optionally only from one sender). Built-in signals come from an entity's Area; an
// event sends its own with the Emit Signal command. Pure; used by the editor (pickers, the Signals card) and the game.

import type { EventState, GraphNode } from './types.ts';

/** Anything with an id and a bag of components (an editor entity or an engine one). */
export interface SignalEntity {
  id: string;
  components: { Event?: unknown };
}

export interface BuiltInSignal {
  name: string;
  label: string;
  help: string;
}

/**
 * Signals the game sends by itself from an entity with an Area: a body (the player or another character) stepping in
 * or out, and another node's Area starting or stopping to touch it (Other = that node).
 */
export const BODY_SIGNALS: readonly BuiltInSignal[] = [
  { name: 'body_entered', label: 'Body entered', help: 'A character (the player or an NPC) stepped into this Area.' },
  { name: 'body_exited', label: 'Body exited', help: 'A character (the player or an NPC) stepped out of this Area.' },
  { name: 'area_entered', label: 'Area entered', help: 'Another node\'s Area began to touch this Area (one of them moved).' },
  { name: 'area_exited', label: 'Area exited', help: 'Another node\'s Area stopped touching this Area.' },
];

/** Signals the game sends by itself from an entity with a Sight (whoever started the run = the player it saw). */
export const SIGHT_SIGNALS: readonly BuiltInSignal[] = [
  { name: 'spotted', label: 'Spotted', help: 'The player came into sight: in front of this node, within its range, nothing in between.' },
  { name: 'lost', label: 'Lost', help: 'The player it saw went out of sight.' },
];

/** Every signal the game sends by itself. */
export const BUILT_IN_SIGNALS: readonly BuiltInSignal[] = [...BODY_SIGNALS, ...SIGHT_SIGNALS];

/** The built-in signals an entity's components make it send: body ones with an Area, sight ones with a Sight. */
export function builtInSignalsOf(components: { Area?: unknown; Sight?: unknown }): string[] {
  return [...(components.Area ? BODY_SIGNALS : []), ...(components.Sight ? SIGHT_SIGNALS : [])].map((s) => s.name);
}

/** Who may send a signal an On Signal node listens to (its `from`): 'self', an entity or Area id, or '' for anyone. */
export const SIGNAL_FROM_ANY = '';
export const SIGNAL_FROM_SELF = 'self';

/** Whether an entity's components give it an Area its built-in signals come from (bodies send none). */
export function hasSignalArea(components: { Area?: unknown }): boolean {
  return !!components.Area;
}

/**
 * The Area nodes an entity's body signals come from, each its own sender of body_entered / body_exited (a state can
 * listen to one of them by its id). Listed only for Areas of tiles or several shapes, or several Areas (`areas`, see
 * triggerAreas.ts); a single plain Area is the entity itself.
 */
export function signalAreasOf(components: { Area?: unknown }): { id: string; name: string }[] {
  const list = (components.Area as { areas?: unknown } | undefined)?.areas;
  if (!Array.isArray(list)) return [];
  return list.flatMap((a) => (a && typeof a === 'object' && typeof (a as { id?: unknown }).id === 'string' ? [{ id: (a as { id: string }).id, name: String((a as { name?: unknown }).name ?? '') }] : []));
}

export function isBuiltInSignal(name: string): boolean {
  return BUILT_IN_SIGNALS.some((s) => s.name === name);
}

/** A signal name as it is stored: trimmed, inner spaces turned into underscores (`door opened` -> `door_opened`). */
export function cleanSignalName(name: string): string {
  return name.trim().replace(/\s+/g, '_');
}

/** The signals sent by a list of states' Emit Signal nodes, in the order met (no repeats). */
export function signalsEmittedBy(states: readonly EventState[]): string[] {
  const out = new Set<string>();
  for (const s of states) {
    for (const n of s.graph?.nodes ?? []) {
      if (n.type === 'emitSignal' && typeof n.params.name === 'string' && n.params.name.trim()) out.add(cleanSignalName(n.params.name));
    }
  }
  return [...out];
}

/** The On Signal nodes of a state's graph. */
export function signalNodesOf(state: Pick<EventState, 'graph'>): GraphNode[] {
  return (state.graph?.nodes ?? []).filter((n) => n.type === 'onSignal');
}

/** The signal an On Signal node listens to ('' when none is chosen yet). */
export function signalOfNode(node: Pick<GraphNode, 'params'>): string {
  return typeof node.params?.signal === 'string' ? cleanSignalName(node.params.signal) : '';
}

/**
 * Whether an On Signal node starts on `name` sent by the entity `senderId`, given the listener's own id. `viaId` is the
 * Area node a body signal came from: a node listening to that Area (its id as `from`) hears it, and so does one listening
 * to the whole entity.
 */
export function nodeHearsSignal(node: Pick<GraphNode, 'type' | 'params'>, name: string, senderId: string, listenerId: string, viaId?: string): boolean {
  if (node.type !== 'onSignal') return false;
  const signal = signalOfNode(node);
  if (!signal || signal !== name) return false;
  const from = typeof node.params?.from === 'string' ? node.params.from : SIGNAL_FROM_ANY;
  if (from === SIGNAL_FROM_ANY) return true;
  if (from === SIGNAL_FROM_SELF) return senderId === listenerId;
  return from === senderId || (viaId !== undefined && from === viaId);
}

/** The event states of an entity (none without an Event). */
export const eventStatesOf = (e: Pick<SignalEntity, 'components'>): EventState[] => {
  const states = (e.components.Event as { states?: unknown } | undefined)?.states;
  return Array.isArray(states) ? (states as EventState[]) : [];
};

/** Every signal name known on a map: the built-in ones, then those sent or listened to by its entities' events. */
export function knownSignals(entities: readonly Pick<SignalEntity, 'components'>[]): string[] {
  const out = new Set<string>(BUILT_IN_SIGNALS.map((s) => s.name));
  for (const e of entities) {
    const states = eventStatesOf(e);
    for (const name of signalsEmittedBy(states)) out.add(name);
    for (const s of states) for (const n of signalNodesOf(s)) if (signalOfNode(n)) out.add(signalOfNode(n));
  }
  return [...out];
}

export interface SignalConnection {
  /** The listening entity, its state and the On Signal node. */
  entityId: string;
  stateId: string;
  stateName: string;
  nodeId: string;
  signal: string;
}

/**
 * The On Signal nodes (of any entity of the map) that start on signals `senderId` sends: each listens to one of `names`,
 * from this sender or from anyone. The Signals card of the Properties panel lists them, like Godot's Node › Signals tab.
 */
export function connectionsTo(entities: readonly SignalEntity[], senderId: string, names: readonly string[], viaId?: string): SignalConnection[] {
  const out: SignalConnection[] = [];
  for (const e of entities) {
    for (const s of eventStatesOf(e)) {
      for (const n of signalNodesOf(s)) {
        const signal = signalOfNode(n);
        if (!signal || !names.includes(signal)) continue;
        if (nodeHearsSignal(n, signal, senderId, e.id, viaId)) out.push({ entityId: e.id, stateId: s.id, stateName: s.name, nodeId: n.id, signal });
      }
    }
  }
  return out;
}
