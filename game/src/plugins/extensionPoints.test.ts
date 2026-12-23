// The plugin extension points no installed plugin uses by itself (docs/plugins.md), with the test-only plugin: scripts and
// autoloads a plugin ships, collections read as resources, event nodes, conditions, `ctx.run`, a movement controller, node types.
import { afterEach, describe, expect, it, vi } from "vitest";
import { defineScript, type GameApi } from "@shared/script/index.ts";
import { cmd } from "@/test/rig";
import { makeScriptRig, nodes, when, type ScriptRig } from "@/test/scriptRig";
import { RunnerComponent, type TestingApi } from "@/test/testingPlugin";
import { EventComponent } from "@/ecs/components/EventComponent";
import { TransformComponent } from "@/ecs/components/TransformComponent";
import { pluginNodesOf } from "@/plugins/PluginHost";

vi.mock("@shared/plugins/installed.ts", () => import("@shared/plugins/testing/installed.ts"));
vi.mock("@/plugins/installed", () => import("@/test/testingPlugin"));

const NOTES = { version: 1, records: [{ id: "a", name: "A", text: "one" }, { id: "b", name: "B", text: "two" }] };
const testing = (settings: Record<string, unknown> = {}, enabled = ["testing"]) => ({ project: { version: 1, enabled, settings: { testing: settings } }, records: { "testing.notes": NOTES } });

let rig: ScriptRig;
afterEach(() => rig?.dispose());

let game: GameApi | null = null;
const grab = defineScript({
  ready() {
    game = this.game;
  },
});
const theSwitch = () => rig.plugins!.service<TestingApi>("testing.switch")!;
const withGrab = { scripts: { "t/g": grab }, autoloads: [{ name: "g", script: "t/g" }] };

describe("plugin scripts and autoloads", () => {
  it("starts the plugin's autoload and runs it every frame", async () => {
    rig = makeScriptRig({ ...withGrab, plugins: testing() });
    await rig.frames(5);
    expect(rig.host.instanceIds).toContain("testing:ticker");
    expect(game!.autoload("testing.ticker")!.state.ticks).toBeGreaterThanOrEqual(4);
  });

  it("a node runs a script the plugin ships like one of the project's", async () => {
    rig = makeScriptRig({ plugins: testing() });
    const lamp = rig.add({ id: "lamp", collider: false, script: { script: "testing:lamp", props: { period: 400, low: 0.2 } } });
    await rig.frames(2);
    expect(rig.host.inspect(lamp)).toMatchObject({ id: "testing:lamp", props: { period: 400, low: 0.2 }, ready: true });
    expect(await rig.host.bridge.call({ entity: lamp }, "lit", [], {})).toBe(true);
  });

  it("nothing of an off plugin runs: no autoload, its scripts are unknown, no records", async () => {
    rig = makeScriptRig({ ...withGrab, plugins: testing({}, []) });
    const lamp = rig.add({ id: "lamp", collider: false, script: { script: "testing:lamp" } });
    await rig.frames(2);
    expect(game!.autoload("testing.ticker")).toBeNull();
    expect(rig.host.inspect(lamp)).toBeUndefined();
    expect(game!.resources("testing.notes")).toEqual([]);
  });

  it("a project autoload of the same name wins", async () => {
    rig = makeScriptRig({ scripts: { "t/g": grab }, autoloads: [{ name: "testing.ticker", script: "t/g" }], plugins: testing() });
    await rig.frames(1);
    expect(rig.host.instanceIds).not.toContain("testing:ticker");
  });

  it("game.resources reads an enabled plugin's records beside the project's own tables", async () => {
    rig = makeScriptRig({ ...withGrab, plugins: testing(), resources: new Map([["demo.quests", [{ id: "q", name: "Q" }]]]) });
    await rig.frames(1);
    expect(game!.resources("testing.notes").map((r) => r.id)).toEqual(["a", "b"]);
    expect(game!.resources("demo.quests").map((r) => r.id)).toEqual(["q"]);
    expect(game!.resources("testing.nope")).toEqual([]);
  });
});

describe("events, conditions and saves", () => {
  it("event nodes start when the plugin fires them, its condition picks the state, its command runs", async () => {
    rig = makeScriptRig({ plugins: testing(), player: true });
    rig.ui.autoDismiss = true;
    rig.add({ id: "owl", collider: false, states: [nodes(when("testing.onStart", {}, [cmd("showText", { text: "hoot" })]), when("testing.onStop", {}, [cmd("showText", { text: "yawn" })]))] });
    const sign = rig.add({
      id: "sign",
      collider: false,
      states: [
        { id: "off", name: "Off", conditions: [], graph: { nodes: [], frames: [] }, solid: null, appearance: {} },
        { id: "on", name: "On", conditions: [{ kind: "testing.isOn", on: true }], graph: { nodes: [], frames: [] }, solid: null, appearance: {} },
      ],
    });
    await rig.frames(1);
    await rig.runCommands([cmd("testing.setOn", { on: true })])!.done;
    await rig.frames(3);
    expect(rig.ui.texts.map((t) => t.text)).toEqual(["hoot"]);
    expect(rig.world.getComponent(sign, EventComponent)!.activeState).toBe(1);
    await rig.runCommands([cmd("testing.setOn", { on: false })])!.done;
    await rig.frames(3);
    expect(rig.ui.texts.map((t) => t.text)).toEqual(["hoot", "yawn"]);
    expect(rig.world.getComponent(sign, EventComponent)!.activeState).toBe(0);
  });

  it("keeps its state in a saved game", () => {
    rig = makeScriptRig({ plugins: testing() });
    theSwitch().setOn(true);
    const saved = rig.plugins!.save();
    theSwitch().setOn(false);
    rig.plugins!.load(saved);
    expect(theSwitch().on).toBe(true);
  });

  it("ctx.run runs a command for the plugin as a one-node event", async () => {
    let run: ((type: string, params?: Record<string, unknown>) => Promise<boolean>) | null = null;
    rig = makeScriptRig({ plugins: testing() });
    rig.ui.autoDismiss = true;
    const { PluginHost } = await import("@/plugins/PluginHost");
    const { buildPluginBundle, INSTALLED_PLUGINS } = await import("@shared/plugins/index.ts");
    const host = new PluginHost({ manifests: INSTALLED_PLUGINS, plugins: [{ id: "testing", activate: (ctx) => void (run = ctx.run) }], bundle: buildPluginBundle({ version: 1, enabled: ["testing"] }, {}, INSTALLED_PLUGINS) });
    host.activate({ world: rig.world, runtime: rig.runtime, bus: { on: () => () => {}, emit: () => {} }, scenes: { add: () => {}, run: () => Promise.resolve(undefined) } });
    expect(await run!("showText", { text: "from a plugin" })).toBe(true);
    expect(rig.ui.texts.at(-1)?.text).toBe("from a plugin");
    expect(await run!("nope.nothing")).toBe(false);
    host.destroy();
  });
});

describe("a plugin's movement controller", () => {
  const add = () => rig.add({ id: "r", col: 6, row: 5, sprite: false, movement: { controller: "testing.runner", controllerProps: { range: 5 } } });

  it("becomes the plugin's component, driven by its system", async () => {
    rig = makeScriptRig({ plugins: testing() });
    const runner = add();
    await rig.frames(10);
    expect(rig.world.getComponent(runner, RunnerComponent)!.range).toBe(5);
    expect(rig.world.getComponent(runner, TransformComponent)!.x).toBeGreaterThan(6 * 32 + 16);
  });

  it("stands still while its plugin is off", async () => {
    rig = makeScriptRig({ plugins: testing({}, []) });
    const runner = add();
    await rig.frames(10);
    expect(rig.world.hasComponent(runner, RunnerComponent)).toBe(false);
    expect(rig.world.getComponent(runner, TransformComponent)!.x).toBe(6 * 32 + 16);
  });
});

describe("plugin node types", () => {
  const sparks = (over: Record<string, unknown> = {}) => ({ id: "s1", name: "Sparks", kind: "testing.sparks", plugin: "testing", x: 160, y: 160, width: 128, height: 96, props: { count: 6 }, visible: true, ...over });

  it("the plugin's nodes hook makes each node of the map and takes it down with the next map", async () => {
    rig = makeScriptRig({ plugins: testing() });
    rig.plugins!.onMapLoaded("grove", { pluginNodes: [sparks(), sparks({ id: "s2", kind: "testing.nothing" }), { id: "bad" }] });
    expect(rig.plugins!.nodeCount).toBe(1);
    await rig.frames(3);
    const g = rig.graphics[0];
    expect(g.circles).toHaveLength(6);
    rig.plugins!.onMapLoaded("other", {});
    expect(rig.plugins!.nodeCount).toBe(0);
    expect(g.destroyed).toBe(true);
  });

  it("one inside an entity gets its parent, so it can travel with it", async () => {
    rig = makeScriptRig({ plugins: testing() });
    const cart = rig.add({ id: "cart", col: 4, row: 4, collider: false });
    rig.plugins!.onMapLoaded("grove", { pluginNodes: [sparks({ parent: "cart" })] });
    rig.world.getComponent(cart, TransformComponent)!.x += 320;
    await rig.frames(1);
    expect(rig.graphics[0].circles[0].x).toBe(160 + 320);
  });

  it("nothing is made for an off plugin", () => {
    rig = makeScriptRig({ plugins: testing({}, []) });
    rig.plugins!.onMapLoaded("grove", { pluginNodes: [sparks()] });
    expect(rig.plugins!.nodeCount).toBe(0);
  });

  it("pluginNodesOf keeps only well-formed nodes", () => {
    expect(pluginNodesOf({ pluginNodes: [sparks({ props: null, visible: undefined }), { id: "x", kind: "a.b", plugin: "a", x: "1", y: 0, width: 1, height: 1 }] })).toEqual([{ ...sparks(), props: {}, visible: true }]);
    expect(pluginNodesOf(null)).toEqual([]);
  });
});
