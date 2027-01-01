// The one font of the game's UI. The windows (HTML, docs/ui.md) use it as a web font; what a Phaser scene writes in its canvas uses a
// bitmap font drawn from the same file when the game starts, so a different font is a change of the file in
// style.css (family `GameFont`) and of the design size here.

import type { Scene } from "phaser";
import { FONT_DESIGN_SIZE } from "@shared/text/layout.ts";
import { uiTheme } from "./theme";

/** The CSS family, and the key of the bitmap font. */
export const UI_FONT = "GameFont";
/** For what the font has no letters for. */
export const UI_FONT_CSS = `${UI_FONT}, monospace`;

/** The size the font's pixels are drawn at: text is sharp only at whole multiples of it. */
export const FONT_PIXELS = FONT_DESIGN_SIZE;

/** The sharp text size nearest below `size` (at least the design size). */
export const sharpSize = (size: number): number => Math.max(1, Math.floor(size / FONT_PIXELS)) * FONT_PIXELS;

const advances = new Map<string, number>();
let measuring: CanvasRenderingContext2D | null = null;

/** How wide a text is with letters of `size`. Every letter moves on by whole font pixels, so lines break alike at every size. */
export function textWidth(text: string, size: number): number {
  let width = 0;
  for (const char of text) {
    let advance = advances.get(char);
    if (advance === undefined) {
      measuring ??= document.createElement("canvas").getContext("2d");
      if (!measuring) return (text.length * size) / 2;
      measuring.font = `${FONT_PIXELS}px ${UI_FONT_CSS}`;
      advance = Math.round(measuring.measureText(char).width);
      advances.set(char, advance);
    }
    width += advance;
  }
  return (width * size) / FONT_PIXELS;
}

/** The characters of the bitmap font: ASCII, the accented letters of European languages and the usual typographic signs. */
export function fontCharacters(): string[] {
  const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => String.fromCharCode(from + i));
  return [...range(0x20, 0x7e), ...range(0xa0, 0x17f), ..."ȘșȚț–—‘’‚“”„…‰‹›€™"];
}

/** Room around a glyph in its cell, for the parts that stick out of its box. */
const EDGE = 3;
const CELL = FONT_PIXELS + EDGE * 2 + 1;
const COLUMNS = 22;
/** From the top of a line to its baseline, in font pixels (the font's ascent). */
const BASELINE = 12;
const SHADOW_ALPHA = 56;

interface Glyph {
  x: number;
  y: number;
  width: number;
  height: number;
  centerX: number;
  centerY: number;
  xOffset: number;
  yOffset: number;
  xAdvance: number;
  data: object;
  kerning: object;
  u0: number;
  v0: number;
  u1: number;
  v1: number;
}

/**
 * Makes the bitmap font: every character drawn once at the design size, in ink with a soft shadow one pixel down and right. The
 * colour is in the picture, not a tint, because the canvas renderer has no tints.
 */
export async function addUiFont(scene: Scene): Promise<void> {
  if (scene.cache.bitmapFont.exists(UI_FONT)) return;
  const font = `${FONT_PIXELS}px ${UI_FONT_CSS}`;
  try {
    await document.fonts.load(font);
  } catch (err) {
    console.warn("[font] the UI font did not load; the browser's own stands in", err);
  }
  const chars = fontCharacters();
  const canvas = document.createElement("canvas");
  canvas.width = COLUMNS * CELL;
  canvas.height = Math.ceil(chars.length / COLUMNS) * CELL;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("no 2D canvas to draw the UI font on");
  ctx.font = font;
  chars.forEach((char, i) => ctx.fillText(char, (i % COLUMNS) * CELL + EDGE, Math.floor(i / COLUMNS) * CELL + EDGE + BASELINE));

  const drawn = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const out = ctx.createImageData(canvas.width, canvas.height);
  const inked = (x: number, y: number) => x >= 0 && y >= 0 && drawn.data[(y * canvas.width + x) * 4 + 3] >= 128;
  const ink = parseInt(uiTheme.current.colors.ink.slice(1), 16);
  const glyphs: Record<number, Glyph> = {};
  chars.forEach((char, i) => {
    const cellX = (i % COLUMNS) * CELL;
    const cellY = Math.floor(i / COLUMNS) * CELL;
    // The glyph's own box in its cell, the shadow included: texts are measured by it.
    let [left, top, right, bottom] = [CELL, CELL, 0, 0];
    for (let y = 0; y < CELL; y++) {
      for (let x = 0; x < CELL; x++) {
        const on = inked(cellX + x, cellY + y);
        if (!on && !(x > 0 && y > 0 && inked(cellX + x - 1, cellY + y - 1))) continue;
        out.data.set([ink >> 16, (ink >> 8) & 255, ink & 255, on ? 255 : SHADOW_ALPHA], ((cellY + y) * canvas.width + cellX + x) * 4);
        left = Math.min(left, x);
        top = Math.min(top, y);
        right = Math.max(right, x + 1);
        bottom = Math.max(bottom, y + 1);
      }
    }
    if (right === 0) [left, top] = [EDGE, EDGE + BASELINE]; // a space
    const [x, y, width, height] = [cellX + left, cellY + top, Math.max(0, right - left), Math.max(0, bottom - top)];
    glyphs[char.charCodeAt(0)] = {
      x,
      y,
      width,
      height,
      centerX: Math.floor(width / 2),
      centerY: Math.floor(height / 2),
      xOffset: left - EDGE,
      yOffset: top - EDGE,
      xAdvance: Math.round(ctx.measureText(char).width),
      data: {},
      kerning: {},
      u0: x / canvas.width,
      v0: y / canvas.height,
      u1: (x + width) / canvas.width,
      v1: (y + height) / canvas.height,
    };
  });
  ctx.putImageData(out, 0, 0);
  scene.textures.addCanvas(UI_FONT, canvas);
  scene.cache.bitmapFont.add(UI_FONT, { data: { font: UI_FONT, size: FONT_PIXELS, lineHeight: FONT_PIXELS, chars: glyphs }, frame: null, texture: UI_FONT });
}
