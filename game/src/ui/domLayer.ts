// The layer of HTML over the canvas that every window of the game is in (docs/ui.md). It is inside #game-container, which is also
// what goes full screen. The theme (ui/theme.ts) is a style sheet of its own here, made again when another one is picked.

import { uiLineSize, FONT_DESIGN_SIZE } from "@shared/text/layout.ts";
import { uiTheme } from "./theme";
import { themeCss } from "@shared/uiThemeCss.ts";
import "./ui.css";

export const GAME_CONTAINER_ID = "game-container";

const listeners = new Set<() => void>();
let layer: HTMLElement | null = null;
let sheet: HTMLStyleElement | null = null;
let size = { width: 0, height: 0 };

/** One pixel of the font, and of the themes' pictures, on the screen: 2, 3 or 4, growing with the window. */
function measure(): void {
  if (!layer) return;
  size = { width: layer.clientWidth, height: layer.clientHeight };
  layer.style.setProperty("--px", `${uiLineSize(size.width, size.height) / FONT_DESIGN_SIZE}px`);
}

function dress(): void {
  if (!layer || !sheet) return;
  const theme = uiTheme.current;
  sheet.textContent = themeCss(theme, uiTheme.pictures);
  layer.dataset.cursor = theme.layout.cursor;
  layer.dataset.menu = theme.layout.menu;
}

const changed = (): void => {
  for (const listener of listeners) listener();
};

export function uiLayer(): HTMLElement {
  if (layer?.isConnected) return layer;
  sheet = document.createElement("style");
  document.head.append(sheet);
  layer = el("div", "ui-layer");
  (document.getElementById(GAME_CONTAINER_ID) ?? document.body).append(layer);
  dress();
  measure();
  uiTheme.subscribe(() => {
    dress();
    changed();
  });
  new ResizeObserver(() => {
    measure();
    changed();
  }).observe(layer);
  return layer;
}

/** The size of the layer, which is the game's window. */
export const uiSize = (): Readonly<{ width: number; height: number }> => size;

/** Calls back when windows have to be laid out again: another size, another theme. */
export function onUiChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** A new element with a class and, when given, its text. */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = "", text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** Sets an element's text only when it differs (what is drawn again many times a second). */
export function setText(node: HTMLElement, text: string): void {
  if (node.textContent !== text) node.textContent = text;
}
