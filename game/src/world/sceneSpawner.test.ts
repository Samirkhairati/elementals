// Scenes at runtime (docs/scripting-v2-plan.md C5): placing a scene's entities, Spawn Scene / Destroy Node, game.spawn /
// node.destroy().
import { afterEach, describe, expect, it } from "vitest";
import type { EngineEntity } from "@shared/engine/types.ts";
import { defineScript, type GameApi, type NodeRef } from "@shared/script/index.ts";
import { EntityInfoComponent } from "@/ecs/components/EntityInfoComponent";
import { ParentComponent } from "@/ecs/components/ParentComponent";
import { TransformComponent } from "@/ecs/components/TransformComponent";
import { cmd, makeEntityDef, makeRig, state, type Rig } from "@/test/rig";
import { makeScriptRig, type ScriptRig } from "@/test/scriptRig";
import { placedSceneEntities, readSceneFile, readSceneIndex } from "./sceneSpawner";

/** A camp: a root entity at the origin with a chest one tile to the right inside it, and a lamp beside it (not inside). */
function camp(): EngineEntity[] {
  const at = (x: number, y: number, id: string, extra: Record<string, unknown> = {}) => {
    const def = makeEntityDef({ id, sprite: false, collider: false, ...extra });
    (def.components as { Transform: { x: number; y: number } }).Transform = { ...(def.components as { Transform: object }).Transform, x, y } as never;
    return def;
  };
  return [at(0, 0, "scene"), { ...at(32, 0, "scene/chest"), parent: "scene" } as EngineEntity, at(-32, 0, "scene/lamp")];
}

const ids = (rig: Rig) => rig.world.view(EntityInfoComponent).map(([, info]) => info.editorId).sort();
const where = (rig: Rig, id: string) => {
  const e = rig.runtime.ops.findByEditorId(id)!;
  const t = rig.world.getComponent(e, TransformComponent)!;
  return [t.x, t.y];
};

describe("placedSceneEntities", () => {
  it("moves every entity by the spot, gives ids of their own and keeps the parents inside the copy", () => {
    const placed = placedSceneEntities(camp(), { x: 80, y: 96 }, "demo/camp#1");
    expect(placed.map((e) => e.id)).toEqual(["demo/camp#1/scene", "demo/camp#1/scene/chest", "demo/camp#1/scene/lamp"]);
    expect(placed.map((e) => (e as { parent?: string }).parent)).toEqual([undefined, "demo/camp#1/scene", undefined]);
    expect(placed.map((e) => [(e.components as { Transform: { x: number; y: number; free: boolean } }).Transform.x, (e.components as { Transform: { y: number } }).Transform.y])).toEqual([[80, 96], [112, 96], [48, 96]]);
    // on the tile grid (80 = 2*32+16, 96 = 3*32) = not free; off it = free
    expect((placed[0].components as { Transform: { free: boolean } }).Transform.free).toBe(false);
    expect((placedSceneEntities(camp(), { x: 81, y: 96 }, "p")[0].components as { Transform: { free: boolean } }).Transform.free).toBe(true);
  });

  it("reads the files the sync writes", () => {
    expect(readSceneIndex({ version: 1, scenes: ["a", "", 3, "b/c"] })).toEqual(["a", "b/c"]);
    expect(readSceneFile({ version: 1, id: "a", name: "A", entities: [{ id: "x" }, "junk"] })).toEqual({ id: "a", name: "A", entities: [{ id: "x" }] });
    expect(readSceneFile(null)).toBeNull();
  });
});

describe("Spawn Scene / Destroy Node", () => {
  let rig: Rig;

  it("spawns a copy at a tile, again with other ids, and remembers its root in a Node variable", async () => {
    rig = makeRig({ scenes: { "demo/camp": camp() } });
    const store = { scope: "node", type: "node", name: "last" };
    await rig.runCommands([cmd("spawnScene", { scene: "demo/camp", at: "position", x: 2, y: 2, free: false, store }), cmd("spawnScene", { scene: "demo/camp", at: "position", x: 5, y: 1, free: false, store })])!.done;
    expect(ids(rig).filter((id) => id.startsWith("demo/camp"))).toEqual([
      "demo/camp#1/scene",
      "demo/camp#1/scene/chest",
      "demo/camp#1/scene/lamp",
      "demo/camp#2/scene",
      "demo/camp#2/scene/chest",
      "demo/camp#2/scene/lamp",
    ]);
    expect(where(rig, "demo/camp#1/scene")).toEqual([80, 96]);
    expect(where(rig, "demo/camp#2/scene/chest")).toEqual([5 * 32 + 16 + 32, 64]);
    // the chest sits in its own copy's root
    const chest = rig.runtime.ops.findByEditorId("demo/camp#2/scene/chest")!;
    expect(rig.world.getComponent(chest, ParentComponent)?.parentId).toBe("demo/camp#2/scene");
    // the last root is remembered (the ad-hoc event's own variable)
    expect(Object.values(rig.runtime.flags.toJSON()).some((v) => JSON.stringify(v).includes("demo/camp#2/scene"))).toBe(true);
  });

  it("spawns where a node stands", async () => {
    rig = makeRig({ scenes: { "demo/camp": camp() } });
    rig.add({ id: "spot", col: 7, row: 3, sprite: false, collider: false });
    await rig.runCommands([cmd("spawnScene", { scene: "demo/camp", at: "target", target: { entity: "spot" } })])!.done;
    expect(where(rig, "demo/camp#1/scene")).toEqual([7 * 32 + 16, 4 * 32]);
  });

  it("an unknown scene, one with nothing to spawn and a missing spot are reported and skipped", async () => {
    rig = makeRig({ scenes: { "demo/empty": [] } });
    await rig.runCommands([cmd("spawnScene", { scene: "nope" }), cmd("spawnScene", { scene: "demo/empty" }), cmd("spawnScene", { scene: "demo/empty", at: "target", target: { entity: "gone" } }), cmd("spawnScene", { scene: "" })])!.done;
    expect(rig.warnings.some((w) => w.includes('no scene "nope"'))).toBe(true);
    expect(rig.warnings.some((w) => w.includes('"demo/empty" has no entities'))).toBe(true);
    expect(rig.warnings.some((w) => w.includes("the node to spawn at is not there"))).toBe(true);
    expect(rig.warnings.some((w) => w.includes("Spawn Scene without a scene"))).toBe(true);
  });

  it("Destroy Node takes the node and what sits in it, not its neighbours", async () => {
    rig = makeRig({ scenes: { "demo/camp": camp() } });
    await rig.runCommands([cmd("spawnScene", { scene: "demo/camp", x: 2, y: 2 })])!.done;
    await rig.runCommands([cmd("destroyNode", { target: { entity: "demo/camp#1/scene" } })])!.done;
    expect(ids(rig).filter((id) => id.startsWith("demo/camp"))).toEqual(["demo/camp#1/scene/lamp"]);
  });

  it("an event can destroy its own node", async () => {
    rig = makeRig();
    const e = rig.add({ id: "crate", sprite: false, collider: false, states: [state([cmd("destroyNode", { target: "self" }), cmd("setSwitch", { id: "after", value: true })])] });
    await rig.runCommands([], e)!.done.catch(() => {});
    expect(rig.world.isAlive(e)).toBe(false);
  });
});

describe("game.spawn / node.destroy()", () => {
  let srig: ScriptRig;
  afterEach(() => srig?.dispose());

  let game: GameApi | null = null;
  const grab = defineScript({
    ready() {
      game = this.game;
    },
  });

  it("spawns at a tile or a pixel, resolves with the root (whose script runs), and destroys", async () => {
    const said: string[] = [];
    const lamp = defineScript({
      ready() {
        said.push(`ready ${this.node.id}`);
      },
      exitTree() {
        said.push(`gone ${this.node.id}`);
      },
    });
    srig = makeScriptRig({ scripts: { "t/g": grab, "t/lamp": lamp }, autoloads: [{ name: "g", script: "t/g" }] });
    const scene = camp();
    (scene[0].components as Record<string, unknown>).Script = { script: "t/lamp", props: {} };
    srig.scenes["demo/camp"] = scene;
    await srig.frames(1);
    const root = (await game!.spawn("demo/camp", { col: 3, row: 2 })) as NodeRef;
    expect(root.id).toBe("demo/camp#1/scene");
    expect(root.position).toEqual({ x: 112, y: 96 });
    const other = await game!.spawn("demo/camp", { x: 10, y: 20 });
    expect(other?.position).toEqual({ x: 10, y: 20 });
    await srig.frames(2);
    expect(said).toEqual(["ready demo/camp#1/scene", "ready demo/camp#2/scene"]);
    root.destroy();
    expect(root.alive).toBe(false);
    expect(said).toContain("gone demo/camp#1/scene");
    expect(srig.runtime.ops.findByEditorId("demo/camp#1/scene/chest")).toBeUndefined();
    expect(await game!.spawn("nope", { col: 0, row: 0 })).toBeNull();
  });

  it("a script can destroy its own node (its exitTree runs, it ends)", async () => {
    const said: string[] = [];
    const selfDestruct = defineScript({
      async ready() {
        await this.node.wait(16);
        this.node.destroy();
        said.push("after");
      },
      exitTree() {
        said.push("exit");
      },
    });
    srig = makeScriptRig({ scripts: { "t/s": selfDestruct } });
    const e = srig.add({ id: "s", sprite: false, collider: false, script: { script: "t/s" } });
    await srig.frames(4);
    expect(srig.world.isAlive(e)).toBe(false);
    expect(said[0]).toBe("exit");
  });
});
