import { afterEach, describe, expect, it } from "vitest";
import { defineScript } from "@shared/script/index.ts";
import { GameSaves, SAVE_VERSION, memorySaveStore, readSnapshot, slotName, type SaveParts, type ScriptsSave } from "./saveGame";
import { GameFlags } from "@/events/GameFlags";
import { Inventory } from "@/events/Inventory";
import { AppearanceOverrides } from "@/events/AppearanceOverrides";
import { makeScriptRig, type ScriptRig } from "@/test/scriptRig";
import { cmd } from "@/test/rig";

describe("snapshots", () => {
  it("reads a snapshot defensively: bad parts are dropped, a newer version or no map is not a save", () => {
    expect(readSnapshot(null)).toBeNull();
    expect(readSnapshot({ version: SAVE_VERSION + 1, map: "a" })).toBeNull();
    expect(readSnapshot({ version: 1, map: "" })).toBeNull();
    const snap = readSnapshot({ version: 1, map: "town", player: { x: 48, y: "no" }, inventory: { potion: 2, bad: -1, nan: "x" }, scripts: { autoloads: { clock: { m: 1 } } } });
    expect(snap).toMatchObject({ map: "town", player: { x: 48, y: 0, facing: "down" }, inventory: { potion: 2 }, scripts: { autoloads: { clock: { m: 1 } }, nodes: {} } });
  });

  it("slot names are cleaned", () => {
    expect(slotName("")).toBe("main");
    expect(slotName(undefined)).toBe("main");
    expect(slotName(" slot 2! ")).toBe("slot-2-");
  });
});

function fakeParts(over: Partial<SaveParts> = {}) {
  const flags = new GameFlags();
  const inventory = new Inventory();
  const appearance = new AppearanceOverrides();
  const scripts = { saved: { autoloads: { clock: { minutes: 5 } }, nodes: { lift: { floor: 2 } } } as ScriptsSave, loaded: null as ScriptsSave | null };
  const plugins = { state: { creatures: { party: ["a"] } } as unknown, loaded: null as unknown };
  const entered: Array<[string, unknown]> = [];
  let map = "town";
  const parts: SaveParts = {
    map: () => map,
    player: () => ({ x: 80, y: 96, facing: "left" }),
    flags: { toJSON: () => flags.toJSON(), reset: () => flags.reset(), load: (s) => flags.load(s) },
    inventory,
    appearance,
    plugins: { save: () => plugins.state, load: (s) => (plugins.loaded = s) },
    scripts: { saveState: () => scripts.saved, loadState: (s) => (scripts.loaded = s) },
    resolveMap: (id) => (id === "gone" ? undefined : id),
    enterMap: async (key, at) => {
      entered.push([key, at]);
      map = key;
    },
    now: () => new Date("2026-11-29T10:00:00Z"),
    ...over,
  };
  return { parts, flags, inventory, scripts, plugins, entered, setMap: (m: string) => (map = m) };
}

describe("GameSaves", () => {
  it("saves everything into a slot and loads it back: variables, bag, plugins, scripts, then the map with the player", async () => {
    const f = fakeParts();
    const saves = new GameSaves(f.parts, memorySaveStore());
    f.flags.setSwitch("door", true);
    f.flags.setVariable("coins", 7);
    f.inventory.add("potion", 3);
    expect(await saves.save("main")).toBe(true);
    expect(saves.exists("main")).toBe(true);
    expect(saves.exists("other")).toBe(false);
    expect(saves.collect()).toMatchObject({ version: SAVE_VERSION, savedAt: "2026-11-29T10:00:00.000Z", map: "town", player: { x: 80, y: 96, facing: "left" } });

    // play on, then load
    f.flags.setSwitch("door", false);
    f.flags.setSwitch("later", true);
    f.inventory.remove("potion", 3);
    f.setMap("cave");
    expect(await saves.load("main")).toBe(true);
    expect(f.flags.getSwitch("door")).toBe(true);
    expect(f.flags.getSwitch("later")).toBe(false);
    expect(f.flags.getVariable("coins")).toBe(7);
    expect(f.inventory.get("potion")).toBe(3);
    expect(f.plugins.loaded).toEqual({ creatures: { party: ["a"] } });
    expect(f.scripts.loaded).toEqual({ autoloads: { clock: { minutes: 5 } }, nodes: { lift: { floor: 2 } } });
    expect(f.entered).toEqual([["town", { x: 80, y: 96, facing: "left" }]]);
  });

  it("a saved game without plugin parts is handed on too, so the last game's are forgotten", async () => {
    const f = fakeParts();
    const saves = new GameSaves(f.parts, memorySaveStore());
    f.plugins.state = undefined;
    f.plugins.loaded = "untouched";
    await saves.save("main");
    expect(await saves.load("main")).toBe(true);
    expect(f.plugins.loaded).toBeNull();
  });

  it("an empty slot, a map the game no longer has, or no map yet: nothing happens", async () => {
    const f = fakeParts();
    const store = memorySaveStore();
    const saves = new GameSaves(f.parts, store);
    expect(await saves.load("main")).toBe(false);
    f.setMap("gone");
    await saves.save("main");
    expect(await saves.load("main")).toBe(false);
    expect(f.entered).toEqual([]);
    f.setMap("");
    expect(await saves.save("x")).toBe(false);
  });
});

let rig: ScriptRig | undefined;
afterEach(() => rig?.dispose());

describe("scripts in saved games", () => {
  it("persist keeps the state; save / load replace it; scripts without either are left out", () => {
    rig = makeScriptRig({
      scripts: {
        "t/kept": defineScript({ persist: true, state: () => ({ n: 0, label: "x" }) }),
        "t/custom": defineScript({
          state: () => ({ secret: 1, shown: 2 }),
          save() {
            return { shown: this.state.shown };
          },
          load(data) {
            this.state.shown = (data as { shown: number }).shown;
          },
        }),
        "t/plain": defineScript({ state: () => ({ n: 1 }) }),
      },
      autoloads: [{ name: "keeper", script: "t/kept" }],
    });
    rig.add({ id: "a", sprite: false, collider: false, script: { script: "t/kept", props: {} } });
    rig.add({ id: "b", sprite: false, collider: false, script: { script: "t/custom", props: {} } });
    rig.add({ id: "c", sprite: false, collider: false, script: { script: "t/plain", props: {} } });
    rig.world.update(0);
    const keeper = rig.host.autoload("keeper")!;
    (keeper.state as { n: number }).n = 4;
    expect(rig.host.saveState()).toEqual({ autoloads: { keeper: { n: 4, label: "x" } }, nodes: { a: { n: 0, label: "x" }, b: { shown: 2 } } });
  });

  it("loading puts autoloads back at once and node scripts as their map's nodes appear (before enterTree); the rest is dropped", async () => {
    const entered: unknown[] = [];
    rig = makeScriptRig({
      scripts: {
        "t/kept": defineScript({
          persist: true,
          state: () => ({ n: 0, added: true }),
          enterTree() {
            entered.push({ ...this.state });
          },
        }),
      },
      autoloads: [{ name: "keeper", script: "t/kept" }],
    });
    entered.length = 0;
    rig.host.loadState({ autoloads: { keeper: { n: 9 } }, nodes: { a: { n: 3 }, ghost: { n: 1 } } });
    expect(rig.host.autoload("keeper")!.state).toEqual({ n: 9, added: true });
    rig.add({ id: "a", sprite: false, collider: false, script: { script: "t/kept", props: {} } });
    await rig.frames(1);
    expect(entered).toEqual([{ n: 3, added: true }]);
    // a node with the id of a stale entry, made later, starts fresh
    rig.add({ id: "ghost", sprite: false, collider: false, script: { script: "t/kept", props: {} } });
    await rig.frames(1);
    expect(entered[1]).toEqual({ n: 0, added: true });
  });

  it("the state of a plugin's autoload that is not running is kept for the next save; a deleted project autoload's is not", () => {
    rig = makeScriptRig({ scripts: { "t/kept": defineScript({ persist: true, state: () => ({ n: 0 }) }) }, autoloads: [{ name: "keeper", script: "t/kept" }] });
    rig.host.loadState({ autoloads: { keeper: { n: 9 }, "weather.clock": { hour: 7 }, deleted: { n: 1 } }, nodes: {} });
    expect(rig.host.saveState().autoloads).toEqual({ keeper: { n: 9 }, "weather.clock": { hour: 7 } });
    rig.host.loadState({ autoloads: {}, nodes: {} });
    expect(rig.host.saveState().autoloads).toEqual({ keeper: { n: 9 } });
  });

  it("Save Game / Load Game commands and game.save / game.load go through the save service", async () => {
    const calls: string[] = [];
    let exists = false;
    rig = makeScriptRig({
      scripts: {
        "t/s": defineScript({
          methods: {
            async both() {
              calls.push(`has ${this.game.hasSave("a b")}`);
              calls.push(`save ${await this.game.save("a b")}`);
              calls.push(`load ${await this.game.load()}`);
            },
          },
        }),
      },
    });
    const service = {
      save: async (slot: string) => {
        calls.push(`svc save ${slot}`);
        exists = true;
        return true;
      },
      load: async (slot: string) => {
        calls.push(`svc load ${slot}`);
        return true;
      },
      exists: () => exists,
    };
    rig.runtime.saves = service;
    // the host was made without saves: game.save resolves false
    const e = rig.add({ id: "s", sprite: false, collider: false, script: { script: "t/s", props: {} } });
    await rig.frames(1);
    await rig.host.bridge.call({ entity: e }, "both", []);
    expect(calls).toEqual(["has false", "save false", "load false"]);

    calls.length = 0;
    await rig.runCommands([cmd("loadGame", { slot: "main" })])!.done;
    expect(calls).toEqual([]);
    expect(rig.warnings.some((w) => w.includes('slot "main" is empty'))).toBe(true);
    await rig.runCommands([cmd("saveGame", { slot: "slot 1" }), cmd("loadGame", { slot: "slot 1" })])!.done;
    expect(calls).toEqual(["svc save slot-1", "svc load slot-1"]);
  });
});
