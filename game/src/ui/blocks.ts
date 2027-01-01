// The building blocks every screen is made of (docs/ui.md): a window, a list or grid to pick from, a bar. They have no look of
// their own, the theme gives it (shared/uiThemeCss.ts), so a screen made of them follows every theme.

import type { FrameSlot } from "@shared/uiTheme.ts";
import { el } from "./domLayer";
import { gaugeState, moveInGrid, type UiDirection } from "./gridCursor";

/** An empty window of a kind; put it in `uiLayer()` and fill it. */
export function uiWindow(frame: FrameSlot, className = ""): HTMLElement {
  const node = el("div", `ui-frame ui-text ${className}`.trim());
  node.dataset.frame = frame;
  return node;
}

export interface ChoiceListOptions {
  /** 1 = a list, more = a grid. */
  columns?: number;
  /** A row was clicked or tapped, or confirmed. */
  onPick(index: number): void;
  /** Another row is the marked one. */
  onMove?(index: number): void;
}

export interface Row {
  label: string;
  /** Grey, and not to be picked. */
  off?: boolean;
}

/** Rows to pick one from; it scrolls when it has less room than rows. */
export class ChoiceList {
  public readonly root = el("div", "ui-list");
  private readonly columns: number;
  private readonly onPick: (index: number) => void;
  private readonly onMove?: (index: number) => void;
  private rows: HTMLElement[] = [];
  private off: boolean[] = [];
  private at = 0;

  constructor({ columns = 1, onPick, onMove }: ChoiceListOptions) {
    this.columns = columns;
    this.onPick = onPick;
    this.onMove = onMove;
    this.root.setAttribute("role", "listbox");
    this.root.style.setProperty("--columns", String(columns));
  }

  public get selected(): number {
    return this.at;
  }

  public set(rows: readonly (string | Row)[], selected = 0): void {
    const all = rows.map((r) => (typeof r === "string" ? { label: r } : r));
    this.off = all.map((r) => r.off === true);
    this.rows = all.map(({ label }, index) => {
      const row = el("div", this.off[index] ? "ui-row is-off" : "ui-row");
      if (this.off[index]) row.setAttribute("aria-disabled", "true");
      row.setAttribute("role", "option");
      row.append(el("i", "ui-cursor"), el("span", "ui-row-label", label));
      // Only a real move of the pointer selects: a list that opens under a resting one must not.
      row.addEventListener("pointermove", (e) => {
        if (e.movementX !== 0 || e.movementY !== 0) this.select(index);
      });
      row.addEventListener("pointerdown", (e) => {
        e.stopPropagation();
        this.select(index);
        this.confirm();
      });
      return row;
    });
    this.root.replaceChildren(...this.rows);
    this.at = -1;
    this.mark(selected);
  }

  public select(index: number): void {
    if (this.mark(index)) this.onMove?.(this.at);
  }

  /** Marks a row; false when it was. */
  private mark(index: number): boolean {
    const next = Math.max(0, Math.min(index, this.rows.length - 1));
    if (next === this.at) return false;
    this.at = next;
    this.rows.forEach((row, i) => {
      row.classList.toggle("is-picked", i === next);
      row.setAttribute("aria-selected", String(i === next));
    });
    this.rows[next]?.scrollIntoView({ block: "nearest" });
    return true;
  }

  public move(direction: UiDirection): void {
    this.select(moveInGrid(this.at, direction, this.rows.length, this.columns));
  }

  public confirm(): void {
    if (this.rows.length > 0 && !this.off[this.at]) this.onPick(this.at);
  }
}

/** A bar that fills and drains (HP, EXP); below a half and a fifth its colour warns. */
export class Gauge {
  public readonly root = el("div", "ui-gauge");
  private readonly bar = el("i");

  constructor() {
    this.root.setAttribute("role", "meter");
    this.root.append(this.bar);
  }

  public set(value: number, max: number): void {
    const { fraction, state } = gaugeState(value, max);
    this.bar.style.transform = `scaleX(${fraction})`;
    this.root.dataset.state = state;
    this.root.setAttribute("aria-valuemax", String(max));
    this.root.setAttribute("aria-valuenow", String(value));
  }
}
