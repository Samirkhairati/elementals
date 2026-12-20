// Event nodes ("When ..."): the nodes of an event graph that start runs. A state's graph may hold any number of them, each
// with its own settings; the game's TriggerSystem decides when each one fires and the run follows its `next` wire. They are
// catalog entries like commands (`entry: true`, category `when`), so the palette, the node forms, summaries and validation
// treat them like any node, and a plugin can declare its own (namespaced) and fire them from its game part.
//
// Areas detect, bodies collide: the event nodes about places (interact, enter, exit, while inside, near) look at the
// entity's Area nodes only, never at its StaticBody; On Bump is the one about the body.
//
// Schema 10 turns a schema 9 state's `trigger` and its settings into one event node in place of its `start` node
// (`triggerToEventNode`). Pure; used by the editor, the game and the migration.

import type { CommandDef, EventTrigger, FieldDef, GraphNode } from './types.ts';
import { DEFAULT_INTERACT_RANGE, DEFAULT_NEAR_RANGE, DEFAULT_TIMER_SECONDS, MAX_TRIGGER_RANGE, TRIGGER_BLOCKS_BY_DEFAULT } from './constants.ts';
import { deterministicId } from './ids.ts';
import { cloneJson, isRecord } from './util.ts';
import { actionLabel } from '../inputMap.ts';

/** Who an event node about a place reacts to. */
export type EventWho = 'player' | 'character' | 'any' | 'group';

/** What On Input listens to: an action of the Input Map (Game Settings › Controls; the built-in ones or the author's own). */
export type EventInput = string;

// ── fields ──────────────────────────────────────────────────────────────────────────────────────

function opts(...pairs: [string, string][]): { label: string; value: string }[] {
  return pairs.map(([value, label]) => ({ label, value }));
}

const str = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v : fallback);
const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

const AREA_FIELD: FieldDef = {
  key: 'area',
  label: 'Area',
  kind: 'area',
  help: 'Which of this node\'s Areas it is about. Any = all of them. Without an Area the node cannot be stepped on or talked to: add an Area node (Add Child Node › Area).',
};
const WHO_FIELD: FieldDef = {
  key: 'who',
  label: 'Who',
  kind: 'select',
  options: opts(['player', 'The player'], ['character', 'Another character (NPC)'], ['any', 'The player or a character'], ['group', 'Someone in a group']),
  help: 'Whose steps count. A character is anything that walks (an NPC, a pushed boulder), but never this node itself.',
};
const GROUP_FIELD: FieldDef = {
  key: 'group',
  label: 'Group',
  kind: 'group',
  visibleWhen: { key: 'who', in: ['group'] },
  required: true,
  help: 'Only nodes in this group count (Properties › Groups of a node).',
};
const BLOCKS_FIELD: FieldDef = {
  key: 'blocks',
  label: 'Lock the player',
  kind: 'boolean',
  help: 'On: a cutscene: the player cannot move while it runs, and only one such run happens at a time. Off: it runs in the background, beside everything else.',
};
const PRIORITY_FIELD: FieldDef = {
  key: 'priority',
  label: 'Priority',
  kind: 'number',
  step: 1,
  help: 'When several event nodes could start from the same thing (one key press, one step), the highest priority wins, then the nearest.',
};
const INTERVAL_FIELD: FieldDef = { key: 'interval', label: 'Every', kind: 'number', min: 0.1, step: 0.5, unit: 's' };

// ── sides ───────────────────────────────────────────────────────────────────────────────────────

/** A side of a node: where someone stands, comes from or leaves by (`down` = below it). */
export type EventSide = 'up' | 'down' | 'left' | 'right';
const SIDE_NAMES: Record<EventSide, [string, string]> = { up: ['above', 'the top'], down: ['below', 'the bottom'], left: ['the left', 'the left'], right: ['the right', 'the right'] };
const isSide = (v: unknown): v is EventSide => v === 'up' || v === 'down' || v === 'left' || v === 'right';

/** "From sides" of On Interact / On Bump, "Coming from" of On Enter, "Leaving by" of On Exit: none picked = any. */
function sidesField(label: string, help: string): FieldDef {
  return { key: 'sides', label, kind: 'flags', options: opts(['up', 'Above'], ['down', 'Below'], ['left', 'Left'], ['right', 'Right']), help };
}

/** The sides an event node is limited to ([] = any): its `sides`, or the one `side` On Interact had before. */
export function eventSides(params: Readonly<Record<string, unknown>>): EventSide[] {
  if (Array.isArray(params.sides)) return params.sides.filter(isSide);
  return isSide(params.side) ? [params.side] : [];
}

/** The way someone on `side` of a node faces when they look at it, walk into it or step in from there (below it = up). */
export const FACING_FROM_SIDE: Record<EventSide, 'up' | 'down' | 'left' | 'right'> = { down: 'up', up: 'down', left: 'right', right: 'left' };

/** Whether an event node limited to some sides lets someone facing / moving `toward` it set it off ([] = any side). */
export function sideAllows(params: Readonly<Record<string, unknown>>, toward: string): boolean {
  const sides = eventSides(params);
  return sides.length === 0 || sides.some((s) => FACING_FROM_SIDE[s] === toward);
}

/** The way a step from `from` to `to` went (the larger move of the two), or null when it did not move. */
export function stepDirection(from: { col: number; row: number }, to: { col: number; row: number }): 'up' | 'down' | 'left' | 'right' | null {
  const dc = to.col - from.col;
  const dr = to.row - from.row;
  if (dc === 0 && dr === 0) return null;
  if (Math.abs(dr) >= Math.abs(dc)) return dr < 0 ? 'up' : 'down';
  return dc < 0 ? 'left' : 'right';
}

/** Whether On Exit limited to some sides lets a step going `way` out of it set it off (walking down = out by the bottom). */
export function exitSideAllows(params: Readonly<Record<string, unknown>>, way: string | null): boolean {
  const sides = eventSides(params);
  return sides.length === 0 || (way !== null && (sides as string[]).includes(way));
}

const sidesText = (p: Record<string, unknown>, word: 'from' | 'by'): string => {
  const sides = eventSides(p);
  return sides.length === 0 ? '' : `${word} ${sides.map((s) => SIDE_NAMES[s][word === 'by' ? 1 : 0]).join(' / ')}`;
};
const sidesSuffix = (p: Record<string, unknown>, word: 'from' | 'by'): string => {
  const t = sidesText(p, word);
  return t ? ` ${t}` : '';
};

function entry(d: Omit<CommandDef, 'category' | 'entry' | 'status'>): CommandDef {
  return { ...d, category: 'when', entry: true, status: 'implemented' };
}

const whoText = (p: Record<string, unknown>): string => {
  switch (p.who) {
    case 'character':
      return 'A character';
    case 'any':
      return 'Someone';
    case 'group':
      return str(p.group) ? `Someone in "${str(p.group)}"` : 'Someone in (no group)';
    default:
      return 'The player';
  }
};
const areaText = (p: Record<string, unknown>): string => (str(p.area) ? ' (one Area)' : '');

// ── the catalog ─────────────────────────────────────────────────────────────────────────────────

/** The engine's event nodes, in palette order. */
export const EVENT_NODE_DEFS: Record<string, CommandDef> = {
  onInteract: entry({
    type: 'onInteract',
    label: 'On Interact',
    description: 'The player presses the action key at one of its Areas: standing on it, next to it, or within reach straight ahead. For NPCs, signs and chests.',
    icon: 'hand',
    params: [
      AREA_FIELD,
      { key: 'range', label: 'Reach', kind: 'number', min: 1, max: MAX_TRIGGER_RANGE, step: 1, unit: 'tiles', help: 'How far away the player can be, straight ahead, and still use it. 1 = right next to it.' },
      { key: 'mustFace', label: 'Only when facing it', kind: 'boolean', help: 'Off: the player can also use it from a side tile without facing it. On: only by facing it.' },
      sidesField('From sides', 'Only when the player stands on one of these sides of it, facing it (straight ahead, not from a side tile), like a sign you can read only from the front. None picked = any side.'),
      { key: 'face', label: 'Turn to the player', kind: 'boolean', help: 'A solid node (an NPC) turns to face the player before the run starts.' },
      BLOCKS_FIELD,
      PRIORITY_FIELD,
    ],
    defaultParams: { area: '', range: DEFAULT_INTERACT_RANGE, mustFace: false, sides: [], face: true, blocks: true, priority: 0 },
    summarize: (p) => {
      const bits = [num(p.range, 1) > 1 ? `reach ${num(p.range, 1)}` : '', p.mustFace === true ? 'facing it' : '', sidesText(p, 'from')].filter(Boolean);
      return `Player interacts${areaText(p)}${bits.length ? ` (${bits.join(', ')})` : ''}`;
    },
  }),
  onEnter: entry({
    type: 'onEnter',
    label: 'On Enter',
    description: 'Someone steps into one of its Areas. For trigger zones, tall grass, teleport tiles and doors you walk through.',
    icon: 'log-in',
    params: [AREA_FIELD, WHO_FIELD, GROUP_FIELD, sidesField('Coming from', 'Only when they step in from these sides (from below = walking up into it). None picked = from anywhere.'), BLOCKS_FIELD, PRIORITY_FIELD],
    defaultParams: { area: '', who: 'player', group: '', sides: [], blocks: true, priority: 0 },
    summarize: (p) => `${whoText(p)} steps in${areaText(p)}${sidesSuffix(p, 'from')}`,
  }),
  onExit: entry({
    type: 'onExit',
    label: 'On Exit',
    description: 'Someone steps out of one of its Areas. For a door that closes behind the player, or leaving a region.',
    icon: 'log-out',
    params: [AREA_FIELD, WHO_FIELD, GROUP_FIELD, sidesField('Leaving by', 'Only when they step out through these sides (by the bottom = walking down out of it). None picked = any way out.'), BLOCKS_FIELD, PRIORITY_FIELD],
    defaultParams: { area: '', who: 'player', group: '', sides: [], blocks: true, priority: 0 },
    summarize: (p) => `${whoText(p)} steps out${areaText(p)}${sidesSuffix(p, 'by')}`,
  }),
  whileInside: entry({
    type: 'whileInside',
    label: 'While Inside',
    description: 'Someone steps into one of its Areas, then again every few seconds while they stay. For a poison swamp or a healing spring.',
    icon: 'hourglass',
    params: [AREA_FIELD, WHO_FIELD, GROUP_FIELD, { ...INTERVAL_FIELD, help: 'Seconds between two runs while someone stays inside.' }, BLOCKS_FIELD, PRIORITY_FIELD],
    defaultParams: { area: '', who: 'player', group: '', interval: DEFAULT_TIMER_SECONDS, blocks: false, priority: 0 },
    summarize: (p) => `${whoText(p)} is inside${areaText(p)}, every ${num(p.interval, DEFAULT_TIMER_SECONDS)} s`,
  }),
  onNear: entry({
    type: 'onNear',
    label: 'On Near',
    description: 'The player comes within a number of tiles of its Areas (a square around them). Once per approach. For a guard who notices the player.',
    icon: 'radar',
    params: [
      { key: 'range', label: 'Distance', kind: 'number', min: 1, max: MAX_TRIGGER_RANGE, step: 1, unit: 'tiles', help: 'How many tiles from its Areas the player must come.' },
      { key: 'lineOfSight', label: 'Needs a line of sight', kind: 'boolean', help: 'Solid things between the player and it hide the player.' },
      BLOCKS_FIELD,
      PRIORITY_FIELD,
    ],
    defaultParams: { range: DEFAULT_NEAR_RANGE, lineOfSight: false, blocks: false, priority: 0 },
    summarize: (p) => `Player within ${num(p.range, DEFAULT_NEAR_RANGE)} tiles${p.lineOfSight === true ? ', in sight' : ''}`,
  }),
  onBump: entry({
    type: 'onBump',
    label: 'On Bump',
    description: 'Someone walks into its body (its StaticBody) and is stopped by it. For a door you walk into, or a boulder you push against.',
    icon: 'brick-wall',
    params: [WHO_FIELD, GROUP_FIELD, sidesField('From sides', 'Only when they walk into it from these sides (from below = walking up into it). None picked = any side.'), BLOCKS_FIELD, PRIORITY_FIELD],
    defaultParams: { who: 'player', group: '', sides: [], blocks: true, priority: 0 },
    summarize: (p) => `${whoText(p)} walks into it${sidesSuffix(p, 'from')}`,
  }),
  onTimer: entry({
    type: 'onTimer',
    label: 'On Timer',
    description: 'Every few seconds while the state is active, or once after that time. The count starts again whenever the state changes.',
    icon: 'timer',
    params: [
      { ...INTERVAL_FIELD, label: 'After', help: 'Seconds until it runs (and between two runs when it repeats).' },
      { key: 'repeat', label: 'Repeat', kind: 'boolean', help: 'On: again and again. Off: once per time the state becomes active.' },
      BLOCKS_FIELD,
    ],
    defaultParams: { interval: DEFAULT_TIMER_SECONDS, repeat: true, blocks: false },
    summarize: (p) => (p.repeat === false ? `Once, after ${num(p.interval, DEFAULT_TIMER_SECONDS)} s` : `Every ${num(p.interval, DEFAULT_TIMER_SECONDS)} s`),
  }),
  onInput: entry({
    type: 'onInput',
    label: 'On Input',
    description: 'The player presses a key of an action of the Input Map while the state is active, wherever they stand.',
    icon: 'keyboard',
    params: [
      { key: 'input', label: 'Action', kind: 'inputAction', help: 'An action of the Input Map (Game Settings › Controls): action, cancel, a direction... or one you added there (jump). Pressed while the player can move (not during a cutscene or a dialogue).' },
      BLOCKS_FIELD,
    ],
    defaultParams: { input: 'action', blocks: true },
    summarize: (p) => `Player presses ${actionLabel(entryInput({ type: 'onInput', params: p }))}`,
  }),
  onAnimation: entry({
    type: 'onAnimation',
    label: 'On Animation',
    description: 'Its AnimatedSprite finishes an animation, or shows one frame of it. For a sword hit on its third frame, or a door that is fully open.',
    icon: 'film',
    params: [
      { key: 'clip', label: 'Animation', kind: 'clip', help: 'Which animation. Empty = any of them.' },
      { key: 'when', label: 'When', kind: 'select', options: opts(['finished', 'It finishes'], ['frame', 'It shows a frame']) },
      { key: 'frame', label: 'Frame', kind: 'number', min: 0, step: 1, visibleWhen: { key: 'when', in: ['frame'] }, help: 'Counted from 0, the first frame of the animation.' },
      BLOCKS_FIELD,
    ],
    defaultParams: { clip: '', when: 'finished', frame: 0, blocks: false },
    summarize: (p) => {
      const clip = str(p.clip) ? `"${str(p.clip)}"` : 'an animation';
      return p.when === 'frame' ? `${clip} shows frame ${num(p.frame, 0)}` : `${clip} finishes`;
    },
  }),
  onGameState: entry({
    type: 'onGameState',
    label: 'On Game State',
    description: 'The conditions become true while the state is active: a switch turns on, a quest reaches a stage, the player gets an item.',
    icon: 'flag',
    params: [{ key: 'conditions', label: 'Conditions', kind: 'conditions', required: true, help: 'It fires when all of them hold after one of them did not.' }, BLOCKS_FIELD],
    defaultParams: { conditions: [], blocks: true },
    summarize: (p) => {
      const n = Array.isArray(p.conditions) ? p.conditions.length : 0;
      return n === 0 ? 'Conditions become true (none yet)' : `${n} condition${n === 1 ? '' : 's'} become${n === 1 ? 's' : ''} true`;
    },
  }),
  onActivated: entry({
    type: 'onActivated',
    label: 'On Activated',
    description: 'Once, as soon as the state becomes active (a switch turned it on, or the map loaded with it active).',
    icon: 'power',
    params: [
      { key: 'repeat', label: 'Again whenever it ends', kind: 'boolean', help: 'Old autorun / parallel events: it starts again whenever it has finished, for as long as the state is active. To repeat, wire the last node back instead.' },
      BLOCKS_FIELD,
    ],
    defaultParams: { repeat: false, blocks: true },
    summarize: (p) => (p.repeat === true ? 'State is active (repeats)' : 'State becomes active'),
  }),
  onMapEnter: entry({
    type: 'onMapEnter',
    label: 'On Map Enter',
    description: 'Once, when the map has been loaded and the player has arrived. For intro scenes and for setting the map up.',
    icon: 'map-pin',
    params: [BLOCKS_FIELD],
    defaultParams: { blocks: true },
    summarize: () => 'Map is entered',
  }),
  onMapLeave: entry({
    type: 'onMapLeave',
    label: 'On Map Leave',
    description: 'Just before the player leaves the map by a warp; the warp waits until it has finished.',
    icon: 'door-open',
    params: [BLOCKS_FIELD],
    defaultParams: { blocks: true },
    summarize: () => 'Map is left',
  }),
  onSignal: entry({
    type: 'onSignal',
    label: 'On Signal',
    description: 'A signal is sent: one an Emit Signal command sends, or a built-in one of another node (body_entered, interacted, bumped, spotted ...). A lever can open a door elsewhere.',
    icon: 'radio-tower',
    params: [
      { key: 'signal', label: 'Signal', kind: 'signal', required: true, help: 'The signal\'s name.' },
      { key: 'from', label: 'From', kind: 'signalSender', help: 'Who must send it: anyone, this node, or one node of the map (or one of its Areas).' },
      BLOCKS_FIELD,
      PRIORITY_FIELD,
    ],
    defaultParams: { signal: '', from: '', blocks: true, priority: 0 },
    summarize: (p) => `Signal "${str(p.signal) || '(none)'}"${str(p.from) === 'self' ? ' from itself' : str(p.from) ? ' from one node' : ''}`,
  }),
  onSpotted: entry({
    type: 'onSpotted',
    label: 'On Spotted',
    description: 'Its Sight sees the player come into view (or lose them). For a trainer who walks up to the player, a guard who sends them back.',
    icon: 'scan-eye',
    params: [
      { key: 'when', label: 'When', kind: 'select', options: opts(['spotted', 'The player comes into sight'], ['lost', 'The player goes out of sight']), help: 'Needs a Sight node (Add Child Node › Sight): how far and how wide it sees is set there.' },
      BLOCKS_FIELD,
      PRIORITY_FIELD,
    ],
    defaultParams: { when: 'spotted', blocks: true, priority: 0 },
    summarize: (p) => (p.when === 'lost' ? 'Player goes out of sight' : 'Player is spotted'),
  }),
  onAreaEntered: entry({
    type: 'onAreaEntered',
    label: 'On Area Entered',
    description: 'Another node\'s Area comes to touch one of its Areas, by either of them moving. For a spell that hits an enemy, or a boulder rolled onto a switch.',
    icon: 'layers-2',
    params: [AREA_FIELD, { ...WHO_FIELD, help: 'Whose Area counts: the player\'s, a character\'s (anything that moves), anyone\'s, or only nodes in a group. Never this node\'s own Areas.' }, GROUP_FIELD, BLOCKS_FIELD, PRIORITY_FIELD],
    defaultParams: { area: '', who: 'any', group: '', blocks: false, priority: 0 },
    summarize: (p) => `${whoText(p)}'s Area touches it${areaText(p)}`,
  }),
  onAreaExited: entry({
    type: 'onAreaExited',
    label: 'On Area Exited',
    description: 'Another node\'s Area stops touching its Areas. For a pressure plate that rises again when the boulder is pushed off.',
    icon: 'layers-2',
    params: [AREA_FIELD, { ...WHO_FIELD, help: 'Whose Area counts (never this node\'s own).' }, GROUP_FIELD, BLOCKS_FIELD, PRIORITY_FIELD],
    defaultParams: { area: '', who: 'any', group: '', blocks: false, priority: 0 },
    summarize: (p) => `${whoText(p)}'s Area stops touching it${areaText(p)}`,
  }),
  onTerrain: entry({
    type: 'onTerrain',
    label: 'On Terrain',
    description: 'Someone steps on a tile of a terrain kind (tall grass, ice, sand...), wherever it is painted. A tile\'s kind is its `ground` custom data (Database › Tilesets › Select or Paint), or the name an old Terrain node gives it.',
    icon: 'mountain',
    params: [
      { key: 'terrain', label: 'Terrain', kind: 'terrain', required: true, help: 'The name of a terrain kind: the `ground` data of the tiles (Database › Tilesets), or a kind named on an old Terrain node.' },
      {
        key: 'when',
        label: 'When',
        kind: 'select',
        options: opts(['step', 'Every step onto it'], ['enter', 'Stepping onto it from other ground'], ['exit', 'Stepping off it']),
        help: 'Every step: tall grass rustles at each step. Onto it / off it: once as the walker comes onto that ground or leaves it.',
      },
      WHO_FIELD,
      GROUP_FIELD,
      BLOCKS_FIELD,
      PRIORITY_FIELD,
    ],
    defaultParams: { terrain: '', when: 'step', who: 'player', group: '', blocks: false, priority: 0 },
    summarize: (p) => {
      const name = str(p.terrain) ? `"${str(p.terrain)}"` : '(no terrain)';
      return p.when === 'exit' ? `${whoText(p)} steps off ${name}` : p.when === 'enter' ? `${whoText(p)} steps onto ${name}` : `${whoText(p)} walks on ${name}`;
    },
  }),
};

export const EVENT_NODE_TYPES: readonly string[] = Object.keys(EVENT_NODE_DEFS);

/** Event nodes that are about the node's Areas: without an Area they never fire. */
export const AREA_EVENT_TYPES: readonly string[] = ['onInteract', 'onEnter', 'onExit', 'whileInside', 'onNear', 'onAreaEntered', 'onAreaExited'];

/** What a new state's graph starts with. */
export const DEFAULT_EVENT_NODE = 'onInteract';

// ── reading an event node's settings ────────────────────────────────────────────────────────────

type NodeLike = Pick<GraphNode, 'type' | 'params'>;
const params = (n: NodeLike): Record<string, unknown> => (isRecord(n.params) ? n.params : {});

/** Whether a run from this event node locks the player (its `blocks`, else the kind's default, else true). */
export function entryBlocks(node: NodeLike): boolean {
  const v = params(node).blocks;
  if (typeof v === 'boolean') return v;
  const d = EVENT_NODE_DEFS[node.type]?.defaultParams.blocks;
  return typeof d === 'boolean' ? d : true;
}

export function entryPriority(node: NodeLike): number {
  return num(params(node).priority, 0);
}

/** A whole number of tiles between 1 and `MAX_TRIGGER_RANGE`; `fallback` for anything that is not a number. */
function tiles(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(MAX_TRIGGER_RANGE, Math.max(1, Math.round(v))) : fallback;
}

/** Tiles reached by On Interact (default 1) or On Near (default 4). */
export function entryRange(node: NodeLike): number {
  return tiles(params(node).range, node.type === 'onNear' ? DEFAULT_NEAR_RANGE : DEFAULT_INTERACT_RANGE);
}

/** Seconds of On Timer / While Inside (default 1, never 0 or less). */
export function entryInterval(node: NodeLike): number {
  const v = params(node).interval;
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : DEFAULT_TIMER_SECONDS;
}

export function entryWho(node: NodeLike): EventWho {
  const v = params(node).who;
  return v === 'character' || v === 'any' || v === 'group' ? v : 'player';
}

/** The Area node id an event node is about ('' = any of the node's Areas). */
export function entryArea(node: NodeLike): string {
  return str(params(node).area);
}

/** The action of the Input Map an On Input node listens to (lower case; missing = action). */
export function entryInput(node: NodeLike): EventInput {
  return str(params(node).input).trim().toLowerCase() || 'action';
}

export function entryGroup(node: NodeLike): string {
  return str(params(node).group).trim();
}

// ── schema 9 -> 10 ──────────────────────────────────────────────────────────────────────────────

/** The event node each schema 9 start kind becomes. */
export const TRIGGER_EVENT_NODE: Record<EventTrigger, string> = {
  interact: 'onInteract',
  playerEnter: 'onEnter',
  playerLeave: 'onExit',
  playerNear: 'onNear',
  eventEnter: 'onEnter',
  eventLeave: 'onExit',
  onActive: 'onActivated',
  timer: 'onTimer',
  mapEnter: 'onMapEnter',
  mapLeave: 'onMapLeave',
  signal: 'onSignal',
};

const LEGACY_STATE_KEYS = ['trigger', 'blocks', 'faceOnInteract', 'range', 'mustFace', 'lineOfSight', 'interval', 'signal', 'signalFrom', 'priority', 'repeat'];

/** A schema 9 state: one that still carries its `trigger` (or any of its settings). */
export function isLegacyTriggerState(state: unknown): state is Record<string, unknown> {
  return isRecord(state) && LEGACY_STATE_KEYS.some((k) => Object.hasOwn(state, k));
}

function isTrigger(v: unknown): v is EventTrigger {
  return typeof v === 'string' && Object.hasOwn(TRIGGER_EVENT_NODE, v);
}

/** The settings of the event node a schema 9 state's trigger becomes. */
function eventNodeParams(state: Record<string, unknown>, trigger: EventTrigger): Record<string, unknown> {
  const blocks = typeof state.blocks === 'boolean' ? state.blocks : TRIGGER_BLOCKS_BY_DEFAULT[trigger];
  const priority = num(state.priority, 0);
  switch (trigger) {
    case 'interact':
      return { area: '', range: tiles(state.range, DEFAULT_INTERACT_RANGE), mustFace: state.mustFace === true, sides: [], face: state.faceOnInteract !== false, blocks, priority };
    case 'playerEnter':
    case 'playerLeave':
      return { area: '', who: 'player', group: '', blocks, priority };
    case 'eventEnter':
    case 'eventLeave':
      return { area: '', who: 'character', group: '', blocks, priority };
    case 'playerNear':
      return { range: tiles(state.range, DEFAULT_NEAR_RANGE), lineOfSight: state.lineOfSight === true, blocks, priority };
    case 'onActive':
      return { repeat: state.repeat === true, blocks };
    case 'timer':
      return { interval: typeof state.interval === 'number' && state.interval > 0 ? state.interval : DEFAULT_TIMER_SECONDS, repeat: true, blocks };
    case 'mapEnter':
    case 'mapLeave':
      return { blocks };
    case 'signal':
      // cleaned as schema 9 did (signals.ts cleanSignalName: trimmed, inner spaces -> _)
      return { signal: str(state.signal).trim().replace(/\s+/g, '_'), from: str(state.signalFrom), blocks, priority };
  }
}

/**
 * Schema 9 -> 10 for one state: its `trigger` and the trigger's settings become an event node of its graph in place of the
 * `start` node (same id and position, so the wires stay), and the state keeps only its name, conditions, appearance and
 * solidity. `playerEnter` on a solid entity also fired when the player walked into it: it gets an On Bump node beside the
 * On Enter one, wired to the same node. Returns the same object for a state that is already current.
 */
export function triggerToEventNode(state: unknown, options: { solid: boolean }): unknown {
  if (!isLegacyTriggerState(state)) return state;
  const trigger: EventTrigger = isTrigger(state.trigger) ? state.trigger : 'interact';
  const graph = isRecord(state.graph) ? state.graph : { nodes: [], frames: [] };
  const nodes = Array.isArray(graph.nodes) ? (graph.nodes as unknown[]) : [];
  const stateId = str(state.id, 'state');
  const start = nodes.find((n): n is GraphNode => isRecord(n) && n.type === 'start') as GraphNode | undefined;
  const out = start && isRecord(start.out) ? cloneJson(start.out) : {};
  const x = num(start?.x, 0);
  const y = num(start?.y, 0);
  const made: GraphNode[] = [{ id: start?.id ?? deterministicId(`${stateId}/when`), type: TRIGGER_EVENT_NODE[trigger], params: eventNodeParams(state, trigger), out, x, y }];
  if (trigger === 'playerEnter' && options.solid) {
    const p = eventNodeParams(state, trigger);
    made.push({ id: deterministicId(`${made[0].id}/bump`), type: 'onBump', params: { who: 'player', group: '', blocks: p.blocks, priority: p.priority }, out: cloneJson(out), x, y: y + 140 });
  }
  const rest = nodes.filter((n) => n !== start);
  const result: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(state)) if (!LEGACY_STATE_KEYS.includes(k)) result[k] = v;
  result.graph = { ...graph, nodes: [...made, ...rest] };
  return result;
}
