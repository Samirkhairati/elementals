// The game menu on screen: HTML over the canvas (ui/domLayer.ts), drawn from a MenuModel. Rows are kept and updated in place
// while the page lists the same items, so a click never lands on a row that was just replaced.

import { settingsStore } from "@/core/SettingsStore";
import { actionKeysOf, keyLabel } from "@shared/inputMap.ts";
import { el, setText } from "@/ui/domLayer";
import { gameTexts } from "@/text/GameTexts";
import { iconPath } from "./icons";
import type { MenuModel } from "./MenuModel";
import type { MenuItem, MenuPage } from "./types";

export interface MenuViewEvents {
  /** The button in the corner. */
  open(): void;
  close(): void;
  page(id: string): void;
  /** The pointer moved onto an item. */
  hover(id: string): void;
  use(id: string): void;
  step(id: string, delta: -1 | 1): void;
  /** The pointer on a slider: `at` is 0 (left end) to 1. */
  slide(id: string, at: number): void;
  search(query: string): void;
  searchKey(event: KeyboardEvent): void;
}

interface Row {
  root: HTMLElement;
  update(item: MenuItem, selected: boolean): void;
}

function icon(rows: readonly string[]): SVGElement {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", `0 0 ${Math.max(...rows.map((r) => r.length))} ${rows.length}`);
  svg.setAttribute("aria-hidden", "true");
  svg.classList.add("menu-icon");
  const path = document.createElementNS(ns, "path");
  path.setAttribute("d", iconPath(rows));
  svg.append(path);
  return svg;
}

/** A button that never takes the keyboard focus: the keys belong to the menu, and Space would press it a second time. */
function button(className: string, onClick: () => void): HTMLButtonElement {
  const b = el("button", className);
  b.type = "button";
  b.tabIndex = -1;
  b.addEventListener("mousedown", (e) => e.preventDefault());
  b.addEventListener("click", onClick);
  return b;
}

/** A word of the menu in the player's language. */
const say = (text: string): string => (text ? gameTexts.ui(text) : text);

const keycap = (key: string): HTMLElement => el("kbd", "menu-key", keyLabel(key));

export class MenuView {
  private readonly events: MenuViewEvents;
  private readonly opener: HTMLButtonElement;
  private readonly root = el("div", "menu");
  private readonly pageList = el("nav", "menu-pages");
  private readonly title = el("h1", "menu-title");
  private readonly description = el("p", "menu-description");
  private readonly search = el("input", "menu-search");
  private readonly list = el("div", "menu-items");
  private readonly empty = el("p", "menu-empty");
  private readonly status = el("p", "menu-status");
  private readonly hints = el("div", "menu-hints");
  private readonly searchHint = el("span", "menu-hint");
  private readonly closer: HTMLButtonElement;
  /** The language the hints were drawn in. */
  private hintsIn = "";
  private pageRows = new Map<string, HTMLElement>();
  private rows = new Map<string, Row>();
  /** What the rows were made for. */
  private pagesDrawn = "";
  private itemsDrawn = "";
  private selectedDrawn = "";

  constructor(parent: HTMLElement, events: MenuViewEvents) {
    this.events = events;
    this.opener = button("menu-opener", () => events.open());
    parent.append(this.opener);

    this.root.setAttribute("role", "dialog");
    this.root.setAttribute("aria-label", "Game menu");
    this.root.addEventListener("click", (e) => {
      if (e.target === this.root) events.close();
    });

    this.searchHint.append(keycap("/"), "Search");
    this.search.type = "text";
    this.search.spellcheck = false;
    this.search.autocomplete = "off";
    this.search.addEventListener("input", () => events.search(this.search.value));
    this.search.addEventListener("keydown", (e) => events.searchKey(e));

    this.list.setAttribute("role", "listbox");
    this.status.setAttribute("role", "status");
    const closer = button("menu-close", () => events.close());
    this.closer = closer;

    const heading = el("div", "menu-heading");
    heading.append(this.title, this.description);
    const header = el("header", "menu-header");
    header.append(heading, this.search);
    const body = el("section", "menu-body");
    body.append(header, this.list, this.empty);
    const footer = el("footer", "menu-footer");
    footer.append(this.hints, this.status, closer);
    const panel = el("div", "menu-panel");
    panel.append(this.pageList, body, footer);
    this.root.append(panel);
    this.root.hidden = true;
    parent.append(this.root);
  }

  public setOpen(open: boolean): void {
    this.root.hidden = !open;
    if (open) this.hints.replaceChildren();
    else this.search.blur();
  }

  public setButton(shown: boolean, key: string): void {
    this.opener.classList.toggle("is-shown", shown);
    this.opener.replaceChildren(say("Menu"), ...(key ? [keycap(key)] : []));
  }

  public setStatus(text: string): void {
    setText(this.status, say(text));
  }

  public focusSearch(): void {
    if (this.search.hidden) return;
    this.search.focus();
    this.search.select();
  }

  public blurSearch(): void {
    this.search.blur();
  }

  public destroy(): void {
    this.opener.remove();
    this.root.remove();
  }

  public render(model: MenuModel): void {
    this.root.dataset.focus = model.focus;
    this.root.classList.toggle("is-empty", model.items.length === 0);
    if (this.hintsIn !== gameTexts.language || !this.hints.hasChildNodes()) this.drawHints();
    this.drawPages(model);
    const page = model.page;
    setText(this.title, say(page?.label ?? ""));
    setText(this.description, say(page?.description ?? ""));
    this.search.hidden = !page?.search;
    this.search.placeholder = page?.search ?? "";
    this.searchHint.hidden = !page?.search;
    if (this.search.value !== model.query) this.search.value = model.query;
    this.drawItems(model, page);
  }

  private drawPages(model: MenuModel): void {
    const drawn = JSON.stringify(model.pages.map((p) => [p.id, say(p.label)]));
    if (drawn !== this.pagesDrawn) {
      this.pagesDrawn = drawn;
      this.pageRows = new Map(
        model.pages.map((page) => {
          const row = button("menu-page", () => this.events.page(page.id));
          row.append(el("i", "ui-cursor"));
          if (page.icon) row.append(icon(page.icon));
          row.append(el("span", "", say(page.label)));
          return [page.id, row];
        }),
      );
      this.pageList.replaceChildren(...this.pageRows.values());
    }
    for (const [id, row] of this.pageRows) {
      row.classList.toggle("is-current", id === model.page?.id);
      if (id === model.page?.id) row.setAttribute("aria-current", "page");
      else row.removeAttribute("aria-current");
    }
  }

  private drawItems(model: MenuModel, page: MenuPage | undefined): void {
    const drawn = JSON.stringify([page?.id, model.items.map((i) => [i.kind, i.id])]);
    const remade = drawn !== this.itemsDrawn;
    if (remade) {
      this.itemsDrawn = drawn;
      this.rows = new Map(model.items.map((item) => [item.id, this.makeRow(item)]));
      this.list.replaceChildren(...[...this.rows.values()].map((r) => r.root));
      this.list.scrollTop = 0;
    }
    const selected = model.selected?.id ?? "";
    for (const item of model.items) this.rows.get(item.id)?.update(item, item.id === selected);
    if (remade || selected !== this.selectedDrawn) {
      this.selectedDrawn = selected;
      this.rows.get(selected)?.root.scrollIntoView({ block: "nearest" });
    }
    this.empty.hidden = model.items.length > 0;
    setText(this.empty, page?.empty ?? "Nothing here yet");
  }

  private makeRow(item: MenuItem): Row {
    if (item.kind === "heading") {
      const root = el("h2", "menu-group", say(item.label));
      return { root, update: (now) => setText(root, say(now.label)) };
    }
    const { id } = item;
    const root = el("div", "menu-item");
    root.setAttribute("role", "option");
    // Only a real move of the pointer selects: rows scrolling under a resting one must not.
    root.addEventListener("pointermove", (e) => {
      if ((e.movementX !== 0 || e.movementY !== 0) && !root.matches(".is-selected.is-focused")) this.events.hover(id);
    });
    root.addEventListener("mousedown", (e) => e.preventDefault());
    root.addEventListener("click", () => this.events.use(id));

    const label = el("span", "menu-label");
    const detail = el("span", "menu-detail");
    const text = el("span", "menu-text");
    text.append(label, detail);
    root.append(text);

    let updateValue: (now: MenuItem) => void;
    if (item.kind === "toggle") {
      if (item.shortcut) root.append(keycap(item.shortcut));
      const box = el("span", "menu-switch");
      root.append(box);
      updateValue = (now) => {
        if (now.kind !== "toggle") return;
        const on = now.get();
        box.classList.toggle("is-on", on);
        root.setAttribute("aria-checked", String(on));
      };
    } else if (item.kind === "choice") {
      const value = el("span", "menu-value");
      const arrow = (delta: -1 | 1) => {
        const b = button(delta < 0 ? "menu-step is-back" : "menu-step", () => this.events.step(id, delta));
        b.setAttribute("aria-label", delta < 0 ? "Previous" : "Next");
        b.addEventListener("click", (e) => e.stopPropagation());
        return b;
      };
      const stepper = el("span", "menu-stepper");
      stepper.append(arrow(-1), value, arrow(1));
      root.append(stepper);
      updateValue = (now) => {
        if (now.kind === "choice") setText(value, say(now.options.find((o) => o.value === now.get())?.label ?? now.get()));
      };
    } else if (item.kind === "slider") {
      const value = el("span", "menu-value is-number");
      const fill = el("span", "menu-bar-fill");
      const bar = el("span", "menu-bar");
      bar.append(fill);
      const to = (e: PointerEvent) => {
        const box = bar.getBoundingClientRect();
        if (box.width > 0) this.events.slide(id, Math.max(0, Math.min(1, (e.clientX - box.left) / box.width)));
      };
      bar.addEventListener("pointerdown", (e) => {
        bar.setPointerCapture(e.pointerId);
        to(e);
      });
      bar.addEventListener("pointermove", (e) => {
        if (bar.hasPointerCapture(e.pointerId)) to(e);
      });
      bar.addEventListener("click", (e) => e.stopPropagation());
      const control = el("span", "menu-slider");
      control.append(bar, value);
      root.append(control);
      updateValue = (now) => {
        if (now.kind !== "slider") return;
        const v = now.get();
        fill.style.width = `${(100 * (v - now.min)) / (now.max - now.min)}%`;
        setText(value, now.text(v));
      };
    } else {
      const badge = el("span", "menu-badge");
      root.append(badge);
      updateValue = (now) => {
        const said = now.kind === "action" ? (now.badge ?? "") : "";
        badge.hidden = !said;
        setText(badge, said);
      };
    }

    return {
      root,
      update: (now, selected) => {
        if (now.kind === "heading") return;
        setText(label, say(now.label));
        setText(detail, say(now.detail ?? ""));
        detail.hidden = !now.detail;
        root.classList.toggle("is-selected", selected);
        root.classList.toggle("is-focused", this.root.dataset.focus === "items");
        root.classList.toggle("is-disabled", now.disabled === true);
        root.setAttribute("aria-selected", String(selected));
        root.setAttribute("aria-disabled", String(now.disabled === true));
        updateValue(now);
      },
    };
  }

  private drawHints(): void {
    this.hintsIn = gameTexts.language;
    this.closer.textContent = say("Close");
    const map = settingsStore.controls.actions;
    const hint = (keys: string[], label: string) => {
      const node = el("span", "menu-hint");
      node.append(...keys.map(keycap), label);
      return node;
    };
    this.hints.replaceChildren(hint(["UP", "DOWN", "LEFT", "RIGHT"], say("Move")), hint(["ENTER"], say("Pick")), hint([actionKeysOf(map, "cancel")?.[0] ?? "ESCAPE"], say("Back")), this.searchHint);
  }
}
