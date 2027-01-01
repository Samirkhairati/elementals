// Where the player is in the menu and what each key does there. Pure (no DOM, no Phaser): menu/GameMenu.ts feeds it keys and
// clicks, menu/MenuView.ts draws it.

import { moveCursor } from "@/components/dialogueText";
import type { MenuRegistry } from "./registry";
import type { MenuEntry, MenuItem, MenuPage, MenuSlider } from "./types";

/** Which column the keys move in. */
export type MenuFocus = "pages" | "items";

const isEntry = (item: MenuItem): item is MenuEntry => item.kind !== "heading";

/** The items that match every word of `query`; headings left with nothing under them go too. */
export function filterItems(items: readonly MenuItem[], query: string): MenuItem[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [...items];
  const matches = items.filter((item) => {
    if (!isEntry(item)) return true;
    const text = `${item.label} ${item.detail ?? ""}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
  return matches.filter((item, i) => isEntry(item) || (matches[i + 1] !== undefined && isEntry(matches[i + 1])));
}

export class MenuModel {
  private readonly registry: MenuRegistry;
  private pageList: MenuPage[] = [];
  private itemList: MenuItem[] = [];
  private pageId = "";
  /** The item last selected on each page. */
  private readonly selectedOn = new Map<string, string>();
  private queryText = "";
  private column: MenuFocus = "pages";

  constructor(registry: MenuRegistry) {
    this.registry = registry;
  }

  public get pages(): readonly MenuPage[] {
    return this.pageList;
  }

  public get page(): MenuPage | undefined {
    return this.pageList.find((p) => p.id === this.pageId);
  }

  public get items(): readonly MenuItem[] {
    return this.itemList;
  }

  public get focus(): MenuFocus {
    return this.column;
  }

  public get query(): string {
    return this.queryText;
  }

  /** The selected item (it is highlighted while the items have the focus). */
  public get selected(): MenuEntry | undefined {
    const id = this.selectedOn.get(this.pageId);
    return this.entries().find((i) => i.id === id);
  }

  /** The menu opens: on the page it was left on, in the list of pages, each page at its own start again. */
  public open(): void {
    this.selectedOn.clear();
    this.queryText = "";
    this.column = "pages";
    this.refresh();
  }

  /** Reads the pages and the items again, keeping the place as far as it still exists. */
  public refresh(): void {
    this.pageList = this.registry.pages();
    if (!this.page) {
      this.pageId = this.pageList[0]?.id ?? "";
      this.queryText = "";
    }
    this.itemList = filterItems(this.page?.items() ?? [], this.queryText);
    if (!this.selected) {
      const entries = this.entries();
      const start = this.queryText ? undefined : this.page?.start?.();
      const first = entries.find((i) => i.id === start) ?? entries[0];
      if (first) this.selectedOn.set(this.pageId, first.id);
    }
    if (this.entries().length === 0 && !this.queryText) this.column = "pages";
  }

  public selectPage(id: string): void {
    if (id !== this.pageId) this.queryText = "";
    this.pageId = id;
    this.column = "pages";
    this.refresh();
  }

  /** The next or previous page, wherever the focus is. */
  public stepPage(delta: number): void {
    const at = this.pageList.findIndex((p) => p.id === this.pageId);
    const next = this.pageList[moveCursor(at, delta, this.pageList.length)];
    if (next) this.selectPage(next.id);
  }

  public selectItem(id: string): void {
    if (!this.entries().some((i) => i.id === id)) return;
    this.selectedOn.set(this.pageId, id);
    this.column = "items";
  }

  public setQuery(query: string): void {
    this.queryText = query;
    this.column = "items";
    // What was selected may be filtered out; the first match is then.
    this.refresh();
  }

  /** Up or down. */
  public move(delta: number): void {
    if (this.column === "pages") return this.stepPage(delta);
    const entries = this.entries();
    const at = entries.findIndex((i) => i.id === this.selected?.id);
    const next = entries[moveCursor(at, delta, entries.length)];
    if (next) this.selectedOn.set(this.pageId, next.id);
  }

  /** Left or right: changes a value, else moves between the two columns. */
  public side(delta: -1 | 1): void {
    if (this.column === "pages") {
      if (delta > 0) this.enterItems();
      return;
    }
    const item = this.selected;
    if (item && item.kind !== "action") return this.adjust(item, delta);
    if (delta < 0) this.column = "pages";
  }

  /** The confirm key: into the items, or uses the selected one. Returns the action to run, if that is what it is. */
  public confirm(): Extract<MenuEntry, { kind: "action" }> | undefined {
    if (this.column === "pages") {
      this.enterItems();
      return undefined;
    }
    const item = this.selected;
    if (!item || item.disabled) return undefined;
    if (item.kind === "action") return item;
    if (item.kind === "toggle") item.set(!item.get());
    else if (item.kind === "choice") this.adjust(item, 1);
    this.refresh();
    return undefined;
  }

  /** The cancel key: drops the search, then goes back to the pages; false = there is nothing left to go back from. */
  public back(): boolean {
    if (this.queryText) {
      this.queryText = "";
      this.refresh();
      return true;
    }
    if (this.column === "items") {
      this.column = "pages";
      return true;
    }
    return false;
  }

  /** Steps a value: a toggle off (left) or on (right), a slider by its step, a choice to its neighbour (round at the ends). */
  public adjust(item: MenuEntry, delta: -1 | 1): void {
    if (item.disabled || item.kind === "action") return;
    if (item.kind === "toggle") {
      item.set(delta > 0);
    } else if (item.kind === "slider") {
      this.slide(item, item.get() + delta * item.step);
    } else {
      const at = item.options.findIndex((o) => o.value === item.get());
      const next = item.options[at < 0 ? 0 : moveCursor(at, delta, item.options.length)];
      if (next) item.set(next.value);
    }
    this.refresh();
  }

  /** Sets a slider to its step nearest to `value`. */
  public slide(item: MenuSlider, value: number): void {
    const at = Math.round((value - item.min) / item.step) * item.step + item.min;
    item.set(Math.max(item.min, Math.min(item.max, Number(at.toFixed(6)))));
  }

  private entries(): MenuEntry[] {
    return this.itemList.filter(isEntry);
  }

  private enterItems(): void {
    if (this.entries().length > 0) this.column = "items";
  }
}
