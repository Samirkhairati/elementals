// Where `game.ui` texts sit (pure, tested): fractions of the screen to pixels, and the stack of toasts.
import type { ScreenTextOptions } from "@shared/script/index.ts";

export interface ScreenTextLayout {
  x: number;
  y: number;
  /** 0 = the text starts at x, 0.5 = it is centred on it, 1 = it ends at it. */
  originX: number;
  size: number;
  color: string;
}

const fraction = (v: unknown, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : fallback);

/** A screen text's place and look on a screen of `width` x `height` pixels (default: the top-left corner, white, 16 px). */
export function screenTextLayout(options: ScreenTextOptions | undefined, width: number, height: number): ScreenTextLayout {
  const o = options ?? {};
  const align = o.align === "center" || o.align === "right" ? o.align : "left";
  const size = typeof o.size === "number" && Number.isFinite(o.size) ? Math.min(96, Math.max(8, o.size)) : 16;
  return {
    x: fraction(o.x, 0.02) * width,
    y: fraction(o.y, 0.02) * height,
    originX: align === "center" ? 0.5 : align === "right" ? 1 : 0,
    size,
    color: typeof o.color === "string" && o.color !== "" ? o.color : "#ffffff",
  };
}

/** The top of the n-th toast shown (0 = the newest, at the top), each `lineHeight` below the one before. */
export const toastTop = (index: number, height: number, lineHeight: number) => Math.round(height * 0.06) + index * lineHeight;
