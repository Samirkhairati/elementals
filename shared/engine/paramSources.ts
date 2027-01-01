// Params that take their value when the command runs (docs/scripting-v2-plan.md E1, docs/event-graph-spec.md "Param sources"):
// instead of a value a param can hold `{ $var: VarRef }` (the variable's value at that moment), `{ $signal: 'floor' }` (a field
// of the data the signal that started the run carries; `a.b` reads inside it) or `{ $pin: nodeId, out?: pin }` (a data wire: the
// value of an output pin of another node of the graph, docs/phase5-plan.md B1). The game resolves them right before the handler
// runs (EventInterpreter), so handlers only ever see plain values; the editor offers the choice on the fields that can take one
// and draws a wire for each `$pin`. Pure.

import type { FieldDef, FieldKind } from './types.ts';
import { isRecord } from './util.ts';
import { targetOf } from './dataNodes.ts';
import { isVarPosition, normalizeVarRef, varItemOf, varRefLabel, varValueText, type VarRef, type VarValue } from './variables.ts';

/** A data wire: the value of output `out` (absent: the node's first output) of node `$pin`. */
export interface PinSource {
  $pin: string;
  out?: string;
}

export type ParamSource = { $var: VarRef } | { $signal: string } | PinSource;

/**
 * The kinds of field whose value can come from a variable, the signal's data or a wire: single plain values, a node (`target`:
 * a Node value becomes `{ entity: id }`) and a place (`position`: a position value becomes the field's x / y in tiles).
 */
export const BINDABLE_FIELD_KINDS: readonly FieldKind[] = ['number', 'text', 'textarea', 'speaker', 'boolean', 'select', 'varValue', 'facing', 'map', 'scene', 'group', 'terrain', 'character', 'sound', 'item', 'lookProfile', 'target', 'position', 'anyValue', 'listValue'];

/** Whether a field can take its value from a variable, the signal's data or a wire. */
export function canBindField(field: Pick<FieldDef, 'kind' | 'multiple' | 'keys' | 'bindable'>): boolean {
  return field.bindable !== false && !field.multiple && (!field.keys || field.kind === 'position') && BINDABLE_FIELD_KINDS.includes(field.kind);
}

/** Whether a param value is a data wire (`{ $pin }`, also one with no node yet). */
export function isPinSource(value: unknown): value is PinSource {
  return isRecord(value) && '$pin' in value;
}

/** A data wire to `node`'s output `out` as stored (no `out` for the node's first pin when `out` is empty). */
export function pinSource(node: string, out?: string): PinSource {
  return out ? { $pin: node, out } : { $pin: node };
}

/** The source a param value names, cleaned; null for a plain value (or one that names nothing usable). */
export function paramSourceOf(value: unknown): ParamSource | null {
  if (!isRecord(value)) return null;
  if ('$var' in value) {
    const ref = normalizeVarRef(value.$var);
    return ref ? { $var: ref } : null;
  }
  if ('$signal' in value && typeof value.$signal === 'string') {
    const key = cleanSignalKey(value.$signal);
    return key ? { $signal: key } : null;
  }
  if ('$pin' in value && typeof value.$pin === 'string' && value.$pin !== '') return pinSource(value.$pin, typeof value.out === 'string' ? value.out : undefined);
  return null;
}

/** Whether a param value is a source at all (also one that names nothing usable yet, like `{ $signal: '' }`). */
export function isParamSource(value: unknown): boolean {
  return isRecord(value) && ('$var' in value || '$signal' in value || '$pin' in value);
}

/** A data field path as stored: trimmed, empty segments dropped (`' a..b '` -> `'a.b'`). */
export function cleanSignalKey(key: string): string {
  return key
    .split('.')
    .map((s) => s.trim())
    .filter(Boolean)
    .join('.');
}

/** What a signal's data holds at `key` (`a.b` reads inside records); undefined when it is not there. */
export function readSignalData(data: Readonly<Record<string, unknown>> | undefined, key: string): unknown {
  let at: unknown = data;
  for (const part of cleanSignalKey(key).split('.')) {
    if (!isRecord(at) || !Object.hasOwn(at, part)) return undefined;
    at = at[part];
  }
  return at;
}

/** Where the values come from while a command runs. */
export interface ParamSourceReader {
  variable(ref: VarRef): VarValue | undefined;
  signal(key: string): unknown;
  /** The value of a data wire now; absent = wires give nothing (the command's default applies). */
  pin?(node: string, out: string | undefined): unknown;
}


/** A value made to fit a field's kind: numbers for number fields, on / off for booleans, text for the rest; undefined when it cannot. */
export function valueForField(kind: FieldKind | undefined, value: unknown): unknown {
  if (value === undefined || value === null) return undefined;
  if (kind === 'number') {
    if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
    if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) return Number(value);
    if (typeof value === 'boolean') return value ? 1 : 0;
    return undefined;
  }
  if (kind === 'boolean') {
    if (typeof value === 'boolean') return value;
    if (typeof value === 'number') return value !== 0;
    if (typeof value === 'string') return value === 'true' ? true : value === 'false' || value === '' ? false : undefined;
    return undefined;
  }
  if (kind === 'varValue' || kind === 'anyValue' || kind === undefined) return value;
  if (kind === 'target') return targetOf(value);
  if (kind === 'position') return isVarPosition(value) ? { x: value.x, y: value.y } : undefined;
  if (kind === 'listValue') return Array.isArray(value) ? value : varItemOf(value) === undefined ? undefined : [value];
  if (typeof value === 'string') return value;
  if ((kind === 'text' || kind === 'textarea') && (isVarPosition(value) || Array.isArray(value))) return varValueText(value);
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return undefined;
}

const MAX_DEPTH = 4;

/**
 * The params with every source replaced by its value now. Top-level params of a known field are made to fit its kind
 * (`fields`); inside records and lists (Call Script's `values` / `args`) the value stays as it is (the receiver cleans it).
 * A source without a value (an unknown variable, data the signal did not carry) leaves the param out, so the command's default
 * applies (`undefined` in a list). Gives `params` itself when nothing names a source.
 */
export function resolveParamSources(params: Record<string, unknown>, read: ParamSourceReader, fields?: readonly Pick<FieldDef, 'key' | 'kind' | 'keys' | 'freeKey'>[]): Record<string, unknown> {
  if (!hasParamSources(params)) return params;
  const kinds = new Map(fields?.map((f) => [f.key, f.kind]));
  const resolve = (value: unknown, kind: FieldKind | undefined, depth: number): unknown => {
    if (isParamSource(value)) {
      const src = paramSourceOf(value);
      if (!src) return undefined;
      const raw = '$var' in src ? read.variable(src.$var) : '$signal' in src ? read.signal(src.$signal) : read.pin?.(src.$pin, src.out);
      return valueForField(kind, raw);
    }
    if (depth >= MAX_DEPTH) return value;
    if (Array.isArray(value)) return value.some((v) => hasParamSources(v, depth + 1)) ? value.map((v) => resolve(v, undefined, depth + 1)) : value;
    if (isRecord(value) && hasParamSources(value, depth + 1)) return resolveRecord(value, undefined, depth + 1);
    return value;
  };
  const resolveRecord = (record: Record<string, unknown>, kindOf: Map<string, FieldKind> | undefined, depth: number): Record<string, unknown> => {
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(record)) {
      const v = resolve(value, kindOf ? kindOf.get(key) : undefined, depth);
      if (v !== undefined) out[key] = v;
    }
    return out;
  };
  const out = resolveRecord(params, kinds, 0);
  // A place bound as a whole (a field with `keys`): its value goes into the keys, in tiles.
  for (const f of fields ?? []) {
    if (f.kind !== 'position' || !f.keys || !isParamSource(params[f.key])) continue;
    const at = out[f.key];
    delete out[f.key];
    if (!isVarPosition(at)) continue;
    const [kx, ky] = f.keys;
    out[kx] = at.x;
    out[ky] = at.y;
    if (f.freeKey) out[f.freeKey] = false;
  }
  return out;
}

/** Whether `value` (a param bag, a list, a record) holds a source anywhere within the depth resolved. */
export function hasParamSources(value: unknown, depth = 0): boolean {
  if (isParamSource(value)) return true;
  if (depth >= MAX_DEPTH) return false;
  if (Array.isArray(value)) return value.some((v) => hasParamSources(v, depth + 1));
  if (isRecord(value)) return Object.values(value).some((v) => hasParamSources(v, depth + 1));
  return false;
}

/** Every source in a param bag, with where it is (`values.floor`, `args.0`). */
export function paramSourcesIn(params: Record<string, unknown>): Array<{ path: string; source: ParamSource | null }> {
  const out: Array<{ path: string; source: ParamSource | null }> = [];
  const walk = (value: unknown, path: string, depth: number): void => {
    if (isParamSource(value)) {
      out.push({ path, source: paramSourceOf(value) });
      return;
    }
    if (depth >= MAX_DEPTH) return;
    if (Array.isArray(value)) value.forEach((v, i) => walk(v, `${path}.${i}`, depth + 1));
    else if (isRecord(value)) for (const [k, v] of Object.entries(value)) walk(v, path ? `${path}.${k}` : k, depth + 1);
  };
  walk(params, '', 0);
  return out;
}

/** A short label of a source: `variable coins` / `signal data floor` / `wire`. */
export function paramSourceLabel(source: ParamSource | null, nodeName?: (id: string) => string | undefined): string {
  if (!source) return '(nothing picked)';
  if ('$pin' in source) return 'wire';
  return '$var' in source ? `variable ${varRefLabel(source.$var, nodeName)}` : `signal data ${source.$signal}`;
}

/**
 * The params with every data wire's node id passed through `map`: a new id (pasted copies), or undefined to cut the wire (its
 * node is gone or left behind), which puts back `defaults[top-level key]` (or drops a nested one). Gives `params` itself when
 * nothing changed.
 */
export function remapPins(params: Record<string, unknown>, map: (id: string) => string | undefined, defaults: Record<string, unknown> = {}): Record<string, unknown> {
  const CUT = Symbol('cut');
  const walk = (value: unknown, depth: number): unknown => {
    if (isPinSource(value)) {
      const to = typeof value.$pin === 'string' ? map(value.$pin) : undefined;
      if (to === undefined) return CUT;
      return to === value.$pin ? value : { ...value, $pin: to };
    }
    if (depth >= MAX_DEPTH || !hasParamSources(value, depth)) return value;
    if (Array.isArray(value)) {
      const next = value.map((v) => walk(v, depth + 1));
      return next.every((v, i) => v === value[i]) ? value : next.map((v) => (v === CUT ? undefined : v));
    }
    if (isRecord(value)) {
      let changed = false;
      const next: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(value)) {
        const w = walk(v, depth + 1);
        if (w !== v) changed = true;
        if (w !== CUT) next[k] = w;
      }
      return changed ? next : value;
    }
    return value;
  };
  let changed = false;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(params)) {
    const w = walk(v, 1);
    if (w !== v) changed = true;
    if (w === CUT) {
      if (defaults[k] !== undefined) out[k] = structuredCloneJson(defaults[k]);
    } else out[k] = w;
  }
  return changed ? out : params;
}

const structuredCloneJson = <T>(v: T): T => (v === undefined ? v : (JSON.parse(JSON.stringify(v)) as T));

/** The node ids a param bag's data wires read from (each once). */
export function pinsIn(params: Record<string, unknown>): Array<{ path: string; node: string; out?: string }> {
  return paramSourcesIn(params).flatMap(({ path, source }) => (source && '$pin' in source ? [{ path, node: source.$pin, ...(source.out ? { out: source.out } : {}) }] : []));
}

/** The params with the value at `path` (`a`, `values.floor`, `args.0`) set to `value` (undefined removes it). Records are created on the way. */
export function setParamAt(params: Record<string, unknown>, path: string, value: unknown): Record<string, unknown> {
  const [head, ...rest] = path.split('.');
  if (rest.length === 0) {
    const out = { ...params };
    if (value === undefined) delete out[head];
    else out[head] = value;
    return out;
  }
  const inner = params[head];
  if (Array.isArray(inner)) {
    const i = Number(rest[0]);
    const list = [...inner];
    if (rest.length === 1) list[i] = value;
    else list[i] = setParamAt(isRecord(list[i]) ? (list[i] as Record<string, unknown>) : {}, rest.slice(1).join('.'), value);
    return { ...params, [head]: list };
  }
  return { ...params, [head]: setParamAt(isRecord(inner) ? inner : {}, rest.join('.'), value) };
}

/** The value at `path` of a param bag. */
export function paramAt(params: Record<string, unknown>, path: string): unknown {
  let at: unknown = params;
  for (const part of path.split('.')) {
    if (Array.isArray(at)) at = at[Number(part)];
    else if (isRecord(at)) at = at[part];
    else return undefined;
  }
  return at;
}

/** What a field shows in the summary of a command: `Duration ← variable wait` for each param that takes its value when it runs. */
export function paramSourcesSummary(params: Record<string, unknown>, fields: readonly Pick<FieldDef, 'key' | 'label'>[], nodeName?: (id: string) => string | undefined): string {
  return paramSourcesIn(params)
    .map(({ path, source }) => {
      const [top, ...rest] = path.split('.');
      const label = fields.find((f) => f.key === top)?.label ?? top;
      return `${rest.length > 0 ? rest.join('.') : label} ← ${paramSourceLabel(source, nodeName)}`;
    })
    .join(', ');
}

/** The variable types a field can be bound to without the value being lost (a number field reads numbers, a switch on / off; text takes anything). */
export function varTypesForField(kind: FieldKind, refType?: VarRef['type']): readonly VarRef['type'][] | null {
  if (kind === 'number') return ['number'];
  if (kind === 'boolean') return ['bool'];
  if (kind === 'varValue') return refType === 'bool' ? ['bool'] : refType === 'number' ? ['number'] : refType === 'position' ? ['position'] : refType === 'list' ? ['list'] : null;
  if (kind === 'target') return ['node', 'text'];
  if (kind === 'position') return ['position'];
  return null;
}
