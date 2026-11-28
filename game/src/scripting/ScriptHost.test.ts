// Phase 4 of the scenes plan: the script runtime (docs/game-runtime.md "Scripts"): lifecycle, pausing, NodeRef, errors, hot
// swap, Call Script, script commands / conditions / events in graphs, autoloads and resources.
import { describe, it, expect, afterEach } from "vitest";
import { defineScript, prop } from "elementals";
import { tileToAnchor } from "@shared/engine/index.ts";
import { cmd, state } from "@/test/rig";
import { makeScriptRig, nodes, when, type ScriptRig } from "@/test/scriptRig";
import { definitionsOf } from "./registry";
import { TransformComponent } from "@/ecs/components/TransformComponent";
import { SpriteComponent } from "@/ecs/components/SpriteComponent";
import { gameState } from "@/core/GameState";
import { EventBus, Events } from "@/utils/EventBus";

let rig: ScriptRig;
afterEach(() => rig?.dispose());

const tileOf = (e: number) => {
  const t = rig.world.getComponent(e, TransformComponent)!;
  return { col: Math.floor(t.x / 32), row: Math.floor((t.y - 1) / 32) };
};
const sw = (id: string) => rig.runtime.flags.getSwitch(id);
const node = (id: string, script: string, props: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) =>
  rig.add({ id, script: { script, props }, sprite: false, collider: false, ...extra });

describe("lifecycle", () => {
  it("enterTree for every node, then ready once every entity exists, process every frame, exitTree when destroyed", async () => {
    const log: string[] = [];
    const seen: Array<string | null> = [];
    const probe = defineScript({
      enterTree() {
        log.push(`enter ${this.node.id}`);
      },
      ready() {
        log.push(`ready ${this.node.id}`);
        // every node of the map exists by now, also the one that comes after this one
        seen.push(this.game.find("b")?.id ?? null);
      },
      process(dt) {
        log.push(`process ${this.node.id} ${dt}`);
      },
      exitTree() {
        log.push(`exit ${this.node.id}`);
      },
    });
    rig = makeScriptRig({ scripts: { "t/probe": probe } });
    const a = node("a", "t/probe");
    node("b", "t/probe");
    await rig.frames(2);
    expect(log).toEqual(["enter a", "enter b", "ready a", "ready b", "process a 16", "process b 16", "process a 16", "process b 16"]);
    expect(seen).toEqual(["b", "b"]);
    log.length = 0;
    rig.world.destroyEntity(a);
    expect(log).toEqual(["exit a"]);
    await rig.frames(1);
    expect(log).toEqual(["exit a", "process b 16"]);
  });

  it("every instance is ended when the map goes (the world is cleared)", async () => {
    const log: string[] = [];
    rig = makeScriptRig({ scripts: { "t/probe": defineScript({ exitTree() { log.push(`exit ${this.node.id}`); } }) } });
    node("a", "t/probe");
    node("b", "t/probe");
    await rig.frames(1);
    rig.world.clear();
    expect(log.sort()).toEqual(["exit a", "exit b"]);
    expect(rig.host.instanceIds).toEqual([]);
  });

  it("does not run process while a blocking event runs or input is locked, unless processAlways", async () => {
    let plain = 0;
    let always = 0;
    rig = makeScriptRig({
      scripts: {
        "t/plain": defineScript({ process() { plain++; } }),
        "t/always": defineScript({ processAlways: true, process() { always++; } }),
      },
    });
    node("a", "t/plain");
    node("b", "t/always");
    await rig.frames(2);
    expect([plain, always]).toEqual([2, 2]);

    // a cutscene waiting for the player to dismiss its text
    rig.runCommands([cmd("showText", { text: "hi" })]);
    await rig.frames(2);
    expect(rig.runtime.isBlocking).toBe(true);
    expect([plain, always]).toEqual([2, 4]);
    rig.ui.dismiss();
    await rig.frames(2);
    expect(rig.runtime.isBlocking).toBe(false);
    expect([plain, always]).toEqual([3, 6]);

    gameState.setInputLocked(true, "menu");
    await rig.frames(2);
    expect([plain, always]).toEqual([3, 8]);
  });

  it("a script that is not found is reported once and the node goes on without it", async () => {
    rig = makeScriptRig();
    node("a", "t/nope");
    await rig.frames(3);
    expect(rig.warnings.filter((w) => w.includes('no script "t/nope"'))).toHaveLength(1);
  });

  it("this.props are the node's values cleaned against the script's properties; a node property is a NodeRef", async () => {
    let props: Record<string, unknown> = {};
    rig = makeScriptRig({
      scripts: {
        "t/props": defineScript({
          props: { speed: prop.number(2, { min: 1, max: 5 }), label: prop.text("x"), on: prop.bool(true), target: prop.node(), spot: prop.tile({ col: 1, row: 2 }), kind: prop.select(["a", "b"], "a") },
          ready() {
            props = { speed: this.props.speed, label: this.props.label, on: this.props.on, target: this.props.target?.id, spot: this.props.spot, kind: this.props.kind };
          },
        }),
      },
    });
    node("friend", "t/none");
    node("a", "t/props", { speed: 99, label: 5, target: "friend", kind: "zzz" });
    await rig.frames(1);
    expect(props).toEqual({ speed: 5, label: "x", on: true, target: "friend", spot: { col: 1, row: 2 }, kind: "a" });
  });
});

describe("node properties", () => {
  it("a node property naming a node that is not on the map is reported once when the script starts (missing-node)", async () => {
    rig = makeScriptRig({ scripts: { "t/p": defineScript({ props: { door: prop.node(), lamp: prop.node() } }) } });
    rig.add({ id: "lamp1", sprite: false, collider: false });
    node("panel", "t/p", { door: "gone", lamp: "lamp1" });
    await rig.frames(2);
    const missing = rig.warnings.filter((w) => w.includes("missing-node"));
    expect(missing).toHaveLength(1);
    expect(missing[0]).toContain('"door"');
  });
});

describe("NodeRef", () => {
  it("reads and writes its node: position, tile, facing, visible, groups, teleport", async () => {
    let ref: import("elementals").NodeRef | null = null;
    rig = makeScriptRig({ scripts: { "t/ref": defineScript({ enterTree() { ref = this.node; } }) } });
    const e = node("a", "t/ref", {}, { col: 3, row: 4, sprite: { asset: "characters/npc", facing: "left" }, groups: ["guards", "blue"] });
    await rig.frames(1);
    const n = ref as unknown as import("elementals").NodeRef;
    expect([n.id, n.name, n.alive]).toEqual(["a", "a", true]);
    expect(n.tile).toEqual({ col: 3, row: 4 });
    expect(n.position).toEqual(tileToAnchor(3, 4));
    expect(n.facing).toBe("left");
    n.facing = "up";
    expect(n.facing).toBe("up");
    expect(n.visible).toBe(true);
    n.visible = false;
    expect(rig.world.getComponent(e, SpriteComponent)!.visible).toBe(false);
    expect([...n.groups].sort()).toEqual(["blue", "guards"]);
    expect(n.isInGroup("guards")).toBe(true);
    expect(n.isInGroup("red")).toBe(false);
    n.teleport({ col: 7, row: 1 });
    expect(tileOf(e)).toEqual({ col: 7, row: 1 });
    n.teleport({ x: 100, y: 200 });
    expect(n.position).toEqual({ x: 100, y: 200 });
    rig.world.destroyEntity(e);
    expect(n.alive).toBe(false);
    n.teleport({ col: 0, row: 0 }); // does nothing, does not throw
  });

  it("getNode finds children, siblings through the top level, parents and any node by '/name'", async () => {
    const found: Record<string, string | null> = {};
    rig = makeScriptRig({
      scripts: {
        "t/path": defineScript({
          ready() {
            const id = (path: string) => (found[path] = this.node.getNode(path)?.id ?? null);
            id("Lamp");
            id("Lamp/Light");
            id("../Door");
            id("Lamp/..");
            id("Lamp/../Lamp");
            id("/Door");
            id("/Nobody");
            id("Nobody");
            id(".");
            id("Lamp/Light/../../Lamp");
          },
        }),
      },
    });
    node("door", "t/none", {}, { name: "Door", col: 9, row: 9 });
    node("house", "t/path", {}, { name: "House" });
    node("lamp", "t/none", {}, { name: "Lamp", parent: "house" });
    node("light", "t/none", {}, { name: "Light", parent: "lamp" });
    await rig.frames(1);
    expect(found).toEqual({
      Lamp: "lamp",
      "Lamp/Light": "light",
      "../Door": "door",
      "Lamp/..": "house",
      "Lamp/../Lamp": "lamp",
      "/Door": "door",
      "/Nobody": null,
      Nobody: null,
      ".": "house",
      "Lamp/Light/../../Lamp": "lamp",
    });
  });

  it("parent and children follow the node's parent links", async () => {
    let out: { parent: string | null; kids: string[]; lampParent: string | null } = { parent: "x", kids: [], lampParent: null };
    rig = makeScriptRig({
      scripts: {
        "t/tree": defineScript({
          ready() {
            out = { parent: this.node.parent?.id ?? null, kids: this.node.children.map((c) => c.id).sort(), lampParent: this.node.getNode("lamp")?.parent?.id ?? null };
          },
        }),
      },
    });
    node("house", "t/tree");
    node("lamp", "t/none", {}, { parent: "house" });
    node("door", "t/none", {}, { parent: "house" });
    await rig.frames(1);
    expect(out).toEqual({ parent: null, kids: ["door", "lamp"], lampParent: "house" });
  });

  it("vars read and write node, map and game variables by name", async () => {
    rig = makeScriptRig({
      scripts: {
        "t/vars": defineScript({
          ready() {
            this.node.vars.opened = true;
            this.node.vars.count = 3;
            this.node.vars.who = "me";
            this.game.map.vars.visits = 2;
            this.game.vars.s1 = true; // a switch of the database
            this.game.vars.v1 = 7; // a number of the database
            this.game.vars.motto = "hi"; // a text
          },
        }),
      },
    });
    node("a", "t/vars");
    await rig.frames(1);
    const f = rig.runtime.flags;
    expect(f.getSelfSwitch("test", "a", "opened")).toBe(true);
    expect(f.peekVar("node", "test", "a", "count")).toBe(3);
    expect(f.peekVar("node", "test", "a", "who")).toBe("me");
    expect(f.peekVar("map", "test", "", "visits")).toBe(2);
    expect(f.getSwitch("s1")).toBe(true);
    expect(f.getVariable("v1")).toBe(7);
    expect(f.getVar({ scope: "game", type: "text", name: "motto" }, "test", "")).toBe("hi");

    let read: unknown[] = [];
    rig.registry.register("t/read", defineScript({ ready() { read = [this.node.vars.opened, this.node.vars.count, this.game.vars.v1, this.game.vars.s1, this.game.vars.motto, this.game.vars.nothing, this.game.map.vars.visits]; } }));
    node("b", "t/read");
    await rig.frames(1);
    // b is another node: its own variables are empty
    expect(read).toEqual([undefined, undefined, 7, true, "hi", undefined, 2]);
  });

  it("emit sends a signal states and connect listeners hear; connect ends with the instance", async () => {
    const heard: string[] = [];
    rig = makeScriptRig({
      player: true,
      scripts: {
        "t/sender": defineScript({ methods: { ping() { this.node.emit("ping"); } } }),
        "t/listener": defineScript({
          ready() {
            this.node.getNode("../sender")?.connect("ping", (s) => heard.push(`own-form ${s.node.id}`));
            this.node.connect("ping", "sender", (s) => heard.push(`by id ${s.node.id}`));
            this.node.connect("ping", null, (s) => heard.push(`anyone ${s.node.id}`));
            this.node.connect("ping", () => heard.push("mine"));
          },
        }),
      },
    });
    const sender = node("sender", "t/sender");
    const listener = node("listener", "t/listener");
    // an On Signal state listens too
    rig.add({ id: "state-listener", sprite: false, collider: false, states: [nodes(when("onSignal", { signal: "ping", from: "" }, [cmd("setSwitch", { id: "s1", value: true })]))] });
    await rig.frames(1);
    await rig.host.bridge.call({ entity: sender }, "ping", []);
    await rig.frames(2);
    expect(heard).toEqual(["own-form sender", "by id sender", "anyone sender"]);
    expect(sw("s1")).toBe(true);

    heard.length = 0;
    rig.world.destroyEntity(listener);
    await rig.host.bridge.call({ entity: sender }, "ping", []);
    expect(heard).toEqual([]);
  });

  it("say and ask show the dialogue box with the node's name, lock input meanwhile and resolve with the answer", async () => {
    let answer = -2;
    let said = false;
    rig = makeScriptRig({
      scripts: {
        "t/talk": defineScript({
          async ready() {
            await this.node.say("Hello");
            said = true;
            answer = await this.node.ask("Surf?", ["Yes", "No"]);
          },
        }),
      },
    });
    node("npc", "t/talk", {}, { name: "Sam" });
    await rig.frames(1);
    expect(rig.ui.texts).toEqual([{ speaker: "Sam", text: "Hello" }]);
    expect(gameState.isInputLocked).toBe(true);
    rig.ui.dismiss();
    await rig.frames(1);
    expect(said).toBe(true);
    expect(rig.ui.texts[1]).toEqual({ speaker: "Sam", text: "Surf?" });
    rig.ui.dismiss();
    await rig.frames(1);
    expect(rig.ui.choices[0].options).toEqual(["Yes", "No"]);
    rig.ui.answer(1);
    await rig.frames(1);
    expect(answer).toBe(1);
    expect(gameState.isInputLocked).toBe(false);
  });

  it("move walks with a Move Route (collision applies), moveTo plans around walls, tween slides over game time", async () => {
    const results: unknown[] = [];
    rig = makeScriptRig({
      wall: (c, r) => c === 6 && r >= 4 && r <= 6,
      scripts: {
        "t/walker": defineScript({
          async ready() {
            results.push(await this.node.move("right", 2));
            results.push(await this.node.moveTo({ col: 8, row: 5 })); // around the wall at column 6
            results.push(await this.node.move("down", 0));
            await this.node.tween({ alpha: 0.5, scale: 2 }, 100, "linear");
            results.push("tweened");
          },
        }),
      },
    });
    const e = node("w", "t/walker", {}, { col: 3, row: 5, sprite: { asset: "characters/npc" }, movement: { controller: "none" } });
    await rig.until(() => results.length >= 4, 1500);
    expect(results[0]).toEqual({ completed: true, blocked: 0 });
    expect(results[1]).toEqual({ completed: true, blocked: 0 });
    expect(results[2]).toEqual({ completed: false, blocked: 0 });
    expect(tileOf(e)).toEqual({ col: 8, row: 5 });
    expect(results[3]).toBe("tweened");
    const sprite = rig.world.getComponent(e, SpriteComponent)!;
    expect([sprite.alpha, sprite.scale]).toEqual([0.5, 2]);
  });

  it("walkOn lets a node walk on terrain kinds the map blocks, and takes it back", async () => {
    rig = makeScriptRig({ wall: (c) => c === 6, terrain: (c) => (c === 6 ? "water" : "") });
    const player = rig.addPlayer(5, 5, "right");
    const { GridMovementComponent } = await import("@/ecs/components/GridMovementComponent");
    const grid = rig.world.getComponent(player, GridMovementComponent)!;
    const push = async (dir: "left" | "right") => {
      grid.pendingDirection = dir;
      grid.holdDuration = 500;
      await rig.frames(1);
      grid.pendingDirection = null;
      grid.holdDuration = 0;
      await rig.frames(14);
    };
    await push("right");
    expect(tileOf(player)).toEqual({ col: 5, row: 5 });
    // via a script: the player's NodeRef
    let walkOn: (kinds: string[] | null) => void = () => {};
    rig.registry.register("t/swim", defineScript({ ready() { walkOn = (kinds) => this.game.player?.walkOn(kinds); } }));
    node("swimmer", "t/swim");
    await rig.frames(1);
    walkOn(["water"]);
    await push("right");
    expect(tileOf(player)).toEqual({ col: 6, row: 5 });
    await push("right");
    expect(tileOf(player)).toEqual({ col: 7, row: 5 });
    walkOn(null);
    // back at the water, the map blocks it again
    await push("left");
    expect(tileOf(player)).toEqual({ col: 7, row: 5 });
  });

  it("runEvent starts the node's event graph (the state named, or the active one)", async () => {
    const ran: boolean[] = [];
    rig = makeScriptRig({
      scripts: {
        "t/runner": defineScript({
          async ready() {
            const door = this.game.find("door")!;
            ran.push(await door.runEvent());
            ran.push(await door.runEvent("Other"));
            ran.push(await door.runEvent("Missing"));
          },
        }),
      },
    });
    rig.add({
      id: "door",
      sprite: false,
      collider: false,
      states: [
        { ...nodes(when("onInteract", { blocks: false }, [cmd("setSwitch", { id: "s1", value: true })])), name: "Closed" },
        { ...nodes(when("onInteract", { blocks: false }, [cmd("setSwitch", { id: "s2", value: true })])), name: "Other", conditions: [{ kind: "switch", id: "s2", value: true }] },
      ],
    });
    node("a", "t/runner");
    await rig.frames(3);
    // a state named so runs although another one is the active one; a name that is no state does not
    expect(ran).toEqual([true, true, false]);
    expect([sw("s1"), sw("s2")]).toEqual([true, true]);
  });

  it("input.on hears the action key (not while input is locked) and stops with the script", async () => {
    let presses = 0;
    rig = makeScriptRig({ scripts: { "t/key": defineScript({ enterTree() { this.game.input.on("action", () => presses++); } }) } });
    const e = node("a", "t/key");
    await rig.frames(1);
    EventBus.emit(Events.INPUT_ACTION);
    expect(presses).toBe(1);
    gameState.setInputLocked(true, "menu");
    EventBus.emit(Events.INPUT_ACTION);
    expect(presses).toBe(1);
    gameState.setInputLocked(false);
    rig.world.destroyEntity(e);
    EventBus.emit(Events.INPUT_ACTION);
    expect(presses).toBe(1);
  });
});

describe("errors", () => {
  it("an error in a lifecycle method is caught, reported once and the instance goes on", async () => {
    let ticks = 0;
    rig = makeScriptRig({
      scripts: {
        "t/bad": defineScript({
          ready() {
            throw new Error("boom in ready");
          },
          process() {
            ticks++;
            throw new Error("boom in process");
          },
        }),
        "t/good": defineScript({ methods: { hi() { return "hi"; } } }),
      },
    });
    node("a", "t/bad");
    const good = node("b", "t/good");
    await rig.frames(5);
    expect(ticks).toBe(5);
    const problems = rig.errors.list();
    expect(problems.map((p) => [p.script, p.where, p.message, p.count])).toEqual([
      ["t/bad", "ready", "boom in ready", 1],
      ["t/bad", "process", "boom in process", 5],
    ]);
    expect(await rig.host.bridge.call({ entity: good }, "hi", [])).toBe("hi");
  });

  it("a method that throws or rejects gives undefined to its caller and is reported", async () => {
    rig = makeScriptRig({
      scripts: {
        "t/m": defineScript({
          methods: {
            sync(): number {
              throw new Error("sync failed");
            },
            async later(): Promise<number> {
              await this.node.wait(10);
              throw new Error("async failed");
            },
          },
        }),
      },
    });
    const e = node("a", "t/m");
    await rig.frames(1);
    expect(await rig.host.bridge.call({ entity: e }, "sync", [])).toBeUndefined();
    const later = rig.host.bridge.call({ entity: e }, "later", []);
    await rig.frames(3);
    expect(await later).toBeUndefined();
    expect(rig.errors.list().map((p) => [p.where, p.message])).toEqual([
      ["method sync", "sync failed"],
      ["method later", "async failed"],
    ]);
    expect(rig.host.bridge.call({ entity: e }, "nothing", [])).toBeNull();
  });
});

describe("hot reload", () => {
  it("new code replaces the old in a live instance; the state stays and reloaded() runs", async () => {
    const log: string[] = [];
    const v1 = defineScript({
      state: () => ({ count: 0 }),
      process() {
        this.state.count++;
      },
      methods: {
        version(): string {
          return `v1 count ${this.state.count}`;
        },
      },
    });
    const v2 = defineScript({
      state: () => ({ count: 0, extra: "new" }),
      process() {
        this.state.count += 10;
      },
      reloaded() {
        log.push(`reloaded at ${this.state.count}`);
      },
      methods: {
        version(): string {
          return `v2 count ${this.state.count} ${this.state.extra}`;
        },
      },
    });
    rig = makeScriptRig({ scripts: { "t/hot": v1 } });
    const e = node("a", "t/hot");
    await rig.frames(3);
    expect(await rig.host.bridge.call({ entity: e }, "version", [])).toBe("v1 count 3");
    rig.registry.register("t/hot", v2);
    expect(log).toEqual(["reloaded at 3"]);
    await rig.frames(1);
    expect(await rig.host.bridge.call({ entity: e }, "version", [])).toBe("v2 count 13 new");
  });

  it("a script removed from the registry ends its instances; one added starts the nodes that waited for it", async () => {
    const log: string[] = [];
    rig = makeScriptRig();
    node("a", "t/late");
    await rig.frames(2);
    expect(rig.host.instanceIds).toEqual([]);
    rig.registry.register("t/late", defineScript({ ready() { log.push("ready"); }, exitTree() { log.push("exit"); } }));
    await rig.frames(1);
    expect(log).toEqual(["ready"]);
    rig.registry.replaceAll(new Map());
    expect(log).toEqual(["ready", "exit"]);
  });
});

describe("graphs and scripts", () => {
  const slow = defineScript({
    state: () => ({ calls: [] as unknown[][] }),
    methods: {
      async work(a: number, b: string, c: boolean): Promise<string> {
        this.state.calls.push([a, b, c]);
        await this.node.wait(200);
        this.game.vars.s2 = true;
        return "done";
      },
      quick(): void {
        this.game.vars.s1 = true;
      },
    },
  });

  it("Call Script runs a method of the target's script with arguments and waits for it", async () => {
    rig = makeScriptRig({ player: true, scripts: { "t/slow": slow } });
    const e = node("a", "t/slow", {}, { states: [state([cmd("callScript", { target: "self", method: "work", args: [{ value: "3" }, { value: "x" }, { value: "true" }], wait: true }), cmd("setSwitch", { id: "s1", value: true })], { trigger: "onActive" })] });
    await rig.frames(1);
    expect(rig.host.inspect(e)!.state).toEqual({ calls: [[3, "x", true]] });
    expect(sw("s2")).toBe(false);
    expect(sw("s1")).toBe(false); // still waiting
    await rig.frames(8, 32);
    expect(sw("s2")).toBe(true);
    await rig.frames(2);
    expect(sw("s1")).toBe(true);
  });

  it("Call Script without wait goes on at once; another target and an autoload can be called", async () => {
    rig = makeScriptRig({ player: true, scripts: { "t/slow": slow, "t/auto": defineScript({ methods: { quick() { this.game.vars.s1 = true; } } }) }, autoloads: [{ name: "helper", script: "t/auto" }] });
    node("target", "t/slow");
    rig.add({ id: "caller", sprite: false, collider: false, states: [state([cmd("callScript", { target: { entity: "target" }, method: "work", args: [{ value: 1 }, { value: "y" }, { value: false }], wait: false }), cmd("setSwitch", { id: "s3", value: true })], { trigger: "onActive" })] });
    await rig.frames(1);
    expect(sw("s3")).toBe(true);
    expect(sw("s2")).toBe(false);
    await rig.frames(20);
    expect(sw("s2")).toBe(true);

    rig.runCommands([cmd("callScript", { autoload: "helper", method: "quick" })]);
    await rig.frames(2);
    expect(sw("s1")).toBe(true);
  });

  it("Call Script on a node without that method warns and the event goes on", async () => {
    rig = makeScriptRig({ player: true, scripts: { "t/slow": slow } });
    node("a", "t/slow");
    rig.runCommands([cmd("callScript", { target: { entity: "a" }, method: "nope" }), cmd("setSwitch", { id: "s1", value: true })]);
    await rig.frames(2);
    expect(sw("s1")).toBe(true);
    expect(rig.warnings.some((w) => w.includes('no script method "nope"'))).toBe(true);
  });

  it("Call Script with declared params passes one object of cleaned values; the result goes into a variable", async () => {
    const got: unknown[] = [];
    const lift = defineScript({
      methods: {
        goTo: {
          params: [
            { key: "floor", label: "Floor", kind: "number", default: 1, max: 3 },
            { key: "fast", label: "Fast", kind: "boolean", default: false },
          ],
          async run(v: Record<string, unknown>) {
            got.push(v);
            await Promise.resolve();
            return (v.floor as number) * 10;
          },
        },
        name: () => "lift",
        plain(a: number, b: string) {
          got.push([a, b]);
        },
      },
    });
    rig = makeScriptRig({ player: true, scripts: { "t/lift": lift } });
    node("lift", "t/lift");
    await rig.frames(1);
    const floorVar = { scope: "game", type: "number", name: "floorV" };
    await rig.runCommands([cmd("callScript", { target: { entity: "lift" }, method: "goTo", values: { floor: "9", fast: "true" }, result: floorVar })])!.done;
    expect(got).toEqual([{ floor: 3, fast: true }]);
    expect(rig.runtime.flags.getVariable("floorV")).toBe(30);

    // positional arguments still reach a declared method, in the params' order
    await rig.runCommands([cmd("callScript", { target: { entity: "lift" }, method: "goTo", args: [{ value: "2" }] })])!.done;
    expect(got[1]).toEqual({ floor: 2, fast: false });

    // named values reach a plain method in the order of its parameter names
    await rig.runCommands([cmd("callScript", { target: { entity: "lift" }, method: "plain", values: { b: "x", a: 4 } })])!.done;
    expect(got[2]).toEqual([4, "x"]);

    // a result that does not fit the variable is not stored (warned); `wait: false` with a result still waits for it
    await rig.runCommands([cmd("callScript", { target: { entity: "lift" }, method: "name", wait: false, result: floorVar })])!.done;
    expect(rig.runtime.flags.getVariable("floorV")).toBe(30);
    expect(rig.warnings.some((w) => w.includes("does not fit"))).toBe(true);
    await rig.runCommands([cmd("callScript", { target: { entity: "lift" }, method: "name", result: { scope: "game", type: "text", name: "who" } })])!.done;
    expect(rig.runtime.flags.getVar({ scope: "game", type: "text", name: "who" }, "", "")).toBe("lift");
  });

  it("a script calls another's declared method with one object of values (or in order)", async () => {
    const got: unknown[] = [];
    rig = makeScriptRig({
      scripts: {
        "t/lift": defineScript({ methods: { goTo: { params: [{ key: "floor", label: "Floor", kind: "number", default: 0 }], run(v: Record<string, unknown>) { got.push(v); return v.floor; } } } }),
        "t/panel": defineScript({
          async ready() {
            const lift = this.node.getNode("/lift")!;
            got.push(await lift.call("goTo", { floor: 2 }));
            got.push(await lift.call("goTo", 5));
          },
        }),
      },
    });
    node("lift", "t/lift");
    node("panel", "t/panel");
    await rig.frames(2);
    expect(got).toEqual([{ floor: 2 }, 2, { floor: 5 }, 5]);
  });

  const widget = defineScript({
    props: { step: prop.number(1) },
    state: () => ({ total: 0, mode: "on" }),
    commands: {
      add: {
        label: "Widget: add",
        description: "Adds to the total.",
        params: [{ key: "amount", label: "Amount", kind: "number" }],
        async run(params, ctx) {
          await ctx.game.wait(50);
          this.state.total += Number(params.amount) * this.props.step;
          this.game.vars.v1 = this.state.total;
          if (ctx.other) this.state.mode = `other ${ctx.other.id}`;
        },
      },
    },
    conditions: {
      atLeast: { label: "Total at least", params: [{ key: "n", label: "N", kind: "number" }], test(params) { return this.state.total >= Number(params.n); } },
    },
    events: { overflow: { label: "When the widget overflows", description: "x" } },
    methods: {
      overflow(): number {
        return this.game.fire("overflow");
      },
    },
  });

  it("a script command in a graph runs with the script on the event's node (this, params, ctx), and may wait", async () => {
    rig = makeScriptRig({ player: true, scripts: { "t/widget": widget } });
    const e = node("w", "t/widget", { step: 2 }, { states: [state([cmd("script.t/widget.add", { amount: 5 }), cmd("setSwitch", { id: "s1", value: true })], { trigger: "onActive" })] });
    await rig.frames(1);
    expect(sw("s1")).toBe(false);
    await rig.frames(6);
    expect(sw("s1")).toBe(true);
    expect(rig.host.inspect(e)!.state).toMatchObject({ total: 10 });
    expect(rig.runtime.flags.getVariable("v1")).toBe(10);
  });

  it("script commands are in the catalog while the host runs, and gone after", async () => {
    const { getCommandDef } = await import("@shared/engine/index.ts");
    rig = makeScriptRig({ player: true, scripts: { "t/widget": widget } });
    expect(getCommandDef("script.t/widget.add")).toMatchObject({ label: "Widget: add", category: "script", status: "implemented" });
    expect(getCommandDef("script.t/widget.overflow")).toMatchObject({ entry: true, category: "script" });
    rig.dispose();
    expect(getCommandDef("script.t/widget.add")).toBeUndefined();
  });

  it("a script condition picks the state (and states are picked again when the script says so)", async () => {
    rig = makeScriptRig({ player: true, scripts: { "t/widget": widget } });
    const e = node("w", "t/widget", {}, {
      states: [
        { ...state([cmd("setSwitch", { id: "s1", value: true })], { trigger: "onActive" }), name: "empty" },
        { ...state([cmd("setSwitch", { id: "s2", value: true })], { trigger: "onActive" }), name: "full", conditions: [{ kind: "script.t/widget.atLeast", n: 3 }] },
      ],
    });
    await rig.frames(3);
    expect(sw("s1")).toBe(true);
    expect(sw("s2")).toBe(false);
    (rig.host.inspect(e)!.state as { total: number }).total = 4;
    rig.runtime.markDirty();
    await rig.frames(3);
    expect(sw("s2")).toBe(true);
  });

  it("a script starts its own event nodes with game.fire (the script's, on every node or one)", async () => {
    rig = makeScriptRig({ player: true, scripts: { "t/widget": widget } });
    const e = node("w", "t/widget", {}, { states: [nodes(when("script.t/widget.overflow", { blocks: false }, [cmd("setSwitch", { id: "s1", value: true })]))] });
    rig.add({ id: "other", sprite: false, collider: false, states: [nodes(when("script.t/widget.overflow", { blocks: false }, [cmd("setSwitch", { id: "s2", value: true })]))] });
    await rig.frames(1);
    expect(await rig.host.bridge.call({ entity: e }, "overflow", [])).toBe(2);
    await rig.frames(2);
    expect([sw("s1"), sw("s2")]).toEqual([true, true]);
  });
});

describe("autoloads and resources", () => {
  const counter = defineScript({
    props: { start: prop.number(5) },
    state: () => ({ n: 0, entered: 0 }),
    enterTree() {
      this.state.entered++;
      this.state.n = this.props.start;
    },
    process() {
      this.state.n++;
    },
    methods: {
      value(): number {
        return this.state.n;
      },
      add(by: number): number {
        return (this.state.n += by);
      },
    },
  });

  it("an autoload has no node, is made at game start, and lives across a map change; game.autoload gives its methods and state", async () => {
    let seen: import("elementals").AutoloadHandle | null = null;
    rig = makeScriptRig({
      autoloads: [{ name: "counter", script: "t/counter" }, { name: "ghost", script: "t/missing" }],
      scripts: { "t/counter": counter, "t/user": defineScript({ ready() { seen = this.game.autoload("counter"); } }) },
    });
    expect(rig.host.instanceIds).toEqual(["t/counter"]);
    await rig.frames(3);
    node("a", "t/user");
    await rig.frames(1);
    const handle = seen as unknown as import("elementals").AutoloadHandle;
    expect(handle.state).toMatchObject({ entered: 1 });
    expect((handle.value as () => number)()).toBe(9);
    expect((handle.add as (n: number) => number)(10)).toBe(19);
    expect(rig.warnings.some((w) => w.includes('autoload "ghost"'))).toBe(true);

    // the map changes: nodes and their scripts go, the autoload stays with its state
    rig.world.clear();
    rig.runtime.onMapLoaded("other-map");
    await rig.frames(2);
    expect(rig.host.instanceIds).toEqual(["t/counter"]);
    expect((handle.value as () => number)()).toBe(21);
    expect(handle.state).toMatchObject({ entered: 1 });
    expect(rig.host.autoload("nothing")).toBeNull();
  });

  it("game.resources gives the records of a table", async () => {
    let records: readonly unknown[] = [];
    rig = makeScriptRig({
      resources: new Map([["demo.quests", [{ id: "a", name: "A", reward: 1 }, { id: "b", name: "B", reward: 2 }]]]),
      scripts: { "t/res": defineScript({ ready() { records = this.game.resources("demo.quests").map((r) => r.id); } }) },
    });
    node("a", "t/res");
    await rig.frames(1);
    expect(records).toEqual(["a", "b"]);
  });

  it("an unknown resource table is empty", async () => {
    rig = makeScriptRig();
    let n = -1;
    rig.registry.register("t/res", defineScript({ ready() { n = this.game.resources("nope").length; } }));
    node("a", "t/res");
    await rig.frames(1);
    expect(n).toBe(0);
  });
});

describe("helper modules", () => {
  it("a file without a default script is a helper: not a script, but scripts that import it run", async () => {
    const tileDistance = (a: { col: number; row: number }, b: { col: number; row: number }) => Math.abs(a.col - b.col) + Math.abs(a.row - b.row);
    const helper = { tileDistance, DIRECTIONS: ["up", "down"] };
    const user = defineScript({ ready() { this.game.vars.dist = helper.tileDistance({ col: 0, row: 0 }, this.node.tile); } });
    const { scripts } = definitionsOf({ "../project-scripts/lib/grid.ts": helper, "../project-scripts/demo/user.ts": { default: user } });
    expect([...scripts.keys()]).toEqual(["demo/user"]);
    rig = makeScriptRig({ scripts: Object.fromEntries(scripts) });
    node("u", "demo/user", {}, { col: 3, row: 4 });
    await rig.frames(1);
    expect(rig.runtime.flags.getVariable("dist")).toBe(7);
  });
});
