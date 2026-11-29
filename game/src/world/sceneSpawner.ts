// Scenes at runtime (docs/scripting-v2-plan.md C5, docs/game-runtime.md "Spawning scenes"): `game.spawn(scene, at)`, the Spawn
// Scene command and `node.destroy()` / Destroy Node. `assets:sync` writes what a scene spawns to `data/scenes/<id>.json` (its
// entities relative to the spot, shared/mapExport.ts `exportSceneEntities`); the Preloader loads them all. A spawn is a copy
// with ids of its own (`<scene id>#<n>/<id in the scene>`), moved to the spot, its characters loaded first; a destroy takes
// the entity and everything that sits in it (its `parent` chain) out of the world.

import type { EngineEntity } from "@shared/engine/types.ts";
import { isRecord } from "@shared/engine/util.ts";
import { isTileAnchor } from "@shared/engine/placement.ts";
import { characterIdsOfMap } from "@shared/engine/index.ts";
import type { World } from "@/ecs/World";
import type { Entity } from "@/ecs/Entity";
import { ParentComponent } from "@/ecs/components/ParentComponent";
import { TransformComponent } from "@/ecs/components/TransformComponent";
import type { SceneService } from "@/events/types";

/** A scene as `data/scenes/<id>.json` holds it; null when it is not one. */
export function readSceneFile(raw: unknown): { id: string; name: string; entities: EngineEntity[] } | null {
  if (!isRecord(raw) || typeof raw.id !== "string" || !Array.isArray(raw.entities)) return null;
  return { id: raw.id, name: typeof raw.name === "string" ? raw.name : raw.id, entities: raw.entities.filter(isRecord) as unknown as EngineEntity[] };
}

/** The scene ids of `data/scenes.json`. */
export function readSceneIndex(raw: unknown): string[] {
  const list = isRecord(raw) && Array.isArray(raw.scenes) ? raw.scenes : [];
  return list.filter((s): s is string => typeof s === "string" && s !== "");
}

/**
 * The entities of one spawn: every id made `<prefix>/<id>` (a `parent` inside the scene follows it; one outside, which a scene
 * cannot have, is kept), every Transform moved by `at` and its `free` worked out again (off the tile grid = free). Pure.
 */
export function placedSceneEntities(entities: readonly EngineEntity[], at: { x: number; y: number }, prefix: string): EngineEntity[] {
  const ids = new Set(entities.map((e) => e.id));
  return entities.map((e) => {
    const t = (e.components as { Transform?: { x?: number; y?: number } }).Transform;
    const x = (t?.x ?? 0) + at.x;
    const y = (t?.y ?? 0) + at.y;
    const components = { ...e.components, Transform: { ...t, x, y, free: !isTileAnchor(x, y) } } as EngineEntity["components"];
    const out = { ...e, id: `${prefix}/${e.id}`, components } as EngineEntity & { parent?: string };
    const parent = (e as { parent?: string }).parent;
    if (parent !== undefined) out.parent = ids.has(parent) ? `${prefix}/${parent}` : parent;
    return out;
  });
}

export interface SceneSpawnerPorts {
  world: World;
  /** What a scene spawns (its `data/scenes/<id>.json`), or undefined when the game has no such scene. */
  scene(id: string): readonly EngineEntity[] | undefined;
  /** Makes the entities (the map's spawner, ecs/spawner.ts) and returns them in the same order. */
  hydrate(defs: EngineEntity[]): Entity[];
  /** Loads the characters the entities draw with, before they are made. */
  ensureCharacters?(ids: string[]): Promise<void>;
  /** After they exist: their declared variables, their event states. */
  placed?(defs: readonly EngineEntity[], entities: readonly Entity[]): void;
  /** The editor id of an entity (`EntityInfo.id`), for the `parent` chain of a destroy. */
  editorIdOf(entity: Entity): string;
  warn?(message: string): void;
}

export interface Spawned {
  /** The first entity of the scene that sits in no other (its root, for a scene whose root is an entity). */
  root: Entity | null;
  entities: Entity[];
}

export class SceneSpawner implements SceneService {
  private readonly ports: SceneSpawnerPorts;
  private count = 0;

  constructor(ports: SceneSpawnerPorts) {
    this.ports = ports;
  }

  /**
   * A copy of the scene with its origin at `at` (map pixels: an entity's anchor). Resolves with what it made, or null when the
   * game has no such scene; a scene without entities (only sprites or tiles) makes nothing and says so.
   */
  public async spawn(sceneId: string, at: { x: number; y: number }): Promise<Spawned | null> {
    const entities = this.ports.scene(sceneId);
    if (!entities) {
      this.ports.warn?.(`[Scenes] no scene "${sceneId}" in the game (is it saved in project/scenes and synced?)`);
      return null;
    }
    if (entities.length === 0) {
      this.ports.warn?.(`[Scenes] scene "${sceneId}" has no entities to spawn (its sprites and tiles are not spawned)`);
      return { root: null, entities: [] };
    }
    const defs = placedSceneEntities(entities, at, `${sceneId}#${++this.count}`);
    await this.ports.ensureCharacters?.(characterIdsOfMap({ fileName: "", name: "", entities: defs as never }));
    const made = this.ports.hydrate(defs);
    this.ports.placed?.(defs, made);
    const rootIndex = defs.findIndex((d) => (d as { parent?: string }).parent === undefined);
    return { root: made[rootIndex] ?? made[0] ?? null, entities: made };
  }

  public anchorOf(entity: Entity): { x: number; y: number } | undefined {
    const t = this.ports.world.getComponent(entity, TransformComponent);
    return t ? { x: t.x, y: t.y } : undefined;
  }

  public idOf(entity: Entity): string {
    return this.ports.editorIdOf(entity);
  }

  /** Takes the entity and everything that sits in it out of the world; returns how many entities went. */
  public destroy(entity: Entity): number {
    const { world } = this.ports;
    if (!world.isAlive(entity)) return 0;
    const gone: Entity[] = [];
    const visit = (e: Entity) => {
      gone.push(e);
      const id = this.ports.editorIdOf(e);
      if (!id) return;
      for (const [child, parent] of world.view(ParentComponent)) if (parent.parentId === id && !gone.includes(child)) visit(child);
    };
    visit(entity);
    // Children first, so nothing is left pointing at a parent that is gone.
    for (const e of gone.reverse()) world.destroyEntity(e);
    return gone.length;
  }
}
