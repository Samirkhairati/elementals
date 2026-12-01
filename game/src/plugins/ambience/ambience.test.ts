// The Ambience plugin and the extension points it uses (docs/phase6-plan.md A1-A3, A6, A7): scripts a plugin ships, its
// autoloads, its collections read as resources, its event nodes and `ctx.run`.
import { afterEach, describe, expect, it } from "vitest";
import { defineScript, type GameApi } from "@shared/script/index.ts";
import { AMBIENCE_EVENTS } from "@shared/plugins/ambience/manifest.ts";
import { cmd } from "@/test/rig";
import { makeScriptRig, nodes, when, type ScriptRig } from "@/test/scriptRig";
import type { AmbienceTimeApi } from "./index";
import { EventComponent } from "@/ecs/components/EventComponent";
import { TransformComponent } from "@/ecs/components/TransformComponent";
import { Direction } from "@/utils/Direction";
import { SkittishComponent, fleeDirections } from "./skittish";
import { FireflySwarm, hashSeed } from "./fireflies";
import { pluginNodesOf } from "@/plugins/PluginHost";

const MOODS = { version: 1, records: [{ id: "crickets", name: "Crickets", time: "night", text: "The crickets start up.", color: "#fde047" }, { id: "birds", name: "Birds", time: "day", text: "Birds sing.", color: "#ffffff" }] };
const ambience = (settings: Record<string, unknown> = {}, enabled = ["ambience"]) => ({ project: { version: 1, enabled, settings: { ambience: settings } }, records: { "ambience.moods": MOODS } });

let rig: ScriptRig;
afterEach(() => rig?.dispose());

let game: GameApi | null = null;
const grab = defineScript({
  ready() {
    game = this.game;
  },
});
const time = () => rig.plugins!.service<AmbienceTimeApi>("ambience.time")!;

describe("plugin scripts and autoloads", () => {
  it("starts the plugin's autoload, which turns day into night every half day and says the next mood", async () => {
    rig = makeScriptRig({ scripts: { "t/g": grab }, autoloads: [{ name: "g", script: "t/g" }], plugins: ambience({ dayLength: 4 }) });
    await rig.frames(1);
    expect(game!.autoload("ambience.daycycle")).not.toBeNull();
    expect(rig.host.instanceIds).toContain("ambience:daycycle");
    expect(time().night).toBe(false);
    await rig.frames(130, 16); // a little over 2 s
    expect(time().night).toBe(true);
    expect(game!.plugin("ambience")!.isNight()).toBe(true);
    await rig.frames(130, 16);
    expect(time().night).toBe(false);
  });

  it("a node runs a script the plugin ships (ambience:lantern) like one of the project's", async () => {
    rig = makeScriptRig({ plugins: ambience({ startAtNight: true }) });
    const lamp = rig.add({ id: "lamp", collider: false, script: { script: "ambience:lantern", props: { period: 400, low: 0.2 } } });
    await rig.frames(2);
    expect(rig.host.inspect(lamp)).toMatchObject({ id: "ambience:lantern", props: { period: 400, low: 0.2 }, ready: true });
    // methods are callable from graphs and other scripts
    expect(await rig.host.bridge.call({ entity: lamp }, "lit", [], {})).toBe(true);
  });

  it("nothing of an off plugin runs: no autoload, its scripts are unknown, game.plugin is null", async () => {
    rig = makeScriptRig({ scripts: { "t/g": grab }, autoloads: [{ name: "g", script: "t/g" }], plugins: ambience({}, []) });
    const lamp = rig.add({ id: "lamp", collider: false, script: { script: "ambience:lantern" } });
    await rig.frames(2);
    expect(game!.autoload("ambience.daycycle")).toBeNull();
    expect(rig.host.inspect(lamp)).toBeUndefined();
    expect(game!.plugin("ambience")).toBeNull();
    expect(game!.resources("ambience.moods")).toEqual([]);
  });

  it("a project autoload of the same name wins", async () => {
    rig = makeScriptRig({ scripts: { "t/g": grab }, autoloads: [{ name: "ambience.daycycle", script: "t/g" }], plugins: ambience() });
    await rig.frames(1);
    expect(rig.host.instanceIds.filter((id) => id === "ambience:daycycle")).toEqual([]);
  });
});

describe("plugin collections are resources", () => {
  it("game.resources reads an enabled plugin's records; the project's own tables come first", async () => {
    rig = makeScriptRig({ scripts: { "t/g": grab }, autoloads: [{ name: "g", script: "t/g" }], plugins: ambience(), resources: new Map([["demo.quests", [{ id: "q", name: "Q" }]]]) });
    await rig.frames(1);
    expect(game!.resources("ambience.moods").map((r) => r.id)).toEqual(["crickets", "birds"]);
    expect(game!.resources("demo.quests").map((r) => r.id)).toEqual(["q"]);
    expect(game!.resources("ambience.nope")).toEqual([]);
  });
});

describe("day and night", () => {
  it("On Nightfall / On Daybreak start when it turns, Is night holds at night, Set Night turns it", async () => {
    rig = makeScriptRig({ plugins: ambience(), player: true });
    rig.ui.autoDismiss = true;
    rig.add({ id: "owl", collider: false, states: [nodes(when(AMBIENCE_EVENTS.nightfall, {}, [cmd("showText", { text: "hoot" })]), when(AMBIENCE_EVENTS.daybreak, {}, [cmd("showText", { text: "yawn" })]))] });
    const sign = rig.add({
      id: "sign",
      collider: false,
      states: [
        { id: "day", name: "Day", conditions: [], graph: { nodes: [], frames: [] }, solid: null, appearance: {} },
        { id: "night", name: "Night", conditions: [{ kind: "ambience.isNight", night: true }], graph: { nodes: [], frames: [] }, solid: null, appearance: {} },
      ],
    });
    await rig.frames(1);
    await rig.runCommands([cmd("ambience.setNight", { night: true })])!.done;
    await rig.frames(3);
    expect(rig.ui.texts.map((t) => t.text)).toEqual(["hoot"]);
    expect(rig.world.getComponent(sign, EventComponent)!.activeState).toBe(1);
    // the same again changes nothing
    await rig.runCommands([cmd("ambience.setNight", { night: true })])!.done;
    await rig.runCommands([cmd("ambience.setNight", { night: false })])!.done;
    await rig.frames(3);
    expect(rig.ui.texts.map((t) => t.text)).toEqual(["hoot", "yawn"]);
    expect(rig.world.getComponent(sign, EventComponent)!.activeState).toBe(0);
  });

  it("Day look / Night look fade every look to their colour profile as the time turns; none leaves the looks alone", async () => {
    const { lookState } = await import("@/look/lookState");
    lookState.reset("sunset");
    rig = makeScriptRig({ plugins: ambience({ startAtNight: true, nightLook: "night", dayLook: "day", lookFade: 500 }) });
    await rig.frames(1);
    expect(lookState.profile).toBe("night"); // at once at the start
    time().setNight(false);
    expect(lookState.profile).toBe("day");
    expect(lookState.transitioning).toBe(true);
    rig.dispose();
    lookState.reset("sunset");
    rig = makeScriptRig({ plugins: ambience({}) });
    await rig.frames(1);
    time().setNight(true);
    expect(lookState.profile).toBe("sunset");
  });

  it("keeps day or night in a saved game", () => {
    rig = makeScriptRig({ plugins: ambience() });
    time().setNight(true);
    const saved = rig.plugins!.save();
    time().setNight(false);
    rig.plugins!.load(saved);
    expect(time().night).toBe(true);
  });
});

describe("ctx.run", () => {
  it("runs a command for the plugin as a one-node event", async () => {
    let run: ((type: string, params?: Record<string, unknown>) => Promise<boolean>) | null = null;
    rig = makeScriptRig({ plugins: ambience() });
    rig.ui.autoDismiss = true;
    // a stand-in plugin's context is the same as Ambience's: grab it through a host of our own
    const { PluginHost } = await import("@/plugins/PluginHost");
    const { buildPluginBundle, INSTALLED_PLUGINS } = await import("@shared/plugins/index.ts");
    const host = new PluginHost({ manifests: INSTALLED_PLUGINS, plugins: [{ id: "ambience", activate: (ctx) => void (run = ctx.run) }], bundle: buildPluginBundle({ version: 1, enabled: ["ambience"] }, {}, INSTALLED_PLUGINS) });
    host.activate({ world: rig.world, runtime: rig.runtime, bus: { on: () => () => {}, emit: () => {} }, scenes: { add: () => {}, run: () => Promise.resolve(undefined) } });
    expect(await run!("showText", { text: "from a plugin" })).toBe(true);
    expect(rig.ui.texts.at(-1)?.text).toBe("from a plugin");
    expect(await run!("nope.nothing")).toBe(false);
    host.destroy();
  });
});

describe("the Skittish controller (a plugin's movement controller)", () => {
  it("runs away from the player along the longer distance, its own number of tiles, then rests", async () => {
    rig = makeScriptRig({ plugins: ambience() });
    rig.addPlayer(5, 5);
    const rabbit = rig.add({ id: "rabbit", col: 7, row: 5, sprite: false, movement: { controller: "ambience.skittish", speed: 400, controllerProps: { range: 2, distance: 3, rest: 100000 } } });
    await rig.frames(120);
    const t = rig.world.getComponent(rabbit, TransformComponent)!;
    expect({ col: Math.floor(t.x / 32), row: Math.floor((t.y - 1) / 32) }).toEqual({ col: 10, row: 5 });
  });

  it("stands still while its plugin is off", async () => {
    rig = makeScriptRig({ plugins: ambience({}, []) });
    rig.addPlayer(5, 5);
    const rabbit = rig.add({ id: "rabbit", col: 6, row: 5, sprite: false, movement: { controller: "ambience.skittish", speed: 400 } });
    await rig.frames(60);
    expect(rig.world.getComponent(rabbit, TransformComponent)!.x).toBe(6 * 32 + 16);
    // the spawner reports "no running plugin has the controller" (console); the entity has no Skittish part
    expect(rig.world.hasComponent(rabbit, SkittishComponent)).toBe(false);
  });

  it("fleeDirections: away first, never towards the player first", () => {
    expect(fleeDirections(7, 5, 5, 5)[0]).toBe(Direction.RIGHT);
    expect(fleeDirections(5, 2, 5, 5)[0]).toBe(Direction.UP);
    expect(fleeDirections(7, 6, 5, 5).slice(0, 2)).toEqual([Direction.RIGHT, Direction.DOWN]);
    expect(fleeDirections(7, 5, 5, 5)).not.toContain(Direction.LEFT);
  });
});

describe("plugin node types (Fireflies)", () => {
  const fireflies = (over: Record<string, unknown> = {}) => ({ id: "ff1", name: "Fireflies", kind: "ambience.fireflies", plugin: "ambience", x: 160, y: 160, width: 128, height: 96, props: { count: 6, color: "#ff0000", speed: 30, nightOnly: true }, visible: true, ...over });

  it("the plugin's nodes hook makes each node of the map and takes it down with the next map", async () => {
    rig = makeScriptRig({ plugins: ambience({ startAtNight: true }) });
    rig.plugins!.onMapLoaded("grove", { pluginNodes: [fireflies(), fireflies({ id: "ff2", kind: "ambience.nothing" }), { id: "bad" }] });
    expect(rig.plugins!.nodeCount).toBe(1);
    await rig.frames(3);
    const g = rig.graphics[0];
    expect(g.visible).toBe(true);
    // a glow and a core per fly, all in the box (left 96..224, top 64..160), in its colour
    expect(g.circles).toHaveLength(12);
    for (const c of g.circles) {
      expect(c.color).toBe(0xff0000);
      expect(c.x).toBeGreaterThanOrEqual(96);
      expect(c.x).toBeLessThanOrEqual(224);
      expect(c.y).toBeGreaterThanOrEqual(64);
      expect(c.y).toBeLessThanOrEqual(160);
    }
    rig.plugins!.onMapLoaded("other", {});
    expect(rig.plugins!.nodeCount).toBe(0);
    expect(g.destroyed).toBe(true);
  });

  it("a night-only swarm hides by day; one inside an entity travels with it", async () => {
    rig = makeScriptRig({ plugins: ambience({ startAtNight: false }) });
    const cart = rig.add({ id: "cart", col: 4, row: 4, collider: false });
    rig.plugins!.onMapLoaded("grove", { pluginNodes: [fireflies({ parent: "cart" })] });
    await rig.frames(1);
    const g = rig.graphics[0];
    expect(g.visible).toBe(false);
    time().setNight(true);
    rig.world.getComponent(cart, TransformComponent)!.x += 320;
    await rig.frames(1);
    expect(g.visible).toBe(true);
    for (const c of g.circles) expect(c.x).toBeGreaterThanOrEqual(96 + 320);
  });

  it("nothing is made for an off plugin", () => {
    rig = makeScriptRig({ plugins: ambience({}, []) });
    rig.plugins!.onMapLoaded("grove", { pluginNodes: [fireflies()] });
    expect(rig.plugins!.nodeCount).toBe(0);
  });

  it("the swarm model is seeded and stays in its box", () => {
    const a = new FireflySwarm({ count: 20, width: 64, height: 32, speed: 200, seed: hashSeed("x") });
    const b = new FireflySwarm({ count: 20, width: 64, height: 32, speed: 200, seed: hashSeed("x") });
    for (let i = 0; i < 200; i++) {
      a.step(50);
      b.step(50);
    }
    expect(a.flies).toEqual(b.flies);
    for (const f of a.flies) {
      expect(f.x).toBeGreaterThanOrEqual(0);
      expect(f.x).toBeLessThanOrEqual(64);
      expect(f.y).toBeGreaterThanOrEqual(0);
      expect(f.y).toBeLessThanOrEqual(32);
      expect(FireflySwarm.glow(f)).toBeGreaterThanOrEqual(0.15);
    }
  });

  it("pluginNodesOf keeps only well-formed nodes", () => {
    expect(pluginNodesOf({ pluginNodes: [fireflies({ props: null, visible: undefined }), { id: "x", kind: "a.b", plugin: "a", x: "1", y: 0, width: 1, height: 1 }] })).toEqual([{ ...fireflies(), props: {}, visible: true }]);
    expect(pluginNodesOf(null)).toEqual([]);
  });
});
