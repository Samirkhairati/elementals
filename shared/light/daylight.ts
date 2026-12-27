// The light of a map without its lamps, and how one map's becomes the next one's when the player walks across (docs/lighting.md
// "Connected maps"), or one time profile's the next one's. Pure.

import type { LightProps } from '../engine/types.ts';
import type { SunSettings } from '../gameSettings.ts';
import { sunAt } from '../sun.ts';
import { lightLevel, raysOf, skyOf, type LightFrame, type Rays, type Sky } from './frame.ts';

export type Daylight = Pick<LightFrame, 'sun' | 'softness' | 'sky' | 'rays' | 'level'>;

/** What a map's Light of the kind Sun (null = none: shadows only) gives at an hour; `time` in seconds for what moves. */
export function daylightOf(node: Readonly<LightProps> | null, settings: SunSettings, hour: number, time: number): Daylight {
  const sun = sunAt(hour, settings);
  return {
    sun,
    softness: settings.softness,
    sky: node && skyOf(node, sun, settings, time),
    rays: node && raysOf(node, sun, settings, time),
    level: node ? lightLevel(node) : [1, 1, 1],
  };
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Every number of two things of the same shape (lists of numbers too) on its way from one to the other. */
function between<T extends object>(a: T, b: T, t: number): T {
  const out = { ...b } as Record<string, unknown>;
  for (const [key, to] of Object.entries(b)) {
    const from = (a as Record<string, unknown>)[key];
    if (typeof to === 'number' && typeof from === 'number') out[key] = lerp(from, to, t);
    else if (Array.isArray(to) && Array.isArray(from)) out[key] = to.map((v: number, i) => lerp(from[i] as number, v, t));
  }
  return out as T;
}

/**
 * From one to the other. Two that lie or move differently would sweep across the screen on their way, so the one fades out and then
 * the other in; the same goes for one alone.
 */
function cross<T extends object>(a: T | null, b: T | null, t: number, fade: (v: T, k: number) => T, alike: (a: T, b: T) => boolean): T | null {
  if (a && b) return alike(a, b) ? between(a, b, t) : t < 0.5 ? fade(a, 1 - 2 * t) : fade(b, 2 * t - 1);
  return a ? fade(a, 1 - t) : b && fade(b, t);
}

const same = <T>(...keys: (keyof T)[]) => (a: T, b: T) => keys.every((k) => Math.abs((a[k] as number) - (b[k] as number)) < 1e-3);
const fadeRays = (r: Rays, k: number): Rays => ({ ...r, intensity: r.intensity * k, pools: r.pools * k });

function crossSky(a: Sky | null, b: Sky | null, t: number): Sky | null {
  const one = a ?? b;
  if (!one) return null;
  const none: Sky = { ...one, up: 0, backlight: 0, lowGlow: 0, rim: 0, clouds: null, mist: null, dust: null };
  const from = a ?? none;
  const to = b ?? none;
  return {
    ...between(from, to, t),
    clouds: cross(from.clouds, to.clouds, t, (c, k) => ({ ...c, dark: c.dark * k, sun: c.sun * k }), same('x', 'y', 'size')),
    mist: cross(from.mist, to.mist, t, (m, k) => ({ ...m, amount: m.amount * k }), same('time')),
    dust: cross(from.dust, to.dust, t, (d, k) => ({ ...d, amount: d.amount * k }), same('time', 'size')),
  };
}

/** The light `t` (0..1) of the way from `a` to `b`. */
export function crossDaylight(a: Daylight, b: Daylight, t: number): Daylight {
  if (t <= 0) return a;
  if (t >= 1) return b;
  // Shadows that are not there have no direction: they come and go where the others lie.
  const sunA = a.sun.strength > 0 ? a.sun : { ...a.sun, x: b.sun.x, y: b.sun.y };
  const sunB = b.sun.strength > 0 ? b.sun : { ...b.sun, x: a.sun.x, y: a.sun.y };
  return {
    sun: { ...between(sunA, sunB, t), night: t < 0.5 ? a.sun.night : b.sun.night },
    softness: lerp(a.softness, b.softness, t),
    sky: crossSky(a.sky, b.sky, t),
    rays: cross(a.rays, b.rays, t, fadeRays, same('x', 'y', 'count', 'shiftX', 'shiftY', 'time')),
    level: [lerp(a.level[0], b.level[0], t), lerp(a.level[1], b.level[1], t), lerp(a.level[2], b.level[2], t)],
  };
}
