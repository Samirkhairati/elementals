// Where `game.ui` texts sit (pure, tested): fractions of the screen to CSS.
import type { ScreenTextOptions } from "@shared/script/index.ts";

const fraction = (v: unknown, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : fallback);

/** A screen text's place and look (default: near the top-left corner, white, 16 px). `x` is where it starts, its middle or its end, by `align`. */
export function screenTextStyle(options: ScreenTextOptions | undefined): { left: string; top: string; transform: string; textAlign: string; fontSize: string; color: string } {
  const o = options ?? {};
  const align = o.align === "center" || o.align === "right" ? o.align : "left";
  const size = typeof o.size === "number" && Number.isFinite(o.size) ? Math.min(96, Math.max(8, o.size)) : 16;
  return {
    left: `${fraction(o.x, 0.02) * 100}%`,
    top: `${fraction(o.y, 0.02) * 100}%`,
    transform: align === "center" ? "translateX(-50%)" : align === "right" ? "translateX(-100%)" : "none",
    textAlign: align,
    fontSize: `${size}px`,
    color: typeof o.color === "string" && o.color !== "" ? o.color : "#ffffff",
  };
}
