// Scripts and signals: built-in signals reach a script's `connect` with no graph listening, signals carry data, and a
// script can wait for one (docs/scripting-v2-plan.md A1, C3).
import { afterEach, describe, expect, it } from "vitest";
import { defineScript, scriptMetadata, signalsOf, type SignalSender } from "@shared/script/index.ts";
import { tileToAnchor } from "@shared/engine/index.ts";
import { TransformComponent } from "@/ecs/components/TransformComponent";
import type { Entity } from "@/ecs/Entity";
import { makeScriptRig, nodes, when, type ScriptRig } from "@/test/scriptRig";
import { cmd } from "@/test/rig";

let rig: ScriptRig;
afterEach(() => rig?.dispose());

const AREA = { width: 32, height: 32, offsetX: 0, offsetY: 0 };
const place = (entity: Entity, col: number, row: number) => {
  const t = rig.world.getComponent(entity, TransformComponent)!;
  const a = tileToAnchor(col, row);
  t.x = a.x;
  t.y = a.y;
};

describe("built-in signals reach scripts", () => {
  it("body_entered / body_exited of an Area are heard by connect alone (no On Signal node anywhere)", async () => {
    const heard: string[] = [];
    rig = makeScriptRig({
      scripts: {
        "t/plate": defineScript({
          ready() {
            this.node.connect("body_entered", (s) => heard.push(`in ${s.cause?.id}`));
            this.node.connect("body_exited", (s) => heard.push(`out ${s.cause?.id}`));
          },
        }),
      },
    });
    const player = rig.addPlayer(1, 1);
    rig.add({ id: "plate", col: 5, row: 5, sprite: false, collider: false, area: AREA, script: { script: "t/plate", props: {} } });
    await rig.frames(1);
    rig.triggers.resetTouchState(rig.world);
    place(player, 5, 5);
    await rig.frames(2);
    place(player, 7, 7);
    await rig.frames(2);
    expect(heard).toEqual(["in player", "out player"]);
  });

  it("the listening ends with the connection: nothing is made once every script disconnected", async () => {
    let off: () => void = () => {};
    rig = makeScriptRig({
      scripts: { "t/once": defineScript({ ready() { off = this.node.connect("bumped", () => {}); } }) },
    });
    rig.add({ id: "x", sprite: false, collider: false, script: { script: "t/once", props: {} } });
    await rig.frames(1);
    expect(rig.runtime.scriptListenedSignals.has("bumped")).toBe(true);
    off();
    off();
    expect(rig.runtime.scriptListenedSignals.has("bumped")).toBe(false);
  });

  it("a destroyed node's connections stop counting", async () => {
    rig = makeScriptRig({ scripts: { "t/l": defineScript({ ready() { this.node.connect("interacted", () => {}); } }) } });
    const e = rig.add({ id: "x", sprite: false, collider: false, script: { script: "t/l", props: {} } });
    await rig.frames(1);
    expect(rig.runtime.scriptListenedSignals.has("interacted")).toBe(true);
    rig.world.destroyEntity(e);
    await rig.frames(1);
    expect(rig.runtime.scriptListenedSignals.has("interacted")).toBe(false);
  });
});

describe("signals with data", () => {
  it("emit(name, data) gives listeners the data; await node.signal waits for the next one", async () => {
    const got: SignalSender[] = [];
    let awaited: Record<string, unknown> | null = null;
    rig = makeScriptRig({
      player: true,
      scripts: {
        "t/lift": defineScript({
          signals: { arrived: { floor: "number" } },
          methods: {
            arrive(floor: number) {
              this.node.emit("arrived", { floor });
            },
          },
        }),
        "t/panel": defineScript({
          async ready() {
            const lift = this.node.getNode("/lift");
            this.node.connect("arrived", lift, (s) => got.push(s));
            awaited = (await this.node.signal("arrived", "lift")).data;
          },
        }),
      },
    });
    const lift = rig.add({ id: "lift", sprite: false, collider: false, script: { script: "t/lift", props: {} } });
    rig.add({ id: "panel", sprite: false, collider: false, script: { script: "t/panel", props: {} } });
    await rig.frames(1);
    await rig.host.bridge.call({ entity: lift }, "arrive", [2]);
    await rig.frames(1);
    expect(got.map((s) => [s.node.id, s.data])).toEqual([["lift", { floor: 2 }]]);
    expect(awaited).toEqual({ floor: 2 });
    // a signal with no data gives {}
    rig.runtime.sendSignal(lift, "arrived");
    expect(got[1].data).toEqual({});
  });

  it("an On Signal state still starts for a signal with data", async () => {
    rig = makeScriptRig({
      player: true,
      scripts: { "t/s": defineScript({ methods: { go() { this.node.emit("rang", { times: 3 }); } } }) },
    });
    const bell = rig.add({ id: "bell", sprite: false, collider: false, script: { script: "t/s", props: {} } });
    rig.add({ id: "l", sprite: false, collider: false, states: [nodes(when("onSignal", { signal: "rang", from: "bell" }, [cmd("setSwitch", { id: "rang", value: true })]))] });
    await rig.frames(1);
    await rig.host.bridge.call({ entity: bell }, "go", []);
    await rig.frames(2);
    expect(rig.runtime.flags.getSwitch("rang")).toBe(true);
  });

  it("waiting for a signal ends with the script (the promise rejects, no listener is left)", async () => {
    let outcome = "";
    rig = makeScriptRig({
      scripts: {
        "t/w": defineScript({
          async ready() {
            try {
              await this.node.signal("never");
              outcome = "heard";
            } catch {
              outcome = "ended";
            }
          },
        }),
      },
    });
    const e = rig.add({ id: "w", sprite: false, collider: false, script: { script: "t/w", props: {} } });
    await rig.frames(1);
    expect(rig.runtime.scriptListenedSignals.has("never")).toBe(true);
    rig.world.destroyEntity(e);
    await rig.frames(1);
    expect(outcome).toBe("ended");
    expect(rig.runtime.scriptListenedSignals.has("never")).toBe(false);
  });

  it("the metadata lists signals in both forms with their data", () => {
    expect(signalsOf({ signals: ["a", "b"] })).toEqual([{ name: "a", data: [] }, { name: "b", data: [] }]);
    const meta = scriptMetadata(defineScript({ signals: { arrived: { floor: "number", who: "node" } } }));
    expect(meta.signals).toEqual(["arrived"]);
    expect(meta.signalData).toEqual([{ name: "arrived", data: [{ name: "floor", kind: "number" }, { name: "who", kind: "node" }] }]);
  });
});
