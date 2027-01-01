// The one menu of the game: opens and closes it, and turns keys and clicks into moves of the MenuModel. What it lists comes
// from the pages registered in menu/registry.ts.

import { uiTheme } from "@/ui/theme";
import { gameState } from "@/core/GameState";
import { keyCapture } from "@/input/keyCapture";
import { keyName, keysOf } from "@/input/keys";
import { EventBus, Events } from "@/utils/EventBus";
import { MenuModel } from "./MenuModel";
import { MenuView } from "./MenuView";
import type { MenuRegistry } from "./registry";
import type { MenuAction } from "./types";

/** How often an open menu reads its pages again, for values that change by themselves (ms). */
const REFRESH_MS = 250;
const LOCK = "menu";

export class GameMenu {
  private readonly model: MenuModel;
  private readonly view: MenuView;
  private opened = false;
  private releaseKeys: () => void = () => {};
  private sinceRefresh = 0;
  /** Counts openings, so an action that finishes after the menu was closed says nothing in the next one. */
  private session = 0;
  /** What was selected when the menu was last drawn. */
  private place = "";

  constructor(parent: HTMLElement, registry: MenuRegistry) {
    this.model = new MenuModel(registry);
    this.view = new MenuView(parent, {
      open: () => EventBus.emit(Events.MENU_TOGGLED),
      close: () => this.close(),
      page: (id) =>
        this.then(() => {
          this.model.selectPage(id);
          // Where the menu is a list of its pages alone, a click opens the page as Enter does.
          if (uiTheme.current.layout.menu === "side") this.model.confirm();
        }),
      hover: (id) => this.then(() => this.model.selectItem(id)),
      use: (id) => {
        this.model.selectItem(id);
        this.confirm();
      },
      step: (id, delta) => {
        this.model.selectItem(id);
        this.then(() => this.model.side(delta));
      },
      slide: (id, at) =>
        this.then(() => {
          this.model.selectItem(id);
          const item = this.model.selected;
          if (item?.kind === "slider" && !item.disabled) this.model.slide(item, item.min + at * (item.max - item.min));
        }),
      search: (query) => this.then(() => this.model.setQuery(query)),
      searchKey: (event) => this.onSearchKey(event),
    });
    EventBus.on(Events.INPUT_LOCK_CHANGED, this.showButton, this);
    this.showButton();
  }

  public get isOpen(): boolean {
    return this.opened;
  }

  public toggle(): void {
    if (this.opened) this.close();
    else this.open();
  }

  public open(): void {
    if (this.opened) return;
    this.opened = true;
    this.session++;
    this.sinceRefresh = 0;
    this.releaseKeys = keyCapture.push(this.onKey);
    gameState.setInputLocked(true, LOCK);
    this.view.setStatus("");
    this.model.open();
    this.view.setOpen(true);
    this.view.render(this.model);
    this.place = this.whereNow();
    EventBus.emit(Events.UI_CUE, "pick");
    EventBus.emit(Events.MENU_OPEN, true);
  }

  public close(): void {
    if (!this.opened) return;
    this.opened = false;
    this.releaseKeys();
    gameState.setInputLocked(false, LOCK);
    this.view.setOpen(false);
    EventBus.emit(Events.UI_CUE, "close");
    EventBus.emit(Events.MENU_OPEN, false);
  }

  /** Every frame. */
  public update(delta: number): void {
    if (!this.opened) return;
    this.sinceRefresh += delta;
    if (this.sinceRefresh < REFRESH_MS) return;
    this.sinceRefresh = 0;
    this.then(() => this.model.refresh());
  }

  public destroy(): void {
    this.close();
    EventBus.off(Events.INPUT_LOCK_CHANGED, this.showButton, this);
    this.view.destroy();
  }

  /** The button that opens the menu is there while the player is free to move. */
  private showButton(): void {
    this.view.setButton(!gameState.isInputLocked, keysOf("menu")[0] ?? "");
  }

  private then(change: () => void): void {
    change();
    this.view.render(this.model);
    const place = this.whereNow();
    if (this.opened && place !== this.place) EventBus.emit(Events.UI_CUE, "move");
    this.place = place;
  }

  /** The selected page and item: another one makes the menu's sound. */
  private whereNow(): string {
    return [this.model.page?.id, this.model.focus, this.model.focus === "items" ? this.model.selected?.id : ""].join("/");
  }

  private readonly onKey = (key: string, actions: readonly string[], event: KeyboardEvent): void => {
    if (event.ctrlKey || event.metaKey || event.altKey) return; // the browser's own shortcuts
    // The arrows, Enter and Escape always work here, whatever the Input Map gives them.
    const is = (action: string, fixed: string) => key === fixed || actions.includes(action);
    if (is("up", "UP")) this.then(() => this.model.move(-1));
    else if (is("down", "DOWN")) this.then(() => this.model.move(1));
    else if (is("left", "LEFT")) this.then(() => this.model.side(-1));
    else if (is("right", "RIGHT")) this.then(() => this.model.side(1));
    else if (key === "TAB") this.then(() => this.model.stepPage(event.shiftKey ? -1 : 1));
    else if (key === "/") this.view.focusSearch();
    else if (event.repeat) return; // held down: only moving goes on
    // Enter opens the menu by default, but in it Enter picks, as in any menu.
    else if (is("action", "ENTER")) this.confirm();
    else if (is("cancel", "ESCAPE")) this.back();
    else if (actions.includes("menu")) this.close();
    else return;
    event.preventDefault();
  };

  /** Keys while the search field has the focus: it takes the letters, the rest work as in the list. */
  private onSearchKey(event: KeyboardEvent): void {
    event.stopPropagation(); // Phaser listens on the window: the game hears none of this
    if (event.isComposing) return;
    const key = keyName(event.key);
    if (key === "UP") this.then(() => this.model.move(-1));
    else if (key === "DOWN") this.then(() => this.model.move(1));
    else if (key === "ENTER") this.confirm();
    else if (key === "TAB") {
      this.view.blurSearch();
      this.then(() => this.model.stepPage(event.shiftKey ? -1 : 1));
    } else if (key === "ESCAPE") {
      this.view.blurSearch();
      if (this.model.query) this.back();
    } else return;
    event.preventDefault();
  }

  private back(): void {
    if (this.model.back()) this.view.render(this.model);
    else this.close();
  }

  private confirm(): void {
    const action = this.model.confirm();
    this.view.render(this.model);
    this.place = this.whereNow();
    if (this.model.selected || action) EventBus.emit(Events.UI_CUE, "pick");
    if (action) void this.run(action);
  }

  private async run(action: MenuAction): Promise<void> {
    if (action.closes) this.close();
    const session = this.session;
    let said: string | void;
    try {
      said = await action.run();
    } catch (err) {
      console.error(`[Menu] "${action.label}" failed`, err);
      said = `${action.label} failed`;
    }
    if (!this.opened || session !== this.session) return;
    this.view.setStatus(said ?? "");
    this.then(() => this.model.refresh());
  }
}
