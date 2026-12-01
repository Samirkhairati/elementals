// Typed variables, Godot-style (docs/scenes-and-scripting-plan.md "Variables, Godot-style"): a variable has a name, a
// type and an initial value, and lives on a node (an entity: `vars` on the node), on a map (`vars` on the map) or in the
// game (the database's switches = bool, variables = number, stages = stage, texts = text). One reference (`VarRef`) names
// any of them, the condition `var` compares one and the command `setVar` writes one. Schema 11 turns the RPG Maker kinds
// (switch, variable, stage, self switch conditions; Set Switch / Variable / Stage / Self Switch commands) into those.
// Pure; no DOM or Node imports; type-strippable.

import type { ComparisonOp } from './types.ts';
import { isRecord } from './util.ts';

export const VAR_TYPES = ['bool', 'number', 'text', 'enum', 'stage', 'node', 'position', 'list'] as const;
export type VarType = (typeof VAR_TYPES)[number];

export const VAR_SCOPES = ['node', 'map', 'game'] as const;
export type VarScope = (typeof VAR_SCOPES)[number];

/** A place on the map in tiles (column, row; fractional for a node off the grid): the value of a `position` variable. */
export interface VarPosition {
  x: number;
  y: number;
}

/** One plain value. */
export type VarScalar = boolean | number | string;
/** What a list holds: plain values and positions (no lists inside lists). */
export type VarItem = VarScalar | VarPosition;
/** The value of a variable: plain, a position, or a list (phase 5, docs/phase5-plan.md A1). */
export type VarValue = VarItem | VarItem[];

/**
 * A variable: `scope` and `type` say where it lives and what it holds; `name` is its id there. `node` (node scope only):
 * '' = the node whose event uses it, else another entity's editor id.
 */
export interface VarRef {
  scope: VarScope;
  type: VarType;
  name: string;
  node?: string;
}

/**
 * A variable declared on a node or a map (Godot's `@export var`): it starts at `initial`. An `enum` lists the values it
 * may hold (`options`, like a Godot enum or a game Stage); its value is one of them.
 */
export interface VarDecl {
  name: string;
  type: VarType;
  initial: VarValue;
  options?: string[];
}

/** Labels for the editor. */
export const VAR_TYPE_LABELS: Record<VarType, string> = { bool: 'On / off', number: 'Number', text: 'Text', enum: 'Enum', stage: 'Stage', node: 'Node', position: 'Position', list: 'List' };
export const VAR_SCOPE_LABELS: Record<VarScope, string> = { node: 'Node', map: 'Map', game: 'Game' };

/**
 * Which scopes each type may live in: stages are the game's enums (their values are listed in the database), an `enum` is a
 * node's or a map's (its values are listed in its declaration).
 */
export function typesOfScope(scope: VarScope): readonly VarType[] {
  return scope === 'game' ? ['bool', 'number', 'text', 'stage'] : ['bool', 'number', 'text', 'enum', 'node', 'position', 'list'];
}

/** An enum's values, cleaned: trimmed, no empty or repeated ones. */
export function cleanEnumOptions(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const o of raw) {
    const t = typeof o === 'string' ? o.trim() : typeof o === 'number' ? String(o) : '';
    if (t && !out.includes(t)) out.push(t);
  }
  return out;
}

/** The value after `value` in an enum's list (Set Variable › Next value), back to the first after the last. */
export function nextEnumValue(options: readonly string[], value: unknown): string {
  if (options.length === 0) return typeof value === 'string' ? value : '';
  const at = options.indexOf(typeof value === 'string' ? value : '');
  return options[(at + 1) % options.length];
}


/** The value a variable of `type` has before anything sets it. */
export function defaultVarValue(type: VarType): VarValue {
  if (type === 'position') return { x: 0, y: 0 };
  if (type === 'list') return [];
  return type === 'bool' ? false : type === 'number' ? 0 : '';
}

/** Whether a value is a position (`{ x, y }` with finite numbers). */
export function isVarPosition(v: unknown): v is VarPosition {
  return isRecord(v) && typeof v.x === 'number' && Number.isFinite(v.x) && typeof v.y === 'number' && Number.isFinite(v.y);
}

/** A value a list can hold, copied; undefined for anything else (a list, a record that is not a position, NaN). */
export function varItemOf(v: unknown): VarItem | undefined {
  if (typeof v === 'boolean' || typeof v === 'string') return v;
  if (typeof v === 'number') return Number.isFinite(v) ? v : undefined;
  return isVarPosition(v) ? { x: v.x, y: v.y } : undefined;
}

/** Whether two values are the same (positions and lists by their content). */
export function sameVarValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (isVarPosition(a) && isVarPosition(b)) return a.x === b.x && a.y === b.y;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((v, i) => sameVarValue(v, b[i]));
  return false;
}

/** A value as text (Show Text, Format Text, a text variable): positions as `(x, y)`, lists comma-separated. */
export function varValueText(v: unknown): string {
  if (v === undefined || v === null) return '';
  if (isVarPosition(v)) return `(${round3(v.x)}, ${round3(v.y)})`;
  if (Array.isArray(v)) return v.map(varValueText).join(', ');
  if (typeof v === 'number') return String(round3(v));
  return typeof v === 'object' ? JSON.stringify(v) : String(v);
}

const round3 = (n: number): number => Math.round(n * 1000) / 1000;

/** One typed-in item: a number, true / false, `(x, y)` a position, anything else text (trimmed). */
export function parseVarItem(text: string): VarItem {
  const t = text.trim();
  const pos = /^\(\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*\)$/.exec(t);
  if (pos && Number.isFinite(Number(pos[1])) && Number.isFinite(Number(pos[2]))) return { x: Number(pos[1]), y: Number(pos[2]) };
  if (t === 'true' || t === 'false') return t === 'true';
  if (t !== '' && Number.isFinite(Number(t))) return Number(t);
  return t;
}

/** A typed-in list (`1, 2, (3, 4), ruby`): split on commas outside parentheses, empty items dropped. The editor's list fields. */
export function parseVarList(text: string): VarItem[] {
  const parts: string[] = [];
  let depth = 0;
  let at = '';
  for (const ch of text) {
    if (ch === '(') depth++;
    if (ch === ')') depth = Math.max(0, depth - 1);
    if (ch === ',' && depth === 0) {
      parts.push(at);
      at = '';
    } else at += ch;
  }
  parts.push(at);
  return parts.filter((p) => p.trim() !== '').map(parseVarItem);
}

export const isVarType = (v: unknown): v is VarType => typeof v === 'string' && (VAR_TYPES as readonly string[]).includes(v);
export const isVarScope = (v: unknown): v is VarScope => typeof v === 'string' && (VAR_SCOPES as readonly string[]).includes(v);

/** A value made to fit `type` (a wrong kind of value becomes the type's default). */
export function coerceVarValue(type: VarType, value: unknown): VarValue {
  if (type === 'position') return isVarPosition(value) ? { x: value.x, y: value.y } : { x: 0, y: 0 };
  if (type === 'list') return Array.isArray(value) ? value.flatMap((v) => (varItemOf(v) === undefined ? [] : [varItemOf(v) as VarItem])) : [];
  if (type === 'bool') return value === true;
  if (type === 'number') return typeof value === 'number' && Number.isFinite(value) ? value : 0;
  return typeof value === 'string' ? value : '';
}

/** A reference read from data, cleaned; null when it has no usable scope, type or name. */
export function normalizeVarRef(raw: unknown): VarRef | null {
  if (!isRecord(raw) || !isVarScope(raw.scope) || !isVarType(raw.type) || typeof raw.name !== 'string' || raw.name.trim() === '') return null;
  const ref: VarRef = { scope: raw.scope, type: raw.type, name: raw.name.trim() };
  if (raw.scope === 'node' && typeof raw.node === 'string' && raw.node !== '' && raw.node !== 'self') ref.node = raw.node;
  return ref;
}

/** Declarations read from data, cleaned: unusable ones and repeated names dropped, initial values made to fit. */
export function normalizeVarDecls(raw: unknown): VarDecl[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: VarDecl[] = [];
  for (const d of raw) {
    if (!isRecord(d) || typeof d.name !== 'string' || !d.name.trim() || !isVarType(d.type) || seen.has(d.name.trim())) continue;
    const name = d.name.trim();
    seen.add(name);
    if (d.type === 'enum') {
      // an enum holds one of its values: the first one unless it names another
      const options = cleanEnumOptions(d.options);
      const initial = typeof d.initial === 'string' && options.includes(d.initial.trim()) ? d.initial.trim() : (options[0] ?? '');
      out.push({ name, type: 'enum', initial, options });
      continue;
    }
    out.push({ name, type: d.type, initial: coerceVarValue(d.type, d.initial) });
  }
  return out;
}

/** Whether a variable of `type` can be compared with `op` (only numbers and stages have an order). */
export function opsOfType(type: VarType): readonly ComparisonOp[] {
  return type === 'number' || type === 'stage' ? ['==', '!=', '>', '>=', '<', '<='] : ['==', '!='];
}

/** What Set Variable can do to a variable of `type`. */
export function setOpsOfType(type: VarType): readonly SetVarOp[] {
  switch (type) {
    case 'bool':
      return ['set', 'toggle'];
    case 'number':
      return ['set', 'add', 'sub', 'mul', 'div', 'mod'];
    case 'text':
      return ['set', 'append'];
    case 'stage':
    case 'enum':
      return ['set', 'advance'];
    case 'position':
      return ['set', 'add'];
    case 'list':
      return ['set', 'push', 'removeAt', 'removeValue', 'clear'];
    default:
      return ['set'];
  }
}

export type SetVarOp = 'set' | 'toggle' | 'add' | 'sub' | 'mul' | 'div' | 'mod' | 'append' | 'advance' | 'push' | 'removeAt' | 'removeValue' | 'clear';
export const SET_VAR_OP_LABELS: Record<SetVarOp, string> = {
  set: 'Set',
  toggle: 'Toggle',
  add: 'Add',
  sub: 'Subtract',
  mul: 'Multiply',
  div: 'Divide',
  mod: 'Modulo',
  append: 'Append',
  advance: 'Advance to the next value',
  push: 'Add to the end',
  removeAt: 'Remove the item at',
  removeValue: 'Remove the value',
  clear: 'Clear',
};

/** Where Set Variable takes its value from. */
export type SetVarOperand = 'const' | 'var' | 'random';

/** A short name for a reference: "self.A", "map.visits", "game.badges", "Guard.seen". */
export function varRefLabel(ref: VarRef | null | undefined, nodeName?: (id: string) => string | undefined): string {
  if (!ref) return '(no variable)';
  const owner = ref.scope === 'node' ? (ref.node ? (nodeName?.(ref.node) ?? ref.node) : 'self') : ref.scope;
  return `${owner}.${ref.name}`;
}

/** The condition `var` (a Variable condition). */
export interface VarCondition {
  kind: 'var';
  ref: VarRef;
  op: ComparisonOp;
  value: VarValue;
}

/** The Self switch preset: a bool named `name` on this node. */
export const selfSwitchRef = (name: string = 'A'): VarRef => ({ scope: 'node', type: 'bool', name });

/** Whether a reference is a self switch (a bool of this node), for the preset's label. */
export const isSelfSwitchRef = (ref: VarRef | null | undefined): boolean => !!ref && ref.scope === 'node' && ref.type === 'bool' && !ref.node;

// ── schema 11: the RPG Maker kinds become variables ──────────────────────────────────────────────

export const VARIABLES_SCHEMA_VERSION = 11;

const OLD_CONDITION_KINDS = ['switch', 'variable', 'stage', 'selfSwitch'];
const OLD_COMMANDS = ['setSwitch', 'setVariable', 'setStage', 'setSelfSwitch'];

const str = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v : fallback);
const op = (v: unknown): ComparisonOp => (['==', '!=', '>', '>=', '<', '<='].includes(v as string) ? (v as ComparisonOp) : '==');

/** One schema 10 condition as a Variable condition; anything else comes back as it was. */
export function migrateCondition(c: unknown): unknown {
  if (!isRecord(c) || !OLD_CONDITION_KINDS.includes(c.kind as string)) return c;
  switch (c.kind) {
    case 'switch':
      return { kind: 'var', ref: { scope: 'game', type: 'bool', name: str(c.id) }, op: '==', value: c.value !== false };
    case 'variable':
      return { kind: 'var', ref: { scope: 'game', type: 'number', name: str(c.id) }, op: op(c.op), value: typeof c.value === 'number' ? c.value : 0 };
    case 'stage':
      return { kind: 'var', ref: { scope: 'game', type: 'stage', name: str(c.id) }, op: op(c.op), value: str(c.value) };
    default:
      return { kind: 'var', ref: selfSwitchRef(str(c.key, 'A') || 'A'), op: '==', value: c.value !== false };
  }
}

/** One schema 10 Set Switch / Variable / Stage / Self Switch graph node as a Set Variable node (same id and wires). */
export function migrateCommandNode(n: unknown): unknown {
  if (!isRecord(n) || !OLD_COMMANDS.includes(n.type as string)) return n;
  const p = isRecord(n.params) ? n.params : {};
  let params: Record<string, unknown>;
  switch (n.type) {
    case 'setSwitch':
      params = { ref: { scope: 'game', type: 'bool', name: str(p.id) }, op: 'set', operand: 'const', value: p.value !== false };
      break;
    case 'setVariable': {
      const operand = p.operand === 'variable' ? 'var' : p.operand === 'random' ? 'random' : 'const';
      params = {
        ref: { scope: 'game', type: 'number', name: str(p.id) },
        op: ['set', 'add', 'sub', 'mul', 'div', 'mod'].includes(p.op as string) ? p.op : 'set',
        operand,
        value: typeof p.value === 'number' ? p.value : 0,
        ...(operand === 'var' ? { source: { scope: 'game', type: 'number', name: str(p.sourceId) } } : {}),
        ...(operand === 'random' ? { min: typeof p.min === 'number' ? p.min : 0, max: typeof p.max === 'number' ? p.max : 10 } : {}),
      };
      break;
    }
    case 'setStage':
      params = { ref: { scope: 'game', type: 'stage', name: str(p.id) }, op: p.mode === 'advance' ? 'advance' : 'set', operand: 'const', value: str(p.value) };
      break;
    default:
      params = { ref: selfSwitchRef(str(p.key, 'A') || 'A'), op: 'set', operand: 'const', value: p.value !== false };
  }
  return { ...n, type: 'setVar', params };
}

/** A conditions list migrated (the same array when nothing changed). */
function migrateConditionList(list: unknown): unknown {
  if (!Array.isArray(list)) return list;
  let changed = false;
  const out = list.map((c) => {
    const m = migrateCondition(c);
    if (m !== c) changed = true;
    return m;
  });
  return changed ? out : list;
}

/** A graph migrated: Set ... nodes become Set Variable, and the conditions inside nodes (Conditional, On Game State) too. */
export function migrateGraphVariables(graph: unknown): unknown {
  if (!isRecord(graph) || !Array.isArray(graph.nodes)) return graph;
  let changed = false;
  const nodes = graph.nodes.map((n: unknown) => {
    let m = migrateCommandNode(n);
    if (isRecord(m) && isRecord(m.params) && Array.isArray(m.params.conditions)) {
      const conditions = migrateConditionList(m.params.conditions);
      if (conditions !== m.params.conditions) m = { ...m, params: { ...m.params, conditions } };
    }
    if (m !== n) changed = true;
    return m;
  });
  return changed ? { ...graph, nodes } : graph;
}

/** An Event component (its states' conditions and graphs) migrated; the same object when nothing changed. */
export function migrateEventVariables(event: unknown): unknown {
  if (!isRecord(event) || !Array.isArray(event.states)) return event;
  let changed = false;
  const states = event.states.map((s: unknown) => {
    if (!isRecord(s)) return s;
    const conditions = migrateConditionList(s.conditions);
    const graph = migrateGraphVariables(s.graph);
    if (conditions === s.conditions && graph === s.graph) return s;
    changed = true;
    return { ...s, conditions, graph };
  });
  return changed ? { ...event, states } : event;
}

/** Whether a condition, graph node or event still uses an RPG Maker kind (validation, tests). */
export function usesOldVariableKinds(event: unknown): boolean {
  return migrateEventVariables(event) !== event;
}
