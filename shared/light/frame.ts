// What the light renderer is given each frame (docs/lighting.md "How it is drawn"), and how the lights of a map become it: the sun of
// a Light component at an hour, the lamps that shine now, the light level. Pure: the game and the editor both start from here.

import { hexToRgb } from '../look/bake.ts';
import type { SunSettings } from '../gameSettings.ts';
import { RAY_HEIGHT_MIN } from '../engine/light.ts';
import type { LightProps } from '../engine/types.ts';
import type { ShadowBox, ShadowOval, ShadowPicture } from '../engine/shadowBody.ts';
import type { DeckShadow } from './bridgeShadow.ts';
import { deepEqual } from '../engine/util.ts';
import type { SunLight } from '../sun.ts';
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

/** What a light does to the things it meets from behind, and to their edges. */
export interface Edges {
  /** 0..1: how much it stands behind upright things: the higher up, the less of it they get. */
  backlight: number;
  /** 0..1: bright edges toward it, `rimWidth` pixels wide. */
  rim: number;
  rimWidth: number;
  /** 0..1: how much they glow past themselves. */
  rimBloom: number;
}

export interface Lamp extends Edges {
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
  /** 0..1: how much its shadows also take of the light that is not its own. */
  over: number;
  softness: number;
  /**
   * How shadows grow: the shadow of a point `h` up lands `h / (reach - h)` times its way from the lamp further out (`byHeight`: reach =
   * the lamp's height, endless from there on), or `h / reach` times.
   */
  reach: number;
  byHeight: boolean;
  halo: number;
  node?: NodePlace;
}

export interface Rays {
  /** Ground moved per pixel of height, along the light. */
  x: number;
  y: number;
  /** How bright the shafts are, with the hour in it. */
  intensity: number;
  /** Rays per 1024 px. */
  count: number;
  /** Times the way from one ray to the next. */
  thickness: number;
  softness: number;
  /** Where they begin, pixels above the ground. */
  height: number;
  breaks: number;
  pools: number;
  glow: number;
  /** How far they are moved over the map, pixels. */
  shiftX: number;
  shiftY: number;
  /** Seconds of their own motion; 0 = still. */
  time: number;
}

export interface Clouds {
  /** 0..1: how much of the sky they cover. */
  cover: number;
  dark: number;
  /** How much the gaps brighten, with the hour in it. */
  sun: number;
  size: number;
  softness: number;
  /** How far they have drifted, map pixels. */
  x: number;
  y: number;
}

/** The sky and the air of a map: what its Light of the kind Sun says besides where it stands. */
export interface Sky extends Edges {
  color: Rgb;
  /** 0..1 with the hour: how much sunlight there is. */
  up: number;
  /** How much low things are lifted toward full light (`lowLight`), with the hour in it, and how high up that reaches. */
  lowGlow: number;
  lowHeight: number;
  clouds: Clouds | null;
  mist: { amount: number; height: number; time: number } | null;
  dust: { amount: number; size: number; time: number } | null;
}

export interface LightFrame {
  /** The part of the map to light, map pixels. */
  area: Rect;
  /** Where there is a map in it: beside the maps of a group the screen stays black (absent = everywhere). */
  grounds?: readonly Rect[];
  /** What lies on the ground or in the air without a node (clouds, rays, mist, dust) counts its places from here: connected maps go on in each other. */
  origin?: { x: number; y: number };
  boxes: readonly LightBox[];
  /** In the order they are drawn, the front ones last. */
  pictures: readonly LightPicture[];
  /** Soft spots under things, whatever the light. */
  ovals: readonly ShadowOval[];
  /** What the bridges throw (absent = there are none). */
  decks?: readonly DeckShadow[];
  sun: SunLight;
  softness: number;
  /** null = no Light of the kind Sun: shadows only. */
  sky: Sky | null;
  rays: Rays | null;
  lamps: readonly Lamp[];
  /** The light without any lamp; [1, 1, 1] = as painted. */
  level: Rgb;
}

const rgb = (hex: string): Rgb => (/^#[0-9a-f]{6}$/i.test(hex) ? hexToRgb(hex) : [1, 1, 1]);
const scaled = (c: Rgb, k: number): Rgb => [c[0] * k, c[1] * k, c[2] * k];

/** The light of a map without its lamps. */
export const lightLevel = (p: Readonly<LightProps>): Rgb => scaled(rgb(p.dayColor), p.level);

/** The game settings with a Light's sun over them. */
export function sunSettingsOf(settings: SunSettings, p: Readonly<LightProps>): SunSettings {
  return { ...settings, shadows: settings.shadows && p.shines, darkness: p.darkness, maxLength: p.maxLength, tilt: p.tilt, softness: p.softness, characters: p.characters };
}

/** How much of the sun (or the moon) there is: the same rise and fall as the shadows, but not how dark they are. */
const sunlight = (p: Readonly<LightProps>, sun: SunLight, settings: Pick<SunSettings, 'moon'>): number => (p.type === 'sun' && p.shines ? sun.up * (sun.night ? settings.moon : 1) : 0);

/** The furthest a ray lands sideways, per pixel of height. */
const RAY_LEAN_MAX = 3;

/**
 * The way of rays that run along the shadows on the picture. A ray `h` px up is drawn `h` further up, so it is seen to go (x, y + 1) per
 * pixel of height: that is the shadow's way, as long as it needs to be to come down in front of what it passes.
 */
export function raysAlong(sun: Pick<SunLight, 'x' | 'y'>): { x: number; y: number } {
  const long = sun.y > 0 ? (1 + Math.max(0.3, sun.y)) / sun.y : Infinity;
  const k = Math.min(long, RAY_LEAN_MAX / Math.max(Math.abs(sun.x), Math.abs(sun.y), 0.01));
  return { x: sun.x * k, y: sun.y * k - 1 };
}

/** The god rays of a sun; null when it has none now. `sun` is where it stands, `time` in seconds (0 = standing still). */
export function raysOf(p: Readonly<LightProps>, sun: SunLight, settings: Pick<SunSettings, 'moon'>, time = 0): Rays | null {
  const up = p.rays ? sunlight(p, sun, settings) : 0;
  if (up <= 0) return null;
  const way = p.rayFollow ? raysAlong(sun) : { x: p.raySlant, y: sun.y };
  // Straight to the side nothing upright would stand in their way.
  const y = Math.abs(way.y) < 0.15 ? (way.y < 0 ? -0.15 : 0.15) : way.y;
  return {
    x: Math.max(-RAY_LEAN_MAX, Math.min(RAY_LEAN_MAX, way.x)),
    y,
    intensity: p.rayIntensity * up,
    count: p.rayCount,
    thickness: p.rayThickness,
    softness: p.raySoftness,
    height: Math.max(RAY_HEIGHT_MIN, p.rayHeight),
    shiftX: p.rayOffsetX,
    shiftY: p.rayOffsetY,
    breaks: p.rayBreaks,
    pools: p.rayPools * up,
    glow: p.rayGlow,
    time: p.rayAnimate ? time * p.raySpeed : 0,
  };
}

/** What low things are lifted by: the way from the light level to full light with a touch of the sun's colour, `glow` times (0..3). */
export function lowLight(level: Rgb, color: Rgb, glow: number): Rgb {
  const lift = (i: 0 | 1 | 2) => glow * Math.max(0, 0.6 + 0.4 * color[i] - level[i]);
  return [lift(0), lift(1), lift(2)];
}

/** The clouds, the air and the edges of a sun at a time (seconds; 0 = standing still). */
export function skyOf(p: Readonly<LightProps>, sun: SunLight, settings: Pick<SunSettings, 'moon'>, time = 0): Sky | null {
  if (p.type !== 'sun') return null;
  const up = sunlight(p, sun, settings);
  const drift = time * p.cloudSpeed * 14;
  const wind = (p.cloudDirection * Math.PI) / 180;
  return {
    color: rgb(p.sunColor),
    up,
    backlight: up > 0 ? p.backlight : 0,
    lowGlow: p.lowGlow * up,
    lowHeight: p.lowHeight,
    rim: p.rim * up,
    rimWidth: p.rimWidth,
    rimBloom: p.rimBloom,
    clouds: p.clouds > 0 && up > 0 ? { cover: p.clouds, dark: p.cloudDark, sun: p.cloudSun * up, size: p.cloudSize, softness: p.cloudSoftness, x: Math.cos(wind) * drift, y: Math.sin(wind) * drift } : null,
    mist: p.mist > 0 ? { amount: p.mist, height: p.mistHeight, time: time * p.mistSpeed } : null,
    dust: p.dust > 0 ? { amount: p.dust, size: p.dustSize, time: time * p.dustSpeed } : null,
  };
}

/** Whether a light changes by itself with time. */
export const lightAnimates = (p: Readonly<LightProps>): boolean =>
  p.type === 'sun' ? (p.shines && ((p.rays && p.rayAnimate) || (p.clouds > 0 && p.cloudSpeed > 0))) || (p.mist > 0 && p.mistSpeed > 0) || p.dust > 0 : p.flicker > 0;

/** 0..1: how bright a flickering lamp is at a time, steady at 1 without flicker. `seed` keeps two lamps apart. */
export function flickerAt(amount: number, speed: number, time: number, seed: number): number {
  if (amount <= 0) return 1;
  const t = time * speed * 6 + seed * 17.3;
  const n = (Math.sin(t) + Math.sin(t * 2.37 + 1.3) * 0.6 + Math.sin(t * 5.11 + 0.7) * 0.4) / 2;
  return 1 - amount * 0.5 * (0.5 - n / 2);
}

/** A lamp on a node whose anchor is at (x, y); null when it does not shine now. */
export function lampOf(p: Readonly<LightProps>, x: number, y: number, at: { time: number; seed?: number; node?: NodePlace }): Lamp | null {
  if (p.type === 'sun' || !p.lit) return null;
  const k = p.strength * flickerAt(p.flicker, p.flickerSpeed, at.time, at.seed ?? 0);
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
    over: p.shadowOver,
    softness: p.softness,
    byHeight: p.byHeight,
    reach: p.byHeight ? Math.max(1, p.height) : p.radius / Math.max(0.05, p.maxLength),
    backlight: p.backlight * Math.min(1, k),
    rim: p.rim,
    rimWidth: p.rimWidth,
    rimBloom: p.rimBloom,
    halo: p.halo * Math.min(1, k),
    ...(at.node ? { node: at.node } : {}),
  };
}

const dimmed = (l: Lamp, k: number): Lamp => ({ ...l, color: scaled(l.color, k), halo: l.halo * k, backlight: l.backlight * k, over: l.over * k });

/** The lamp `t` (0..1) of the way from one time profile's to another's; null = unlit. */
export function crossLamp(a: Lamp | null, b: Lamp | null, t: number): Lamp | null {
  if (!a || !b) return a ? dimmed(a, 1 - t) : b && dimmed(b, t);
  const mix = (key: 'x' | 'y' | 'height' | 'radius' | 'darkness' | 'over' | 'softness' | 'reach' | 'backlight' | 'rim' | 'rimWidth' | 'rimBloom' | 'halo') => a[key] + (b[key] - a[key]) * t;
  return {
    ...(t < 0.5 ? a : b),
    x: mix('x'),
    y: mix('y'),
    height: mix('height'),
    radius: mix('radius'),
    color: [0, 1, 2].map((i) => a.color[i] + (b.color[i] - a.color[i]) * t) as unknown as Rgb,
    darkness: mix('darkness'),
    over: mix('over'),
    softness: mix('softness'),
    reach: mix('reach'),
    backlight: mix('backlight'),
    rim: mix('rim'),
    rimWidth: mix('rimWidth'),
    rimBloom: mix('rimBloom'),
    halo: mix('halo'),
  };
}

/** Whether a lamp's light (or its halo) reaches into an area; what is upright is lit up to `tallest` above its foot. */
export const lampReaches = (l: Lamp, area: Rect, tallest: number): boolean =>
  l.x + l.radius > area.x && l.x - l.radius < area.x + area.width && l.y + l.radius > area.y && l.y - l.radius - Math.max(tallest, l.height) < area.y + area.height;

/**
 * Whether what is worked out for a frame holds for another one too, wherever in the map both look: all but the area and what is only laid
 * over the picture at the end (the light level, ovals, and the time of mist and dust). What moves every frame is asked first.
 */
export function sameLight(a: LightFrame, b: LightFrame): boolean {
  const worked = (sky: Sky | null) => sky && { ...sky, mist: sky.mist !== null, dust: sky.dust !== null };
  return (
    deepEqual(a.rays, b.rays) &&
    deepEqual(a.sun, b.sun) &&
    deepEqual(worked(a.sky), worked(b.sky)) &&
    a.softness === b.softness &&
    deepEqual(a.origin, b.origin) &&
    a.ovals.length > 0 === b.ovals.length > 0 &&
    a.level.some((v) => v < 0.998) === b.level.some((v) => v < 0.998) &&
    deepEqual(a.lamps, b.lamps) &&
    deepEqual(a.boxes, b.boxes) &&
    deepEqual(a.decks ?? [], b.decks ?? []) &&
    a.pictures.length === b.pictures.length &&
    // (two textures look alike to deepEqual)
    a.pictures.every((p, i) => p.texture === b.pictures[i].texture && deepEqual(p, b.pictures[i]))
  );
}

/** Whether a frame draws anything at all. */
export function lightsAnything(f: Pick<LightFrame, 'boxes' | 'pictures' | 'ovals' | 'decks' | 'sun' | 'sky' | 'rays' | 'lamps' | 'level'>, read = false): boolean {
  const things = f.boxes.length > 0 || f.pictures.length > 0;
  // the light map holds the heights of things, whether anything shines or not
  if (read && things) return true;
  if ((f.sun.strength > 0 && (things || (f.decks?.length ?? 0) > 0)) || f.ovals.length > 0 || f.rays !== null || f.lamps.length > 0 || f.level.some((v) => v < 0.998)) return true;
  return f.sky !== null && (f.sky.clouds !== null || f.sky.mist !== null || f.sky.dust !== null || (f.sky.rim > 0 && things));
}
