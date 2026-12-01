// Common events (project/common/<id>.json): named graphs any node graph can call. See docs/event-graph-spec.md §7.

import type { EventGraph, FieldDef, FieldKind, GraphIssue, PinType, ValidationContext } from './types.ts';
import { normalizeGraph, validateGraph } from './graph.ts';
import { isRecord } from './util.ts';
import { migrateGraphVariables } from './variables.ts';
import { valueForField } from './paramSources.ts';

export const COMMON_EVENT_NODE = 'callCommonEvent';
/** Nested `callCommonEvent` calls beyond this depth stop the run with a warning. */
export const MAX_COMMON_DEPTH = 16;

export interface CommonEvent {
  version: 1;
  id: string;
  name: string;
  folder?: string;
  /** Same shape as a state's graph; its `start` is the entry. */
  graph: EventGraph;
  /** A function's parameters (docs/phase5-plan.md C1): Call Common Event gives a value for each; its Start node ("On Called") has a pin per parameter. */
  params?: FunctionParam[];
  /** What its Return node gives back (absent: nothing; Return still ends it). */
  returns?: PinType;
}

/** One parameter of a function (a common event). */
export interface FunctionParam {
  name: string;
  type: PinType;
}

export const PIN_TYPES: readonly PinType[] = ['number', 'text', 'bool', 'position', 'node', 'list', 'any'];
export const PIN_TYPE_LABELS: Record<PinType, string> = { number: 'Number', text: 'Text', bool: 'On / off', position: 'Position', node: 'Node', list: 'List', any: 'Any value' };
const isPinType = (v: unknown): v is PinType => typeof v === 'string' && (PIN_TYPES as readonly string[]).includes(v);

/** A function's parameters read from data: names trimmed and made identifiers (`a b` -> `a_b`), repeats and empty ones dropped. */
export function normalizeFunctionParams(raw: unknown): FunctionParam[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: FunctionParam[] = [];
  for (const p of raw) {
    if (!isRecord(p) || typeof p.name !== 'string') continue;
    const name = p.name.trim().replace(/[^A-Za-z0-9_]+/g, '_');
    if (!name || seen.has(name)) continue;
    seen.add(name);
    out.push({ name, type: isPinType(p.type) ? p.type : 'any' });
  }
  return out;
}

/** The field a Call Common Event shows for a parameter (its value is stored in `args[name]`). */
export function fieldOfParam(p: FunctionParam): FieldDef {
  const kind: FieldKind = p.type === 'number' ? 'number' : p.type === 'text' ? 'text' : p.type === 'bool' ? 'boolean' : p.type === 'node' ? 'target' : p.type === 'list' ? 'listValue' : 'anyValue';
  return { key: p.name, label: p.name, kind, ...(p.type === 'position' ? { placeholder: '(column, row)' } : {}) };
}

/** A value made to fit a parameter's type (a wire or a variable brings anything); undefined when it cannot. */
export function valueForParam(type: PinType, value: unknown): unknown {
  if (value === undefined || value === null) return undefined;
  switch (type) {
    case 'number':
      return valueForField('number', value);
    case 'bool':
      return valueForField('boolean', value);
    case 'text':
      return valueForField('text', value);
    case 'position':
      return valueForField('position', value);
    case 'node':
      return typeof value === 'string' ? value : isRecord(value) && typeof value.entity === 'string' ? value.entity : undefined;
    case 'list':
      return valueForField('listValue', value);
    default:
      return value;
  }
}

/** What the game loads as `data/common.json`. */
export interface CommonEventsManifest {
  version: 1;
  events: CommonEvent[];
}

/** Cleans an untrusted common event. Returns null when it has no usable id. Never throws. */
export function normalizeCommonEvent(raw: unknown): CommonEvent | null {
  if (!isRecord(raw) || typeof raw.id !== 'string' || raw.id === '') return null;
  const params = normalizeFunctionParams(raw.params);
  const folder =
    typeof raw.folder === 'string'
      ? raw.folder
          .split('/')
          .map((p) => p.trim())
          .filter(Boolean)
          .join('/')
      : '';
  return {
    version: 1,
    id: raw.id,
    name: typeof raw.name === 'string' && raw.name !== '' ? raw.name : raw.id,
    ...(folder ? { folder } : {}),
    // Schema 11: switches, variables, stages and self switches in it are typed variables (variables.ts).
    graph: normalizeGraph(migrateGraphVariables(raw.graph), undefined, { requireStart: true }),
    ...(params.length > 0 ? { params } : {}),
    ...(isPinType(raw.returns) ? { returns: raw.returns } : {}),
  };
}

/** Ids of the common events a graph calls (in node order, duplicates removed, empty ids skipped). */
export function commonCallsOf(graph: Pick<EventGraph, 'nodes'>): string[] {
  const out: string[] = [];
  for (const n of graph.nodes) {
    const id = n.type === COMMON_EVENT_NODE && isRecord(n.params) ? n.params.id : undefined;
    if (typeof id === 'string' && id !== '' && !out.includes(id)) out.push(id);
  }
  return out;
}

/** Ids of the common events that (indirectly) call themselves: every member of a cycle, A -> B -> A. */
export function findCommonCycles(events: readonly Pick<CommonEvent, 'id' | 'graph'>[]): Set<string> {
  const calls = new Map(events.map((e) => [e.id, commonCallsOf(e.graph)]));
  const members = new Set<string>();
  for (const e of events) {
    const seen = new Set<string>();
    const stack = [...(calls.get(e.id) ?? [])];
    while (stack.length > 0) {
      const id = stack.pop() as string;
      if (id === e.id) {
        members.add(e.id);
        break;
      }
      if (seen.has(id)) continue;
      seen.add(id);
      stack.push(...(calls.get(id) ?? []));
    }
  }
  return members;
}

/**
 * Validates every common event: the usual graph checks plus a `common-cycle` error on each node of a
 * cycle member that makes the offending call. `ctx.commonIds` defaults to the ids of `events`.
 * Returns the issues per event id (events without issues are absent).
 */
export function validateCommonEvents(events: readonly CommonEvent[], ctx: ValidationContext = {}): Map<string, GraphIssue[]> {
  const full: ValidationContext = { ...ctx, commonIds: ctx.commonIds ?? events.map((e) => e.id), commonParams: ctx.commonParams ?? commonParamsOf(events) };
  const cycle = findCommonCycles(events);
  const result = new Map<string, GraphIssue[]>();
  for (const e of events) {
    const issues = validateGraph(e.graph, { ...full, functionParams: e.params ?? [] }, { kind: 'common' });
    if (cycle.has(e.id)) {
      const cyclic = new Set([...cycle]);
      for (const n of e.graph.nodes) {
        const target = n.type === COMMON_EVENT_NODE && isRecord(n.params) ? n.params.id : undefined;
        if (typeof target === 'string' && cyclic.has(target)) {
          issues.push({ nodeId: n.id, severity: 'error', code: 'common-cycle', message: `Calling "${target}" here makes common events call each other in a loop` });
        }
      }
    }
    if (issues.length > 0) result.set(e.id, issues);
  }
  return result;
}

/** The declared parameter names of each common event (ValidationContext.commonParams). */
export function commonParamsOf(events: readonly Pick<CommonEvent, 'id' | 'params'>[]): Record<string, string[]> {
  return Object.fromEntries(events.map((e) => [e.id, (e.params ?? []).map((p) => p.name)]));
}

/** Normalises and orders the common events for `data/common.json` (duplicates keep the first, sorted by id). */
export function buildCommonManifest(events: readonly unknown[]): CommonEventsManifest {
  const seen = new Set<string>();
  const out: CommonEvent[] = [];
  for (const raw of events) {
    const e = normalizeCommonEvent(raw);
    if (!e || seen.has(e.id)) continue;
    seen.add(e.id);
    out.push(e);
  }
  out.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return { version: 1, events: out };
}

/** Parses `data/common.json` defensively; unusable entries are dropped. */
export function parseCommonManifest(raw: unknown): CommonEvent[] {
  return buildCommonManifest(isRecord(raw) && Array.isArray(raw.events) ? raw.events : []).events;
}
