import type { MenuPage } from "./types";

const DEFAULT_ORDER = 50;

/** The pages of the game menu. Whoever has something for the player to pick registers a page (the Game scene, plugins). */
export class MenuRegistry {
  private readonly byId = new Map<string, MenuPage>();

  /** Adds a page (one with the same id is replaced); the returned function takes it away again. */
  public register(page: MenuPage): () => void {
    this.byId.set(page.id, page);
    return () => {
      if (this.byId.get(page.id) === page) this.byId.delete(page.id);
    };
  }

  /** The pages to list now, in order. */
  public pages(): MenuPage[] {
    return [...this.byId.values()]
      .filter((p) => p.visible?.() ?? true)
      .sort((a, b) => (a.order ?? DEFAULT_ORDER) - (b.order ?? DEFAULT_ORDER) || a.label.localeCompare(b.label));
  }
}

/** The game's menu (one per page load, like `gameState`). */
export const gameMenu = new MenuRegistry();
