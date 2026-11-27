// What started a schema 9 event state (its `trigger`): defaults per start kind and the upgrade of the schemaVersion 4
// trigger names. Schema 10 turns a trigger into an event node (eventNodes.ts); this is only read on the way there.
// Pure; used by the migration.

import type { EventTrigger, LegacyEventTrigger } from './types.ts';
import { EVENT_TRIGGERS, MAX_TRIGGER_RANGE, TRIGGER_BLOCKS_BY_DEFAULT } from './constants.ts';
import { isRecord } from './util.ts';

export function isEventTrigger(v: unknown): v is EventTrigger {
  return (EVENT_TRIGGERS as readonly unknown[]).includes(v);
}

/** What each old trigger becomes. `autorun` / `parallel` keep restarting (`repeat`), the old behaviour. */
const LEGACY: Record<LegacyEventTrigger, { trigger: EventTrigger; blocks: boolean; repeat?: true }> = {
  action: { trigger: 'interact', blocks: true },
  playerTouch: { trigger: 'playerEnter', blocks: true },
  eventTouch: { trigger: 'eventEnter', blocks: true },
  autorun: { trigger: 'onActive', blocks: true, repeat: true },
  parallel: { trigger: 'onActive', blocks: false, repeat: true },
};

export function isLegacyTrigger(v: unknown): v is LegacyEventTrigger {
  return typeof v === 'string' && Object.hasOwn(LEGACY, v);
}

/**
 * schemaVersion 4 -> 5 for one state: an old `trigger` name becomes a start kind plus `blocks` (and `repeat`
 * for autorun / parallel, so they behave as before). Returns the same object when the state is already
 * current, so it is idempotent; a `blocks` / `repeat` the state already carries is kept.
 */
export function upgradeLegacyTrigger<T>(state: T): T {
  if (!isRecord(state) || !isLegacyTrigger(state.trigger)) return state;
  const l = LEGACY[state.trigger];
  const out: Record<string, unknown> = { ...state, trigger: l.trigger };
  if (typeof out.blocks !== 'boolean') out.blocks = l.blocks;
  if (l.repeat && out.repeat === undefined) out.repeat = true;
  return out as T;
}

export function defaultBlocks(trigger: EventTrigger): boolean {
  return TRIGGER_BLOCKS_BY_DEFAULT[trigger];
}

/** A whole number of tiles between 1 and `MAX_TRIGGER_RANGE`; `fallback` for anything that is not a number. */
export function normalizeRange(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(MAX_TRIGGER_RANGE, Math.max(1, Math.round(v))) : fallback;
}
