// The player as a scene (docs/scripting-v2-plan.md S2): which node is the player, how the scene is placed, what spawnPlayer makes.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { EngineEntity } from "@shared/engine/index.ts";
import { DEFAULT_PLAYER_SCENE, pickedPlayerScene, playerIndexOf, playerSceneCharacters, playerSceneEntities } from "./playerScene";
import { spawnPlayer } from "@/ecs/spawner";
import { World } from "@/ecs/World";
import { TransformComponent } from "@/ecs/components/TransformComponent";
import { SpriteComponent } from "@/ecs/components/SpriteComponent";
import { ColliderComponent } from "@/ecs/components/ColliderComponent";
import { PlayerControlComponent } from "@/ecs/components/PlayerControlComponent";
import { GroupsComponent } from "@/ecs/components/GroupsComponent";
import { EntityInfoComponent } from "@/ecs/components/EntityInfoComponent";
import { ParentComponent } from "@/ecs/components/ParentComponent";
import { GridMovementComponent } from "@/ecs/components/GridMovementComponent";
import { CameraComponent } from "@/ecs/components/CameraComponent";
import { testSprites } from "@/test/helpers";
import { spriteRegistry } from "@/data/spriteRegistry";
import type { ExpandContext } from "@/ecs/expand";

const e = (id: string, components: Record<string, unknown>, extra: Record<string, unknown> = {}): EngineEntity => ({ id, name: id, x: 0, y: 0, components, ...extra }) as unknown as EngineEntity;

/** A hero scene: the root with a sprite, a collider, a Camera and its own speed; a lantern sitting in it, 16 px up. */
const HERO: EngineEntity[] = [
  e("scene", { Transform: { x: 0, y: 0, depth: 20 }, Sprite: { asset: "characters/npc", facing: "down" }, Collider: { width: 20, height: 10, offsetX: 0, offsetY: 0, isSolid: true }, Movement: { controller: "none", speed: 90 }, Camera: { current: true, zoom: 2 } }, { groups: ["heroes"], vars: [{ name: "hp", type: "number", initial: 10 }] }),
  e("lamp", { Transform: { x: 0, y: -16 }, Sprite: { asset: "objects/chest" } }, { parent: "scene" }),
];

let warn: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  warn = vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => warn.mockRestore());

describe("playerSceneEntities", () => {
  it("the player is the node with the player controller, else the scene's root", () => {
    expect(playerIndexOf(HERO)).toBe(0);
    expect(playerIndexOf([e("pet", {}, { parent: "me" }), e("me", { Movement: { controller: "player" } })])).toBe(1);
    expect(playerIndexOf([e("child", {}, { parent: "root" }), e("root", {})])).toBe(1);
    expect(playerIndexOf([])).toBe(-1);
  });

  it("places the player on the spot, the rest at its offset; ids, group, controller, depth and facing", () => {
    const placed = playerSceneEntities(HERO, { at: { x: 112, y: 160 }, facing: "left", depth: 33, speed: 200 })!;
    const [hero, lamp] = placed as Array<EngineEntity & { parent?: string; groups?: string[] }>;
    expect(hero.id).toBe("player");
    expect(hero.groups).toEqual(["heroes", "player"]);
    expect(hero.components.Transform).toMatchObject({ x: 112, y: 160, depth: 33, free: false });
    // its own Movement becomes the player's, keeping its speed
    expect(hero.components.Movement).toMatchObject({ controller: "player", speed: 90 });
    expect(hero.components.Sprite).toMatchObject({ asset: "characters/npc", facing: "left" });
    expect(lamp.id).toBe("player/lamp");
    expect(lamp.parent).toBe("player");
    expect(lamp.components.Transform).toMatchObject({ x: 112, y: 144 });
    // the scene itself is left as it was
    expect(HERO[0].id).toBe("scene");
  });

  it("a player node with no Movement gets the player's at the game's walking speed", () => {
    const [p] = playerSceneEntities([e("me", { Transform: { x: 16, y: 32 } })], { at: { x: 48, y: 64 }, speed: 150 })!;
    expect(p.components.Movement).toMatchObject({ controller: "player", speed: 150 });
    expect(p.components.Transform).toMatchObject({ x: 48, y: 64 });
    expect(playerSceneEntities([], { at: { x: 0, y: 0 }, speed: 1 })).toBeNull();
  });

  it("the picked scene: none, a missing one (said, unless it is the default), or its entities and characters", () => {
    const missing = vi.fn();
    const lookup = (id: string) => (id === "hero" ? HERO : id === "empty" ? [] : undefined);
    expect(pickedPlayerScene("", lookup, missing)).toBeNull();
    expect(pickedPlayerScene(DEFAULT_PLAYER_SCENE, lookup, missing)).toBeNull();
    expect(missing).not.toHaveBeenCalled();
    expect(pickedPlayerScene("gone", lookup, missing)).toBeNull();
    expect(pickedPlayerScene("empty", lookup, missing)).toBeNull();
    expect(missing.mock.calls).toEqual([["gone"], ["empty"]]);
    expect(pickedPlayerScene("hero", lookup, missing)).toBe(HERO);
    expect(playerSceneCharacters(HERO)).toEqual(expect.arrayContaining(["characters/npc", "objects/chest"]));
    expect(playerSceneCharacters(null)).toEqual([]);
  });
});

describe("spawnPlayer with a player scene", () => {
  const ctx: ExpandContext = { sprites: testSprites(), warn: () => {} };

  it("makes the player and what it holds from the scene", () => {
    const w = new World();
    const spawned = spawnPlayer(w, { width: 20, height: 15 }, 32, { col: 3, row: 4, facing: "up" }, undefined, HERO, ctx);
    const p = spawned.entity;
    expect(spawned.entities).toHaveLength(2);
    expect(spawned.defs.map((d) => d.id)).toEqual(["player", "player/lamp"]);
    expect(w.getComponent(p, EntityInfoComponent)!.editorId).toBe("player");
    expect(w.hasComponent(p, PlayerControlComponent)).toBe(true);
    expect(w.getComponent(p, GroupsComponent)!.has("player")).toBe(true);
    expect(w.getComponent(p, TransformComponent)).toMatchObject({ x: 3 * 32 + 16, y: 5 * 32 });
    expect(w.getComponent(p, SpriteComponent)).toMatchObject({ assetId: "characters/npc" });
    expect(w.getComponent(p, ColliderComponent)).toMatchObject({ width: 20, height: 10 });
    expect(w.getComponent(p, GridMovementComponent)).toMatchObject({ speed: 90, direction: "up" });
    expect(w.getComponent(p, CameraComponent)).toMatchObject({ current: true });
    const lamp = spawned.entities[1];
    expect(w.getComponent(lamp, ParentComponent)!.parentId).toBe("player");
  });

  it("no scene, or one that makes nothing: the built-in player", () => {
    spriteRegistry.load({ sprites: [...testSprites().all()] });
    const w = new World();
    const built = spawnPlayer(w, { width: 20, height: 15 }, 32, { col: 1, row: 1 }, undefined, null);
    expect(w.getComponent(built.entity, SpriteComponent)).toMatchObject({ assetId: "characters/player" });
    expect(built.defs).toEqual([]);
    expect(built.entities).toEqual([built.entity]);
    const fromEmpty = spawnPlayer(w, { width: 20, height: 15 }, 32, { col: 1, row: 1 }, undefined, []);
    expect(w.getComponent(fromEmpty.entity, SpriteComponent)).toMatchObject({ assetId: "characters/player" });
    spriteRegistry.clear();
  });
});
