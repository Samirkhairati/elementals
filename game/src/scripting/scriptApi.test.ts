// The script API of docs/scripting-v2-plan.md "C": commands from scripts (game.run), typed autoload handles, and the rest of
// the game API scripts reach (input, paths, sight, random, ui, camera, spawning) as they land.
import { afterEach, describe, expect, it } from "vitest";
import { defineScript, type NodeRef } from "@shared/script/index.ts";
import { gameState } from "@/core/GameState";
import { makeScriptRig, type ScriptRig } from "@/test/scriptRig";

let rig: ScriptRig;
afterEach(() => rig?.dispose());

let api: { game: import("@shared/script/index.ts").GameApi; node: NodeRef } | null = null;
const grab = defineScript({
  ready() {
    api = { game: this.game, node: this.node };
  },
});

describe("game.run", () => {
  it("runs a catalog command with its default params filled in, and resolves true when it is done", async () => {
    rig = makeScriptRig({ scripts: { "t/g": grab } });
    rig.add({ id: "n", sprite: false, collider: false, script: { script: "t/g" } });
    await rig.frames(1);
    expect(await api!.game.run("setSwitch", { id: "door", value: true })).toBe(true);
    expect(rig.runtime.flags.getSwitch("door")).toBe(true);
    // a command that waits game time
    let done = false;
    void api!.game.run("wait", { ms: 100 }).then(() => (done = true));
    await rig.frames(3, 16);
    expect(done).toBe(false);
    await rig.frames(6, 16);
    expect(done).toBe(true);
  });

  it("Self is the script's node unless given; Other is passed on", async () => {
    rig = makeScriptRig({ scripts: { "t/g": grab } });
    const me = rig.add({ id: "me", sprite: false, collider: false, movement: { controller: "none" }, script: { script: "t/g" } });
    rig.add({ id: "you", sprite: false, collider: false, movement: { controller: "none" } });
    await rig.frames(1);
    await api!.game.run("setFacing", { target: "self", facing: "left" });
    expect(api!.node.facing).toBe("left");
    const you = api!.game.find("you")!;
    await api!.game.run("setFacing", { target: "self", facing: "up" }, { self: you });
    expect(you.facing).toBe("up");
    await api!.game.run("setFacing", { target: "other", facing: "right" }, { other: you });
    expect(you.facing).toBe("right");
    expect(me).toBeGreaterThanOrEqual(0);
  });

  it("an unknown command resolves false with a warning; the run ends with the script; blocking locks input meanwhile", async () => {
    rig = makeScriptRig({ scripts: { "t/g": grab } });
    const e = rig.add({ id: "n", sprite: false, collider: false, script: { script: "t/g" } });
    await rig.frames(1);
    expect(await api!.game.run("noSuchCommand")).toBe(false);
    expect(rig.warnings.some((w) => w.includes('no command "noSuchCommand"'))).toBe(true);

    let result: boolean | null = null;
    void api!.game.run("wait", { ms: 1000 }, { blocking: true }).then((r) => (result = r));
    await rig.frames(1);
    expect(gameState.isInputLocked).toBe(true);
    rig.world.destroyEntity(e);
    await rig.frames(2);
    expect(result).toBe(false);
    expect(gameState.isInputLocked).toBe(false);
  });
});

const counter = defineScript({
  state: () => ({ count: 0, label: "c" }),
  methods: {
    add: {
      params: [{ key: "by", label: "By", kind: "number", default: 1 }],
      // a method that uses `this` names its return type, or TypeScript cannot type the methods (scripts:check warns)
      run({ by }): number {
        this.state.count += by as number;
        return this.state.count;
      },
    },
    name(): string {
      return this.state.label;
    },
  },
});

describe("typed autoload handles", () => {
  it("game.autoload<typeof Def>(name) has the script's methods and state, typed", async () => {
    let seen: { count: number; label: string; total: number } | null = null;
    rig = makeScriptRig({
      scripts: {
        "t/counter": counter,
        "t/user": defineScript({
          ready() {
            const c = this.game.autoload<typeof counter>("counter");
            if (!c) return;
            // typed: these lines do not compile if the handle loses its types
            const total: number = c.add({ by: 2 });
            const label: string = c.name();
            const count: number = c.state.count;
            seen = { count, label, total };
            // @ts-expect-error the state is typed (not any)
            const wrong: string = c.state.count;
            void wrong;
          },
        }),
      },
      autoloads: [{ name: "counter", script: "t/counter" }],
    });
    rig.add({ id: "u", sprite: false, collider: false, script: { script: "t/user" } });
    await rig.frames(1);
    expect(seen).toEqual({ count: 2, label: "c", total: 2 });
  });
});
