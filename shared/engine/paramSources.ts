// Params that take their value when the command runs (docs/scripting-v2-plan.md E1, docs/event-graph-spec.md "Param sources"):
// instead of a value a param can hold `{ $var: VarRef }` (the variable's value at that moment) or `{ $signal: 'floor' }` (a field
// of the data the signal that started the run carries; `a.b` reads inside it). The game resolves them right before the handler
// runs (EventInterpreter), so handlers only ever see plain values; the editor offers the choice on the fields that can take one.
// Pure.

import type { FieldDef, FieldKind } from './types.ts';
import { isRecord } from './util.ts';
import { normalizeVarRef, varRefLabel, type VarRef, type VarValue } from './variables.ts';

export type ParamSource = { $var: VarRef } | { $signal: string };

/** The kinds of field whose value can come from a variable or the signal's data: single plain values. */
export const BINDABLE_FIELD_KINDS: readonly FieldKind[] = ['number', 'text', 'textarea', 'boolean', 'select', 'varValue', 'facing', 'map', 'scene', 'group', 'terrain', 'character', 'sound', 'item', 'lookProfile'];

/** Whether a field can take its value from a variable or the signal's data. */
export function canBindField(field: Pick<FieldDef, 'kind' | 'multiple' | 'keys'>): boolean {
  return !field.multiple && !field.keys && BINDABLE_FIELD_KINDS.includes(field.kind);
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
  return null;
}

/** Whether a param value is a source at all (also one that names nothing usable yet, like `{ $signal: '' }`). */
export function isParamSource(value: unknown): boolean {
  return isRecord(value) && ('$var' in value || '$signal' in value);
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
  if (kind === 'varValue' || kind === undefined) return value;
  if (typeof value === 'string') return value;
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
export function resolveParamSources(params: Record<string, unknown>, read: ParamSourceReader, fields?: readonly Pick<FieldDef, 'key' | 'kind'>[]): Record<string, unknown> {
  if (!hasParamSources(params)) return params;
  const kinds = new Map(fields?.map((f) => [f.key, f.kind]));
  const resolve = (value: unknown, kind: FieldKind | undefined, depth: number): unknown => {
    if (isParamSource(value)) {
      const src = paramSourceOf(value);
      if (!src) return undefined;
      const raw = '$var' in src ? read.variable(src.$var) : read.signal(src.$signal);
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
  return resolveRecord(params, kinds, 0);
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

/** A short label of a source: `variable coins` / `signal data floor`. */
export function paramSourceLabel(source: ParamSource | null, nodeName?: (id: string) => string | undefined): string {
  if (!source) return '(nothing picked)';
  return '$var' in source ? `variable ${varRefLabel(source.$var, nodeName)}` : `signal data ${source.$signal}`;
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
  if (kind === 'varValue') return refType === 'bool' ? ['bool'] : refType === 'number' ? ['number'] : null;
  return null;
}
