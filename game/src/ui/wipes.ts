// The shapes of the screen effects (ui/screenFx.ts) in font pixels: how much of the screen a wipe covers, where a burst's bits fly. Pure.

import type { ScreenBurst, ScreenCover } from "@shared/script/index.ts";

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const clamp = (t: number): number => Math.min(1, Math.max(0, t));

/** What a wipe of blocks covers when `t` (0..1) of it is done: nothing at 0, all of `w` x `h` at 1. */
export function wipeRects(kind: Exclude<ScreenCover, "fade" | "circle">, t: number, w: number, h: number): Rect[] {
  const done = clamp(t);
  if (done === 0) return [];
  const out: Rect[] = [];
  if (kind === "bars") {
    // rows that come in from the left and the right in turn
    const size = Math.ceil(h / 8);
    const length = Math.ceil(w * done);
    for (let i = 0; i * size < h; i++) out.push({ x: i % 2 === 0 ? 0 : w - length, y: i * size, w: length, h: size });
    return out;
  }
  if (kind === "blinds") {
    const size = Math.ceil(w / 12);
    for (let x = 0; x < w; x += size) out.push({ x, y: 0, w: Math.ceil(size * done), h });
    return out;
  }
  // tiles that fill up one after the other from the top left corner
  const size = Math.ceil(Math.max(w, h) / 20);
  const [columns, rows] = [Math.ceil(w / size), Math.ceil(h / size)];
  const SPREAD = 0.6;
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const starts = ((column + row) / Math.max(1, columns + rows - 2)) * SPREAD;
      const side = Math.ceil(size * clamp((done - starts) / (1 - SPREAD)));
      const inset = Math.floor((size - side) / 2);
      if (side > 0) out.push({ x: column * size + inset, y: row * size + inset, w: side, h: side });
    }
  }
  return out;
}

/** The open middle of a closing circle: from beyond the corners to nothing. */
export const circleRadius = (t: number, w: number, h: number): number => (1 - clamp(t)) * (Math.hypot(w, h) / 2 + 1);

export interface Bit {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  /** Milliseconds it lives. */
  life: number;
}

const within = (v: unknown, min: number, max: number, fallback: number): number => (typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback);

/** The bits of a burst, flying from its place (fractions of the screen) in every direction. */
export function burstBits(burst: ScreenBurst, w: number, h: number, random: () => number = Math.random): Bit[] {
  const colors = burst.colors?.length ? burst.colors : ["#ffffff", "#ffe27a"];
  const speed = within(burst.speed, 1, 1000, 70);
  return Array.from({ length: Math.round(within(burst.count, 1, 300, 24)) }, () => {
    const angle = random() * Math.PI * 2;
    const v = (speed * (0.4 + 0.6 * random())) / 1000;
    return {
      x: within(burst.x, 0, 1, 0.5) * w,
      y: within(burst.y, 0, 1, 0.5) * h,
      vx: Math.cos(angle) * v,
      vy: Math.sin(angle) * v,
      size: random() < 0.5 ? 1 : 2,
      color: colors[Math.floor(random() * colors.length)],
      life: within(burst.ms, 50, 10000, 700) * (0.6 + 0.4 * random()),
    };
  });
}

/** Where a bit is `age` ms after it flew off, pulled down by `gravity` (font pixels per second, per second); null when it is gone. */
export function bitAt(bit: Bit, age: number, gravity = 0): { x: number; y: number } | null {
  if (age >= bit.life) return null;
  return { x: bit.x + bit.vx * age, y: bit.y + bit.vy * age + (gravity * age * age) / 2_000_000 };
}

/** How far a shake of `power` (1..10) pushes the windows at `t` (0..1), in font pixels; it dies down. */
export function shakeOffset(power: number, t: number, random: () => number = Math.random): { x: number; y: number } {
  const reach = power * (1 - clamp(t));
  return { x: Math.round((random() * 2 - 1) * reach), y: Math.round((random() * 2 - 1) * reach) };
}
