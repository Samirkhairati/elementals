// Which map the game starts on (docs/game-runtime.md "Play scene"): the first map, `?map=<id>`, or with `?scene=<id>` the scene's
// play map, which the asset sync writes for every scene (`data/scene-maps/<id>.json`, shared/mapScene.ts `playMapOfScene`): a map
// scene is its own map, any other scene stands in the middle of a blank stage with the player below it. Pure.

import { PLAY_START_PROPERTY } from "@shared/mapScene.ts";
import { tiledProps } from "./tiledRaw";

/** A map the game knows: its key (the map id) and where its Tiled JSON is. */
export interface MapEntry {
  key: string;
  url: string;
}

/** The game map key of a scene's play map (not a map id an author picks: maps never start with it). */
export const playMapKey = (sceneId: string): string => `scene:${sceneId}`;

/** Where the sync writes a scene's play map. */
export const playMapUrl = (sceneId: string): string => `data/scene-maps/${sceneId.split("/").map(encodeURIComponent).join("/")}.json`;

/** The maps of the game, plus the play map of `?scene=` (it is loaded and played like a map). */
export function withPlayMap(maps: readonly MapEntry[], scene: string | undefined): MapEntry[] {
  return scene ? [...maps, { key: playMapKey(scene), url: playMapUrl(scene) }] : [...maps];
}

/** The map to start on and, when the URL asked for one the game does not have, what to warn. */
export function startMapKey(maps: readonly MapEntry[], params: { map?: string; scene?: string }): { key: string; warning?: string } {
  if (params.scene) return { key: playMapKey(params.scene) };
  const first = maps[0]?.key ?? "";
  if (!params.map) return { key: first };
  if (maps.some((m) => m.key === params.map)) return { key: params.map };
  return { key: first, warning: `?map=${params.map}: no such map, starting on "${first}"` };
}

/** Where a play map stands the player (its `playStart` property, `"col,row"`); undefined = the map's centre. */
export function playStartOf(raw: unknown): { col: number; row: number } | undefined {
  const value = tiledProps(raw)[PLAY_START_PROPERTY];
  if (typeof value !== "string") return undefined;
  const m = /^(-?\d+),(-?\d+)$/.exec(value.trim());
  return m ? { col: Number(m[1]), row: Number(m[2]) } : undefined;
}
