// Saved games: one JSON snapshot of everything that outlives a map (where the player is, the game's variables, the bag, the
// appearance overrides, each plugin's part and each script's part), kept in slots. The Game scene collects and restores it
// (scenes/Game.ts); the Save Game / Load Game commands and the scripts' `game.save` / `game.load` go through a SaveService.

import { isRecord } from "@shared/engine/util.ts";

export const SAVE_VERSION = 1;

/** Where the player is. */
export interface SavedPlayer {
  x: number;
  y: number;
  facing: string;
  level?: number;
}

/** What a slot holds. Parts a version does not know are kept as they are (an older game reads what it can). */
export interface SaveSnapshot {
  version: number;
  /** ISO time of the save. */
  savedAt: string;
  /** The map's game key. */
  map: string;
  /** The player's anchor in map pixels and facing, and the height of the bridge it is on (0 = the ground; older saves: none). */
  player: SavedPlayer;
  flags: unknown;
  inventory: Record<string, number>;
  appearance: unknown;
  plugins: unknown;
  scripts: ScriptsSave;
}

/** The scripts' part: autoloads by name, the current map's node scripts by node id. */
export interface ScriptsSave {
  autoloads: Record<string, unknown>;
  nodes: Record<string, unknown>;
}

/** A snapshot read back from storage: null when it is not one (or from a newer version than this game knows). */
export function readSnapshot(raw: unknown): SaveSnapshot | null {
  if (!isRecord(raw) || typeof raw.version !== "number" || raw.version > SAVE_VERSION) return null;
  if (typeof raw.map !== "string" || raw.map === "") return null;
  const player = isRecord(raw.player) ? raw.player : {};
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
  const scripts = isRecord(raw.scripts) ? raw.scripts : {};
  const inventory: Record<string, number> = {};
  if (isRecord(raw.inventory)) for (const [k, v] of Object.entries(raw.inventory)) if (typeof v === "number" && Number.isFinite(v) && v > 0) inventory[k] = Math.trunc(v);
  return {
    version: raw.version,
    savedAt: typeof raw.savedAt === "string" ? raw.savedAt : "",
    map: raw.map,
    player: { x: num(player.x), y: num(player.y), facing: typeof player.facing === "string" ? player.facing : "down", ...(typeof player.level === "number" ? { level: player.level } : {}) },
    flags: raw.flags ?? null,
    inventory,
    appearance: raw.appearance ?? null,
    plugins: raw.plugins ?? null,
    scripts: { autoloads: isRecord(scripts.autoloads) ? { ...scripts.autoloads } : {}, nodes: isRecord(scripts.nodes) ? { ...scripts.nodes } : {} },
  };
}

/** A clean slot name: letters, digits, `-` and `_` (anything else becomes `-`), `main` when empty. */
export function slotName(slot: unknown): string {
  const clean = typeof slot === "string" ? slot.trim().replace(/[^A-Za-z0-9_-]+/g, "-").slice(0, 40) : "";
  return clean || "main";
}

/** Where slots are kept. */
export interface SaveStore {
  read(slot: string): unknown;
  write(slot: string, data: SaveSnapshot): boolean;
  remove(slot: string): void;
  slots(): string[];
}

/** The browser's localStorage under `<prefix><slot>` (nothing is kept where storage is blocked: every call fails softly). */
export function localSaveStore(prefix = "elementals:save:"): SaveStore {
  const storage = (): Storage | null => {
    try {
      return typeof localStorage === "undefined" ? null : localStorage;
    } catch {
      return null;
    }
  };
  return {
    read(slot) {
      try {
        const text = storage()?.getItem(prefix + slot);
        return text ? (JSON.parse(text) as unknown) : null;
      } catch {
        return null;
      }
    },
    write(slot, data) {
      try {
        const s = storage();
        if (!s) return false;
        s.setItem(prefix + slot, JSON.stringify(data));
        return true;
      } catch {
        return false;
      }
    },
    remove(slot) {
      try {
        storage()?.removeItem(prefix + slot);
      } catch {
        /* blocked storage */
      }
    },
    slots() {
      try {
        const s = storage();
        if (!s) return [];
        const out: string[] = [];
        for (let i = 0; i < s.length; i++) {
          const key = s.key(i);
          if (key?.startsWith(prefix)) out.push(key.slice(prefix.length));
        }
        return out.sort();
      } catch {
        return [];
      }
    },
  };
}

/** Slots in memory (tests, and where storage is not wanted). */
export function memorySaveStore(): SaveStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    read: (slot) => (data.has(slot) ? (JSON.parse(data.get(slot) as string) as unknown) : null),
    write: (slot, snap) => {
      data.set(slot, JSON.stringify(snap));
      return true;
    },
    remove: (slot) => void data.delete(slot),
    slots: () => [...data.keys()].sort(),
  };
}

/** A value as JSON would keep it (functions, cycles and the like make it undefined). */
export function jsonClone(value: unknown): unknown {
  if (value === undefined) return undefined;
  try {
    return JSON.parse(JSON.stringify(value)) as unknown;
  } catch {
    return undefined;
  }
}

/** What the saved-game service reads and restores; the Game scene supplies the real ones, tests fakes. */
export interface SaveParts {
  /** The current map's game key ('' before one is loaded). */
  map(): string;
  /** The player's anchor and facing (null without a player). */
  player(): SavedPlayer | null;
  flags: { toJSON(): unknown; reset(): void; load(snapshot: never): void };
  inventory: { toJSON(): Record<string, number>; load(counts: Record<string, number>): void };
  appearance: { snapshot(): unknown; restore(snapshot: unknown): void };
  plugins: { save(): unknown; load(saved: unknown): void };
  scripts: { saveState(): ScriptsSave; loadState(saved: ScriptsSave): void };
  /** The game key of a saved map id (undefined when the game has no such map any more). */
  resolveMap(id: string): string | undefined;
  /** Loads the map and puts the player on the anchor (events of the old map are cancelled). */
  enterMap(mapKey: string, at: SavedPlayer): Promise<void>;
  /** Now, for `savedAt` (tests pass a fixed clock). */
  now?(): Date;
}

/** Saves and loads through `parts` into `store` (what the Save Game / Load Game commands and `game.save` use). */
export class GameSaves {
  private readonly parts: SaveParts;
  public readonly store: SaveStore;

  constructor(parts: SaveParts, store: SaveStore = localSaveStore()) {
    this.parts = parts;
    this.store = store;
  }

  /** The snapshot of right now. */
  public collect(): SaveSnapshot {
    const player = this.parts.player() ?? { x: 0, y: 0, facing: "down" };
    return {
      version: SAVE_VERSION,
      savedAt: (this.parts.now?.() ?? new Date()).toISOString(),
      map: this.parts.map(),
      player,
      flags: jsonClone(this.parts.flags.toJSON()) ?? null,
      inventory: { ...this.parts.inventory.toJSON() },
      appearance: jsonClone(this.parts.appearance.snapshot()) ?? null,
      plugins: jsonClone(this.parts.plugins.save()) ?? null,
      scripts: this.parts.scripts.saveState(),
    };
  }

  public async save(slot: string): Promise<boolean> {
    if (!this.parts.map()) return false;
    return this.store.write(slotName(slot), this.collect());
  }

  /** What a slot holds, without loading it (null = nothing this game can load). */
  public peek(slot: string): SaveSnapshot | null {
    return readSnapshot(this.store.read(slotName(slot)));
  }

  public exists(slot: string): boolean {
    return this.peek(slot) !== null;
  }

  /** Restores the slot: variables, bag, appearance, plugins and scripts first, then its map with the player where it stood. */
  public async load(slot: string): Promise<boolean> {
    const snap = this.peek(slot);
    if (!snap) return false;
    const mapKey = this.parts.resolveMap(snap.map);
    if (!mapKey) return false;
    this.parts.flags.reset();
    if (snap.flags) this.parts.flags.load(snap.flags as never);
    this.parts.inventory.load(snap.inventory);
    if (snap.appearance) this.parts.appearance.restore(snap.appearance);
    if (snap.plugins) this.parts.plugins.load(snap.plugins);
    this.parts.scripts.loadState(snap.scripts);
    await this.parts.enterMap(mapKey, snap.player);
    return true;
  }
}
