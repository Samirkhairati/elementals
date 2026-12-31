// Data nodes (docs/phase5-plan.md B2, docs/event-graph-spec.md "Data pins"): nodes of an event graph without flow. Each has
// typed output pins; a param of another node takes one with a data wire (`{ $pin: nodeId, out }`, paramSources.ts). The game
// works a data node out whenever a wired param is read (lazily, on every read: a Random gives a new number each time), with its
// own params resolved first (they take wires too). `evaluateDataNode` is the one place that knows what each node gives; the
// game hands it what it needs from the world (`DataEnv`). Pure; no DOM or Node imports; type-strippable.

import type { CommandDef, CommandTarget, FieldDef, PinDef, PinType } from './types.ts';
import { isRecord } from './util.ts';
import { normalizeVarRef, sameVarValue, varValueText, type VarPosition, type VarRef, type VarType, type VarValue } from './variables.ts';

/** What a data node may ask of the running game. */
export interface DataEnv {
  variable(ref: VarRef): VarValue | undefined;
  /** Where a node stands, in tiles (column, row; fractions off the grid); undefined when it is not there. */
  positionOf(target: CommandTarget): VarPosition | undefined;
  /** The editor ids of the nodes of a group on the map (in map order). */
  group(name: string): string[];
  /** A number in [0, 1). */
  random(): number;
  /** An argument of the function (common event) that runs, by parameter name. */
  input(name: string): unknown;
  /** A custom data layer's value of the topmost tile at a cell (docs/tilesets.md); absent = the game has no tile data. */
  tileData?(col: number, row: number, name: string): unknown;
  /** A text of the game in the player's language; absent = as written. */
  translate?(text: string): string;
}

const PIN_OF_VAR: Record<VarType, PinType> = { bool: 'bool', number: 'number', text: 'text', stage: 'text', enum: 'text', node: 'node', position: 'position', list: 'list' };

/** The pin type of a variable type. */
export const pinTypeOfVar = (type: VarType): PinType => PIN_OF_VAR[type];

/** Whether a value of pin type `from` fits a field that reads `to` (`any` fits everything; numbers and on / off become text). */
export function pinTypesFit(from: PinType, to: PinType): boolean {
  if (from === to || from === 'any' || to === 'any') return true;
  if (to === 'text') return true;
  if (to === 'list') return true; // one value becomes a list of one
  if (from === 'number' && to === 'bool') return true;
  if (from === 'bool' && to === 'number') return true;
  return false;
}

// ── helpers ─────────────────────────────────────────────────────────────────────────────────────

function opts(...pairs: [string, string][]): { label: string; value: string }[] {
  return pairs.map(([value, label]) => ({ label, value }));
}

const num = (v: unknown, fallback = 0): number => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : fallback;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))) return Number(v);
  return fallback;
};
const str = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v : fallback);
const bool = (v: unknown): boolean => v === true || (typeof v === 'number' && v !== 0) || v === 'true';
const listOf = (v: unknown): unknown[] => (Array.isArray(v) ? v : v === undefined || v === null || v === '' ? [] : [v]);
const pos = (x: unknown, y: unknown): VarPosition => ({ x: num(x), y: num(y) });
const pin = (id: string, label: string, type: PinType): PinDef => ({ id, label, type });
const VALUE = (type: PinType, label = 'Value'): PinDef[] => [pin('value', label, type)];

const TARGET_FIELD = (key: string, label: string): FieldDef => ({ key, label, kind: 'target', help: 'This event, the player, the one who started it or another node; a wire brings a Node value.' });

function data(d: Omit<CommandDef, 'category' | 'status' | 'data'>): CommandDef {
  return { ...d, category: 'data', status: 'implemented', data: true };
}

const MATH_OPS = opts(['add', 'a + b'], ['sub', 'a − b'], ['mul', 'a × b'], ['div', 'a ÷ b'], ['mod', 'a mod b'], ['min', 'Smaller of a, b'], ['max', 'Larger of a, b'], ['pow', 'a to the power b']);
const MATH_SYMBOL: Record<string, string> = { add: '+', sub: '−', mul: '×', div: '÷', mod: 'mod', pow: '^' };
const ROUND_OPS = opts(['round', 'Round'], ['floor', 'Round down'], ['ceil', 'Round up'], ['abs', 'Without sign (abs)'], ['neg', 'Negate'], ['sqrt', 'Square root']);
const COMPARE_OPS = opts(['==', 'a = b'], ['!=', 'a ≠ b'], ['<', 'a < b'], ['<=', 'a ≤ b'], ['>', 'a > b'], ['>=', 'a ≥ b']);
const LOGIC_OPS = opts(['and', 'a and b'], ['or', 'a or b'], ['xor', 'Exactly one of a, b'], ['not', 'Not a']);

/** What a wired value shows in a summary: `(wired)` for a wire, else the value. */
const shown = (v: unknown): string => (isRecord(v) && ('$pin' in v || '$var' in v || '$signal' in v) ? '•' : varValueText(v) || '""');

// ── the catalog ─────────────────────────────────────────────────────────────────────────────────

export const DATA_NODE_DEFS: Record<string, CommandDef> = {
  numberValue: data({
    type: 'numberValue',
    label: 'Number',
    description: 'A number to wire into other nodes.',
    icon: 'hash',
    params: [{ key: 'value', label: 'Number', kind: 'number' }],
    defaultParams: { value: 0 },
    outputs: VALUE('number', 'Number'),
    summarize: (p) => shown(p.value),
  }),
  textValue: data({
    type: 'textValue',
    label: 'Text',
    description: 'A text to wire into other nodes.',
    icon: 'type',
    params: [{ key: 'value', label: 'Text', kind: 'textarea' }],
    defaultParams: { value: '' },
    outputs: VALUE('text', 'Text'),
    summarize: (p) => `"${str(p.value)}"`,
  }),
  boolValue: data({
    type: 'boolValue',
    label: 'On / Off',
    description: 'An on / off value (a boolean) to wire into other nodes.',
    icon: 'toggle-left',
    params: [{ key: 'value', label: 'On', kind: 'boolean' }],
    defaultParams: { value: true },
    outputs: VALUE('bool', 'On / off'),
    summarize: (p) => (isRecord(p.value) ? '•' : p.value === false ? 'OFF' : 'ON'),
  }),
  positionValue: data({
    type: 'positionValue',
    label: 'Position',
    description: 'A place on the map (column, row) to wire into other nodes.',
    icon: 'map-pin',
    params: [
      { key: 'position', label: 'Place', kind: 'position', keys: ['x', 'y'] },
    ],
    defaultParams: { x: 0, y: 0 },
    outputs: VALUE('position', 'Position'),
    summarize: (p) => `(${num(p.x)}, ${num(p.y)})`,
  }),
  getVar: data({
    type: 'getVar',
    label: 'Get Variable',
    description: 'The value a variable of a node, the map or the game has right now.',
    icon: 'variable',
    params: [{ key: 'ref', label: 'Variable', kind: 'varRef', required: true }],
    defaultParams: { ref: { scope: 'node', type: 'number', name: '' } },
    outputs: (p) => VALUE(pinTypeOfVar(normalizeVarRef(p.ref)?.type ?? 'number')),
    summarize: (p) => {
      const ref = normalizeVarRef(p.ref);
      return ref ? `${ref.scope === 'node' ? (ref.node ? 'node' : 'self') : ref.scope}.${ref.name}` : '(no variable)';
    },
  }),
  math: data({
    type: 'math',
    label: 'Math',
    description: 'Adds, subtracts, multiplies, divides, ... two numbers.',
    icon: 'calculator',
    params: [
      { key: 'op', label: 'Operation', kind: 'select', options: MATH_OPS },
      { key: 'a', label: 'a', kind: 'number' },
      { key: 'b', label: 'b', kind: 'number' },
    ],
    defaultParams: { op: 'add', a: 0, b: 0 },
    outputs: VALUE('number', 'Result'),
    summarize: (p) => {
      const op = str(p.op, 'add');
      return MATH_SYMBOL[op] ? `${shown(p.a)} ${MATH_SYMBOL[op]} ${shown(p.b)}` : `${op}(${shown(p.a)}, ${shown(p.b)})`;
    },
  }),
  round: data({
    type: 'round',
    label: 'Round / Abs',
    description: 'Rounds a number, or gives it without its sign, negated or its square root.',
    icon: 'sigma',
    params: [
      { key: 'op', label: 'Operation', kind: 'select', options: ROUND_OPS },
      { key: 'a', label: 'Number', kind: 'number' },
    ],
    defaultParams: { op: 'round', a: 0 },
    outputs: VALUE('number', 'Result'),
    summarize: (p) => `${str(p.op, 'round')}(${shown(p.a)})`,
  }),
  compare: data({
    type: 'compare',
    label: 'Compare',
    description: 'Whether two values are equal, or which is larger: gives on / off (numbers by size, everything else by content).',
    icon: 'equal',
    params: [
      { key: 'op', label: 'Test', kind: 'select', options: COMPARE_OPS },
      { key: 'a', label: 'a', kind: 'anyValue' },
      { key: 'b', label: 'b', kind: 'anyValue' },
    ],
    defaultParams: { op: '==', a: 0, b: 0 },
    outputs: VALUE('bool', 'Result'),
    summarize: (p) => `${shown(p.a)} ${str(p.op, '==')} ${shown(p.b)}`,
  }),
  logic: data({
    type: 'logic',
    label: 'And / Or / Not',
    description: 'Combines on / off values: both, either, exactly one, or the opposite of one.',
    icon: 'binary',
    params: [
      { key: 'op', label: 'Operation', kind: 'select', options: LOGIC_OPS },
      { key: 'a', label: 'a', kind: 'boolean' },
      { key: 'b', label: 'b', kind: 'boolean', visibleWhen: { key: 'op', in: ['and', 'or', 'xor'] } },
    ],
    defaultParams: { op: 'and', a: true, b: true },
    outputs: VALUE('bool', 'Result'),
    summarize: (p) => (p.op === 'not' ? `not ${shown(p.a)}` : `${shown(p.a)} ${str(p.op, 'and')} ${shown(p.b)}`),
  }),
  random: data({
    type: 'random',
    label: 'Random',
    description: 'A random whole number or fraction in a range, or a random item of a list. A new one every time it is read.',
    icon: 'dices',
    params: [
      { key: 'mode', label: 'Kind', kind: 'select', options: opts(['int', 'A whole number'], ['float', 'A fraction'], ['pick', 'An item of a list']) },
      { key: 'min', label: 'From', kind: 'number', visibleWhen: { key: 'mode', in: ['int', 'float'] } },
      { key: 'max', label: 'To', kind: 'number', visibleWhen: { key: 'mode', in: ['int', 'float'] }, help: 'A whole number includes both ends; a fraction can be the start but never the end.' },
      { key: 'list', label: 'List', kind: 'listValue', visibleWhen: { key: 'mode', in: ['pick'] } },
    ],
    defaultParams: { mode: 'int', min: 1, max: 6, list: [] },
    outputs: (p) => VALUE(p.mode === 'pick' ? 'any' : 'number'),
    summarize: (p) => (p.mode === 'pick' ? `random item of ${shown(p.list)}` : `random ${shown(p.min)}..${shown(p.max)}${p.mode === 'float' ? ' (fraction)' : ''}`),
  }),
  nodePosition: data({
    type: 'nodePosition',
    label: 'Position of a Node',
    description: 'Where a node stands now, in tiles (column, row), and its column and row apart.',
    icon: 'locate-fixed',
    params: [TARGET_FIELD('target', 'Node')],
    defaultParams: { target: 'player' },
    outputs: [pin('value', 'Position', 'position'), pin('x', 'Column', 'number'), pin('y', 'Row', 'number')],
    summarize: (p) => `of ${describeTargetShort(p.target)}`,
  }),
  tileData: data({
    type: 'tileData',
    label: 'Tile Data',
    description: 'The value a custom data layer of the tileset (Database › Tilesets › Setup) gives the tile under a node or at a position: the topmost tile there that has one.',
    icon: 'grid-3x3',
    params: [
      { key: 'layer', label: 'Data layer', kind: 'text', placeholder: 'ground' },
      { key: 'at', label: 'At', kind: 'select', options: opts(['node', 'A node'], ['position', 'A position']) },
      { ...TARGET_FIELD('target', 'Node'), visibleWhen: { key: 'at', in: ['node'] } },
      { key: 'position', label: 'Position', kind: 'position', keys: ['x', 'y'], visibleWhen: { key: 'at', in: ['position'] } },
    ],
    defaultParams: { layer: 'ground', at: 'node', target: 'player', x: 0, y: 0 },
    outputs: [pin('value', 'Value', 'any'), pin('has', 'Has a value', 'bool')],
    summarize: (p) => `${shown(p.layer)} ${p.at === 'position' ? `at (${shown(p.x)}, ${shown(p.y)})` : `under ${describeTargetShort(p.target)}`}`,
  }),
  makePosition: data({
    type: 'makePosition',
    label: 'Make Position',
    description: 'A position from a column and a row (numbers that can come from wires).',
    icon: 'move',
    params: [
      { key: 'x', label: 'Column', kind: 'number' },
      { key: 'y', label: 'Row', kind: 'number' },
    ],
    defaultParams: { x: 0, y: 0 },
    outputs: VALUE('position', 'Position'),
    summarize: (p) => `(${shown(p.x)}, ${shown(p.y)})`,
  }),
  splitPosition: data({
    type: 'splitPosition',
    label: 'Split Position',
    description: 'The column and the row of a position.',
    icon: 'split',
    params: [{ key: 'position', label: 'Position', kind: 'position', keys: ['x', 'y'] }],
    defaultParams: { x: 0, y: 0 },
    outputs: [pin('x', 'Column', 'number'), pin('y', 'Row', 'number')],
    summarize: (p) => (isRecord(p.position) ? 'of a wire' : `(${num(p.x)}, ${num(p.y)})`),
  }),
  distance: data({
    type: 'distance',
    label: 'Distance',
    description: 'How far apart two nodes or two positions are, in tiles (straight line, or steps along the grid).',
    icon: 'ruler',
    params: [
      { key: 'between', label: 'Between', kind: 'select', options: opts(['nodes', 'Two nodes'], ['positions', 'Two positions']) },
      { ...TARGET_FIELD('a', 'From'), visibleWhen: { key: 'between', in: ['nodes'] } },
      { ...TARGET_FIELD('b', 'To'), visibleWhen: { key: 'between', in: ['nodes'] } },
      { key: 'from', label: 'From', kind: 'position', keys: ['ax', 'ay'], visibleWhen: { key: 'between', in: ['positions'] } },
      { key: 'to', label: 'To', kind: 'position', keys: ['bx', 'by'], visibleWhen: { key: 'between', in: ['positions'] } },
      { key: 'metric', label: 'Measure', kind: 'select', options: opts(['line', 'Straight line'], ['steps', 'Steps (columns + rows)']) },
    ],
    defaultParams: { between: 'nodes', a: 'self', b: 'player', ax: 0, ay: 0, bx: 0, by: 0, metric: 'line' },
    outputs: VALUE('number', 'Tiles'),
    summarize: (p) => (p.between === 'positions' ? 'between two positions' : `${describeTargetShort(p.a)} ↔ ${describeTargetShort(p.b)}`),
  }),
  formatText: data({
    type: 'formatText',
    label: 'Format Text',
    description: 'A text with values put in: {a}, {b}, {c} and {d} are replaced by the inputs (wire numbers, names, positions into them).',
    icon: 'text-cursor-input',
    params: [
      { key: 'template', label: 'Text', kind: 'textarea', translate: true, placeholder: 'You have {a} coins.' },
      { key: 'a', label: 'a', kind: 'anyValue' },
      { key: 'b', label: 'b', kind: 'anyValue' },
      { key: 'c', label: 'c', kind: 'anyValue' },
      { key: 'd', label: 'd', kind: 'anyValue' },
    ],
    defaultParams: { template: '{a}', a: '', b: '', c: '', d: '' },
    outputs: VALUE('text', 'Text'),
    summarize: (p) => `"${str(p.template)}"`,
  }),
  listLength: data({
    type: 'listLength',
    label: 'List Length',
    description: 'How many items a list has.',
    icon: 'list-ordered',
    params: [{ key: 'list', label: 'List', kind: 'listValue' }],
    defaultParams: { list: [] },
    outputs: VALUE('number', 'Count'),
    summarize: (p) => `length of ${shown(p.list)}`,
  }),
  listItem: data({
    type: 'listItem',
    label: 'List Item',
    description: 'The item of a list at an index (0 is the first; a negative index counts from the end).',
    icon: 'list',
    params: [
      { key: 'list', label: 'List', kind: 'listValue' },
      { key: 'index', label: 'Index', kind: 'number', step: 1 },
    ],
    defaultParams: { list: [], index: 0 },
    outputs: VALUE('any', 'Item'),
    summarize: (p) => `item ${shown(p.index)} of ${shown(p.list)}`,
  }),
  listContains: data({
    type: 'listContains',
    label: 'List Contains',
    description: 'Whether a list holds a value.',
    icon: 'list-checks',
    params: [
      { key: 'list', label: 'List', kind: 'listValue' },
      { key: 'value', label: 'Value', kind: 'anyValue' },
    ],
    defaultParams: { list: [], value: '' },
    outputs: VALUE('bool', 'Contains'),
    summarize: (p) => `${shown(p.list)} has ${shown(p.value)}`,
  }),
  groupNodes: data({
    type: 'groupNodes',
    label: 'Nodes in Group',
    description: 'The nodes of a group on this map (a list of Node values) and how many there are.',
    icon: 'boxes',
    params: [{ key: 'group', label: 'Group', kind: 'group', required: true }],
    defaultParams: { group: '' },
    outputs: [pin('value', 'Nodes', 'list'), pin('count', 'Count', 'number')],
    summarize: (p) => `group "${str(p.group) || '(none)'}"`,
  }),
  fnInput: data({
    type: 'fnInput',
    label: 'Function Input',
    description: "A parameter of this common event (a function): the value the Call Common Event gave it. Declare parameters in the common event's settings.",
    icon: 'log-in',
    params: [{ key: 'name', label: 'Parameter', kind: 'text', required: true, placeholder: 'e.g. amount' }],
    defaultParams: { name: '' },
    outputs: VALUE('any'),
    summarize: (p) => str(p.name) || '(no parameter)',
  }),
};

function describeTargetShort(t: unknown): string {
  if (t === 'self' || t === undefined) return 'this event';
  if (t === 'player') return 'the player';
  if (t === 'other') return 'Other';
  if (isRecord(t) && typeof t.entity === 'string') return t.entity;
  return isRecord(t) ? '•' : '?';
}

/** Whether a catalog type is a data node. */
export const isDataNodeType = (type: string): boolean => Object.hasOwn(DATA_NODE_DEFS, type);

/** The output pins of a node of any catalog type (none for most flow nodes), worked out from its params. */
export function outputPinsOf(def: Pick<CommandDef, 'outputs'> | undefined, params: Record<string, unknown>): PinDef[] {
  const o = def?.outputs;
  if (!o) return [];
  return typeof o === 'function' ? o(params) : o;
}

// ── evaluation ──────────────────────────────────────────────────────────────────────────────────

function compare(a: unknown, op: string, b: unknown): boolean {
  const na = typeof a === 'number' || (typeof a === 'string' && a.trim() !== '' && Number.isFinite(Number(a)));
  const nb = typeof b === 'number' || (typeof b === 'string' && b.trim() !== '' && Number.isFinite(Number(b)));
  if (na && nb) {
    const x = Number(a);
    const y = Number(b);
    switch (op) {
      case '!=':
        return x !== y;
      case '<':
        return x < y;
      case '<=':
        return x <= y;
      case '>':
        return x > y;
      case '>=':
        return x >= y;
      default:
        return x === y;
    }
  }
  const same = sameVarValue(a, b) || (typeof a !== 'object' && typeof b !== 'object' && varValueText(a) === varValueText(b));
  if (op === '==') return same;
  if (op === '!=') return !same;
  const ta = varValueText(a);
  const tb = varValueText(b);
  return op === '<' ? ta < tb : op === '<=' ? ta <= tb : op === '>' ? ta > tb : ta >= tb;
}

function mathOf(op: string, a: number, b: number): number | undefined {
  switch (op) {
    case 'sub':
      return a - b;
    case 'mul':
      return a * b;
    case 'div':
      return b === 0 ? undefined : a / b;
    case 'mod':
      return b === 0 ? undefined : a % b;
    case 'min':
      return Math.min(a, b);
    case 'max':
      return Math.max(a, b);
    case 'pow':
      return a ** b;
    default:
      return a + b;
  }
}

const finite = (n: number | undefined): number | undefined => (n === undefined || !Number.isFinite(n) ? undefined : n);

/**
 * The output values of a data node whose params are already resolved (wires replaced by their values). Unknown types and
 * values that cannot be worked out (a division by zero, a node that is not there) give undefined for that pin, so the param
 * reading it keeps its default.
 */
export function evaluateDataNode(node: { type: string; params: Record<string, unknown> }, env: DataEnv): Record<string, unknown> {
  const p = node.params;
  switch (node.type) {
    case 'numberValue':
      return { value: num(p.value) };
    case 'textValue':
      return { value: str(p.value, varValueText(p.value)) };
    case 'boolValue':
      return { value: p.value !== false };
    case 'positionValue':
    case 'makePosition':
      return { value: pos(p.x, p.y) };
    case 'splitPosition':
      return { x: num(p.x), y: num(p.y) };
    case 'getVar': {
      const ref = normalizeVarRef(p.ref);
      return { value: ref ? env.variable(ref) : undefined };
    }
    case 'math':
      return { value: finite(mathOf(str(p.op, 'add'), num(p.a), num(p.b))) };
    case 'round': {
      const a = num(p.a);
      const op = str(p.op, 'round');
      const v = op === 'floor' ? Math.floor(a) : op === 'ceil' ? Math.ceil(a) : op === 'abs' ? Math.abs(a) : op === 'neg' ? -a : op === 'sqrt' ? (a < 0 ? undefined : Math.sqrt(a)) : Math.round(a);
      return { value: finite(v) };
    }
    case 'compare':
      return { value: compare(p.a, str(p.op, '=='), p.b) };
    case 'logic': {
      const a = bool(p.a);
      const b = bool(p.b);
      const op = str(p.op, 'and');
      return { value: op === 'not' ? !a : op === 'or' ? a || b : op === 'xor' ? a !== b : a && b };
    }
    case 'random': {
      const mode = str(p.mode, 'int');
      if (mode === 'pick') {
        const list = listOf(p.list);
        return { value: list.length > 0 ? list[Math.min(list.length - 1, Math.floor(env.random() * list.length))] : undefined };
      }
      let min = num(p.min, 0);
      let max = num(p.max, mode === 'int' ? 6 : 1);
      if (min > max) [min, max] = [max, min];
      if (mode === 'float') return { value: min + env.random() * (max - min) };
      min = Math.ceil(min);
      max = Math.floor(max);
      return { value: max < min ? min : min + Math.floor(env.random() * (max - min + 1)) };
    }
    case 'nodePosition': {
      const at = env.positionOf(targetOf(p.target) ?? 'self');
      return at ? { value: at, x: at.x, y: at.y } : {};
    }
    case 'tileData': {
      const at = p.at === 'position' ? pos(p.x, p.y) : env.positionOf(targetOf(p.target) ?? 'player');
      const value = at ? env.tileData?.(Math.round(at.x), Math.round(at.y), str(p.layer)) : undefined;
      return { value, has: value !== undefined };
    }
    case 'distance': {
      const a = p.between === 'positions' ? pos(p.ax, p.ay) : env.positionOf(targetOf(p.a) ?? 'self');
      const b = p.between === 'positions' ? pos(p.bx, p.by) : env.positionOf(targetOf(p.b) ?? 'player');
      if (!a || !b) return {};
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      return { value: p.metric === 'steps' ? Math.abs(dx) + Math.abs(dy) : Math.hypot(dx, dy) };
    }
    case 'formatText':
      return { value: (env.translate?.(str(p.template)) ?? str(p.template)).replace(/\{([a-d])\}/g, (_m, k: string) => varValueText(p[k])) };
    case 'listLength':
      return { value: listOf(p.list).length };
    case 'listItem': {
      const list = listOf(p.list);
      const i = Math.trunc(num(p.index));
      const at = i < 0 ? list.length + i : i;
      return { value: at >= 0 && at < list.length ? list[at] : undefined };
    }
    case 'listContains': {
      const list = listOf(p.list);
      return { value: list.some((v) => sameVarValue(v, p.value) || (typeof v !== 'object' && typeof p.value !== 'object' && varValueText(v) === varValueText(p.value))) };
    }
    case 'groupNodes': {
      const ids = str(p.group) ? env.group(str(p.group)) : [];
      return { value: ids, count: ids.length };
    }
    case 'fnInput':
      return { value: env.input(str(p.name).trim()) };
    default:
      return {};
  }
}

/** A target param as the commands take it (a Node value, an id, `{ entity }`); undefined when it names nobody. */
export function targetOf(v: unknown): CommandTarget | undefined {
  if (v === 'self' || v === 'player' || v === 'other') return v;
  if (typeof v === 'string' && v !== '') return { entity: v };
  if (isRecord(v) && typeof v.entity === 'string' && v.entity !== '') return { entity: v.entity };
  return undefined;
}
