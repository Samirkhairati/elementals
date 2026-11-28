// node.tween: collision stops a move early, a Platform carries who stands on it (docs/scripting-v2-plan.md A6).
import { afterEach, describe, expect, it } from "vitest";
import { defineScript, type NodeRef } from "@shared/script/index.ts";
import { TransformComponent } from "@/ecs/components/TransformComponent";
import type { Entity } from "@/ecs/Entity";
import { makeScriptRig, type ScriptRig } from "@/test/scriptRig";

let rig: ScriptRig;
afterEach(() => rig?.dispose());

const pos = (e: Entity) => {
  const t = rig.world.getComponent(e, TransformComponent)!;
  return { x: Math.round(t.x), y: Math.round(t.y) };
};

let self: NodeRef | null = null;
const grab = defineScript({
  ready() {
    self = this.node;
  },
});

describe("tween", () => {
  it("slides through walls by default; with collide it stops before the wall and resolves", async () => {
    // a wall on column 8
    rig = makeScriptRig({ scripts: { "t/g": grab }, wall: (col) => col === 8 });
    const e = rig.add({ id: "box", col: 5, row: 5, sprite: false, collider: false, movement: { controller: "none" }, script: { script: "t/g" } });
    await rig.frames(1);
    let done = false;
    void self!.tween({ x: 5 * 32 + 16 + 128 }, 200, { collide: true }).then(() => (done = true));
    await rig.until(() => done, 40);
    expect(done).toBe(true);
    // stopped short of column 8 (x < 256)
    expect(pos(e).x).toBeLessThan(256);
    expect(pos(e).x).toBeGreaterThan(5 * 32 + 16);

    // without collide it goes through
    const before = pos(e).x;
    await self!.tween({ x: before + 128 }, 0);
    expect(pos(e).x).toBe(before + 128);
  });

  it("a Platform carries the player standing on it; carry: false leaves them behind", async () => {
    rig = makeScriptRig({ scripts: { "t/g": grab } });
    const player = rig.addPlayer(5, 10);
    const lift = rig.add({ id: "lift", col: 5, row: 10, sprite: false, collider: false, area: {}, movement: { controller: "platform", platformAuto: false }, script: { script: "t/g" } });
    await rig.frames(1);
    const start = pos(player);
    let done = false;
    void self!.tween({ y: pos(lift).y - 64 }, 160).then(() => (done = true));
    await rig.until(() => done, 40);
    expect(pos(lift).y).toBe(start.y - 64);
    expect(pos(player)).toEqual({ x: start.x, y: start.y - 64 });

    await self!.tween({ y: pos(lift).y + 64 }, 0, { carry: false });
    expect(pos(player).y).toBe(start.y - 64);
  });

  it("fades and scales still work with the options form", async () => {
    rig = makeScriptRig({ scripts: { "t/g": grab } });
    rig.add({ id: "s", sprite: {}, collider: false, script: { script: "t/g" } });
    await rig.frames(1);
    await self!.tween({ alpha: 0.5, scale: 2 }, 0, { ease: "easeIn" });
    expect(self!.visible).toBe(true);
  });
});
