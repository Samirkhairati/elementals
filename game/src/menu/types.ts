// What the game menu shows (docs/game-runtime.md "The game menu"): pages down the left, the picked page's items on the right.
// A page is plain data and functions, no DOM: the core's are in menu/pages.ts, a plugin returns its own as `menu`.

interface MenuItemBase {
  /** Unique on its page. */
  id: string;
  label: string;
  /** Small text under the label. */
  detail?: string;
  /** Shown greyed and cannot be used. */
  disabled?: boolean;
}

/** Does something when picked. */
export interface MenuAction extends MenuItemBase {
  kind: "action";
  /** A small tag at the end of the row ("Here"). */
  badge?: string;
  /** Close the menu first, then run. */
  closes?: boolean;
  /** A returned (or resolved) text is shown at the bottom of the menu: what happened. */
  run(): void | string | Promise<void | string>;
}

/** On or off. */
export interface MenuToggle extends MenuItemBase {
  kind: "toggle";
  /** The key that does the same while playing, shown on the row (a key name of input/keys.ts). */
  shortcut?: string;
  get(): boolean;
  set(on: boolean): void;
}

export interface MenuOption {
  value: string;
  label: string;
}

/** One of several values, stepped through with left / right. */
export interface MenuChoice extends MenuItemBase {
  kind: "choice";
  options: readonly MenuOption[];
  get(): string;
  set(value: string): void;
}

/** A number on a bar, stepped with left / right or dragged. */
export interface MenuSlider extends MenuItemBase {
  kind: "slider";
  min: number;
  max: number;
  step: number;
  get(): number;
  set(value: number): void;
  /** What the row says for a value ("80 %"). */
  text(value: number): string;
}

/** A title over the items that follow it; never selected. */
export interface MenuHeading {
  kind: "heading";
  id: string;
  label: string;
}

export type MenuEntry = MenuAction | MenuToggle | MenuChoice | MenuSlider;
export type MenuItem = MenuEntry | MenuHeading;

export interface MenuPage {
  /** Unique; a plugin's is `<pluginId>.<name>`. */
  id: string;
  label: string;
  /** Pixel art, one string per row, `#` = a filled pixel (menu/icons.ts has some). */
  icon?: readonly string[];
  /** Lower comes first (the core's: Maps 10, Save 20, Settings 80, Debug 90); 50 when left out. */
  order?: number;
  /** One line under the page's title. */
  description?: string;
  /** Gives the page a search field with this placeholder; it filters by label and detail. */
  search?: string;
  /** Said when the page has nothing to show. */
  empty?: string;
  /** The item selected the first time the page is entered (default: the first). */
  start?(): string | undefined;
  /** Whether the page is listed now (default: always). */
  visible?(): boolean;
  /** Read again each time the menu is drawn, so labels and states are always current. */
  items(): MenuItem[];
}
