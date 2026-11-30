import { describe, expect, it } from "vitest";
import { World } from "@/ecs/World";
import { TransformComponent } from "@/ecs/components/TransformComponent";
import { ColliderComponent, type ColliderComponentInit } from "@/ecs/components/ColliderComponent";
import { AreaComponent, type AreaComponentInit } from "@/ecs/components/AreaComponent";
import { GridMovementComponent } from "@/ecs/components/GridMovementComponent";
import { SpatialSystem } from "@/ecs/systems/SpatialSystem";
import type { CollisionSystem } from "@/world/CollisionSystem";
import { readFileSync } from "node:fs";
import { PlayerControlComponent } from "@/ecs/components/PlayerControlComponent";
import { spawnPlayer } from "@/ecs/spawner";
import { readSceneFile } from "@/world/sceneSpawner";
import { testSprites } from "@/test/helpers";
import { dashes, entityColliderView, mapColliderView, rectCorners } from "./colliderView";

function add(world: World, x: number, y: number, parts: { collider?: ColliderComponentInit; area?: AreaComponentInit; walks?: boolean }) {
  const e = world.createEntity();
  world.addComponent(e, new TransformComponent({ x, y }));
  if (parts.collider) world.addComponent(e, new ColliderComponent(parts.collider));
  if (parts.area) world.addComponent(e, new AreaComponent(parts.area));
  if (parts.walks) world.addComponent(e, new GridMovementComponent());
  return e;
}

describe("mapColliderView", () => {
  it("merges collision tiles into runs along each row and adds the shapes and the map's edge", () => {
    const walls = new Set(["0,0", "1,0", "2,0", "4,0", "1,2"]);
    const view = mapColliderView({
      tileSize: 32,
      grid: { cols: 5, rows: 3 },
      isWall: (c, r) => walls.has(`${c},${r}`),
      shapes: [
        { id: "a", points: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 0, y: 10 }], closed: true },
        { id: "b", points: [{ x: 5, y: 5 }, { x: 50, y: 5 }], closed: false },
        { id: "bad", points: [{ x: 5, y: 5 }], closed: false },
      ],
      bounds: { width: 150, height: 96 },
    });
    expect(view.rects).toEqual([
      { kind: "wall", left: 0, top: 0, width: 96, height: 32, solid: true },
      { kind: "wall", left: 128, top: 0, width: 32, height: 32, solid: true },
      { kind: "wall", left: 32, top: 64, width: 32, height: 32, solid: true },
      { kind: "edge", left: 0, top: 0, width: 150, height: 96, solid: true },
    ]);
    expect(view.lines.map((l) => [l.closed, l.points.length])).toEqual([[true, 3], [false, 2]]);
  });

  it("has no tiles without a collision layer", () => {
    expect(mapColliderView({ tileSize: 32, grid: null, isWall: () => true, shapes: [], bounds: null })).toEqual({ rects: [], lines: [] });
  });
});

describe("entityColliderView", () => {
  it("draws a body where it blocks: a sign's box blocks the points inside it, a non-solid one is marked", () => {
    const world = new World();
    add(world, 100, 100, { collider: { width: 16, height: 8, offsetX: 4 } });
    add(world, 200, 64, { collider: { isSolid: false } });
    const [sign, ghost] = entityColliderView(world).rects;
    expect(sign).toEqual({ kind: "body", left: 96, top: 92, width: 16, height: 8, solid: true });
    expect(ghost).toMatchObject({ kind: "body", solid: false, left: 184, top: 32, width: 32, height: 32 });

    const spatial = new SpatialSystem({ isWalkable: () => true, shapesBlockMove: () => false, setMap: () => {} } as unknown as CollisionSystem);
    expect(spatial.isWalkable(sign.left + 1, sign.top + sign.height, undefined, world)).toBe(false);
    expect(spatial.isWalkable(sign.left + sign.width + 1, sign.top + sign.height, undefined, world)).toBe(true);
  });

  it("a walking character has its own body, its character box (at least a tile: what stops other characters) and its feet box", () => {
    const world = new World();
    add(world, 48, 64, { collider: { width: 16, height: 16 }, walks: true });
    add(world, 112, 64, { collider: { width: 32, height: 32 }, walks: true });
    add(world, 176, 64, { walks: true });
    expect(entityColliderView(world).rects).toEqual([
      { kind: "body", left: 40, top: 48, width: 16, height: 16, solid: true },
      { kind: "character", left: 32, top: 32, width: 32, height: 32, solid: true },
      { kind: "feet", left: 40, top: 60, width: 16, height: 4, solid: true },
      // a tile-sized body is its own character box: drawn once
      { kind: "body", left: 96, top: 32, width: 32, height: 32, solid: true },
      { kind: "feet", left: 104, top: 60, width: 16, height: 4, solid: true },
      // a character with no Collider still stops other characters with a tile
      { kind: "character", left: 160, top: 32, width: 32, height: 32, solid: true },
      { kind: "feet", left: 168, top: 60, width: 16, height: 4, solid: true },
    ]);
  });

  it("the player made from the shipped player scene shows its StaticBody (16 x 8 at the feet), and the boxes follow it as it walks", () => {
    const scene = readSceneFile(JSON.parse(readFileSync(new URL("../../public/data/scenes/player.json", import.meta.url), "utf8")))!.entities;
    const world = new World();
    const { entity } = spawnPlayer(world, { width: 20, height: 15 }, 32, { col: 3, row: 4 }, undefined, scene, { sprites: testSprites(), warn: () => {} });
    expect(world.hasComponent(entity, PlayerControlComponent)).toBe(true);
    const collider = world.getComponent(entity, ColliderComponent)!;
    expect(collider).toMatchObject({ width: 16, height: 8, isSolid: true });
    const t = world.getComponent(entity, TransformComponent)!;
    const boxes = () => entityColliderView(world).rects.filter((r) => r.kind !== "area");
    expect(boxes()).toEqual([
      { kind: "body", left: 104, top: 152, width: 16, height: 8, solid: true },
      { kind: "character", left: 96, top: 128, width: 32, height: 32, solid: true },
      { kind: "feet", left: 104, top: 156, width: 16, height: 4, solid: true },
    ]);
    // walking freely, a few pixels off the grid: the boxes are where the player is now
    t.x += 5;
    t.y -= 3;
    expect(boxes()[0]).toEqual({ kind: "body", left: 109, top: 149, width: 16, height: 8, solid: true });
    // and it is the box SpatialSystem blocks with: a mover that is not a character is stopped inside it, not beside it
    const spatial = new SpatialSystem({ isWalkable: () => true, shapesBlockMove: () => false, setMap: () => {} } as unknown as CollisionSystem);
    expect(spatial.isWalkable(t.x, t.y, undefined, world)).toBe(false);
    expect(spatial.isWalkable(t.x + 9, t.y, undefined, world)).toBe(true);
  });

  it("a polygon body is a line moved to the anchor, and follows the entity as it moves", () => {
    const world = new World();
    const e = add(world, 10, 20, { collider: { shape: "polygon", points: [{ x: 0, y: 0 }, { x: 8, y: 0 }, { x: 0, y: 8 }] } });
    expect(entityColliderView(world).lines[0]).toEqual({ kind: "body", points: [{ x: 10, y: 20 }, { x: 18, y: 20 }, { x: 10, y: 28 }], closed: true, solid: true });
    world.getComponent(e, TransformComponent)!.x = 30;
    expect(entityColliderView(world).lines[0].points[0]).toEqual({ x: 30, y: 20 });
  });

  it("an Area is its box, or its painted tiles (offsets from the anchor's tile) and shapes", () => {
    const world = new World();
    add(world, 48, 64, { area: { width: 64, height: 32 } });
    add(world, 48, 64, { area: { areas: [{ id: "a", name: "", cells: [[0, 0], [1, -1]], shapes: [{ points: [{ x: 0, y: 0 }, { x: 4, y: 4 }], closed: false }] }] } });
    const view = entityColliderView(world);
    expect(view.rects).toEqual([
      { kind: "area", left: 16, top: 32, width: 64, height: 32, solid: true },
      { kind: "area", left: 32, top: 32, width: 32, height: 32, solid: true },
      { kind: "area", left: 64, top: 0, width: 32, height: 32, solid: true },
    ]);
    expect(view.lines).toEqual([{ kind: "area", points: [{ x: 48, y: 64 }, { x: 52, y: 68 }], closed: false, solid: true }]);
  });
});

describe("dashes", () => {
  it("cuts a segment into dashes, the last one stopping at the end", () => {
    expect(dashes({ x: 0, y: 0 }, { x: 10, y: 0 }, 4, 2)).toEqual([
      [{ x: 0, y: 0 }, { x: 4, y: 0 }],
      [{ x: 6, y: 0 }, { x: 10, y: 0 }],
    ]);
    expect(dashes({ x: 0, y: 0 }, { x: 0, y: 0 }, 4, 2)).toEqual([]);
    expect(rectCorners({ left: 1, top: 2, width: 3, height: 4 })).toEqual([{ x: 1, y: 2 }, { x: 4, y: 2 }, { x: 4, y: 6 }, { x: 1, y: 6 }]);
  });
});
