import { isRecord, normalizeDatabase, parseCommonManifest, type CommonEvent, type GameDatabase } from "@shared/engine/index.ts";

export interface TilesetEntry {
  /** Tiled tileset name; also the Phaser texture key. */
  name: string;
  /** URL relative to the web root, e.g. `graphics/tilesets/grass.png`. */
  file: string;
}


/** Parses `data/tilesets.json` defensively (unusable entries are dropped, duplicates keep the first). */
export function parseTilesetManifest(raw: unknown): TilesetEntry[] {
  const list = isRecord(raw) && Array.isArray(raw.tilesets) ? raw.tilesets : [];
  const seen = new Set<string>();
  const out: TilesetEntry[] = [];
  for (const t of list) {
    if (!isRecord(t) || typeof t.name !== "string" || typeof t.file !== "string" || !t.name || !t.file) continue;
    if (seen.has(t.name)) continue;
    seen.add(t.name);
    out.push({ name: t.name, file: t.file });
  }
  return out;
}

/** Cache keys the Boot scene stores the manifests under. */
export const MANIFEST_KEYS = {
  characters: "manifest:characters",
  database: "manifest:database",
  common: "manifest:common",
  tilesets: "manifest:tilesets",
  settings: "manifest:settings",
  looks: "manifest:looks",
  shaders: "manifest:shaders",
  plugins: "manifest:plugins",
  autoloads: "manifest:autoloads",
  packs: "manifest:packs",
  resources: "manifest:resources",
  scenes: "manifest:scenes",
  mapGroups: "manifest:mapGroups",
  audio: "manifest:audio",
  texts: "manifest:texts",
} as const;

/** Cache key of what a scene spawns (`data/scenes/<id>.json`). */
export const sceneKey = (id: string): string => `scene:${id}`;

/** Cache key of the records of one resource table (`data/resources/<id>.json`). */
export const resourceKey = (id: string): string => `resource:${id}`;

export const MANIFEST_URLS = {
  characters: "data/characters.json",
  database: "data/database.json",
  common: "data/common.json",
  tilesets: "data/tilesets.json",
  settings: "data/settings.json",
  looks: "data/looks.json",
  shaders: "data/shaders.json",
  plugins: "data/plugins.json",
  autoloads: "data/autoloads.json",
  packs: "data/packs.json",
  resources: "data/resources.json",
  scenes: "data/scenes.json",
  mapGroups: "data/map-groups.json",
  audio: "data/audio.json",
  texts: "data/texts.json",
} as const;

/** Where what a scene spawns is (`id` as `data/scenes.json` lists it). */
export const sceneUrl = (id: string): string => `data/scenes/${id}.json`;

/** Where the records of a resource table are (`id` is the table's id as `data/resources.json` lists it). */
export const resourceUrl = (id: string): string => `data/resources/${id}.json`;

/** Data loaded from the manifests, shared by the whole game (filled by the Preloader). */
export const gameData: { database: GameDatabase; tilesets: TilesetEntry[]; common: Map<string, CommonEvent> } = {
  database: normalizeDatabase(null),
  tilesets: [],
  common: new Map(),
};

export function setGameDatabase(raw: unknown): GameDatabase {
  gameData.database = normalizeDatabase(raw);
  return gameData.database;
}

export function setGameTilesets(raw: unknown): TilesetEntry[] {
  gameData.tilesets = parseTilesetManifest(raw);
  return gameData.tilesets;
}

export function setGameCommonEvents(raw: unknown): Map<string, CommonEvent> {
  gameData.common = new Map(parseCommonManifest(raw).map((e) => [e.id, e]));
  return gameData.common;
}
