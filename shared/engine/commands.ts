// Event command catalog, command-tree helpers and command validation.
// See docs/engine-design.md section 3 for the model.

import type {
  BranchDef,
  CallScriptContext,
  ChoiceOption,
  Command,
  CommandCategory,
  CommandDef,
  CommandIssue,
  FieldDef,
  IssueSeverity,
  SummaryContext,
  ValidationContext,
} from './types.ts';
import { COMPARISON_OPS, EMOTES, ROUTE_STEP_TYPES, SELF_SWITCH_KEYS, TILE_SIZE, emoteText, facingOptions, isFacing } from './constants.ts';
import { newId } from './ids.ts';
import { cloneJson, isRecord } from './util.ts';
import { INSTALLED_PLUGINS } from '../plugins/installed.ts';
import { EVENT_NODE_DEFS } from './eventNodes.ts';
import { DATA_NODE_DEFS } from './dataNodes.ts';
import { findConditionDef, pluginOfName } from '../plugins/registry.ts';
import { findScriptConditionDef } from '../script/registry.ts';
import { SCRIPT_NODE_PREFIX } from '../script/graph.ts';
import { CLOCK_PROFILE } from '../timeProfiles.ts';
import { DIALOGUE_CANCEL, loadedDialogue } from '../text/dialogues.ts';
import { VAR_TYPE_LABELS, coerceVarValue, isVarPosition, normalizeVarRef, opsOfType, sameVarValue, varItemOf, varRefLabel, varValueText } from './variables.ts';

/** The most times a Repeat runs. */
/** The ways Fade Screen and `game.screen` close the whole screen (`ScreenCover`, shared/script/types.ts). */
export const SCREEN_COVERS = ['fade', 'circle', 'bars', 'blinds', 'tiles'] as const

export const MAX_REPEAT = 10000;

/** A Sequence's / Parallel's number of outputs, kept within its range. */
function flowCount(v: unknown, min: number, max: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, Math.trunc(v))) : min;
}
import { canBindField, isParamSource, paramSourceOf, paramSourcesSummary, varTypesForField } from './paramSources.ts';
import type { VarType, VarValue } from './variables.ts';

/** What a value of each variable type is called in a problem ("Value: must be a number"). */
const VAR_VALUE_WORDS: Record<VarType, string> = { bool: 'on or off', number: 'a number', text: 'text', stage: 'a value of the stage', enum: 'one of its values', node: 'a node', position: 'a position', list: 'a list' };

/** Show Text and Show Choices: tells two places with the same words apart for translators (shared/text/languages.ts `inlineKey`). */
const TRANSLATION_NOTE: FieldDef = {
  key: 'context',
  label: 'Translation note',
  kind: 'text',
  bindable: false,
  placeholder: 'the direction, not "correct"',
  help: 'Only for translators. The same words everywhere share one translation; with a note they get one of their own here.',
};

// ── summary helpers ─────────────────────────────────────────────────────────────────────────────

function trunc(text: string, max = 48): string {
  const one = text.replace(/\s+/g, ' ').trim();
  return one.length > max ? `${one.slice(0, max - 1)}…` : one;
}

function str(v: unknown, fallback = ''): string {
  return typeof v === 'string' ? v : fallback;
}

function num(v: unknown, fallback = 0): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function named(lookup: ((id: string) => string | undefined) | undefined, id: string): string {
  if (!id) return '(none)';
  return `"${lookup?.(id) ?? id}"`;
}

function describeTarget(target: unknown, ctx?: SummaryContext): string {
  if (target === 'self' || target === undefined) return 'this event';
  if (target === 'player') return 'the player';
  if (target === 'other') return 'the one who started it';
  if (isRecord(target) && typeof target.entity === 'string') return `"${ctx?.entityName?.(target.entity) ?? target.entity}"`;
  return '(invalid target)';
}

function onOff(v: unknown): string {
  return v === false ? 'OFF' : 'ON';
}

/** A variable reference as the summaries show it: "self.A", "game.badges" (a game variable by its database name). */
function describeVar(raw: unknown, ctx?: SummaryContext): string {
  const ref = normalizeVarRef(raw);
  if (!ref) return '(no variable)';
  if (ref.scope === 'game') {
    const lookup = ref.type === 'bool' ? ctx?.switchName : ref.type === 'number' ? ctx?.variableName : ref.type === 'stage' ? ctx?.stageName : undefined;
    return `game."${lookup?.(ref.name) ?? ref.name}"`;
  }
  return varRefLabel(ref, ctx?.entityName);
}

/** A variable's value as the summaries show it (a stage value by its name). */
function describeVarValue(raw: unknown, value: unknown, ctx?: SummaryContext): string {
  const ref = normalizeVarRef(raw);
  if (!ref) return String(value ?? '');
  if (ref.type === 'bool') return onOff(value);
  if (ref.type === 'number') return String(num(value));
  if (ref.type === 'stage') return ctx?.stageValueName?.(ref.name, str(value)) ?? (str(value) || '(none)');
  if (ref.type === 'node') return str(value) ? `"${ctx?.entityName?.(str(value)) ?? str(value)}"` : '(none)';
  if (isParamSource(value)) return '(wired)';
  if (ref.type === 'position' || ref.type === 'list') return Array.isArray(value) ? `[${varValueText(value)}]` : varValueText(value);
  return `"${str(value)}"`;
}

function summarizeSetVar(p: Record<string, unknown>, ctx?: SummaryContext): string {
  const target = describeVar(p.ref, ctx);
  const op = str(p.op, 'set');
  if (op === 'toggle') return `Toggle ${target}`;
  if (op === 'advance') return `${target} advances`;
  if (op === 'clear') return `Clear ${target}`;
  if (op === 'removeAt') return `Remove item ${isParamSource(p.index) ? '(wired)' : num(p.index)} of ${target}`;
  const symbol: Record<string, string> = { set: '=', add: '+=', sub: '-=', mul: '*=', div: '/=', mod: '%=', append: '+=', push: '<<', removeValue: '-=' };
  const rhs = p.operand === 'var' ? describeVar(p.source, ctx) : p.operand === 'random' ? `random ${num(p.min)}..${num(p.max, 10)}` : describeVarValue(p.ref, p.value, ctx);
  return `${target} ${symbol[op] ?? '='} ${rhs}`;
}

/** Human-readable one-liner for a state/conditional condition. */
export function describeCondition(c: unknown, ctx?: SummaryContext): string {
  if (!isRecord(c)) return '(invalid condition)';
  switch (c.kind) {
    case 'var':
      return `${describeVar(c.ref, ctx)} ${str(c.op, '==')} ${describeVarValue(c.ref, c.value, ctx)}`;
    case 'switch':
      return `Switch ${named(ctx?.switchName, str(c.id))} is ${onOff(c.value)}`;
    case 'variable':
      return `Variable ${named(ctx?.variableName, str(c.id))} ${str(c.op, '==')} ${num(c.value)}`;
    case 'stage':
      return `Stage ${named(ctx?.stageName, str(c.id))} ${str(c.op, '==')} ${ctx?.stageValueName?.(str(c.id), str(c.value)) ?? (str(c.value) || '(none)')}`;
    case 'selfSwitch':
      return `Self switch ${str(c.key, 'A')} is ${onOff(c.value)}`;
    case 'hasItem':
      return `Has ${num(c.qty, 1)}× ${str(c.item) || '(no item)'}`;
    default: {
      const def = typeof c.kind === 'string' ? (findConditionDef(INSTALLED_PLUGINS, c.kind) ?? findScriptConditionDef(c.kind)) : undefined;
      if (!def && typeof c.kind === 'string' && c.kind.startsWith(SCRIPT_NODE_PREFIX)) return '(condition of a script that is not loaded)';
      if (!def) return typeof c.kind === 'string' && pluginOfName(c.kind) ? `(condition of plugin "${pluginOfName(c.kind)}", not installed)` : '(invalid condition)';
      try {
        return def.describe({ ...def.defaultParams, ...c }, ctx);
      } catch {
        return def.label;
      }
    }
  }
}

function describeRoute(steps: unknown): string {
  if (!Array.isArray(steps) || steps.length === 0) return 'no steps';
  const parts = steps.map((s) => {
    if (!isRecord(s)) return '?';
    const type = str(s.type, '?');
    return s.value !== undefined && ['turn', 'wait', 'speed'].includes(type) ? `${type} ${String(s.value)}` : type;
  });
  return trunc(parts.join(', '), 40);
}

// ── field builders ──────────────────────────────────────────────────────────────────────────────

function opts(...pairs: [string, string][]): { label: string; value: string }[] {
  return pairs.map(([value, label]) => ({ label, value }));
}

const TARGET_FIELD: FieldDef = {
  key: 'target',
  label: 'Target',
  kind: 'target',
  help: 'Who this applies to: this event, the player, the one who started it (who stepped in, talked or bumped: Other) or another entity on the map.',
};

const ANIMATION_HELP = 'One of the animations of the sprite (see the Animations tab of the sprite in the Database).';

function def(d: Omit<CommandDef, 'summarize'> & { summarize: CommandDef['summarize'] }): CommandDef {
  return d;
}

// ── the catalog ─────────────────────────────────────────────────────────────────────────────────

/** The engine's own commands. */
const CORE_COMMANDS: Record<string, CommandDef> = {
  // Dialogue
  showText: def({
    type: 'showText',
    label: 'Show Text',
    category: 'dialogue',
    description: 'Show a dialogue box and wait for the player to dismiss it.',
    icon: 'message-square',
    params: [
      { key: 'speaker', label: 'Speaker', kind: 'speaker', translate: true, placeholder: 'Optional name shown above the text', help: 'A speaker of Database › Speakers (with a portrait and a colour) or any name typed in.' },
      { key: 'text', label: 'Text', kind: 'textarea', translate: true, required: true, placeholder: 'What is said...', help: 'Codes: {player}, {var:coins}, {color:red}...{/color}, {pause:500}.' },
      TRANSLATION_NOTE,
    ],
    defaultParams: { speaker: '', text: '' },
    yields: true,
    status: 'implemented',
    summarize: (p, ctx) => {
      const text = trunc(str(p.text));
      const ref = str(p.speaker).trim();
      const speaker = ctx?.speakerName?.(ref) ?? ref;
      if (!text) return speaker ? `${speaker}: (empty)` : '(empty text)';
      return speaker ? `${speaker}: "${text}"` : `"${text}"`;
    },
  }),
  showDialogue: def({
    type: 'showDialogue',
    label: 'Show Dialogue',
    category: 'dialogue',
    description: 'Plays a dialogue of the database: its lines, then its choices. Each choice is an output of this node.',
    icon: 'messages-square',
    params: [{ key: 'dialogue', label: 'Dialogue', kind: 'dialogue', required: true, bindable: false }],
    defaultParams: { dialogue: '' },
    // The choices are the dialogue's own (Database › Dialogues), not kept in the node.
    branchesFor: (p) => {
      const dialogue = loadedDialogue(p.dialogue);
      if (!dialogue || dialogue.choices.length === 0) return [];
      return [...dialogue.choices.map((c) => ({ id: c.id, label: c.label || c.id })), ...(dialogue.cancel ? [{ id: DIALOGUE_CANCEL, label: 'Cancelled' }] : [])];
    },
    yields: true,
    status: 'implemented',
    summarize: (p, ctx) => {
      const id = str(p.dialogue);
      if (!id) return '(no dialogue)';
      const dialogue = loadedDialogue(id);
      const name = ctx?.dialogueName?.(id) ?? dialogue?.name ?? id;
      const first = trunc(dialogue?.lines[0]?.text ?? '');
      return first ? `${name}: "${first}"` : name;
    },
  }),
  showChoices: def({
    type: 'showChoices',
    label: 'Show Choices',
    category: 'dialogue',
    description: 'Let the player pick one option; each option has its own commands.',
    icon: 'list',
    params: [
      { key: 'options', label: 'Options', kind: 'choices', translate: true, required: true, help: 'Each option becomes a branch of commands.' },
      {
        key: 'cancel',
        label: 'When cancelled',
        kind: 'select',
        options: opts(['none', 'Cannot cancel'], ['last', 'Choose the last option'], ['branch', 'Run the Cancel branch']),
        help: 'What happens when the player presses the cancel key.',
      },
      TRANSLATION_NOTE,
    ],
    defaultParams: {
      options: [
        { id: 'opt1', label: 'Yes' },
        { id: 'opt2', label: 'No' },
      ],
      cancel: 'none',
    },
    branchesFor: (p) => {
      const out: BranchDef[] = [];
      if (Array.isArray(p.options)) {
        for (const o of p.options) {
          if (isRecord(o) && typeof o.id === 'string' && o.id) out.push({ id: o.id, label: str(o.label) || o.id });
        }
      }
      if (p.cancel === 'branch') out.push({ id: 'cancel', label: 'Cancel' });
      return out;
    },
    yields: true,
    status: 'implemented',
    summarize: (p) => {
      const labels = Array.isArray(p.options)
        ? p.options.map((o) => (isRecord(o) ? str(o.label) : '')).filter(Boolean)
        : [];
      return labels.length > 0 ? `Choices: ${trunc(labels.join(' / '), 44)}` : 'Choices: (none)';
    },
  }),

  // Flow
  conditional: def({
    type: 'conditional',
    label: 'Conditional Branch',
    category: 'flow',
    description: 'Run one list of commands if all conditions hold, another if not.',
    icon: 'git-branch',
    params: [{ key: 'conditions', label: 'Conditions', kind: 'conditions', required: true, help: 'All conditions must hold.' }],
    defaultParams: { conditions: [] },
    branches: [
      { id: 'then', label: 'Then' },
      { id: 'else', label: 'Else' },
    ],
    status: 'implemented',
    summarize: (p, ctx) => {
      const list = Array.isArray(p.conditions) ? p.conditions : [];
      if (list.length === 0) return 'If (no conditions)';
      return `If ${trunc(list.map((c) => describeCondition(c, ctx)).join(' and '), 60)}`;
    },
  }),
  branchStage: def({
    type: 'branchStage',
    label: 'Branch on Stage',
    category: 'flow',
    description: 'Follow a different path for each value of a stage (and a Default path for the others).',
    icon: 'git-fork',
    params: [
      { key: 'id', label: 'Stage', kind: 'stage', required: true },
      { key: 'cases', label: 'Values', kind: 'stageValue', stageKey: 'id', multiple: true, help: 'Each value you add gets its own path.' },
    ],
    defaultParams: { id: '', cases: [] },
    branchesFor: (p) => {
      const out: BranchDef[] = [];
      const seen = new Set<string>();
      if (Array.isArray(p.cases)) {
        for (const c of p.cases) {
          if (typeof c === 'string' && c && c !== 'default' && !seen.has(c)) {
            seen.add(c);
            out.push({ id: c, label: c });
          }
        }
      }
      out.push({ id: 'default', label: 'Default' });
      return out;
    },
    status: 'implemented',
    summarize: (p, ctx) => {
      const n = Array.isArray(p.cases) ? p.cases.length : 0;
      return `Branch on stage ${named(ctx?.stageName, str(p.id))} (${n} value${n === 1 ? '' : 's'})`;
    },
  }),
  loop: def({
    type: 'loop',
    label: 'Loop',
    category: 'flow',
    description: 'Repeat the commands inside until a Break Loop or Exit Event runs.',
    icon: 'repeat',
    params: [],
    defaultParams: {},
    branches: [{ id: 'body', label: 'Loop' }],
    status: 'implemented',
    summarize: () => 'Loop',
  }),
  breakLoop: def({
    type: 'breakLoop',
    label: 'Break Loop',
    category: 'flow',
    description: 'Leave the innermost loop.',
    icon: 'log-out',
    params: [],
    defaultParams: {},
    status: 'implemented',
    summarize: () => 'Break loop',
  }),
  exitEvent: def({
    type: 'exitEvent',
    label: 'Exit Event',
    category: 'flow',
    description: 'Stop running this event now.',
    icon: 'octagon-x',
    params: [],
    defaultParams: {},
    status: 'implemented',
    summarize: () => 'Exit event',
  }),
  wait: def({
    type: 'wait',
    label: 'Wait',
    category: 'flow',
    description: 'Pause the event for a while.',
    icon: 'timer',
    params: [{ key: 'ms', label: 'Duration', kind: 'number', unit: 'ms', min: 0, max: 60000, step: 100 }],
    defaultParams: { ms: 500 },
    yields: true,
    status: 'implemented',
    summarize: (p) => `Wait ${num(p.ms)} ms`,
  }),
  comment: def({
    type: 'comment',
    label: 'Comment',
    category: 'flow',
    description: 'A note for yourself; does nothing in the game.',
    icon: 'message-circle-more',
    params: [{ key: 'text', label: 'Note', kind: 'textarea' }],
    defaultParams: { text: '' },
    status: 'implemented',
    summarize: (p) => `// ${trunc(str(p.text)) || '(empty)'}`,
  }),
  callCommonEvent: def({
    type: 'callCommonEvent',
    label: 'Call Common Event',
    category: 'flow',
    description: 'Run a shared event defined once for the whole game. A common event with parameters is a function: give it values and use what it returns.',
    icon: 'phone-call',
    params: [
      { key: 'id', label: 'Common event', kind: 'commonEvent', required: true },
      { key: 'args', label: 'Arguments', kind: 'functionArgs', help: "The values of the common event's parameters (declared in its settings); each can come from a wire or a variable." },
      { key: 'result', label: 'Store the result in', kind: 'varRef', help: 'A variable that gets the value its Return node gives. The Result pin gives it to wired nodes too.' },
    ],
    defaultParams: { id: '', args: {}, result: null },
    outputs: [{ id: 'result', label: 'Result', type: 'any' }],
    status: 'implemented',
    summarize: (p, ctx) => {
      const args = isRecord(p.args) ? Object.entries(p.args).map(([k, v]) => `${k}: ${isParamSource(v) ? '•' : varValueText(v)}`) : [];
      return `Call ${named(ctx?.commonEventName, str(p.id)) || '(none)'}${args.length > 0 ? `(${args.join(', ')})` : ''}`;
    },
  }),
  forEach: def({
    type: 'forEach',
    label: 'For Each',
    category: 'flow',
    description: 'Runs Body once for every node of a group (or every item of a list), then goes on with Done. The Item and Index pins give the one it is at.',
    icon: 'repeat-2',
    params: [
      { key: 'over', label: 'Over', kind: 'select', options: opts(['group', 'The nodes of a group'], ['list', 'The items of a list']) },
      { key: 'group', label: 'Group', kind: 'group', required: true, visibleWhen: { key: 'over', in: ['group'] }, help: 'Every node of this group on the map, in map order (Item is the node).' },
      { key: 'list', label: 'List', kind: 'listValue', visibleWhen: { key: 'over', in: ['list'] }, help: 'A list typed in, or wired from a list variable or a List node.' },
    ],
    defaultParams: { over: 'group', group: '', list: [] },
    branches: [
      { id: 'body', label: 'Body' },
      { id: 'done', label: 'Done' },
    ],
    outputs: [
      { id: 'item', label: 'Item', type: 'any' },
      { id: 'index', label: 'Index', type: 'number' },
    ],
    status: 'implemented',
    summarize: (p) => (p.over === 'list' ? `For each item of ${isParamSource(p.list) ? 'a wire' : `[${varValueText(p.list)}]`}` : `For each node in group "${str(p.group) || '(none)'}"`),
  }),
  repeat: def({
    type: 'repeat',
    label: 'Repeat',
    category: 'flow',
    description: 'Runs Body a number of times, then goes on with Done. The Index pin counts from 0.',
    icon: 'repeat',
    params: [{ key: 'count', label: 'Times', kind: 'number', min: 0, max: MAX_REPEAT, step: 1 }],
    defaultParams: { count: 3 },
    branches: [
      { id: 'body', label: 'Body' },
      { id: 'done', label: 'Done' },
    ],
    outputs: [{ id: 'index', label: 'Index', type: 'number' }],
    status: 'implemented',
    summarize: (p) => `Repeat ${isParamSource(p.count) ? '(wired)' : num(p.count, 3)} times`,
  }),
  sequence: def({
    type: 'sequence',
    label: 'Sequence',
    category: 'flow',
    description: 'Runs its outputs one after the other: each one to where its wires end, then the next.',
    icon: 'list-ordered',
    params: [{ key: 'count', label: 'Outputs', kind: 'number', min: 2, max: 6, step: 1, bindable: false }],
    defaultParams: { count: 2 },
    branchesFor: (p) => Array.from({ length: flowCount(p.count, 2, 6) }, (_, i) => ({ id: `then${i + 1}`, label: `Then ${i + 1}` })),
    status: 'implemented',
    summarize: (p) => `${flowCount(p.count, 2, 6)} steps, one after the other`,
  }),
  parallel: def({
    type: 'parallel',
    label: 'Parallel',
    category: 'flow',
    description: 'Runs its branches at the same time and goes on with Done when all of them have ended (walk two characters at once, a timer beside a dialogue).',
    icon: 'git-fork',
    params: [{ key: 'count', label: 'Branches', kind: 'number', min: 2, max: 4, step: 1, bindable: false }],
    defaultParams: { count: 2 },
    branchesFor: (p) => [...Array.from({ length: flowCount(p.count, 2, 4) }, (_, i) => ({ id: `branch${i + 1}`, label: `Branch ${i + 1}` })), { id: 'done', label: 'Done' }],
    status: 'implemented',
    summarize: (p) => `${flowCount(p.count, 2, 4)} branches at once, then Done`,
  }),
  returnValue: def({
    type: 'returnValue',
    label: 'Return',
    category: 'flow',
    description: 'Ends the common event it is in (a function) and gives the caller a value: its Call Common Event stores it and gives it on its Result pin.',
    icon: 'corner-down-left',
    params: [{ key: 'value', label: 'Value', kind: 'anyValue', help: 'What the function gives back: wire it from a data node, or type a value.' }],
    defaultParams: { value: '' },
    status: 'implemented',
    summarize: (p) => `Return ${isParamSource(p.value) ? '(wired)' : varValueText(p.value) || '(nothing)'}`,
  }),
  emitSignal: def({
    type: 'emitSignal',
    label: 'Emit Signal',
    category: 'flow',
    description: 'Send a signal from this entity: events whose On Signal node listens to this name (from this entity or from anyone) start.',
    icon: 'radio-tower',
    params: [{ key: 'name', label: 'Signal', kind: 'signal', required: true, placeholder: 'e.g. door_opened', help: 'Any name. Events on this map that listen to it start; give the same name in their On Signal node.' }],
    defaultParams: { name: '' },
    status: 'implemented',
    summarize: (p) => `Emit signal "${str(p.name) || '(none)'}"`,
  }),

  // State
  setVar: def({
    type: 'setVar',
    label: 'Set Variable',
    category: 'state',
    description: 'Change a variable of a node, of the map or of the game: set it, toggle it, do maths on it, append to it or advance it.',
    icon: 'variable',
    params: [
      { key: 'ref', label: 'Variable', kind: 'varRef', required: true },
      { key: 'op', label: 'Operation', kind: 'select', options: opts(['set', 'Set'], ['toggle', 'Toggle'], ['add', 'Add'], ['sub', 'Subtract'], ['mul', 'Multiply'], ['div', 'Divide'], ['mod', 'Modulo'], ['append', 'Append'], ['advance', 'Advance to the next value'], ['push', 'Add to the end'], ['removeAt', 'Remove the item at'], ['removeValue', 'Remove the value'], ['clear', 'Clear']) },
      { key: 'operand', label: 'From', kind: 'select', options: opts(['const', 'A value'], ['var', 'Another variable'], ['random', 'A random number']) },
      { key: 'value', label: 'Value', kind: 'varValue', refKey: 'ref', visibleWhen: { key: 'operand', in: ['const'] }, hiddenWhen: { key: 'op', in: ['toggle', 'clear', 'advance'] } },
      { key: 'index', label: 'Index', kind: 'number', step: 1, min: 0, visibleWhen: { key: 'op', in: ['removeAt'] }, help: 'The place of the item in the list: 0 is the first.' },
      { key: 'source', label: 'Source variable', kind: 'varRef', required: true, visibleWhen: { key: 'operand', in: ['var'] } },
      { key: 'min', label: 'Minimum', kind: 'number', step: 1, visibleWhen: { key: 'operand', in: ['random'] } },
      { key: 'max', label: 'Maximum', kind: 'number', step: 1, visibleWhen: { key: 'operand', in: ['random'] } },
    ],
    defaultParams: { ref: { scope: 'node', type: 'bool', name: 'A' }, op: 'set', operand: 'const', value: true, source: { scope: 'game', type: 'number', name: '' }, min: 0, max: 10, index: 0 },
    status: 'implemented',
    summarize: (p, ctx) => summarizeSetVar(p, ctx),
  }),
  setSwitch: def({
    type: 'setSwitch',
    label: 'Set Switch',
    category: 'state',
    description: 'Turn a global switch on or off.',
    icon: 'toggle-right',
    params: [
      { key: 'id', label: 'Switch', kind: 'switch', required: true },
      { key: 'value', label: 'Value', kind: 'boolean', help: 'On when checked.' },
    ],
    defaultParams: { id: '', value: true },
    status: 'implemented',
    hidden: true,
    summarize: (p, ctx) => `Switch ${named(ctx?.switchName, str(p.id))} = ${onOff(p.value)}`,
  }),
  setVariable: def({
    type: 'setVariable',
    label: 'Set Variable',
    category: 'state',
    description: 'Change a global variable: set, add, subtract, multiply, divide or modulo.',
    icon: 'variable',
    params: [
      { key: 'id', label: 'Variable', kind: 'variable', required: true },
      {
        key: 'op',
        label: 'Operation',
        kind: 'select',
        options: opts(['set', 'Set'], ['add', 'Add'], ['sub', 'Subtract'], ['mul', 'Multiply'], ['div', 'Divide'], ['mod', 'Modulo']),
      },
      {
        key: 'operand',
        label: 'Operand',
        kind: 'select',
        options: opts(['const', 'Constant'], ['variable', 'Another variable'], ['random', 'Random number']),
      },
      { key: 'value', label: 'Value', kind: 'number', step: 1, visibleWhen: { key: 'operand', in: ['const'] } },
      { key: 'sourceId', label: 'Source variable', kind: 'variable', required: true, visibleWhen: { key: 'operand', in: ['variable'] } },
      { key: 'min', label: 'Minimum', kind: 'number', step: 1, visibleWhen: { key: 'operand', in: ['random'] } },
      { key: 'max', label: 'Maximum', kind: 'number', step: 1, visibleWhen: { key: 'operand', in: ['random'] } },
    ],
    defaultParams: { id: '', op: 'set', operand: 'const', value: 0, sourceId: '', min: 0, max: 10 },
    status: 'implemented',
    hidden: true,
    summarize: (p, ctx) => {
      const opSymbol: Record<string, string> = { set: '=', add: '+=', sub: '-=', mul: '*=', div: '/=', mod: '%=' };
      const symbol = opSymbol[str(p.op, 'set')] ?? '=';
      let rhs: string;
      if (p.operand === 'variable') rhs = `variable ${named(ctx?.variableName, str(p.sourceId))}`;
      else if (p.operand === 'random') rhs = `random ${num(p.min)}..${num(p.max, 10)}`;
      else rhs = String(num(p.value));
      return `Variable ${named(ctx?.variableName, str(p.id))} ${symbol} ${rhs}`;
    },
  }),
  setStage: def({
    type: 'setStage',
    label: 'Set Stage',
    category: 'state',
    description: 'Move a global stage (quest or story progress) to a value, or on to its next value.',
    icon: 'milestone',
    params: [
      { key: 'id', label: 'Stage', kind: 'stage', required: true },
      { key: 'mode', label: 'Change', kind: 'select', options: opts(['set', 'Set to a value'], ['advance', 'Advance to the next value']) },
      { key: 'value', label: 'Value', kind: 'stageValue', stageKey: 'id', required: true, visibleWhen: { key: 'mode', in: ['set'] } },
    ],
    defaultParams: { id: '', mode: 'set', value: '' },
    status: 'implemented',
    hidden: true,
    summarize: (p, ctx) => {
      const stage = named(ctx?.stageName, str(p.id));
      if (p.mode === 'advance') return `Stage ${stage} advances`;
      return `Stage ${stage} = ${ctx?.stageValueName?.(str(p.id), str(p.value)) ?? (str(p.value) || '(none)')}`;
    },
  }),
  setSelfSwitch: def({
    type: 'setSelfSwitch',
    label: 'Set Self Switch',
    category: 'state',
    description: 'Turn one of this event\'s own switches (A-D) on or off.',
    icon: 'toggle-left',
    params: [
      { key: 'key', label: 'Self switch', kind: 'select', options: SELF_SWITCH_KEYS.map((k) => ({ label: k, value: k })) },
      { key: 'value', label: 'Value', kind: 'boolean', help: 'On when checked.' },
    ],
    defaultParams: { key: 'A', value: true },
    status: 'implemented',
    hidden: true,
    summarize: (p) => `Self switch ${str(p.key, 'A')} = ${onOff(p.value)}`,
  }),

  // Character
  setFacing: def({
    type: 'setFacing',
    label: 'Set Facing',
    category: 'character',
    description: 'Turn a character to face a direction.',
    icon: 'compass',
    params: [TARGET_FIELD, { key: 'facing', label: 'Direction', kind: 'facing' }],
    defaultParams: { target: 'self', facing: 'down' },
    status: 'implemented',
    summarize: (p, ctx) => `Face ${describeTarget(p.target, ctx)} ${str(p.facing, 'down')}`,
  }),
  moveRoute: def({
    type: 'moveRoute',
    label: 'Move Route',
    category: 'character',
    description: 'Make a character walk a list of steps.',
    icon: 'route',
    params: [
      TARGET_FIELD,
      { key: 'steps', label: 'Steps', kind: 'route', help: 'up, down, left, right, forward, back, turn, wait, speed.' },
      { key: 'wait', label: 'Wait until finished', kind: 'boolean', help: 'The event continues after the route ends.' },
    ],
    defaultParams: { target: 'self', steps: [], wait: true },
    yields: true,
    status: 'implemented',
    summarize: (p, ctx) => `Move ${describeTarget(p.target, ctx)}: ${describeRoute(p.steps)}`,
  }),
  setVisible: def({
    type: 'setVisible',
    label: 'Set Visible',
    category: 'character',
    description: 'Show or hide a character.',
    icon: 'eye',
    params: [TARGET_FIELD, { key: 'visible', label: 'Visible', kind: 'boolean' }],
    defaultParams: { target: 'self', visible: true },
    status: 'implemented',
    summarize: (p, ctx) => `${p.visible === false ? 'Hide' : 'Show'} ${describeTarget(p.target, ctx)}`,
  }),
  changeSprite: def({
    type: 'changeSprite',
    label: 'Change Sprite',
    category: 'character',
    description: 'Swap the graphic of a character.',
    icon: 'image',
    params: [
      TARGET_FIELD,
      { key: 'asset', label: 'Sprite', kind: 'character', required: true },
      { key: 'animation', label: 'Animation', kind: 'clip', characterKey: 'asset', help: ANIMATION_HELP, placeholder: 'optional' },
      {
        key: 'persist',
        label: 'Lasts',
        kind: 'select',
        options: opts(['state', 'Until the event state changes'], ['map', 'Until the map changes'], ['forever', 'Forever (saved)']),
        help: 'How long the change lasts. Forever is remembered in the save.',
      },
    ],
    defaultParams: { target: 'self', asset: '', animation: '', persist: 'state' },
    status: 'implemented',
    summarize: (p, ctx) => `Sprite of ${describeTarget(p.target, ctx)} = ${named(ctx?.spriteName, str(p.asset))}`,
  }),
  playAnimation: def({
    type: 'playAnimation',
    label: 'Play Animation',
    category: 'character',
    description: 'Play a named animation of a character\'s sprite.',
    icon: 'play',
    params: [
      TARGET_FIELD,
      { key: 'animation', label: 'Animation', kind: 'clip', required: true, help: ANIMATION_HELP, placeholder: 'e.g. open' },
      { key: 'speed', label: 'Speed', kind: 'number', unit: '×', min: 0, max: 8, step: 0.25, help: '1× is the speed set in the sprite. 2× is twice as fast.' },
      { key: 'wait', label: 'Wait until finished', kind: 'boolean', help: 'Pause this event until the animation finishes. Only works for animations that do not loop.' },
      {
        key: 'then',
        label: 'Afterwards',
        kind: 'select',
        options: opts(['auto', 'Return to automatic'], ['hold', 'Stay on the last frame'], ['loop', 'Repeat']),
        help: 'What happens after a one-time animation ends.',
      },
    ],
    // A node without `then` (made before it existed) keeps the old behaviour: the animation stays on its last frame.
    defaultParams: { target: 'self', animation: '', speed: 1, wait: false, then: 'auto' },
    status: 'implemented',
    yields: (p) => p.wait === true,
    summarize: (p, ctx) => `Play "${str(p.animation) || '(none)'}" on ${describeTarget(p.target, ctx)}${p.wait === true ? ' and wait' : ''}`,
  }),
  stopAnimation: def({
    type: 'stopAnimation',
    label: 'Stop Animation',
    category: 'character',
    description: 'Go back to the automatic animation of a character (idle, walk, run).',
    icon: 'square',
    params: [TARGET_FIELD],
    defaultParams: { target: 'self' },
    status: 'implemented',
    summarize: (p, ctx) => `Stop the animation of ${describeTarget(p.target, ctx)}`,
  }),
  setAnimationSpeed: def({
    type: 'setAnimationSpeed',
    label: 'Set Animation Speed',
    category: 'character',
    description: 'Make a character\'s animations play faster or slower.',
    icon: 'gauge',
    params: [
      TARGET_FIELD,
      { key: 'value', label: 'Value', kind: 'number', min: 0, max: 60, step: 0.25, help: '1× is the speed set in the sprite. 2× is twice as fast, 0 freezes it.' },
      { key: 'mode', label: 'Value is', kind: 'select', options: opts(['scale', 'Times the normal speed'], ['fps', 'Frames per second']) },
      { key: 'clip', label: 'Only animation', kind: 'text', placeholder: 'all', help: 'Leave empty to change every animation of the character.' },
    ],
    defaultParams: { target: 'self', value: 1, mode: 'scale', clip: '' },
    status: 'implemented',
    summarize: (p, ctx) => {
      const unit = p.mode === 'fps' ? ' fps' : '×';
      const only = str(p.clip) ? ` (${str(p.clip)})` : '';
      return `Animation speed of ${describeTarget(p.target, ctx)}${only} = ${num(p.value, 1)}${unit}`;
    },
  }),
  setMoveSpeed: def({
    type: 'setMoveSpeed',
    label: 'Set Move Speed',
    category: 'character',
    description: 'Change how fast a character moves. Animations that follow movement speed adapt.',
    icon: 'zap',
    params: [TARGET_FIELD, { key: 'speed', label: 'Speed', kind: 'number', unit: 'px/s', min: 1, max: 1000, step: 10 }],
    defaultParams: { target: 'self', speed: 100 },
    status: 'implemented',
    summarize: (p, ctx) => `Move speed of ${describeTarget(p.target, ctx)} = ${num(p.speed, 100)} px/s`,
  }),
  setMovementMode: def({
    type: 'setMovementMode',
    label: 'Set Movement Mode',
    category: 'character',
    description: 'Switch how a character moves for animation purposes (e.g. swim). Its animation bindings for that mode take over.',
    icon: 'waves',
    params: [
      TARGET_FIELD,
      { key: 'mode', label: 'Mode', kind: 'text', placeholder: 'normal', help: 'normal, or a mode the character has bindings for, like swim. Letters, digits, dashes and underscores.' },
    ],
    defaultParams: { target: 'self', mode: 'normal' },
    status: 'implemented',
    summarize: (p, ctx) => `Movement mode of ${describeTarget(p.target, ctx)} = ${str(p.mode, 'normal') || 'normal'}`,
  }),
  faceTowards: def({
    type: 'faceTowards',
    label: 'Face Towards',
    category: 'character',
    description: 'Turn a character to look at another one.',
    icon: 'locate-fixed',
    params: [
      TARGET_FIELD,
      { key: 'other', label: 'Look at', kind: 'target', help: 'The character to look at.' },
    ],
    defaultParams: { target: 'self', other: 'player' },
    status: 'implemented',
    summarize: (p, ctx) => `${describeTarget(p.target, ctx)} faces ${describeTarget(p.other, ctx)}`,
  }),

  approach: def({
    type: 'approach',
    label: 'Approach',
    category: 'character',
    description: 'Walk a character up to another one, around what is in the way, and turn to face it (a trainer who spotted the player).',
    icon: 'footprints',
    params: [
      { ...TARGET_FIELD, label: 'Who walks' },
      { key: 'other', label: 'Walk up to', kind: 'target', help: 'Who to walk up to. Other = whoever started the run (the player a Sight spotted).' },
    ],
    defaultParams: { target: 'self', other: 'other' },
    status: 'implemented',
    summarize: (p, ctx) => `${describeTarget(p.target, ctx)} walks up to ${describeTarget(p.other, ctx)}`,
  }),

  emote: def({
    type: 'emote',
    label: 'Emote',
    category: 'character',
    description: 'Show a bubble over a character for a moment: "!" when a trainer spots the player, "?", a heart, a note...',
    icon: 'message-circle-warning',
    params: [
      TARGET_FIELD,
      {
        key: 'emote',
        label: 'Bubble',
        kind: 'select',
        options: EMOTES.map((e) => ({ label: e.label, value: e.value })),
      },
      { key: 'text', label: 'Text', kind: 'text', visibleWhen: { key: 'emote', in: ['custom'] }, help: 'A few characters shown in the bubble.' },
      { key: 'ms', label: 'Duration', kind: 'number', unit: 'ms', min: 100, max: 10000, step: 100 },
      { key: 'wait', label: 'Wait for it', kind: 'boolean', help: 'On: the event waits until the bubble is gone. Off: it goes on at once.' },
    ],
    defaultParams: { target: 'self', emote: '!', text: '', ms: 800, wait: true },
    yields: true,
    status: 'implemented',
    summarize: (p, ctx) => `${describeTarget(p.target, ctx)} shows "${emoteText(p)}"`,
  }),

  // Map / screen
  warp: def({
    type: 'warp',
    label: 'Warp',
    category: 'map',
    description: 'Move the player to a tile (or any pixel) on this or another map.',
    icon: 'door-open',
    params: [
      { key: 'map', label: 'Map', kind: 'map', required: true },
      { key: 'position', label: 'Position', kind: 'position', keys: ['x', 'y'], freeKey: 'free', help: 'Destination: a tile (column, row), or with Snap to tiles off any pixel (where the player\'s feet will be).' },
      { key: 'facing', label: 'Facing after', kind: 'select', options: [{ label: 'Keep current', value: '' }, ...facingOptions()] },
      { key: 'fade', label: 'Fade screen', kind: 'boolean' },
    ],
    defaultParams: { map: '', x: 0, y: 0, free: false, facing: '', fade: true },
    status: 'implemented',
    summarize: (p, ctx) => `Warp to ${named(ctx?.mapName, str(p.map))} (${num(p.x)}, ${num(p.y)}${p.free === true ? ' px' : ''})`,
  }),
  fadeScreen: def({
    type: 'fadeScreen',
    label: 'Fade Screen',
    category: 'map',
    description: 'Close the screen to black or open it again: the map alone, or everything with its windows.',
    icon: 'sunset',
    params: [
      { key: 'mode', label: 'Mode', kind: 'select', options: opts(['out', 'Fade out (to black)'], ['in', 'Fade in']) },
      {
        key: 'style',
        label: 'Style',
        kind: 'select',
        options: opts(['', 'The map fades, windows stay'], ['fade', 'Everything fades'], ['circle', 'Circle'], ['bars', 'Bars from both sides'], ['blinds', 'Blinds'], ['tiles', 'Small squares']),
        help: 'All but the first cover the windows too. Use the same kind to fade in again.',
      },
      { key: 'ms', label: 'Duration', kind: 'number', unit: 'ms', min: 0, max: 10000, step: 50 },
    ],
    defaultParams: { mode: 'out', style: '', ms: 400 },
    yields: true,
    status: 'implemented',
    summarize: (p) => `Fade ${p.mode === 'in' ? 'in' : 'out'}${p.style ? ` (${str(p.style)}, windows too)` : ''} (${num(p.ms)} ms)`,
  }),
  shakeScreen: def({
    type: 'shakeScreen',
    label: 'Shake Screen',
    category: 'map',
    description: 'Shake the map, or the map and the windows.',
    icon: 'vibrate',
    params: [
      { key: 'power', label: 'Power', kind: 'number', min: 1, max: 10, step: 1 },
      { key: 'ms', label: 'Duration', kind: 'number', unit: 'ms', min: 0, max: 10000, step: 50 },
      { key: 'windows', label: 'Windows too', kind: 'boolean' },
    ],
    defaultParams: { power: 3, ms: 500, windows: false },
    yields: true,
    status: 'implemented',
    summarize: (p) => `Shake screen (power ${num(p.power, 3)}, ${num(p.ms)} ms)`,
  }),
  cameraFollow: def({
    type: 'cameraFollow',
    label: 'Camera Follow',
    category: 'map',
    description: "The camera follows another node (its Camera's offset, zoom and limits if it has one), gliding there first.",
    icon: 'video',
    params: [
      { ...TARGET_FIELD, help: 'Who the camera follows. The player is the default camera when the map has no current Camera.' },
      { key: 'ms', label: 'Glide', kind: 'number', unit: 'ms', min: 0, max: 10000, step: 50, help: '0 = it catches up as it does when following.' },
      { key: 'wait', label: 'Wait until there', kind: 'boolean' },
    ],
    defaultParams: { target: 'self', ms: 500, wait: true },
    yields: (p) => p.wait !== false,
    status: 'implemented',
    summarize: (p, ctx) => `Camera follows ${describeTarget(p.target, ctx)}${num(p.ms) > 0 ? ` (${num(p.ms)} ms)` : ''}`,
  }),
  cameraMakeCurrent: def({
    type: 'cameraMakeCurrent',
    label: 'Set Current Camera',
    category: 'map',
    description:
      "Makes a node's Camera the current one (like Godot's make_current): the camera glides there with its offset, zoom and limits, and Camera Reset comes back to it. The player is offered when the player scene gives it a Camera (the shipped one does).",
    icon: 'video',
    params: [
      { ...TARGET_FIELD, label: 'Camera', withComponent: 'Camera', help: 'A node with a Camera component: one on this map, or the player when its scene (Game Settings › Player scene) has one.' },
      { key: 'ms', label: 'Glide', kind: 'number', unit: 'ms', min: 0, max: 10000, step: 50, help: '0 = it jumps there.' },
      { key: 'wait', label: 'Wait until there', kind: 'boolean' },
    ],
    defaultParams: { target: 'self', ms: 500, wait: true },
    yields: (p) => p.wait !== false,
    status: 'implemented',
    summarize: (p, ctx) => `Current camera: ${describeTarget(p.target, ctx)}${num(p.ms) > 0 ? ` (${num(p.ms)} ms)` : ''}`,
  }),
  cameraPan: def({
    type: 'cameraPan',
    label: 'Camera Pan',
    category: 'map',
    description: 'The camera glides to a place and stays there (until Camera Follow or Camera Reset).',
    icon: 'move',
    params: [
      { key: 'position', label: 'Look at', kind: 'position', keys: ['x', 'y'], freeKey: 'free', help: "The middle of a tile (column, row), or with Snap to tiles off a pixel of the map." },
      { key: 'ms', label: 'Duration', kind: 'number', unit: 'ms', min: 0, max: 20000, step: 50 },
      { key: 'wait', label: 'Wait until there', kind: 'boolean' },
    ],
    defaultParams: { x: 0, y: 0, free: false, ms: 1000, wait: true },
    yields: (p) => p.wait !== false,
    status: 'implemented',
    summarize: (p) => `Camera pans to (${num(p.x)}, ${num(p.y)}${p.free === true ? ' px' : ''}), ${num(p.ms)} ms`,
  }),
  cameraZoom: def({
    type: 'cameraZoom',
    label: 'Camera Zoom',
    category: 'map',
    description: "Zooms the camera in or out (1 = the game's view), gradually.",
    icon: 'zoom-in',
    params: [
      { key: 'zoom', label: 'Zoom', kind: 'number', unit: 'x', min: 0.25, max: 4, step: 0.25, help: '2 shows half as much, twice as big.' },
      { key: 'ms', label: 'Duration', kind: 'number', unit: 'ms', min: 0, max: 20000, step: 50 },
      { key: 'wait', label: 'Wait until done', kind: 'boolean' },
    ],
    defaultParams: { zoom: 2, ms: 500, wait: true },
    yields: (p) => p.wait !== false,
    status: 'implemented',
    summarize: (p) => `Camera zoom ${num(p.zoom, 1)}x, ${num(p.ms)} ms`,
  }),
  cameraReset: def({
    type: 'cameraReset',
    label: 'Camera Reset',
    category: 'map',
    description: "The camera goes back to the map's Camera (or the player), with its own zoom.",
    icon: 'rotate-ccw',
    params: [
      { key: 'ms', label: 'Duration', kind: 'number', unit: 'ms', min: 0, max: 20000, step: 50 },
      { key: 'wait', label: 'Wait until back', kind: 'boolean' },
    ],
    defaultParams: { ms: 500, wait: true },
    yields: (p) => p.wait !== false,
    status: 'implemented',
    summarize: (p) => `Camera reset${num(p.ms) > 0 ? ` (${num(p.ms)} ms)` : ''}`,
  }),
  setLookProfile: def({
    type: 'setLookProfile',
    label: 'Set Time Profile',
    category: 'map',
    description: 'Switch every look and light to another time profile (night, rain...) and stay in it, or let the clock choose again, with a gradual transition.',
    icon: 'sun-moon',
    params: [
      { key: 'profile', label: 'Profile', kind: 'lookProfile', required: true },
      { key: 'ms', label: 'Transition', kind: 'number', unit: 'ms', min: 0, max: 60000, step: 100 },
      { key: 'wait', label: 'Wait for it', kind: 'boolean', help: 'Pause this event until the transition ends.' },
    ],
    defaultParams: { profile: '', ms: 1000, wait: false },
    yields: (p) => p.wait === true,
    status: 'implemented',
    summarize: (p) => `Time profile → ${p.profile === CLOCK_PROFILE ? 'by the clock' : str(p.profile, '?')}${num(p.ms) > 0 ? ` over ${num(p.ms)} ms` : ''}${p.wait === true ? ', wait' : ''}`,
  }),
  tintScreen: def({
    type: 'tintScreen',
    label: 'Tint Screen',
    category: 'map',
    description: 'Colour-tint the whole screen (day/night, flashbacks).',
    icon: 'palette',
    params: [
      { key: 'color', label: 'Colour', kind: 'color' },
      { key: 'opacity', label: 'Strength', kind: 'number', min: 0, max: 1, step: 0.05 },
      { key: 'ms', label: 'Duration', kind: 'number', unit: 'ms', min: 0, max: 10000, step: 50 },
    ],
    defaultParams: { color: '#000000', opacity: 0.5, ms: 500 },
    status: 'planned',
    hidden: true,
    summarize: (p) => `Tint screen ${str(p.color, '#000000')} (${num(p.opacity, 0.5)})`,
  }),
  setWeather: def({
    type: 'setWeather',
    label: 'Set Weather',
    category: 'map',
    description: 'Start or stop rain, snow or fog.',
    icon: 'cloud-rain',
    params: [
      { key: 'weather', label: 'Weather', kind: 'select', options: opts(['none', 'Clear'], ['rain', 'Rain'], ['snow', 'Snow'], ['fog', 'Fog']) },
      { key: 'intensity', label: 'Intensity', kind: 'number', min: 0, max: 1, step: 0.1 },
    ],
    defaultParams: { weather: 'rain', intensity: 0.5 },
    status: 'planned',
    hidden: true,
    summarize: (p) => `Weather: ${str(p.weather, 'none')}`,
  }),

  // Audio (game/src/audio, docs/audio.md)
  playSound: def({
    type: 'playSound',
    label: 'Play Sound',
    category: 'audio',
    description: 'Plays a sound effect, everywhere the same or from where a node stands.',
    icon: 'volume-2',
    params: [
      { key: 'sound', label: 'Sound', kind: 'sound', required: true },
      { key: 'volume', label: 'Volume', kind: 'number', min: 0, max: 2, step: 0.05, help: "Times the sound's own volume (Database › Audio)." },
      { key: 'pitch', label: 'Pitch', kind: 'number', unit: 'x', min: 0.25, max: 4, step: 0.05, help: '1 = as recorded, 2 = an octave higher and twice as fast.' },
      {
        key: 'from',
        label: 'From',
        kind: 'select',
        options: [
          { label: 'Everywhere', value: 'everywhere' },
          { label: 'A node', value: 'node' },
        ],
        help: 'Everywhere: the same wherever the player is. A node: louder the closer the player is to it, from the left or the right, muffled by walls.',
      },
      { ...TARGET_FIELD, label: 'Node', visibleWhen: { key: 'from', in: ['node'] } },
      { key: 'radius', label: 'Heard within', kind: 'number', unit: 'tiles', min: 1, max: 64, step: 1, visibleWhen: { key: 'from', in: ['node'] } },
      { key: 'wait', label: 'Wait until it ends', kind: 'boolean' },
    ],
    defaultParams: { sound: '', volume: 1, pitch: 1, from: 'everywhere', target: 'self', radius: 12, wait: false },
    status: 'implemented',
    summarize: (p, ctx) => `Play sound ${str(p.sound) || '(none)'}${p.from === 'node' ? ` from ${describeTarget(p.target, ctx)}` : ''}`,
  }),
  stopSound: def({
    type: 'stopSound',
    label: 'Stop Sound',
    category: 'audio',
    description: 'Stops a sound that Play Sound started (a looping alarm). Without a sound: all of them.',
    icon: 'volume-x',
    params: [
      { key: 'sound', label: 'Sound', kind: 'sound', help: 'None: every sound that Play Sound started.' },
      { key: 'fadeMs', label: 'Fade out', kind: 'number', unit: 'ms', min: 0, max: 10000, step: 100 },
    ],
    defaultParams: { sound: '', fadeMs: 100 },
    status: 'implemented',
    summarize: (p) => `Stop sound ${str(p.sound) || '(all)'}`,
  }),
  nodeSound: def({
    type: 'nodeSound',
    label: 'Node Sound',
    category: 'audio',
    description: "Starts or stops a node's Sound component (a machine that is switched on).",
    icon: 'volume-2',
    params: [
      { ...TARGET_FIELD, label: 'Node', withComponent: 'Sound' },
      {
        key: 'mode',
        label: 'Do',
        kind: 'select',
        options: [
          { label: 'Start', value: 'start' },
          { label: 'Stop', value: 'stop' },
          { label: 'Switch over', value: 'toggle' },
        ],
      },
    ],
    defaultParams: { target: 'self', mode: 'start' },
    status: 'implemented',
    summarize: (p, ctx) => `${p.mode === 'stop' ? 'Stop' : p.mode === 'toggle' ? 'Switch' : 'Start'} the sound of ${describeTarget(p.target, ctx)}`,
  }),
  playMusic: def({
    type: 'playMusic',
    label: 'Play Music',
    category: 'audio',
    description: 'Fades over to another music track. It plays until the map is left, Map Music or another track.',
    icon: 'music',
    params: [
      { key: 'track', label: 'Track', kind: 'sound', required: true },
      { key: 'fadeMs', label: 'Fade over', kind: 'number', unit: 'ms', min: 0, max: 10000, step: 100 },
    ],
    defaultParams: { track: '', fadeMs: 500 },
    status: 'implemented',
    summarize: (p) => `Play music ${str(p.track) || '(none)'}`,
  }),
  stopMusic: def({
    type: 'stopMusic',
    label: 'Stop Music',
    category: 'audio',
    description: 'Fades out the background music. It stays silent until Play Music, Map Music or the next map.',
    icon: 'volume-x',
    params: [{ key: 'fadeMs', label: 'Fade out', kind: 'number', unit: 'ms', min: 0, max: 10000, step: 100 }],
    defaultParams: { fadeMs: 500 },
    status: 'implemented',
    summarize: (p) => `Stop music (${num(p.fadeMs)} ms)`,
  }),
  mapMusic: def({
    type: 'mapMusic',
    label: 'Map Music',
    category: 'audio',
    description: "Back to the map's own music and ambience, after Play Music, Stop Music or Play Ambience.",
    icon: 'music',
    params: [{ key: 'fadeMs', label: 'Fade over', kind: 'number', unit: 'ms', min: 0, max: 10000, step: 100 }],
    defaultParams: { fadeMs: 500 },
    status: 'implemented',
    summarize: () => "Back to the map's music",
  }),
  playJingle: def({
    type: 'playJingle',
    label: 'Play Jingle',
    category: 'audio',
    description: 'The music stops for a short tune (an item found, a badge) and goes on where it was.',
    icon: 'music',
    params: [
      { key: 'sound', label: 'Jingle', kind: 'sound', required: true },
      { key: 'wait', label: 'Wait until it ends', kind: 'boolean' },
    ],
    defaultParams: { sound: '', wait: true },
    status: 'implemented',
    summarize: (p) => `Play jingle ${str(p.sound) || '(none)'}`,
  }),
  playAmbience: def({
    type: 'playAmbience',
    label: 'Play Ambience',
    category: 'audio',
    description: 'Fades over to another background noise (wind, rain, a crowd). Without a sound: silence. Map Music goes back.',
    icon: 'volume-2',
    params: [
      { key: 'sound', label: 'Ambience', kind: 'sound', help: 'None: silence.' },
      { key: 'fadeMs', label: 'Fade over', kind: 'number', unit: 'ms', min: 0, max: 10000, step: 100 },
    ],
    defaultParams: { sound: '', fadeMs: 1000 },
    status: 'implemented',
    summarize: (p) => (str(p.sound) ? `Play ambience ${str(p.sound)}` : 'Stop the ambience'),
  }),

  // RPG
  giveItem: def({
    type: 'giveItem',
    label: 'Give Item',
    category: 'rpg',
    description: 'Add items to the player\'s bag.',
    icon: 'package-plus',
    params: [
      { key: 'item', label: 'Item', kind: 'item', required: true },
      { key: 'qty', label: 'Quantity', kind: 'number', min: 1, max: 999, step: 1 },
    ],
    defaultParams: { item: '', qty: 1 },
    status: 'implemented',
    summarize: (p) => `Give ${num(p.qty, 1)}× ${str(p.item) || '(no item)'}`,
  }),
  removeItem: def({
    type: 'removeItem',
    label: 'Remove Item',
    category: 'rpg',
    description: 'Take items out of the player\'s bag.',
    icon: 'package-minus',
    params: [
      { key: 'item', label: 'Item', kind: 'item', required: true },
      { key: 'qty', label: 'Quantity', kind: 'number', min: 1, max: 999, step: 1 },
    ],
    defaultParams: { item: '', qty: 1 },
    status: 'implemented',
    summarize: (p) => `Remove ${num(p.qty, 1)}× ${str(p.item) || '(no item)'}`,
  }),
  openShop: def({
    type: 'openShop',
    label: 'Open Shop',
    category: 'rpg',
    description: 'Open a shop selling the given items.',
    icon: 'store',
    params: [{ key: 'items', label: 'Items for sale', kind: 'item', multiple: true, required: true }],
    defaultParams: { items: [] },
    status: 'planned',
    hidden: true,
    summarize: (p) => `Open shop (${Array.isArray(p.items) ? p.items.length : 0} items)`,
  }),
  startQuest: def({
    type: 'startQuest',
    label: 'Start Quest',
    category: 'rpg',
    description: 'Add a quest to the journal.',
    icon: 'scroll-text',
    params: [{ key: 'id', label: 'Quest', kind: 'text', required: true, placeholder: 'quest id' }],
    defaultParams: { id: '' },
    status: 'planned',
    hidden: true,
    summarize: (p) => `Start quest ${str(p.id) || '(none)'}`,
  }),
  completeQuest: def({
    type: 'completeQuest',
    label: 'Complete Quest',
    category: 'rpg',
    description: 'Mark a quest as completed.',
    icon: 'badge-check',
    params: [{ key: 'id', label: 'Quest', kind: 'text', required: true, placeholder: 'quest id' }],
    defaultParams: { id: '' },
    status: 'planned',
    hidden: true,
    summarize: (p) => `Complete quest ${str(p.id) || '(none)'}`,
  }),

  // Saved games
  saveGame: def({
    type: 'saveGame',
    label: 'Save Game',
    category: 'state',
    description: 'Save the game in a slot: the map and where the player stands, every variable, the bag, the plugins and the scripts that keep state.',
    icon: 'save',
    params: [{ key: 'slot', label: 'Slot', kind: 'text', placeholder: 'main', help: 'Saves with the same slot name replace each other. Letters, digits, - and _.' }],
    defaultParams: { slot: 'main' },
    yields: true,
    status: 'implemented',
    summarize: (p) => `Save the game (slot ${str(p.slot) || 'main'})`,
  }),
  loadGame: def({
    type: 'loadGame',
    label: 'Load Game',
    category: 'state',
    description: 'Load a saved game: its map is loaded and the player stands where it was saved. The event that runs this stops (the map changes).',
    icon: 'folder-open',
    params: [{ key: 'slot', label: 'Slot', kind: 'text', placeholder: 'main', help: 'The slot a Save Game wrote. Nothing happens when it is empty.' }],
    defaultParams: { slot: 'main' },
    yields: true,
    status: 'implemented',
    summarize: (p) => `Load the game (slot ${str(p.slot) || 'main'})`,
  }),

  // Script
  callScript: def({
    type: 'callScript',
    label: 'Call Script',
    category: 'script',
    description: 'Call a method of the script on a node (or of an autoload) with arguments, and optionally wait until it is done. The script lives in project/scripts.',
    icon: 'file-code',
    params: [
      { ...TARGET_FIELD, help: 'The node whose script is called: this event, the player, the one who started it or another entity on the map.' },
      { key: 'autoload', label: 'Autoload', kind: 'text', placeholder: 'e.g. clock', help: 'Call this autoload instead of the target (autoloads are the scripts listed in project/autoloads.json).' },
      { key: 'method', label: 'Method', kind: 'text', required: true, placeholder: 'e.g. goTo', help: 'The name of a method of the script.' },
      { key: 'values', label: 'Values', kind: 'scriptValues', help: 'The values of the method\'s parameters (a method that declares them: a field per parameter, checked against its kind).' },
      {
        key: 'args',
        label: 'Arguments',
        kind: 'list',
        fields: [{ key: 'value', label: 'Value', kind: 'text', help: 'A number, true / false or text.' }],
        help: 'Passed to the method in order (a plain method without declared parameters).',
      },
      { key: 'wait', label: 'Wait until it is done', kind: 'boolean', help: 'The event continues when the method (a promise) finished; off = it goes on at once.' },
      { key: 'result', label: 'Store the result in', kind: 'varRef', help: 'A variable that gets what the method returns (a true / false, number or text that fits its type). Waits for the method.' },
    ],
    defaultParams: { target: 'self', autoload: '', method: '', values: {}, args: [], wait: true, result: null },
    outputs: [{ id: 'result', label: 'Result', type: 'any' }],
    status: 'implemented',
    yields: (p) => p.wait !== false,
    summarize: (p, ctx) => `Call ${str(p.method) || '(no method)'} of ${str(p.autoload) ? `autoload "${str(p.autoload)}"` : describeTarget(p.target, ctx)}`,
  }),

  // Scenes at runtime
  spawnScene: def({
    type: 'spawnScene',
    label: 'Spawn Scene',
    category: 'map',
    description: 'Puts a copy of a scene on the map (its entities, with their events and scripts), at a place or where a node stands. It lives until it is destroyed or the map is left.',
    icon: 'copy-plus',
    params: [
      { key: 'scene', label: 'Scene', kind: 'scene', required: true, help: 'A scene of the project (its entities spawn; its sprites and tiles do not).' },
      { key: 'at', label: 'At', kind: 'select', options: [{ value: 'position', label: 'A place' }, { value: 'target', label: 'Where a node stands' }] },
      { key: 'position', label: 'Place', kind: 'position', keys: ['x', 'y'], freeKey: 'free', visibleWhen: { key: 'at', in: ['position'] }, help: "Where the scene's origin goes: a tile (column, row), or with Snap to tiles off a pixel of the map." },
      { key: 'target', label: 'Node', kind: 'target', visibleWhen: { key: 'at', in: ['target'] } },
      { key: 'store', label: 'Remember it in', kind: 'varRef', help: 'A variable of type Node that gets the spawned root (to move it, talk to it or destroy it later).' },
    ],
    defaultParams: { scene: '', at: 'position', x: 0, y: 0, free: false, target: 'self', store: null },
    outputs: [{ id: 'node', label: 'Spawned node', type: 'node' }],
    yields: () => true,
    status: 'implemented',
    summarize: (p, ctx) => `Spawn ${str(p.scene) || '(no scene)'} ${p.at === 'target' ? `at ${describeTarget(p.target, ctx)}` : `at (${num(p.x)}, ${num(p.y)}${p.free === true ? ' px' : ''})`}`,
  }),
  destroyNode: def({
    type: 'destroyNode',
    label: 'Destroy Node',
    category: 'map',
    description: "Takes a node and everything in it out of the game: its events stop and its scripts end. A node of the map is back when the map is entered again (keep it gone with a node variable); a spawned one is gone for good.",
    icon: 'trash-2',
    params: [{ key: 'target', label: 'Node', kind: 'target' }],
    defaultParams: { target: 'self' },
    status: 'implemented',
    summarize: (p, ctx) => `Destroy ${describeTarget(p.target, ctx)}`,
  }),

  // Advanced
  emit: def({
    type: 'emit',
    label: 'Emit Event',
    category: 'advanced',
    description: 'Fire a custom event on the game\'s event bus (for code to react to).',
    icon: 'radio',
    params: [
      { key: 'event', label: 'Event name', kind: 'text', required: true, placeholder: 'e.g. OPEN_CHEST_01' },
      { key: 'payload', label: 'Payload', kind: 'text', help: 'Optional text passed along with the event.' },
    ],
    defaultParams: { event: '', payload: '' },
    status: 'implemented',
    hidden: true,
    summarize: (p) => `Emit "${str(p.event) || '(none)'}"`,
  }),
  runScript: def({
    type: 'runScript',
    label: 'Run Script',
    category: 'advanced',
    description: 'Run a snippet of code.',
    icon: 'terminal',
    params: [{ key: 'code', label: 'Code', kind: 'textarea', required: true }],
    defaultParams: { code: '' },
    status: 'planned',
    hidden: true,
    summarize: (p) => `Script: ${trunc(str(p.code), 40) || '(empty)'}`,
  }),
};

/**
 * Every node type: the engine's event nodes (eventNodes.ts) and commands, and those of the installed plugins
 * (shared/plugins/installed.ts), each plugin command
 * tagged with its plugin. A plugin a project has switched off keeps its commands described here (its nodes still show
 * and keep their data); the palette leaves them out and the game skips them.
 */
export const COMMAND_CATALOG: Record<string, CommandDef> = {
  ...EVENT_NODE_DEFS,
  ...CORE_COMMANDS,
  ...DATA_NODE_DEFS,
  ...Object.fromEntries(INSTALLED_PLUGINS.flatMap((p) => (p.commands ?? []).map((d) => [d.type, { ...d, plugin: p.id }] as const))),
};

export const COMMAND_CATEGORIES: { id: CommandCategory; label: string; plugin?: string }[] = [
  { id: 'when', label: 'When (event nodes)' },
  { id: 'dialogue', label: 'Dialogue' },
  { id: 'flow', label: 'Flow' },
  { id: 'data', label: 'Data (values for wires)' },
  { id: 'state', label: 'State' },
  { id: 'character', label: 'Character' },
  { id: 'map', label: 'Map & Screen' },
  { id: 'audio', label: 'Audio' },
  { id: 'rpg', label: 'RPG' },
  { id: 'script', label: 'Script' },
  ...INSTALLED_PLUGINS.flatMap((p) => (p.categories ?? []).map((c) => ({ ...c, plugin: p.id }))),
  { id: 'advanced', label: 'Advanced' },
];

/** Whether a command (or condition) of plugin `plugin` may run: always for core ones (no plugin). */
export function isPluginOn(plugin: string | undefined, enabledPlugins: readonly string[] | undefined): boolean {
  return !plugin || !enabledPlugins || enabledPlugins.includes(plugin);
}

/** Looks a definition up safely (`'constructor'` or other prototype names are not commands). */
export function getCommandDef(type: string): CommandDef | undefined {
  return Object.hasOwn(COMMAND_CATALOG, type) ? COMMAND_CATALOG[type] : undefined;
}

/** Catalog entries of one category in catalog order. */
export function commandsInCategory(category: CommandCategory): CommandDef[] {
  return Object.values(COMMAND_CATALOG).filter((d) => d.category === category);
}

/** Summary line for a command; unknown types are described as such instead of throwing. */
export function summarizeCommand(cmd: Command, ctx?: SummaryContext): string {
  const d = getCommandDef(cmd.type);
  if (!d) return `Unknown command "${cmd.type}"`;
  const params = isRecord(cmd.params) ? cmd.params : {};
  let text: string;
  try {
    text = d.summarize(params, ctx);
  } catch {
    text = d.label;
  }
  if (d.data) return text;
  // Params that take their value when it runs are named after it: `Wait 0 ms · Duration ← variable delay`.
  const sources = paramSourcesSummary(params, d.params, ctx?.entityName);
  return sources ? `${text} · ${sources}` : text;
}

/** Branch ids/labels a command currently exposes (derived from its params for `showChoices`). */
export function getBranchDefs(cmd: Pick<Command, 'type' | 'params'>): BranchDef[] {
  const d = getCommandDef(cmd.type);
  if (!d) return [];
  const params = isRecord(cmd.params) ? cmd.params : {};
  if (d.branchesFor) return d.branchesFor(params);
  return d.branches ? d.branches.map((b) => ({ ...b })) : [];
}

/** Whether a param field applies given the command's other params (`visibleWhen`). */
export function isFieldVisible(field: FieldDef, params: Record<string, unknown>, defaults?: Record<string, unknown>): boolean {
  const valueOf = (key: string) => params[key] ?? defaults?.[key];
  if (field.visibleWhen && !(field.visibleWhen.in as unknown[]).includes(valueOf(field.visibleWhen.key))) return false;
  if (field.hiddenWhen && (field.hiddenWhen.in as unknown[]).includes(valueOf(field.hiddenWhen.key))) return false;
  return true;
}

// ── command construction (legacy trees: only migration and tests build them now) ─────────────────

/** Fresh command with the catalog's default params (deep copied) merged with `params`. */
export function createCommand(type: string, params?: Record<string, unknown>, idFn: () => string = newId): Command {
  const d = getCommandDef(type);
  const cmd: Command = {
    id: idFn(),
    type,
    params: { ...(d ? cloneJson(d.defaultParams) : {}), ...(params ? cloneJson(params) : {}) },
  };
  const branchDefs = getBranchDefs(cmd);
  if (branchDefs.length > 0) cmd.branches = Object.fromEntries(branchDefs.map((b) => [b.id, [] as Command[]]));
  return cmd;
}

/** Deep copy. With `freshIds` every command in the subtree gets a new id (option ids stay). */
export function cloneCommands(commands: Command[], freshIds = false, idFn: () => string = newId): Command[] {
  return commands.map((c) => {
    const copy: Command = { id: freshIds ? idFn() : c.id, type: c.type, params: cloneJson(c.params) };
    if (c.branches) {
      copy.branches = {};
      for (const [k, list] of Object.entries(c.branches)) copy.branches[k] = Array.isArray(list) ? cloneCommands(list, freshIds, idFn) : [];
    }
    return copy;
  });
}

// ── validation ──────────────────────────────────────────────────────────────────────────────────

export interface ConditionIssue {
  index: number;
  severity: IssueSeverity;
  code: string;
  message: string;
}

/** Validates a list of conditions (state conditions and the `conditional` command). Never throws. */
export function validateConditions(conditions: unknown, ctx: ValidationContext = {}): ConditionIssue[] {
  const issues: ConditionIssue[] = [];
  if (!Array.isArray(conditions)) {
    return [{ index: -1, severity: 'error', code: 'bad-conditions', message: 'Conditions must be a list' }];
  }
  conditions.forEach((c, index) => {
    const add = (severity: IssueSeverity, code: string, message: string) => issues.push({ index, severity, code, message });
    if (!isRecord(c)) return add('error', 'bad-condition', 'Condition is not an object');
    switch (c.kind) {
      case 'switch':
        if (typeof c.id !== 'string' || c.id === '') add('warning', 'missing-param', 'Condition has no switch selected');
        else if (ctx.switchIds && !ctx.switchIds.includes(c.id)) add('error', 'dangling-switch', `Switch "${c.id}" does not exist`);
        if (typeof c.value !== 'boolean') add('error', 'bad-condition', 'Switch condition needs an on/off value');
        break;
      case 'variable':
        if (typeof c.id !== 'string' || c.id === '') add('warning', 'missing-param', 'Condition has no variable selected');
        else if (ctx.variableIds && !ctx.variableIds.includes(c.id)) add('error', 'dangling-variable', `Variable "${c.id}" does not exist`);
        if (!(COMPARISON_OPS as readonly unknown[]).includes(c.op)) add('error', 'bad-condition', `Unknown comparison "${String(c.op)}"`);
        if (typeof c.value !== 'number' || !Number.isFinite(c.value)) add('error', 'bad-condition', 'Variable condition needs a number');
        break;
      case 'stage':
        if (typeof c.id !== 'string' || c.id === '') add('warning', 'missing-param', 'Condition has no stage selected');
        else if (ctx.stageIds && !ctx.stageIds.includes(c.id)) add('error', 'dangling-stage', `Stage "${c.id}" does not exist`);
        if (!(COMPARISON_OPS as readonly unknown[]).includes(c.op)) add('error', 'bad-condition', `Unknown comparison "${String(c.op)}"`);
        if (typeof c.value !== 'string' || c.value === '') add('warning', 'missing-param', 'Condition has no stage value selected');
        else if (typeof c.id === 'string' && ctx.stageValues?.[c.id] && !ctx.stageValues[c.id].includes(c.value)) {
          add('error', 'dangling-stage-value', `Stage "${c.id}" has no value "${c.value}"`);
        }
        break;
      case 'selfSwitch':
        if (typeof c.key !== 'string' || c.key.trim() === '') add('error', 'bad-condition', 'Self switch needs a name');
        if (typeof c.value !== 'boolean') add('error', 'bad-condition', 'Self switch condition needs an on/off value');
        break;
      case 'var': {
        const ref = normalizeVarRef(c.ref);
        validateVarRef(c.ref, 'Condition', ctx, (severity, code, message) => add(severity, code, message));
        if (ref && !(opsOfType(ref.type) as readonly unknown[]).includes(c.op)) add('error', 'bad-condition', `A ${VAR_TYPE_LABELS[ref.type].toLowerCase()} variable cannot be compared with "${String(c.op)}"`);
        if (ref && coerceVarValue(ref.type, c.value) !== c.value) add('error', 'bad-condition', 'The value does not fit the variable\'s type');
        break;
      }
      case 'hasItem':
        if (typeof c.item !== 'string' || c.item === '') add('warning', 'missing-param', 'Condition has no item selected');
        if (typeof c.qty !== 'number' || !Number.isFinite(c.qty) || c.qty < 1) add('error', 'bad-condition', 'Item condition needs a quantity of at least 1');
        break;
      default: {
        const kind = typeof c.kind === 'string' ? c.kind : '';
        const def = findConditionDef(INSTALLED_PLUGINS, kind) ?? findScriptConditionDef(kind);
        const plugin = pluginOfName(kind);
        if (!def && kind.startsWith(SCRIPT_NODE_PREFIX)) {
          // Script nodes come from the project's scripts: the editor knows them once it has read the scripts.
          if (ctx.scriptIds) add('error', 'missing-script', `Condition "${kind}" belongs to a script or a condition that no longer exists`);
          break;
        }
        if (!def) {
          add('error', plugin ? 'plugin-missing' : 'bad-condition', plugin ? `Condition "${kind}" belongs to plugin "${plugin}", which is not installed` : `Unknown condition kind "${String(c.kind)}"`);
          break;
        }
        if (!isPluginOn((def as { plugin?: string }).plugin, ctx.enabledPlugins)) add('warning', 'plugin-off', `"${def.label}" needs the ${pluginName((def as { plugin?: string }).plugin ?? '')} plugin, which is off (it never holds)`);
        const params = { ...def.defaultParams, ...c };
        for (const field of def.params) {
          if (!isFieldVisible(field, params, def.defaultParams)) continue;
          validateField(field, params, ctx, (severity, code, message) => add(severity, code, message));
        }
      }
    }
  });
  return issues;
}

export function pluginName(id: string): string {
  return INSTALLED_PLUGINS.find((p) => p.id === id)?.name ?? id;
}

type Report = (severity: IssueSeverity, code: string, message: string) => void;

function validateTarget(value: unknown, label: string, ctx: ValidationContext, report: Report): void {
  if (value === 'self' || value === 'player' || value === 'other') return;
  if (isRecord(value) && typeof value.entity === 'string' && value.entity !== '') {
    if (ctx.entityIds && !ctx.entityIds.includes(value.entity)) {
      report('error', 'dangling-entity', `${label}: entity "${value.entity}" does not exist`);
    }
    return;
  }
  report('error', 'bad-param', `${label}: must be "self", "player", "other" or an entity`);
}

function validateField(field: FieldDef, params: Record<string, unknown>, ctx: ValidationContext, report: Report): void {
  if (field.kind === 'position') {
    if (isParamSource(params[field.key])) return validateParamSource(field, params[field.key], params, ctx, report);
    for (const k of field.keys ?? ['x', 'y']) {
      const v = params[k];
      if (typeof v !== 'number' || !Number.isFinite(v)) report('error', 'bad-param', `${field.label}: "${k}" must be a number`);
      else if (v < 0) report('warning', 'out-of-range', `${field.label}: "${k}" is negative`);
    }
    return;
  }

  const v = params[field.key];
  const empty = v === undefined || v === null || v === '' || (field.required && Array.isArray(v) && v.length === 0);
  if (empty) {
    if (field.required) report('warning', 'missing-param', `"${field.label}" is not set`);
    return;
  }

  const bad = (what: string) => report('error', 'bad-param', `${field.label}: ${what}`);

  // A value taken when the command runs (a variable, the signal's data): the source is checked, not a value.
  if (isParamSource(v)) return validateParamSource(field, v, params, ctx, report);

  if (field.multiple) {
    if (!Array.isArray(v) || v.some((x) => typeof x !== 'string')) return bad('must be a list of text values');
    if (field.kind === 'record') for (const id of v as string[]) checkRecord(field, id, ctx, report);
    return;
  }

  switch (field.kind) {
    case 'number':
      if (typeof v !== 'number' || !Number.isFinite(v)) return bad('must be a number');
      if (field.min !== undefined && v < field.min) report('warning', 'out-of-range', `${field.label}: ${v} is below the minimum ${field.min}`);
      if (field.max !== undefined && v > field.max) report('warning', 'out-of-range', `${field.label}: ${v} is above the maximum ${field.max}`);
      return;
    case 'sound':
      if (typeof v !== 'string') return bad('must be a sound');
      if (ctx.soundIds && !ctx.soundIds.includes(v)) report('warning', 'unknown-sound', `${field.label}: there is no sound "${v}" (Database › Audio)`);
      return;
    case 'boolean':
      if (typeof v !== 'boolean') bad('must be on or off');
      return;
    case 'select':
      if (typeof v !== 'string' || (field.options && !field.options.some((o) => o.value === v))) bad(`"${String(v)}" is not a valid choice`);
      return;
    case 'flags':
      if (!Array.isArray(v) || v.some((x) => !field.options?.some((o) => o.value === x))) bad('must be a list of the listed choices');
      return;
    case 'facing':
      if (!isFacing(v)) bad(`"${String(v)}" is not a direction`);
      return;
    case 'color':
      if (typeof v !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(v)) bad('must be a #rrggbb colour');
      return;
    case 'lookProfile':
      if (typeof v !== 'string') bad('must be a profile id');
      return;
    case 'inputAction':
      if (typeof v !== 'string') bad('must be an action name');
      else if (ctx.inputActions && !ctx.inputActions.includes(v.trim().toLowerCase())) report('warning', 'unknown-input-action', `${field.label}: the Input Map has no action "${v}" (Game Settings › Controls)`);
      return;
    case 'stageValue': {
      if (typeof v !== 'string') return bad('must be an id');
      const stageId = params[field.stageKey ?? 'id'];
      const known = typeof stageId === 'string' ? ctx.stageValues?.[stageId] : undefined;
      if (known && !known.includes(v)) report('error', 'dangling-stage-value', `${field.label}: stage "${String(stageId)}" has no value "${v}"`);
      return;
    }
    case 'switch':
    case 'variable':
    case 'stage':
    case 'commonEvent':
    case 'dialogue':
    case 'map':
    case 'sprite':
    case 'character': {
      if (typeof v !== 'string') return bad('must be an id');
      const lists = { switch: ctx.switchIds, variable: ctx.variableIds, stage: ctx.stageIds, commonEvent: ctx.commonIds, dialogue: ctx.dialogueIds, map: ctx.mapIds, sprite: ctx.spriteIds, character: ctx.spriteIds };
      const list = lists[field.kind];
      const code = field.kind === 'commonEvent' ? 'dangling-common' : field.kind === 'character' ? 'unknown-character' : `dangling-${field.kind}`;
      const what = field.kind === 'character' ? 'sprite' : field.kind;
      if (list && !list.includes(v)) report('error', code, `${field.label}: ${what} "${v}" does not exist`);
      return;
    }
    case 'varRef':
      validateVarRef(v, field.label, ctx, report);
      return;
    case 'varValue': {
      const ref = normalizeVarRef(params[field.refKey ?? 'ref']);
      // A list takes one item too (Add to the end, Remove the value; Set makes a list of one).
      const fits = ref?.type === 'list' ? Array.isArray(v) || varItemOf(v) !== undefined : !ref || sameVarValue(coerceVarValue(ref.type, v), v as VarValue);
      if (ref && !fits) bad(`must be ${VAR_VALUE_WORDS[ref.type]}`);
      return;
    }
    case 'clip':
      if (typeof v !== 'string') bad('must be a name');
      return; // whether it exists is checked with the whole command (validateClips)
    case 'area':
      if (typeof v !== 'string') return bad('must be an Area id');
      if (ctx.areaIds && !ctx.areaIds.includes(v)) report('error', 'dangling-area', `${field.label}: this node has no such Area any more`);
      return;
    case 'target': {
      validateTarget(v, field.label, ctx, report);
      // Set Current Camera: a node (or the player, from its scene) that has no Camera.
      const id = v === 'self' ? ctx.ownerId : isRecord(v) && typeof v.entity === 'string' ? v.entity : undefined;
      const kinds = v === 'player' ? ctx.playerComponents : id !== undefined ? ctx.entityComponents?.[id] : undefined;
      if (field.withComponent && kinds && !kinds.includes(field.withComponent)) {
        const who = v === 'player' ? 'the player (its scene)' : v === 'self' ? 'this node' : `"${id}"`;
        report('warning', 'missing-component', `${field.label}: ${who} has no ${field.withComponent} component`);
      }
      return;
    }
    case 'route':
      if (!Array.isArray(v)) return bad('must be a list of steps');
      v.forEach((s, i) => {
        if (!isRecord(s) || !(ROUTE_STEP_TYPES as readonly unknown[]).includes(s.type)) {
          report('error', 'bad-param', `${field.label}: step ${i + 1} is not a valid step`);
        } else if (['wait', 'speed'].includes(s.type as string) && (typeof s.value !== 'number' || !Number.isFinite(s.value))) {
          report('error', 'bad-param', `${field.label}: step ${i + 1} (${String(s.type)}) needs a number`);
        } else if (s.type === 'turn' && !isFacing(s.value)) {
          report('error', 'bad-param', `${field.label}: step ${i + 1} (turn) needs a direction`);
        }
      });
      return;
    case 'conditions':
      for (const issue of validateConditions(v, ctx)) report(issue.severity, issue.code, `${field.label}: ${issue.message}`);
      return;
    case 'choices':
      if (!Array.isArray(v)) bad('must be a list of options');
      return;
    case 'record':
      if (typeof v !== 'string') return bad('must be an id');
      checkRecord(field, v, ctx, report);
      return;
    case 'list':
      if (!Array.isArray(v)) return bad('must be a list');
      v.forEach((entry, i) => {
        if (!isRecord(entry)) return report('error', 'bad-param', `${field.label}: entry ${i + 1} is not an object`);
        for (const f of field.fields ?? []) validateField({ ...f, label: `${field.label} ${i + 1}: ${f.label}` }, entry, ctx, report);
      });
      return;
    case 'scriptValues':
    case 'functionArgs':
      // Its values are checked against the called method's / function's params (validateCallScript, validateGraph).
      if (!isRecord(v)) bad('must be an object');
      return;
    case 'anyValue':
      if (typeof v === 'object' && !isVarPosition(v)) bad('must be a number, on / off, text or a position');
      return;
    case 'listValue':
      if (!Array.isArray(v)) bad('must be a list');
      return;
    default:
      if (typeof v !== 'string') bad('must be text');
  }
}

/** `dangling-record`: a `record` field naming a record its collection does not have (unchecked without the ids). */
function checkRecord(field: FieldDef, id: string, ctx: ValidationContext, report: Report): void {
  const known = field.collection ? ctx.recordIds?.[field.collection] : undefined;
  if (known && id !== '' && !known.includes(id)) report('error', 'dangling-record', `${field.label}: "${id}" does not exist`);
}

/** Characters whose clips an animation command is about: its `asset`, or what its target shows; [] when that cannot be known. */
function clipCharacters(type: string, params: Record<string, unknown>, ctx: ValidationContext): string[] {
  if (type === 'changeSprite') return typeof params.asset === 'string' && params.asset !== '' ? [params.asset] : [];
  const target = params.target ?? 'self';
  if (target === 'self') return ctx.selfCharacters ?? [];
  if (isRecord(target) && typeof target.entity === 'string') {
    const character = ctx.entityCharacters?.[target.entity];
    return character ? [character] : [];
  }
  return []; // the player (its outfit can change) and anything unresolvable stay unchecked
}

/** `unknown-clip` and `wait-on-looping-clip` of changeSprite / playAnimation. Silent when the characters are not known. */
function validateClips(type: string, params: Record<string, unknown>, ctx: ValidationContext, report: Report): void {
  const clip = params.animation;
  if (typeof clip !== 'string' || clip === '' || !ctx.characterClips) return;
  const known = clipCharacters(type, params, ctx).filter((c) => ctx.characterClips?.[c]);
  if (known.length === 0) return;
  const having = known.filter((c) => ctx.characterClips?.[c]?.[clip]);
  if (having.length === 0) {
    const owner = known.length === 1 ? `sprite "${known[0]}" has` : 'none of the sprites it can show has';
    const have = known.length === 1 ? Object.keys(ctx.characterClips[known[0]] ?? {}) : [];
    report('warning', 'unknown-clip', `Animation "${clip}": ${owner} no such animation${have.length > 0 ? ` (it has: ${have.join(', ')})` : ''}`);
    return;
  }
  const waits = type === 'playAnimation' && params.wait === true;
  if (waits && (params.then === 'loop' || having.every((c) => ctx.characterClips?.[c]?.[clip]?.loop))) {
    report('warning', 'wait-on-looping-clip', `Animation "${clip}" repeats forever, so waiting until it finishes would never end`);
  }
}

/** The script a Call Script will call: the autoload's, else the target node's (null when it cannot be known: the player, Other). */
export function calledScriptId(
  params: Record<string, unknown>,
  ownerId: string,
  entityScripts: Record<string, string> | undefined,
  autoloads: readonly { name: string; script: string }[],
): string | null {
  const autoload = typeof params.autoload === 'string' ? params.autoload.trim() : '';
  if (autoload) return autoloads.find((a) => a.name === autoload)?.script ?? null;
  const target = params.target;
  if (target === undefined || target === 'self') return entityScripts?.[ownerId] ?? null;
  if (isRecord(target) && typeof target.entity === 'string') return entityScripts?.[target.entity] ?? null;
  return null;
}

/** Call Script: the method exists on the script it calls, its declared params get values of their kind, a plain method is not given more arguments than it takes. */
function validateCallScript(params: Record<string, unknown>, ctx: ValidationContext, cs: CallScriptContext, report: (severity: IssueSeverity, code: string, message: string) => void): void {
  const method = typeof params.method === 'string' ? params.method.trim() : '';
  const autoload = typeof params.autoload === 'string' ? params.autoload.trim() : '';
  if (autoload && !cs.autoloads.some((a) => a.name === autoload)) return report('error', 'missing-autoload', `Autoload "${autoload}" does not exist`);
  const scriptId = calledScriptId(params, cs.ownerId, cs.entityScripts, cs.autoloads);
  if (!method || !scriptId) return;
  const methods = cs.methods[scriptId];
  if (!methods) return;
  const m = methods.find((x) => x.name === method);
  if (!m) return report('error', 'missing-method', `The script "${scriptId}" has no method "${method}"`);
  const args = Array.isArray(params.args) ? params.args : [];
  if (m.fields) {
    const values = isRecord(params.values) ? params.values : {};
    for (const f of m.fields) {
      const v = values[f.key];
      if (v === undefined || v === null || v === '') {
        if (f.required) report('warning', 'missing-param', `${m.name}: "${f.label}" is not set`);
        continue;
      }
      validateField(f, values, ctx, report);
    }
    for (const key of Object.keys(values)) {
      if (!m.fields.some((f) => f.key === key)) report('warning', 'unknown-param', `${m.name} has no parameter "${key}" (it is ignored)`);
    }
  } else if (args.length > m.params.length) {
    report('warning', 'extra-args', `${m.name}(${m.params.join(', ')}) takes ${m.params.length} argument${m.params.length === 1 ? '' : 's'}, ${args.length} are given`);
  }
}

/**
 * Validates one command's type and parameters (shared by command trees and event graphs). Returns
 * false when the type is unknown, in which case nothing else can be checked.
 */
export function validateCommandParams(
  cmd: { type?: unknown; params?: unknown },
  ctx: ValidationContext,
  report: (severity: IssueSeverity, code: string, message: string) => void,
): boolean {
  const d = typeof cmd.type === 'string' ? getCommandDef(cmd.type) : undefined;
  if (!d) {
    const plugin = typeof cmd.type === 'string' ? pluginOfName(cmd.type) : undefined;
    if (typeof cmd.type === 'string' && cmd.type.startsWith(SCRIPT_NODE_PREFIX)) {
      // A script's graph node: known only while the scripts are read (the editor); without a list nothing is said.
      if (ctx.scriptIds) report('error', 'missing-script', `Node "${cmd.type}" belongs to a script or a node that no longer exists`);
    } else if (plugin) report('error', 'plugin-missing', `Command "${String(cmd.type)}" belongs to plugin "${plugin}", which is not installed`);
    else report('error', 'unknown-command', `Unknown command type "${String(cmd.type)}"`);
    return false;
  }
  const params = isRecord(cmd.params) ? cmd.params : {};
  if (!isRecord(cmd.params)) report('error', 'bad-param', 'Command params must be an object');
  if (!isPluginOn(d.plugin, ctx.enabledPlugins)) {
    report('warning', 'plugin-off', `"${d.label}" needs the ${pluginName(d.plugin ?? '')} plugin, which is off in this project (the game skips it)`);
  }

  for (const field of d.params) {
    if (!isFieldVisible(field, params, d.defaultParams)) continue;
    // An event node's params are read when it starts, not when a command runs: nothing resolves a source there.
    if (d.entry && isParamSource(params[field.key])) {
      report('error', 'bad-param', `${field.label}: an event node takes a plain value (not a variable or the signal's data)`);
      continue;
    }
    validateField(field, params, ctx, report);
  }

  if (cmd.type === 'callScript' && ctx.callScript) validateCallScript(params, ctx, ctx.callScript, report);

  if (cmd.type === 'showChoices') {
    const options = Array.isArray(params.options) ? params.options : [];
    if (options.length === 0) report('error', 'empty-choices', 'Show Choices needs at least one option');
    const optionIds = new Set<string>();
    options.forEach((o, i) => {
      const opt = o as Partial<ChoiceOption>;
      if (!isRecord(o) || typeof opt.id !== 'string' || opt.id === '') report('error', 'bad-choice', `Option ${i + 1} has no id`);
      else if (optionIds.has(opt.id)) report('error', 'bad-choice', `Option id "${opt.id}" is used more than once`);
      else optionIds.add(opt.id);
      if (isRecord(o) && (typeof opt.label !== 'string' || opt.label.trim() === '')) report('warning', 'missing-param', `Option ${i + 1} has no label`);
    });
  }

  if (cmd.type === 'warp' && typeof params.map === 'string') {
    const size = ctx.mapSizes?.[params.map];
    const { x, y } = params;
    if (size && typeof x === 'number' && typeof y === 'number') {
      if (params.free === true) {
        // A free warp is in pixels; the map's bottom and right edge count as inside (feet stand on the tile edge).
        const w = size.width * TILE_SIZE;
        const h = size.height * TILE_SIZE;
        if (x < 0 || y < 0 || x > w || y > h) report('error', 'warp-out-of-bounds', `Position (${x}, ${y}) px is outside the map (${w}×${h} px)`);
      } else if (x < 0 || y < 0 || x >= size.width || y >= size.height) {
        report('error', 'warp-out-of-bounds', `Tile (${x}, ${y}) is outside the map (${size.width}×${size.height} tiles)`);
      }
    }
  }

  if (cmd.type === 'changeSprite' || cmd.type === 'playAnimation') validateClips(cmd.type, params, ctx, report);

  if (cmd.type === 'conditional' && Array.isArray(params.conditions) && params.conditions.length === 0) {
    report('warning', 'missing-param', 'Conditional Branch has no conditions (it always takes the Then branch)');
  }

  if (cmd.type === 'branchStage' && typeof params.id === 'string' && Array.isArray(params.cases)) {
    const known = ctx.stageValues?.[params.id];
    if (known) {
      for (const c of params.cases) {
        if (typeof c === 'string' && !known.includes(c)) report('error', 'dangling-stage-value', `Values: stage "${params.id}" has no value "${c}"`);
      }
    }
  }
  return true;
}

/**
 * Validates a command tree. Never throws. Unset required parameters are warnings (the author has not
 * finished yet); wrong types, unknown commands, dangling references and structural problems are errors.
 */
export function validateCommands(commands: Command[], ctx: ValidationContext = {}): CommandIssue[] {
  const issues: CommandIssue[] = [];
  const seen = new Set<string>();

  const visitList = (list: unknown, path: (string | number)[], inLoop: boolean): void => {
    if (!Array.isArray(list)) return;
    list.forEach((raw, index) => {
      const here = [...path, index];
      const cmd = raw as Command;
      const id = isRecord(raw) && typeof raw.id === 'string' ? raw.id : '';
      const report: Report = (severity, code, message) => issues.push({ commandId: id, path: here, severity, message, code });

      if (!isRecord(raw)) {
        report('error', 'bad-command', 'Command is not an object');
        return;
      }
      if (!id) report('error', 'missing-id', 'Command has no id');
      else if (seen.has(id)) report('error', 'duplicate-command-id', `Command id "${id}" is used more than once`);
      else seen.add(id);

      if (!validateCommandParams(cmd, ctx, report)) return;
      const params = isRecord(cmd.params) ? cmd.params : {};

      if (cmd.type === 'breakLoop' && !inLoop) report('error', 'break-outside-loop', 'Break Loop can only be used inside a Loop');

      if (cmd.branches !== undefined) {
        if (!isRecord(cmd.branches)) {
          report('error', 'bad-branches', 'Command branches must be an object');
        } else {
          const valid = new Set(getBranchDefs({ type: cmd.type, params }).map((b) => b.id));
          for (const [bid, sub] of Object.entries(cmd.branches)) {
            if (!Array.isArray(sub)) {
              report('error', 'bad-branches', `Branch "${bid}" must be a list of commands`);
              continue;
            }
            if (!valid.has(bid)) {
              report('warning', 'orphan-branch', `Branch "${bid}" no longer exists on this command${sub.length ? ` (its ${sub.length} command(s) never run)` : ''}`);
              continue;
            }
            visitList(sub, [...here, bid], inLoop || cmd.type === 'loop');
          }
        }
      }
    });
  };

  visitList(commands, [], false);
  return issues;
}

/**
 * A variable reference: it needs a name; a game variable must exist in the database (bools = switches, numbers =
 * variables, stages = stages; texts are not listed, so not checked) and another node must exist.
 */
/** A param that takes its value when the command runs (shared/engine/paramSources.ts): the field can take one, the variable exists and fits. */
function validateParamSource(field: FieldDef, v: unknown, params: Record<string, unknown>, ctx: ValidationContext, report: Report): void {
  if (!canBindField(field)) return report('error', 'bad-param', `${field.label}: cannot take its value from a variable or a signal`);
  const source = paramSourceOf(v);
  if (!source) return report('warning', 'missing-param', `${field.label}: ${isRecord(v) && '$var' in v ? 'no variable picked' : 'no data field named'}`);
  if (!('$var' in source)) return;
  validateVarRef(source.$var, field.label, ctx, report);
  const fits = varTypesForField(field.kind, normalizeVarRef(params[field.refKey ?? 'ref'])?.type);
  if (fits && !fits.includes(source.$var.type)) {
    report('warning', 'source-type', `${field.label}: takes ${fits[0] === 'bool' ? 'on / off' : 'a number'}, but "${source.$var.name}" is ${VAR_TYPE_LABELS[source.$var.type].toLowerCase()}`);
  }
}

function validateVarRef(v: unknown, label: string, ctx: ValidationContext, report: Report): void {
  const ref = normalizeVarRef(v);
  if (!ref) return report('warning', 'missing-param', `${label}: no variable picked`);
  if (ref.scope === 'game') {
    const lists: Partial<Record<VarType, string[] | undefined>> = { bool: ctx.switchIds, number: ctx.variableIds, stage: ctx.stageIds };
    const list = lists[ref.type];
    if (list && !list.includes(ref.name)) report('error', 'dangling-var', `${label}: game variable "${ref.name}" does not exist`);
  } else if (ref.scope === 'node' && ref.node && ctx.entityIds && !ctx.entityIds.includes(ref.node)) {
    report('error', 'dangling-var', `${label}: the node of "${ref.name}" is no longer on the map`);
  }
}
