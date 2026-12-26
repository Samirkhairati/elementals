// What the light renderer is given each frame (docs/lighting.md "How it is drawn"), and how the lights of a map become it: the sun of
// a Light component at an hour, the lamps that shine now, the light level. Pure: the game and the editor both start from here.

import { hexToRgb } from '../look/bake.ts';
import type { SunSettings } from '../gameSettings.ts';
import type { LightProps } from '../engine/types.ts';
import type { ShadowBox, ShadowPicture } from '../engine/shadowBody.ts';
import { daylight, type SunLight } from '../sun.ts';
import type { Rect } from './mesh.ts';

export type Rgb = readonly [number, number, number];

/** An upright picture that throws a shadow or is climbed by one, with the part of its texture it shows. */
export interface LightPicture extends ShadowPicture {
  texture: WebGLTexture;
  /** left, top, right, bottom in uv (swapped when it is flipped). */
  uv: readonly [number, number, number, number];
  node?: NodePlace;
}

/** Where a thing sits in the scene tree: a lamp is not shaded by its own post (`sameNode`). */
export interface NodePlace {
  id: string;
  parent?: string;
}

export type LightBox = ShadowBox & { node?: NodePlace };

/** One node, a node and one inside it, or two inside the same one. */
export const sameNode = (a: NodePlace | undefined, b: NodePlace | undefined): boolean =>
  !!a && !!b && (a.id === b.id || a.id === b.parent || a.parent === b.id || (a.parent !== undefined && a.parent === b.parent));

export interface Lamp {
  /** Its foot on the ground, and how high it hangs. */
  x: number;
  y: number;
  height: number;
  radius: number;
  /** Colour times strength (and flicker). */
  color: Rgb;
  /** A cone: its middle direction (a unit vector on the ground) and the cosine of half its opening; null = all around. */
  cone: { x: number; y: number; cos: number } | null;
  /** 0 = throws none. */
  darkness: number;
  softness: number;
  halo: number;
  node?: NodePlace;
}

export interface Rays {
  /** Ground moved per pixel of height, along the light. */
  x: number;
  y: number;
  /** Brightness with the hour in it. */
  brightness: number;
  color: Rgb;
  count: number;
  width: number;
  softness: number;
  length: number;
  breaks: number;
  clouds: number;
  pools: number;
  haze: number;
  rim: number;
  rimWidth: number;
  dust: number;
}

export interface LightFrame {
  /** The part of the map to light, map pixels. */
  area: Rect;
  boxes: readonly LightBox[];
  /** In the order they are drawn, the front ones last. */
  pictures: readonly LightPicture[];
  sun: SunLight;
  softness: number;
  rays: Rays | null;
  lamps: readonly Lamp[];
  /** The light without any lamp; [1, 1, 1] = as painted. */
  level: Rgb;
  /** Seconds, for what moves. */
  time: number;
}

const rgb = (hex: string): Rgb => (/^#[0-9a-f]{6}$/i.test(hex) ? hexToRgb(hex) : [1, 1, 1]);
const scaled = (c: Rgb, k: number): Rgb => [c[0] * k, c[1] * k, c[2] * k];
const mixed = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** The light of a map without its lamps, by its sun at an hour. */
export function lightLevel(p: Readonly<LightProps>, hour: number): Rgb {
  const day = scaled(rgb(p.dayColor), p.level);
  return p.shines ? mixed(scaled(rgb(p.nightColor), p.nightLevel), day, daylight(hour)) : day;
}

/** The game settings with a Light's sun over them. */
export function sunSettingsOf(settings: SunSettings, p: Readonly<LightProps>): SunSettings {
  return { ...settings, shadows: settings.shadows && p.shines, darkness: p.darkness, maxLength: p.maxLength, tilt: p.tilt, softness: p.softness, characters: p.characters };
}

/** The god rays of a sun; null when it has none now. `sun` is where it stands. */
export function raysOf(p: Readonly<LightProps>, sun: SunLight, settings: Pick<SunSettings, 'moon'>): Rays | null {
  if (p.type !== 'sun' || !p.shines || !p.rays) return null;
  // The same rise and fall as the shadows, but not how dark they are.
  const up = sun.up * (sun.night ? settings.moon : 1);
  if (up <= 0) return null;
  const x = p.rayFollow ? sun.x : p.raySlant;
  // Straight to the side nothing upright would stand in their way.
  const y = Math.abs(sun.y) < 0.15 ? (sun.y < 0 ? -0.15 : 0.15) : sun.y;
  return {
    x: Math.max(-3, Math.min(3, x)),
    y,
    brightness: p.rayBrightness * up,
    color: rgb(p.rayColor),
    count: p.rayCount,
    width: p.rayWidth,
    softness: p.raySoftness,
    length: p.rayLength,
    breaks: p.rayBreaks,
    clouds: p.rayClouds,
    pools: p.rayPools,
    haze: p.rayHaze,
    rim: p.rayRim,
    rimWidth: p.rayRimWidth,
    dust: p.rayDust,
  };
}

/** 0..1: how bright a flickering lamp is at a time, steady at 1 without flicker. `seed` keeps two lamps apart. */
export function flickerAt(amount: number, speed: number, time: number, seed: number): number {
  if (amount <= 0) return 1;
  const t = time * speed * 6 + seed * 17.3;
  const n = (Math.sin(t) + Math.sin(t * 2.37 + 1.3) * 0.6 + Math.sin(t * 5.11 + 0.7) * 0.4) / 2;
  return 1 - amount * 0.5 * (0.5 - n / 2);
}

/** A lamp on a node whose anchor is at (x, y); null when it does not shine now. */
export function lampOf(p: Readonly<LightProps>, x: number, y: number, at: { hour: number; time: number; seed?: number; node?: NodePlace }): Lamp | null {
  if (p.type === 'sun') return null;
  const on = p.when === 'night' ? 1 - daylight(at.hour) : 1;
  const k = p.strength * on * flickerAt(p.flicker, p.flickerSpeed, at.time, at.seed ?? 0);
  if (k <= 0.003 || p.radius <= 0) return null;
  const a = (p.direction * Math.PI) / 180;
  return {
    x: x + p.offsetX,
    y: y + p.offsetY,
    height: Math.max(1, p.height),
    radius: p.radius,
    color: scaled(rgb(p.color), k),
    cone: p.type === 'cone' && p.spread < 360 ? { x: Math.cos(a), y: Math.sin(a), cos: Math.cos((p.spread * Math.PI) / 360) } : null,
    darkness: p.shadows ? p.darkness : 0,
    softness: p.softness,
    halo: p.halo * Math.min(1, k),
    ...(at.node ? { node: at.node } : {}),
  };
}

/** Whether a lamp's light (or its halo) reaches into an area; what is upright is lit up to `tallest` above its foot. */
export const lampReaches = (l: Lamp, area: Rect, tallest: number): boolean =>
  l.x + l.radius > area.x && l.x - l.radius < area.x + area.width && l.y + l.radius > area.y && l.y - l.radius - Math.max(tallest, l.height) < area.y + area.height;

/** Whether a frame draws anything at all. */
export function lightsAnything(f: Pick<LightFrame, 'boxes' | 'pictures' | 'sun' | 'rays' | 'lamps' | 'level'>): boolean {
  return (f.sun.strength > 0 && (f.boxes.length > 0 || f.pictures.length > 0)) || f.rays !== null || f.lamps.length > 0 || f.level.some((v) => v < 0.998);
}
