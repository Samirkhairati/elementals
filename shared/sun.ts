// The sun (docs/lighting.md): where the shadows of Shadow Bodies fall and how dark they are at an hour of the day. Pure: the
// game's shadow pass and the editor's preview both read it.
//
// The sun rises on the right at 6, stands highest at 12 and sets on the left at 18; the moon takes the same way through the
// night, weaker. A shadow is given per pixel of height: the shadow of a point `h` px up falls at (x * h, y * h) from its foot.

import type { SunSettings } from './gameSettings.ts';

export interface SunLight {
  /** Shadow offset per pixel of height, in map pixels (x: right is positive, y: down is positive). */
  x: number;
  y: number;
  /** How dark the shadow is, 0..1 (0 = none). */
  strength: number;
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
  return { x: x === 0 ? 0 : x, y: settings.tilt, strength, night };
}
