// The theme the windows are drawn with now (Game Settings › Windows, docs/ui.md): the one the player picked last time, when the
// game lets them, else the project's. A screen drawn in Phaser reads its colours from `uiTheme.current` too.

import { allThemes, CLASSIC_THEME, themeById, themePictures, withoutMissingPictures, type UiSettings, type UiTheme } from "@shared/uiTheme.ts";
import type { ThemePicture } from "@shared/uiThemeCss.ts";
import { pictureUrl } from "@/world/pictureUrl";

const STORAGE_KEY = "elementals:ui-theme";

export interface ThemePorts {
  /** Loads a graphic; null when it is not there. */
  picture(id: string): Promise<ThemePicture | null>;
  read(): string | null;
  write(id: string): void;
}

export const browserThemePorts: ThemePorts = {
  async picture(id) {
    const image = new Image();
    image.src = pictureUrl(id);
    try {
      await image.decode();
      return { url: image.src, width: image.naturalWidth, height: image.naturalHeight };
    } catch {
      return null;
    }
  },
  read() {
    try {
      return localStorage.getItem(STORAGE_KEY);
    } catch {
      return null;
    }
  },
  write(id) {
    try {
      localStorage.setItem(STORAGE_KEY, id);
    } catch {
      /* blocked storage: the choice lasts until the page is closed */
    }
  },
};

export class ThemeStore {
  private settings: UiSettings = { theme: CLASSIC_THEME.id, playerPicks: false, themes: [] };
  private readonly ports: ThemePorts;
  private readonly loaded = new Map<string, ThemePicture>();
  private readonly listeners = new Set<() => void>();
  private shown: UiTheme = CLASSIC_THEME;
  /** The last theme asked for: an older one whose pictures come later is dropped. */
  private asked = 0;

  constructor(ports: ThemePorts = browserThemePorts) {
    this.ports = ports;
  }

  public get current(): UiTheme {
    return this.shown;
  }

  public get pictures(): ReadonlyMap<string, ThemePicture> {
    return this.loaded;
  }

  /** What the player may choose from; nothing when the game does not let them, or there is only one. */
  public get choices(): readonly { id: string; name: string }[] {
    const all = allThemes(this.settings);
    return this.settings.playerPicks && all.length > 1 ? all.map(({ id, name }) => ({ id, name })) : [];
  }

  /** Takes the project's settings and shows the theme the game starts with. */
  public start(settings: UiSettings): Promise<void> {
    this.settings = settings;
    const picked = settings.playerPicks ? this.ports.read() : null;
    return this.use(picked && allThemes(settings).some((t) => t.id === picked) ? picked : settings.theme);
  }

  /** The player picks a theme: remembered for the next time. */
  public pick(id: string): Promise<void> {
    this.ports.write(id);
    return this.use(id);
  }

  /** Shows a theme once its pictures are there; what is on the screen changes with it. */
  public async use(id: string): Promise<void> {
    const theme = themeById(this.settings, id);
    const turn = ++this.asked;
    await Promise.all(
      themePictures(theme)
        .filter((p) => !this.loaded.has(p))
        .map(async (p) => {
          const picture = await this.ports.picture(p);
          if (picture) this.loaded.set(p, picture);
          else console.warn(`[ui] the theme "${theme.name}" has no picture "${p}" (run \`npm run assets:sync\`)`);
        }),
    );
    if (turn !== this.asked) return;
    this.shown = withoutMissingPictures(theme, (p) => this.loaded.has(p));
    for (const listener of this.listeners) listener();
  }

  /** Calls back when another theme is shown. */
  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}

/** The theme of the page. */
export const uiTheme = new ThemeStore();
