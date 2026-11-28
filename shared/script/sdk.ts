// The functions a script imports from 'elementals' (`defineScript`, `prop`, `defineResource`), the JSON-safe description of
// a script (`scriptMetadata`, `moduleMetadata`) and the cleaning of the property values a node gives it. Pure.

import type {
  GraphNodeMeta,
  MethodMeta,
  PropDef,
  PropDefs,
  PropMeta,
  PropOptions,
  PropValues,
  ResourceDef,
  ResourceInput,
  ScriptDef,
  ScriptMeta,
  ScriptMethods,
  ScriptThis,
  SignalDataKind,
  SignalMeta,
  TileRef,
} from './types.ts';
import type { Facing } from '../engine/types.ts';

const FACINGS: readonly Facing[] = ['down', 'up', 'left', 'right'];

/**
 * Declares a script: `export default defineScript({ props, signals, state, enterTree, ready, process, exitTree, methods,
 * commands, conditions, events })`. Inside the lifecycle functions, `methods`, `commands` and `conditions`, `this` is
 * the instance (`this.node`, `this.props`, `this.state`, `this.game`, and the methods).
 */
export function defineScript<P extends PropDefs = PropDefs, S extends object = Record<string, never>, M extends ScriptMethods = ScriptMethods>(
  def: ScriptDef<P, S, M> & ThisType<ScriptThis<P, S> & M>,
): ScriptDef<P, S, M> {
  return { ...def, kind: 'script' } as ScriptDef<P, S, M>;
}

/** Declares a resource table (see `ResourceDef`): a collection with a schema, edited like a Database table. */
export function defineResource(def: ResourceInput): ResourceDef {
  return { ...def, defaults: def.defaults ?? {}, kind: 'resource' };
}

const withOptions = <T, K extends PropDef['kind']>(kind: K, def: T, options: PropOptions | undefined, extra: Partial<PropDef<T, K>> = {}): PropDef<T, K> => ({
  kind,
  default: def,
  ...(options?.info !== undefined ? { info: options.info } : {}),
  ...(options?.label !== undefined ? { label: options.label } : {}),
  ...(options?.min !== undefined ? { min: options.min } : {}),
  ...(options?.max !== undefined ? { max: options.max } : {}),
  ...(options?.step !== undefined ? { step: options.step } : {}),
  ...extra,
});

/** Exported property builders: `prop.number(3, { info: 'How many floors' })`. Each takes the default and, last, options. */
export const prop = {
  number: (def = 0, options?: PropOptions): PropDef<number, 'number'> => withOptions('number', def, options),
  text: (def = '', options?: PropOptions): PropDef<string, 'text'> => withOptions('text', def, options),
  bool: (def = false, options?: PropOptions): PropDef<boolean, 'bool'> => withOptions('bool', def, options),
  /** One of `options`. */
  select: <const O extends readonly string[]>(choices: O, def: O[number] = choices[0], options?: PropOptions): PropDef<O[number], 'select'> =>
    withOptions('select', def, options, { options: choices }),
  /** Another node of the map, by editor id (the property is a NodeRef, null when empty or missing). */
  node: (def = '', options?: PropOptions): PropDef<string, 'node'> => withOptions('node', def, options),
  /** A tile of the map. */
  tile: (def: TileRef = { col: 0, row: 0 }, options?: PropOptions): PropDef<TileRef, 'tile'> => withOptions('tile', def, options),
  /** A group name. */
  group: (def = '', options?: PropOptions): PropDef<string, 'group'> => withOptions('group', def, options),
  facing: (def: Facing = 'down', options?: PropOptions): PropDef<Facing, 'facing'> => withOptions('facing', def, options),
  /** A colour as `#rrggbb`. */
  color: (def = '#ffffff', options?: PropOptions): PropDef<string, 'color'> => withOptions('color', def, options),
};

// ── property values ─────────────────────────────────────────────────────────────────────────────

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** One value made to fit its property: a wrong kind falls back to the default. */
export function cleanPropValue(def: PropDef, value: unknown): unknown {
  switch (def.kind) {
    case 'number': {
      const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : Number.NaN;
      if (!Number.isFinite(n)) return def.default;
      return Math.min(def.max ?? Infinity, Math.max(def.min ?? -Infinity, n));
    }
    case 'bool':
      return typeof value === 'boolean' ? value : def.default;
    case 'select':
      return typeof value === 'string' && (def.options ?? []).includes(value) ? value : def.default;
    case 'facing':
      return typeof value === 'string' && (FACINGS as readonly string[]).includes(value) ? value : def.default;
    case 'tile': {
      if (!isObject(value) || typeof value.col !== 'number' || typeof value.row !== 'number' || !Number.isFinite(value.col) || !Number.isFinite(value.row)) return def.default;
      return { col: Math.trunc(value.col), row: Math.trunc(value.row) };
    }
    default:
      return typeof value === 'string' ? value : def.default;
  }
}

/** The values of a script's properties from what a node stored: every property has a value, unknown names are dropped. */
export function cleanPropValues(defs: PropDefs | undefined, raw: unknown): Record<string, unknown> {
  const input = isObject(raw) ? raw : {};
  const out: Record<string, unknown> = {};
  for (const [name, def] of Object.entries(defs ?? {})) {
    out[name] = Object.hasOwn(input, name) ? cleanPropValue(def, input[name]) : isObject(def.default) ? { ...def.default } : def.default;
  }
  return out;
}

export type { PropValues };

// ── metadata ────────────────────────────────────────────────────────────────────────────────────

/** Names of the parameters of a function as written (best effort; used for the method list in the editor). */
export function paramNames(fn: unknown): string[] {
  if (typeof fn !== 'function') return [];
  const source = Function.prototype.toString.call(fn);
  // `async name(a, b) {`, `function (a, b) {`, `(a, b) => ...`, `a => ...`
  const match = /^[^(=]*?\(([^)]*)\)/.exec(source) ?? /^\s*(?:async\s+)?([A-Za-z_$][\w$]*)\s*=>/.exec(source);
  if (!match) return Array.from({ length: fn.length }, (_, i) => `arg${i + 1}`);
  return match[1]
    .split(',')
    .map((p) => p.replace(/\/\*.*?\*\//g, '').replace(/=.*$/, '').replace(/^\s*\.\.\./, '').trim())
    .filter(Boolean);
}

const graphNodes = (entries: Record<string, { label: string; description?: string; icon?: string; params?: GraphNodeMeta['params'] }> | undefined): GraphNodeMeta[] =>
  Object.entries(entries ?? {}).map(([name, d]) => ({
    name,
    label: d.label,
    description: d.description ?? '',
    ...(d.icon ? { icon: d.icon } : {}),
    params: (d.params ?? []).map((p) => ({ ...p })),
  }));

const propMeta = (name: string, def: PropDef): PropMeta => ({
  name,
  kind: def.kind,
  default: def.default,
  ...(def.info !== undefined ? { info: def.info } : {}),
  ...(def.label !== undefined ? { label: def.label } : {}),
  ...(def.min !== undefined ? { min: def.min } : {}),
  ...(def.max !== undefined ? { max: def.max } : {}),
  ...(def.step !== undefined ? { step: def.step } : {}),
  ...(def.options !== undefined ? { options: [...def.options] } : {}),
});

export const isScriptDef = (v: unknown): v is ScriptDef => isObject(v) && v.kind === 'script';
export const isResourceDef = (v: unknown): v is ResourceDef => isObject(v) && v.kind === 'resource';

/** The JSON-safe description of a script: props, signals, methods, commands, conditions, events, resources. */
const SIGNAL_DATA_KINDS: readonly SignalDataKind[] = ['number', 'text', 'bool', 'node', 'tile'];

/** A script's signals with their data, from either form of `signals` (a list of names, or names with their data). */
export function signalsOf(def: Pick<ScriptDef, 'signals'>): SignalMeta[] {
  const raw = def.signals;
  if (!raw) return [];
  if (Array.isArray(raw)) return (raw as readonly unknown[]).filter((n): n is string => typeof n === 'string' && n.trim() !== '').map((name) => ({ name, data: [] }));
  if (!isObject(raw)) return [];
  return Object.entries(raw).map(([name, data]) => ({
    name,
    data: isObject(data)
      ? Object.entries(data).map(([key, kind]) => ({ name: key, kind: (SIGNAL_DATA_KINDS as readonly unknown[]).includes(kind) ? (kind as SignalDataKind) : 'text' }))
      : [],
  }));
}

export function scriptMetadata(def: ScriptDef): ScriptMeta {
  const methods: MethodMeta[] = Object.entries(def.methods ?? {}).map(([name, fn]) => ({ name, params: paramNames(fn) }));
  const signals = signalsOf(def);
  return {
    script: true,
    props: Object.entries(def.props ?? {}).map(([name, p]) => propMeta(name, p)),
    signals: signals.map((s) => s.name),
    signalData: signals,
    methods,
    commands: graphNodes(def.commands),
    conditions: graphNodes(def.conditions),
    events: graphNodes(def.events),
    resources: (def.resources ?? []).map((r) => ({ ...r })),
    processAlways: def.processAlways === true,
  };
}

/** The description of a whole script file: its default script (if it is one) and every resource it declares or exports. */
export function moduleMetadata(mod: Record<string, unknown>): ScriptMeta {
  const base: ScriptMeta = isScriptDef(mod.default)
    ? scriptMetadata(mod.default)
    : { script: false, props: [], signals: [], signalData: [], methods: [], commands: [], conditions: [], events: [], resources: [], processAlways: false };
  const seen = new Set(base.resources.map((r) => r.id));
  for (const [key, value] of Object.entries(mod)) {
    if (key === 'default' || !isResourceDef(value) || seen.has(value.id)) continue;
    seen.add(value.id);
    base.resources.push({ ...value });
  }
  return base;
}
