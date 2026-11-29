// Plugins and scripts (docs/scripting-v2-plan.md C2): a plugin's script API (`game.plugin`) and the hooks scripts answer,
// shown with the Creatures plugin (`creatures.giveLevel`, `creatures.creatureGiven`, the Level rule setting).
import { afterEach, describe, expect, it } from "vitest";
import { defineScript, type CreatureInfo, type GameApi } from "@shared/script/index.ts";
import { cmd } from "@/test/rig";
import { makeScriptRig, type ScriptRig } from "@/test/scriptRig";

const SPECIES = { version: 1, records: [{ id: "sproutle", name: "Sproutle", hp: 50 }, { id: "embercub", name: "Embercub", hp: 40 }] };
const creatures = (settings: Record<string, unknown> = {}) => ({ project: { version: 1, enabled: ["creatures"], settings: { creatures: settings } }, records: { "creatures.species": SPECIES } });

let rig: ScriptRig;
afterEach(() => rig?.dispose());

let game: GameApi | null = null;
const grab = defineScript({
  ready() {
    game = this.game;
  },
});

const levels = () => rig.plugins!.service<{ party: CreatureInfo[] }>("creatures.party")!.party.map((c) => c.level);

describe("game.plugin", () => {
  it("gives the plugin's script API while it is on, null while it is off", async () => {
    rig = makeScriptRig({ scripts: { "t/g": grab }, autoloads: [{ name: "g", script: "t/g" }], plugins: creatures() });
    await rig.frames(1);
    const api = game!.plugin("creatures")!;
    expect(await api.give("sproutle", 7, "Sprout")).toMatchObject({ species: "sproutle", nickname: "Sprout", level: 7 });
    expect(await api.give("nope")).toBeNull();
    expect(api.count()).toBe(1);
    expect(api.count("embercub")).toBe(0);
    // copies: changing one does not change the party
    const [first] = api.party();
    (first as { hp: number }).hp = 1;
    expect(api.party()[0].hp).toBe(first.maxHp);
    rig.plugins!.service<{ party: { hp: number }[] }>("creatures.party")!.party[0].hp = 1;
    api.heal();
    expect(api.party()[0].hp).toBe(first.maxHp);
    rig.dispose();

    rig = makeScriptRig({ scripts: { "t/g": grab }, autoloads: [{ name: "g", script: "t/g" }], plugins: { project: { version: 1, enabled: [] } } });
    await rig.frames(1);
    expect(game!.plugin("creatures")).toBeNull();
  });

  it("is null without a plugin host", async () => {
    rig = makeScriptRig({ scripts: { "t/g": grab }, autoloads: [{ name: "g", script: "t/g" }] });
    await rig.frames(1);
    expect(game!.plugin("creatures")).toBeNull();
  });
});

describe("plugin hooks", () => {
  const plusTen = defineScript({
    hooks: {
      "creatures.giveLevel"(input) {
        return input.level + 10;
      },
    },
  });
  const double = defineScript({
    state: () => ({ asked: 0 }),
    hooks: {
      async "creatures.giveLevel"(input) {
        this.state.asked++;
        await this.game.wait(0);
        return input.level * 2;
      },
    },
  });

  it("the first script that answers decides (autoloads first); the command's level is kept when none does", async () => {
    rig = makeScriptRig({ scripts: { "t/plus": plusTen, "t/double": double }, autoloads: [{ name: "plus", script: "t/plus" }], plugins: creatures() });
    rig.add({ id: "n", sprite: false, collider: false, script: { script: "t/double" } });
    await rig.frames(1);
    await rig.runCommands([cmd("creatures.giveCreature", { species: "sproutle", level: 5 })])!.done;
    expect(levels()).toEqual([15]);
    rig.dispose();

    rig = makeScriptRig({ scripts: { "t/g": grab }, plugins: creatures() });
    await rig.runCommands([cmd("creatures.giveCreature", { species: "sproutle", level: 5 })])!.done;
    expect(levels()).toEqual([5]);
  });

  it("a hook that returns nothing lets the next script answer", async () => {
    const pass = defineScript({ hooks: { "creatures.giveLevel"() { return undefined; } } });
    rig = makeScriptRig({ scripts: { "t/pass": pass, "t/plus": plusTen }, autoloads: [{ name: "pass", script: "t/pass" }, { name: "plus", script: "t/plus" }], plugins: creatures() });
    await rig.frames(1);
    await rig.runCommands([cmd("creatures.giveCreature", { species: "sproutle", level: 3 })])!.done;
    expect(levels()).toEqual([13]);
  });

  it("the Level rule setting asks only the picked script (awaited when it waits)", async () => {
    rig = makeScriptRig({
      scripts: { "t/plus": plusTen, "t/double": double },
      autoloads: [{ name: "plus", script: "t/plus" }, { name: "double", script: "t/double" }],
      plugins: creatures({ levelRule: "t/double" }),
    });
    await rig.frames(1);
    const run = rig.runCommands([cmd("creatures.giveCreature", { species: "sproutle", level: 4 })])!;
    await rig.frames(3);
    await run.done;
    expect(levels()).toEqual([8]);
  });

  it("a picked script that is not running is reported once and the level is kept", async () => {
    rig = makeScriptRig({ scripts: { "t/plus": plusTen }, autoloads: [{ name: "plus", script: "t/plus" }], plugins: creatures({ levelRule: "t/missing" }) });
    await rig.frames(1);
    await rig.runCommands([cmd("creatures.giveCreature", { species: "sproutle", level: 4 }), cmd("creatures.giveCreature", { species: "embercub", level: 2 })])!.done;
    expect(levels()).toEqual([4, 2]);
    expect(rig.warnings.filter((w) => w.includes('asks the script "t/missing"'))).toHaveLength(1);
  });

  it("every script with creatureGiven hears it, with the creature and where it went", async () => {
    const heard: string[] = [];
    const listener = (name: string) =>
      defineScript({
        hooks: {
          "creatures.creatureGiven"({ creature, to }) {
            heard.push(`${name}:${creature.species}:${creature.level}:${to}`);
          },
        },
      });
    rig = makeScriptRig({ scripts: { "t/a": listener("a"), "t/b": listener("b") }, autoloads: [{ name: "a", script: "t/a" }], plugins: creatures({ partySize: 1 }) });
    rig.add({ id: "n", sprite: false, collider: false, script: { script: "t/b" } });
    await rig.frames(1);
    await rig.runCommands([cmd("creatures.giveCreature", { species: "sproutle", level: 5 }), cmd("creatures.giveCreature", { species: "embercub", level: 3 })])!.done;
    expect(heard).toEqual(["a:sproutle:5:party", "b:sproutle:5:party", "a:embercub:3:storage", "b:embercub:3:storage"]);
  });

  it("a hook that throws is reported and answers nothing; the others still run", async () => {
    const broken = defineScript({ hooks: { "creatures.giveLevel"() { throw new Error("nope"); } } });
    rig = makeScriptRig({ scripts: { "t/broken": broken, "t/plus": plusTen }, autoloads: [{ name: "broken", script: "t/broken" }, { name: "plus", script: "t/plus" }], plugins: creatures() });
    await rig.frames(1);
    await rig.runCommands([cmd("creatures.giveCreature", { species: "sproutle", level: 1 })])!.done;
    expect(levels()).toEqual([11]);
    expect(rig.errors.list().some((e) => e.where === "hook creatures.giveLevel" && e.message.includes("nope"))).toBe(true);
  });

  it("scripts.give runs the hooks too", async () => {
    rig = makeScriptRig({ scripts: { "t/plus": plusTen, "t/g": grab }, autoloads: [{ name: "plus", script: "t/plus" }, { name: "g", script: "t/g" }], plugins: creatures() });
    await rig.frames(1);
    expect((await game!.plugin("creatures")!.give("embercub", 2))?.level).toBe(12);
  });
});
