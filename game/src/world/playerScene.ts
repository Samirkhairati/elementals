// The player as a scene (docs/scripting-v2-plan.md S2, docs/game-runtime.md "The player scene"): Game Settings › Player scene
// names a scene of project/scenes (default `player`, which the project ships and the author edits like any scene); on every map the
// game makes the player from what that scene spawns (`data/scenes/<id>.json`). Without it (none picked, or the game does not have
// it) the built-in player stands in (ecs/prefabs/PlayerPrefab.ts). Pure.

import { PLAYER_SCENE_ID } from "@shared/playerScene.ts";
import { characterIdsOfMap, createDefaultComponent, isRecord, isTileAnchor, type EngineEntity, type Facing } from "@shared/engine/index.ts";

/** The editor id of the player (what `player` targets and `game.player` find; the scene's other nodes become `player/<id>`). */
export const PLAYER_ID = "player";
/** The group every player is in. */
export const PLAYER_GROUP = "player";

type Components = Record<string, unknown>;

/** The default of Game Settings › Player scene (the scene the project ships). */
export const DEFAULT_PLAYER_SCENE = PLAYER_SCENE_ID;

/**
 * The entities of the picked player scene, or null for the built-in player (none picked, or the game does not have it: `missing`
 * hears of a scene that was picked but is not there, except the default one, which a project may simply not have).
 */
export function pickedPlayerScene(sceneId: string, scene: (id: string) => readonly EngineEntity[] | undefined, missing?: (id: string) => void): readonly EngineEntity[] | null {
  if (sceneId === "") return null;
  const entities = scene(sceneId);
  if (!entities || entities.length === 0) {
    if (sceneId !== DEFAULT_PLAYER_SCENE) missing?.(sceneId);
    return null;
  }
  return entities;
}

/** The characters the player scene draws with (loaded with every map). */
export function playerSceneCharacters(entities: readonly EngineEntity[] | null): string[] {
  return entities ? characterIdsOfMap({ fileName: "", name: "", entities: entities as never }) : [];
}
const componentsOf = (e: EngineEntity): Components => (isRecord(e.components) ? (e.components as Components) : {});
const parentOf = (e: EngineEntity): string | undefined => (e as { parent?: string }).parent;

/** Which of the scene's entities is the player: the one with the player controller, else the root (the first that sits in no other). */
export function playerIndexOf(entities: readonly EngineEntity[]): number {
  const controlled = entities.findIndex((e) => {
    const m = componentsOf(e).Movement;
    return isRecord(m) && m.controller === "player";
  });
  if (controlled >= 0) return controlled;
  const root = entities.findIndex((e) => parentOf(e) === undefined);
  return root >= 0 ? root : entities.length > 0 ? 0 : -1;
}

export interface PlayerPlacement {
  /** Where the player's feet stand (its anchor, map pixels). */
  at: { x: number; y: number };
  facing?: Facing;
  /** Draw depth (the map's `playerZ`); the scene's own otherwise. */
  depth?: number;
  /** The walking speed of a player Movement the scene does not have (Game Settings › Walking speed). */
  speed: number;
}

/**
 * The scene's entities placed as the player: the player node lands on `at` and what else the scene holds keeps its offset from
 * it; ids become `player` (the player) and `player/<id>` (the rest, `parent` following); the player gets the `player` group, the
 * player controller (a Movement of another controller becomes the player's, keeping its speed; none = one at `speed`), the
 * depth and the facing. Null when the scene has no entity.
 */
export function playerSceneEntities(entities: readonly EngineEntity[], place: PlayerPlacement): EngineEntity[] | null {
  const index = playerIndexOf(entities);
  if (index < 0) return null;
  const own = entities[index];
  const ownT = componentsOf(own).Transform as { x?: number; y?: number } | undefined;
  const dx = place.at.x - (ownT?.x ?? 0);
  const dy = place.at.y - (ownT?.y ?? 0);
  const idOf = new Map(entities.map((e, i) => [e.id, i === index ? PLAYER_ID : `${PLAYER_ID}/${e.id}`]));
  return entities.map((e, i) => {
    const components: Components = { ...componentsOf(e) };
    const t = (components.Transform ?? {}) as Record<string, unknown>;
    const x = (typeof t.x === "number" ? t.x : 0) + dx;
    const y = (typeof t.y === "number" ? t.y : 0) + dy;
    components.Transform = { ...t, x, y, free: !isTileAnchor(x, y), ...(i === index && place.depth !== undefined ? { depth: place.depth } : {}) };
    const out = { ...e, id: idOf.get(e.id) ?? `${PLAYER_ID}/${e.id}`, x, y, components } as EngineEntity & { parent?: string; groups?: string[] };
    const parent = parentOf(e);
    if (parent !== undefined) out.parent = idOf.get(parent) ?? parent;
    if (i !== index) return out;
    // the player itself
    if (out.parent !== undefined) delete out.parent;
    const groups = Array.isArray(out.groups) ? out.groups : [];
    out.groups = groups.includes(PLAYER_GROUP) ? groups : [...groups, PLAYER_GROUP];
    const movement = components.Movement;
    components.Movement = isRecord(movement) ? { ...movement, controller: "player" } : createDefaultComponent("Movement", { controller: "player", speed: place.speed });
    const sprite = components.Sprite;
    if (isRecord(sprite) && place.facing) components.Sprite = { ...sprite, facing: place.facing };
    return out;
  });
}
