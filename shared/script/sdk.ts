// The functions a script imports from 'elementals' (`defineScript`, `prop`, `defineResource`), the JSON-safe description of
// a script (`scriptMetadata`, `moduleMetadata`) and the cleaning of the property values a node gives it. Pure.

import type {
  BoundMethods,
  FieldDef,
  GraphNodeMeta,
  ScriptMethodDef,
  MethodMeta,
  PackDef,
  PackInput,
  PackMeta,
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
  VarDefs,
  ScriptVarMeta,
} from './types.ts';
import type { Facing } from '../engine/types.ts';

const FACINGS: readonly Facing[] = ['down', 'up', 'left', 'right'];

/**
 * Declares a script: `export default defineScript({ props, signals, state, enterTree, ready, process, exitTree, methods,
 * commands, conditions, events })`. Inside the lifecycle functions, `methods`, `commands` and `conditions`, `this` is
 * the instance (`this.node`, `this.props`, `this.state`, `this.game`, and the methods).
 */
export function defineScript<P extends PropDefs = PropDefs, S extends object = Record<string, never>, M extends ScriptMethods = ScriptMethods, V extends VarDefs = Record<string, never>>(
  def: ScriptDef<P, S, M, V> & ThisType<ScriptThis<P, S, V> & BoundMethods<M>>,
): ScriptDef<P, S, M, V> {
  return { ...def, kind: 'script' } as ScriptDef<P, S, M, V>;
}

const VAR_KINDS: Readonly<Record<string, 'bool' | 'number' | 'text'>> = { bool: 'bool', number: 'number', text: 'text' };

/** The node variables a script declares, as declarations (other kinds of field are not variables and are left out). */
export function scriptVarDecls(def: ScriptDef): ScriptVarMeta[] {
  const out: ScriptVarMeta[] = [];
  for (const [name, v] of Object.entries(def.vars ?? {})) {
    const type = VAR_KINDS[v?.kind];
    if (!type || !name.trim()) continue;
    const initial = type === 'bool' ? v.default === true : type === 'number' ? (typeof v.default === 'number' && Number.isFinite(v.default) ? v.default : 0) : typeof v.default === 'string' ? v.default : '';
    out.push({ name: name.trim(), type, initial, ...(v.info ? { info: v.info } : {}) });
  }
  return out;
}

/** Declares a resource table (see `ResourceDef`): a collection with a schema, edited like a Database table. */
/**
 * Declares a script pack: the default export of a folder's `pack.ts` (`project/scripts/weather/pack.ts` is the pack `weather`).
 * Its settings are fields on the Scripts page (`game.pack('weather').settings`), its autoloads run while it is enabled.
 */
export function definePack<S extends PropDefs = Record<string, never>>(def: PackInput<S>): PackDef<S> {
  return { ...def, kind: 'pack' };
}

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
  /** A sound of Database › Audio, by its name (`'sfx/door'`): for `game.audio.play`. */
  sound: (def = '', options?: PropOptions): PropDef<string, 'sound'> => withOptions('sound', def, options),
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
export const isPackDef = (v: unknown): v is PackDef => isObject(v) && v.kind === 'pack';
/** A test of the scripts (`demo/door.test` = `project/scripts/demo/door.test.ts`, `npm run scripts:test`): not a script. */
export const isScriptTestId = (id: string): boolean => id.endsWith('.test');
export const isResourceDef = (v: unknown): v is ResourceDef => isObject(v) && v.kind === 'resource';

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

/** Whether a method is one with declared parameters (an object with `run`). */
export const isMethodDef = (m: unknown): m is ScriptMethodDef => isObject(m) && typeof m.run === 'function';

/** The function a method runs (a declared one's `run`). */
export const methodFunction = (m: unknown): ((...args: unknown[]) => unknown) | null =>
  typeof m === 'function' ? (m as (...args: unknown[]) => unknown) : isMethodDef(m) ? (m.run as (...args: unknown[]) => unknown) : null;

const methodMeta = (name: string, m: unknown): MethodMeta => {
  if (!isMethodDef(m)) return { name, params: paramNames(m) };
  const fields = (Array.isArray(m.params) ? m.params : []).map((f) => ({ ...f }));
  return { name, params: fields.map((f) => f.key), fields, ...(m.description ? { description: m.description } : {}) };
};

/**
 * The arguments a method is called with, from what a graph or another script passed: a declared method gets one object of
 * values cleaned against its params (defaults filled in; positional `args` are taken in the params' order); a plain function
 * gets `args`, or the named `values` put in the order of its parameter names.
 */
export function methodArguments(m: unknown, args: readonly unknown[], values?: Readonly<Record<string, unknown>>): unknown[] {
  if (isMethodDef(m)) {
    const fields = Array.isArray(m.params) ? m.params : [];
    // Named values (Call Script); one object of them (a script's `this.goTo({ floor: 2 })`); else positional, in the params' order.
    const one = args.length === 1 && isObject(args[0]) && (fields.length === 0 || fields.some((f) => f.key in (args[0] as object))) ? (args[0] as Record<string, unknown>) : null;
    const given: Record<string, unknown> = values ? { ...values } : one ? { ...one } : {};
    if (!values && !one) fields.forEach((f, i) => i < args.length && (given[f.key] = args[i]));
    return [cleanMethodValues(fields, given)];
  }
  if (!values) return [...args];
  return paramNames(m).map((name) => values[name]);
}

/** Values cleaned against a method's params: a value of the wrong kind falls back to the param's default (else it is left out). */
export function cleanMethodValues(fields: readonly FieldDef[], raw: Readonly<Record<string, unknown>>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const f of fields) {
    const value = coerce(f, raw[f.key]);
    if (value !== undefined) out[f.key] = value;
    else if (f.default !== undefined) out[f.key] = f.default;
  }
  return out;
}

/** One value for a field: numbers and booleans are read from text (a graph's text box), then range-checked. */
function coerce(f: FieldDef, v: unknown): unknown {
  if (v === undefined || v === null || v === '') return undefined;
  switch (f.kind) {
    case 'number': {
      const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v.trim()) : Number.NaN;
      if (!Number.isFinite(n)) return undefined;
      let out = n;
      if (f.min !== undefined) out = Math.max(f.min, out);
      if (f.max !== undefined) out = Math.min(f.max, out);
      if (f.step !== undefined && f.step >= 1) out = Math.round(out);
      return out;
    }
    case 'boolean':
      return typeof v === 'boolean' ? v : v === 'true' ? true : v === 'false' ? false : undefined;
    case 'select':
      return typeof v === 'string' && (!f.options || f.options.some((o) => o.value === v)) ? v : undefined;
    case 'facing':
      return typeof v === 'string' && (FACINGS as readonly string[]).includes(v) ? v : undefined;
    case 'flags':
      return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : undefined;
    case 'target':
    case 'position':
    case 'varRef':
    case 'varValue':
    case 'route':
    case 'choices':
    case 'conditions':
    case 'list':
    case 'scriptValues':
      // Values that are objects or lists: taken as they are.
      return v;
    default:
      // The rest are names and ids (text).
      return typeof v === 'string' ? v : typeof v === 'number' || typeof v === 'boolean' ? String(v) : undefined;
  }
}

/** The JSON-safe description of a script: props, signals, methods, commands, conditions, events, resources. */
export function scriptMetadata(def: ScriptDef): ScriptMeta {
  const methods: MethodMeta[] = Object.entries(def.methods ?? {}).map(([name, m]) => methodMeta(name, m));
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
    hooks: Object.keys(def.hooks ?? {}).filter((k) => typeof (def.hooks as Record<string, unknown>)[k] === 'function'),
    vars: scriptVarDecls(def),
  };
}

/** A pack's description: its settings as fields, its autoloads as written (relative to the pack's folder). */
export function packMetadata(def: PackDef): PackMeta {
  return {
    name: def.name,
    ...(def.description ? { description: def.description } : {}),
    settings: Object.entries(def.settings ?? {}).map(([name, p]) => propMeta(name, p)),
    autoloads: (def.autoloads ?? []).filter((a) => isObject(a) && typeof a.name === 'string' && typeof a.script === 'string').map((a) => ({ name: a.name, script: a.script })),
  };
}

/** The description of a whole script file: its default script (if it is one) and every resource it declares or exports. */
export function moduleMetadata(mod: Record<string, unknown>): ScriptMeta {
  const base: ScriptMeta = isScriptDef(mod.default)
    ? scriptMetadata(mod.default)
    : { script: false, props: [], signals: [], signalData: [], methods: [], commands: [], conditions: [], events: [], resources: [], processAlways: false, hooks: [], vars: [] };
  if (isPackDef(mod.default)) base.pack = packMetadata(mod.default);
  const seen = new Set(base.resources.map((r) => r.id));
  for (const [key, value] of Object.entries(mod)) {
    if (key === 'default' || !isResourceDef(value) || seen.has(value.id)) continue;
    seen.add(value.id);
    base.resources.push({ ...value });
  }
  return base;
}
