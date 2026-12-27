import { describe, expect, it, vi } from "vitest";
import { TransformComponent } from "@/ecs/components/TransformComponent";
import { SpriteComponent } from "@/ecs/components/SpriteComponent";
import type { World } from "@/ecs/World";
import { YSortField } from "@/ecs/depth";
import { lampsOf } from "@/lighting/lights";
import { shadowBoxesOf } from "@/lighting/shadowBoxes";
import type { ImageLayerRenderer } from "./imageLayers";
import { StillMap } from "./stillMap";

const at = (x: number, y: number) => ({ Transform: { x, y } });
const raw = {
  entities: [
    { id: "elder", name: "Elder", components: { ...at(48, 64), Collider: { shape: "box", width: 20, height: 12 } } },
    { id: "lamp", name: "Lamp", components: { ...at(200, 96), Light: { type: "point", radius: 100 }, ShadowBody: { width: 10, height: 40, depth: 8 } } },
    { id: "ghost", name: "Ghost", components: { ...at(16, 32), Collider: { shape: "box", width: 20, height: 12, isSolid: false } } },
  ],
};

function still(states: (world: World) => { refreshAll(): unknown } = () => ({ refreshAll: vi.fn() })) {
  const scene = { textures: { exists: () => false } };
  return new StillMap(scene as never, "route", raw, { x: 640, y: -320, pictures: { items: [] } as unknown as ImageLayerRenderer, ySort: new YSortField(), states });
}

describe("StillMap", () => {
  it("has the entities of the other map at its place", () => {
    const map = still();
    expect(map.world.view(TransformComponent).map(([, t]) => [t.x, t.y])).toEqual([[688, -256], [840, -224], [656, -288]]);
  });

  it("gives the light its lamps and its shadows, told apart from this map's", () => {
    const map = still();
    expect(lampsOf(map.world, { from: null, to: null, t: 1 }, 0, map.key)).toMatchObject([{ x: 840, node: { id: "routelamp" } }]);
    expect(shadowBoxesOf(map.world, map.key)).toMatchObject([{ left: 835, right: 845, node: { id: "routelamp" } }]);
  });

  it("what is solid there stands in the way", () => {
    const map = still();
    expect(map.blocks(688, -256)).toBe(true);
    expect(map.blocks(688 + 32, -256)).toBe(false);
    expect(map.blocks(656, -288)).toBe(false);
  });

  it("shows its entities as their state says, again when something changed", () => {
    const refreshAll = vi.fn();
    const map = still(() => ({ refreshAll }));
    expect(refreshAll).toHaveBeenCalledTimes(1);
    map.refresh();
    expect(refreshAll).toHaveBeenCalledTimes(2);
  });

  it("is gone with everything in it", () => {
    const map = still();
    map.destroy();
    expect(map.world.view(SpriteComponent)).toEqual([]);
    expect(map.world.getAllEntities()).toEqual([]);
  });
});
