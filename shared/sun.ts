// The sun (docs/lighting.md): where the shadows of Shadow Bodies fall and how dark they are at an hour of the day. Pure: the
// game's shadow pass and the editor's preview both read it.
//
// The sun rises on the right at 6, stands highest at 12 and sets on the left at 18; the moon takes the same way through the
// night, weaker. A shadow is given per pixel of height: the shadow of a point `h` px up falls at (x * h, y * h) from its foot.

import type { SunSettings } from './gameSettings.ts';
import type { SunOverride } from './script/types.ts';
import { isRecord } from './engine/util.ts';

export interface SunLight {
  /** Shadow offset per pixel of height, in map pixels (x: right is positive, y: down is positive). */
  x: number;
  y: number;
  /** How dark the shadow is, 0..1 (0 = none). */
  strength: number;
  /** How far it is up, 0..1: 0 at the horizon, soon 1. */
  up: number;
  /** The moon is up instead of the sun. */
  night: boolean;
}

/** An hour of the day from any number: 25.5 -> 1.5, -1 -> 23; not a number -> 12. */
export function normalizeHour(hour: unknown): number {
  const h = typeof hour === 'number' && Number.isFinite(hour) ? hour % 24 : 12;
  return h < 0 ? h + 24 : h;
}

/** `14:30` for 14.5. */
export function hourLabel(hour: number): string {
  const minutes = Math.round(normalizeHour(hour) * 60) % 1440;
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

/** The sun (or the moon) at an hour. */
export function sunAt(hour: number, settings: SunSettings): SunLight {
  const h = normalizeHour(hour);
  const night = h < 6 || h >= 18;
  // 0 = rising, 1 = setting
  const way = (night ? (h + 6) % 24 : h - 6) / 12;
  const angle = way * Math.PI;
  const up = Math.sin(angle);
  const side = up > 0 ? -Math.cos(angle) / up : -Infinity;
  const x = Math.max(-settings.maxLength, Math.min(settings.maxLength, side));
  // Near the horizon shadows fade out (and in again as the moon takes over), so nothing jumps from one side to the other.
  const fade = Math.min(1, up / 0.25);
  const strength = settings.shadows ? settings.darkness * fade * (night ? settings.moon : 1) : 0;
  return { x: x === 0 ? 0 : x, y: settings.tilt, strength, up: fade, night };
}

/** How light the day is at an hour: 1 by day, 0 at night, dawn from 5 to 7 and dusk from 17 to 19 between them. */
export function daylight(hour: number): number {
  const h = normalizeHour(hour);
  const t = Math.max(0, Math.min(1, h < 12 ? (h - 5) / 2 : (19 - h) / 2));
  return t * t * (3 - 2 * t);
}

const OWN_RANGES = { hour: [0, 24], darkness: [0, 1], maxLength: [0.2, 4], tilt: [-1.5, 1.5], softness: [0, 3] } as const;

/** A map's own light (`settings.sun`, exported as the map property `sun`) from any value: what is no number or no switch is left out. */
export function cleanMapSun(raw: unknown): SunOverride | undefined {
  if (!isRecord(raw)) return undefined;
  const out: SunOverride = {};
  for (const key of ['hour', 'darkness', 'maxLength', 'tilt', 'softness'] as const) {
    const v = raw[key];
    if (typeof v === 'number' && Number.isFinite(v)) out[key] = Math.max(OWN_RANGES[key][0], Math.min(OWN_RANGES[key][1], v));
  }
  if (typeof raw.characters === 'boolean') out.characters = raw.characters;
  return Object.keys(out).length > 0 ? out : undefined;
}

/** The game settings' sun with a map's (or a script's) own values over it. The hour is not one of them: it goes to `sunAt`. */
export function withOwnSun(settings: SunSettings, own: SunOverride | null | undefined): SunSettings {
  if (!own) return settings;
  return {
    ...settings,
    darkness: own.darkness ?? settings.darkness,
    maxLength: own.maxLength ?? settings.maxLength,
    tilt: own.tilt ?? settings.tilt,
    softness: own.softness ?? settings.softness,
    characters: own.characters ?? settings.characters,
  };
}
