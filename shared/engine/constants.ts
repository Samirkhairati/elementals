// Runtime constants that mirror the unions in types.ts, plus geometry helpers.

import type { ComparisonOp, Controller, EventTrigger, Facing, RouteStepType, SelfSwitchKey } from './types.ts';

/** Tile edge in pixels. */
export const TILE_SIZE = 32;

/** Movement speed factor while running (MovementSystem, and the reference speed of run animations). */
export const RUN_SPEED_MULTIPLIER = 1.5;

/** Sheet row order of character sprites: down, left, right, up. */
export const FACINGS: readonly Facing[] = ['down', 'left', 'right', 'up'];
export const CONTROLLERS: readonly Controller[] = ['none', 'player', 'wander', 'patrol', 'follow', 'platform'];
export const EVENT_TRIGGERS: readonly EventTrigger[] = [
  'interact',
  'playerEnter',
  'playerLeave',
  'playerNear',
  'eventEnter',
  'eventLeave',
  'onActive',
  'timer',
  'mapEnter',
  'mapLeave',
  'signal',
];

/** The editor's groups of start kinds (the order of the "When" picker). */
export const TRIGGER_GROUPS: readonly { label: string; triggers: readonly EventTrigger[] }[] = [
  { label: 'Player', triggers: ['interact', 'playerEnter', 'playerLeave', 'playerNear'] },
  { label: 'Other characters', triggers: ['eventEnter', 'eventLeave'] },
  { label: 'Time and map', triggers: ['onActive', 'timer', 'mapEnter', 'mapLeave'] },
  { label: 'Signals', triggers: ['signal'] },
];

/** Whether a start kind blocks the player unless the state says otherwise. */
export const TRIGGER_BLOCKS_BY_DEFAULT: Record<EventTrigger, boolean> = {
  interact: true,
  playerEnter: true,
  playerLeave: true,
  playerNear: false,
  eventEnter: true,
  eventLeave: true,
  onActive: true,
  timer: false,
  mapEnter: true,
  mapLeave: true,
  signal: true,
};

export const DEFAULT_INTERACT_RANGE = 1;
export const DEFAULT_NEAR_RANGE = 4;
export const DEFAULT_TIMER_SECONDS = 1;
/** Largest `range` the editor offers and the game looks at. */
export const MAX_TRIGGER_RANGE = 16;
export const COMPARISON_OPS: readonly ComparisonOp[] = ['==', '!=', '>', '>=', '<', '<='];
export const SELF_SWITCH_KEYS: readonly SelfSwitchKey[] = ['A', 'B', 'C', 'D'];
export const ROUTE_STEP_TYPES: readonly RouteStepType[] = [
  'up',
  'down',
  'left',
  'right',
  'forward',
  'back',
  'turn',
  'wait',
  'speed',
];

export const TRIGGER_LABELS: Record<EventTrigger, string> = {
  interact: 'Player presses Action',
  playerEnter: 'Player steps onto it',
  playerLeave: 'Player steps off it',
  playerNear: 'Player comes near',
  eventEnter: 'Character steps onto it',
  eventLeave: 'Character steps off it',
  onActive: 'State becomes active',
  timer: 'Every few seconds',
  mapEnter: 'Map is entered',
  mapLeave: 'Map is left',
  signal: 'Signal is received',
};

const FACING_LABELS: Record<Facing, string> = { down: 'Down', left: 'Left', right: 'Right', up: 'Up' };

export function isFacing(v: unknown): v is Facing {
  return typeof v === 'string' && (FACINGS as readonly string[]).includes(v);
}

export function facingOptions(): { label: string; value: string }[] {
  return FACINGS.map((f) => ({ label: FACING_LABELS[f], value: f }));
}

/** Anchor (bottom-centre of the tile) in pixels for a tile position. */
export function tileToAnchor(col: number, row: number): { x: number; y: number } {
  return { x: col * TILE_SIZE + TILE_SIZE / 2, y: (row + 1) * TILE_SIZE };
}

/** Tile that contains an anchor point (the anchor sits on the tile's bottom edge, so y-1 is used). */
export function anchorToTile(x: number, y: number): { col: number; row: number } {
  return { col: Math.floor(x / TILE_SIZE), row: Math.floor((y - 1) / TILE_SIZE) };
}

/** Snaps any pixel position to the anchor of the tile it falls in. */
export function snapToAnchor(x: number, y: number): { x: number; y: number } {
  const { col, row } = anchorToTile(x, y);
  return tileToAnchor(col, row);
}

/** The bubbles of the Emote command: the value is what the bubble shows ('custom' = the command's own text). */
export const EMOTES: readonly { value: string; label: string }[] = [
  { value: '!', label: '! (surprise, spotted)' },
  { value: '?', label: '? (puzzled)' },
  { value: '…', label: '… (silence)' },
  { value: '♥', label: '♥ (love)' },
  { value: '♪', label: '♪ (happy)' },
  { value: '💢', label: '💢 (angry)' },
  { value: 'zZ', label: 'zZ (asleep)' },
  { value: 'custom', label: 'Own text' },
];

/** What an Emote command's bubble shows: its own text for 'custom' (at most 6 characters), else the emote; '!' by default. */
export function emoteText(params: Record<string, unknown>): string {
  const emote = typeof params.emote === 'string' && params.emote ? params.emote : '!';
  if (emote !== 'custom') return emote;
  const text = typeof params.text === 'string' ? params.text.trim() : '';
  return [...text].slice(0, 6).join('') || '!';
}
