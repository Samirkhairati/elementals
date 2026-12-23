// The layer of HTML over the canvas that the menu and the debug panel are in (docs/game-runtime.md "The game menu"). It is inside
// #game-container, which is also what goes full screen, and carries the dialogue box's colours as CSS variables, so what is
// drawn in the canvas and what is drawn here share one palette.

import { DIALOGUE_COLORS } from "@/components/dialoguePanel";
import "./ui.css";

export const GAME_CONTAINER_ID = "game-container";

export function uiLayer(): HTMLElement {
  const parent = document.getElementById(GAME_CONTAINER_ID) ?? document.body;
  const existing = parent.querySelector<HTMLElement>(":scope > .ui-layer");
  if (existing) return existing;
  const layer = el("div", "ui-layer");
  for (const [name, color] of Object.entries(DIALOGUE_COLORS)) layer.style.setProperty(`--${name}`, `#${color.toString(16).padStart(6, "0")}`);
  parent.append(layer);
  return layer;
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
