// Battles of the Creatures plugin (docs/phase6-plan.md B1): the pure model (shared/plugins/creatures/battle.ts) and
// Start Battle in the game: trainer (the param or the Trainer Team of Self) and wild (the params or the encounter's data),
// the `creatures.battle` hook, the battle scene's result and HP, Won / Lost, losing without "Game goes on".
import { afterEach, describe, expect, it } from "vitest";
import { defineScript } from "@shared/script/index.ts";
import { autoBattle, battleRandom, damageOf, elementFactor, makeBattler, movesAt, playTurn, startBattle, statFor, STRUGGLE, type BattleData, type BattleState } from "@shared/plugins/creatures/battle.ts";
import type { PluginRecord } from "@shared/plugins/index.ts";
import { cmd, makeRig, state } from "@/test/rig";
import { INSTALLED_PLUGINS, buildPluginBundle } from "@shared/plugins/index.ts";
import { PluginHost } from "../PluginHost";
import { GAME_PLUGINS } from "../installed";
import { makeScriptRig, type ScriptRig } from "@/test/scriptRig";
import type { Party } from "./party";
import { builtInPrefabs } from "@shared/prefabs.ts";
import { componentsOfEntity } from "@shared/sceneEntity.ts";
import type { EntityNode } from "@shared/sceneTree.ts";
import type { EventState } from "@shared/engine/types.ts";
import { EventComponent } from "@/ecs/components/EventComponent";

const rec = (id: string, fields: Record<string, unknown>): PluginRecord => ({ id, name: id[0].toUpperCase() + id.slice(1), ...fields }) as PluginRecord;
const ELEMENTS = [rec("fire", { color: "#ff6600", strongAgainst: ["leaf"], weakAgainst: ["water"] }), rec("leaf", { color: "#22cc44", strongAgainst: ["water"], weakAgainst: ["fire"] }), rec("water", { strongAgainst: ["fire"], weakAgainst: [] })];
const MOVES = [rec("ember", { element: "fire", power: 40, accuracy: 100 }), rec("flame", { element: "fire", power: 90, accuracy: 100 }), rec("vine", { element: "leaf", power: 45, accuracy: 100 }), rec("growl", { element: "", power: 0, accuracy: 100 })];
const SPECIES = [
  rec("embercub", { elements: ["fire"], hp: 40, attack: 60, defense: 40, speed: 70, learnset: [{ move: "ember", level: 1 }, { move: "growl", level: 1 }, { move: "flame", level: 20 }] }),
  rec("sproutle", { elements: ["leaf"], hp: 50, attack: 45, defense: 50, speed: 40, learnset: [{ move: "vine", level: 1 }] }),
];
const byId = (list: PluginRecord[]) => (id: string) => list.find((r) => r.id === id);
const DATA: BattleData = { species: byId(SPECIES), move: byId(MOVES), element: byId(ELEMENTS) };

describe("the battle model", () => {
  it("stats, moves known at a level (no zero-power ones, Tackle when none) and elements", () => {
    expect(statFor(50, 10)).toBe(15);
    expect(movesAt(SPECIES[0], 5, DATA).map((m) => m.id)).toEqual(["ember"]);
    expect(movesAt(SPECIES[0], 20, DATA).map((m) => m.id)).toEqual(["ember", "flame"]);
    expect(movesAt(undefined, 5, DATA)).toEqual([STRUGGLE]);
    expect(elementFactor("fire", ["leaf"], DATA)).toBe(2);
    expect(elementFactor("fire", ["water"], DATA)).toBe(0.5);
    expect(elementFactor("", ["water"], DATA)).toBe(1);
    const cub = makeBattler("embercub", 10, DATA);
    const sprout = makeBattler("sproutle", 10, DATA, { hp: 5 });
    expect(sprout.hp).toBe(5);
    expect(damageOf(cub, sprout, cub.moves[0], DATA, 1)).toBeGreaterThan(damageOf(sprout, cub, sprout.moves[0], DATA, 1));
  });

  it("a turn goes by speed, says what happened, and the battle ends when a side has nobody left", () => {
    const s = startBattle("wild", "", [makeBattler("embercub", 30, DATA)], [makeBattler("sproutle", 3, DATA)]);
    expect(s.log).toEqual(["A wild Sproutle appeared!"]);
    playTurn(s, 0, DATA, battleRandom(1));
    expect(s.log[1]).toMatch(/^Embercub used/);
    expect(s.log).toContain("It's super effective!");
    expect(s.outcome).toBe("won");
    const before = s.log.length;
    playTurn(s, 0, DATA, battleRandom(1));
    expect(s.log.length).toBe(before);
  });

  it("the same seed plays the same battle; the stronger side wins", () => {
    const play = () => {
      const s = startBattle("trainer", "Ana", [makeBattler("sproutle", 5, DATA)], [makeBattler("embercub", 5, DATA), makeBattler("embercub", 6, DATA)]);
      return { outcome: autoBattle(s, DATA, battleRandom(42)), log: s.log };
    };
    expect(play()).toEqual(play());
    expect(autoBattle(startBattle("wild", "", [makeBattler("embercub", 40, DATA)], [makeBattler("sproutle", 2, DATA)]), DATA, battleRandom(3))).toBe("won");
    expect(autoBattle(startBattle("wild", "", [makeBattler("sproutle", 2, DATA)], [makeBattler("embercub", 40, DATA)]), DATA, battleRandom(3))).toBe("lost");
  });
});

let rig: ScriptRig;
afterEach(() => rig?.dispose());

const records = {
  "creatures.species": { version: 1, records: SPECIES },
  "creatures.moves": { version: 1, records: MOVES },
  "creatures.elements": { version: 1, records: ELEMENTS },
  "creatures.trainers": { version: 1, records: [rec("ana", { team: [{ species: "sproutle", level: 2 }] }), rec("ace", { team: [{ species: "embercub", level: 60 }] })] },
};
const creatures = (settings: Record<string, unknown> = {}) => ({ project: { version: 1, enabled: ["creatures"], settings: { creatures: settings } }, records });
const party = () => rig.plugins!.service<Party>("creatures.party")!;
const said = () => rig.ui.texts.map((t) => t.text);
const branches = { won: [cmd("showText", { text: "won" })], lost: [cmd("showText", { text: "lost" })] };

async function withStrongParty() {
  rig.ui.autoDismiss = true;
  await rig.runCommands([cmd("creatures.giveCreature", { species: "embercub", level: 50 })])!.done;
}

describe("Start Battle", () => {
  it("battles the Trainer Team of Self, takes Won and keeps the party's HP", async () => {
    rig = makeScriptRig({ plugins: creatures() });
    await withStrongParty();
    const gym = rig.add({ id: "gym", collider: false, components: { "creatures.trainerTeam": { trainer: "ana", team: [] } }, states: [state([cmd("creatures.startBattle", { kind: "trainer", trainer: "" }, branches)])] });
    await rig.runtime.start(gym, 0, undefined, { blocking: true })!.done;
    expect(said()).toEqual(["won"]);
    expect(party().party[0].hp).toBeGreaterThan(0);
  });

  it("a wild battle reads the encounter's species and level when the params name none", async () => {
    rig = makeScriptRig({ plugins: creatures() });
    await withStrongParty();
    const node = rig.add({ id: "bush", collider: false, states: [state([cmd("creatures.startBattle", { kind: "wild", species: "" }, branches)])] });
    await rig.runtime.start(node, 0, undefined, { blocking: true, data: { species: "sproutle", level: 3 } })!.done;
    expect(said()).toEqual(["won"]);
    expect(rig.warnings.join()).not.toMatch(/without a species/);
  });

  it("lost with Game goes on: the Lost path; without it: healed, back to the last Heal Party spot, the event ends", async () => {
    rig = makeScriptRig({ plugins: creatures(), player: true }); // the player on tile (40, 40)
    rig.maps.known.add("test");
    rig.ui.autoDismiss = true;
    await rig.runCommands([cmd("creatures.giveCreature", { species: "sproutle", level: 2 }), cmd("creatures.healParty")])!.done;
    await rig.runCommands([cmd("creatures.startBattle", { kind: "trainer", trainer: "ace", canLose: true }, branches)])!.done;
    expect(said()).toEqual(["lost"]);
    expect(party().party[0].hp).toBe(0);
    await rig.runCommands([cmd("creatures.startBattle", { kind: "trainer", trainer: "ace" }, branches), cmd("showText", { text: "after" })])!.done;
    expect(said()).toEqual(["lost"]); // neither path nor what follows
    expect(party().party[0].hp).toBe(party().party[0].maxHp);
    expect(rig.maps.warps).toEqual([expect.objectContaining({ map: "test", x: 40, y: 40, fade: true })]);
  });

  it("a party that cannot fight loses at once; nobody to battle goes on along Won with a warning", async () => {
    rig = makeScriptRig({ plugins: creatures() });
    rig.ui.autoDismiss = true;
    await rig.runCommands([cmd("creatures.startBattle", { kind: "wild", species: "sproutle", canLose: true }, branches)])!.done;
    expect(said()).toEqual(["lost"]);
    await rig.runCommands([cmd("creatures.startBattle", { kind: "trainer", trainer: "" }, branches)])!.done;
    expect(said()).toEqual(["lost", "won"]);
    expect(rig.warnings.join()).toMatch(/no Trainer Team/);
  });

  it("a script's creatures.battle hook decides it (the Battle rule picks which one)", async () => {
    const asked: unknown[] = [];
    const referee = defineScript({
      hooks: {
        "creatures.battle"(input) {
          asked.push(input);
          return "lost";
        },
      },
    });
    rig = makeScriptRig({ scripts: { "t/ref": referee }, autoloads: [{ name: "ref", script: "t/ref" }], plugins: creatures({ battleRule: "t/ref" }) });
    await rig.frames(1);
    await withStrongParty();
    await rig.runCommands([cmd("creatures.startBattle", { kind: "wild", species: "sproutle", level: 4, canLose: true }, branches)])!.done;
    expect(said()).toEqual(["lost"]);
    expect(asked).toEqual([expect.objectContaining({ kind: "wild", foes: [{ species: "sproutle", level: 4 }], party: [expect.objectContaining({ species: "embercub" })] })]);
    expect(party().party[0].hp).toBe(party().party[0].maxHp); // a decided battle leaves the HP alone
  });
});

describe("the battle scene", () => {
  it("is added lazily; its result is the branch taken and the HP it leaves are kept", async () => {
    const r = makeRig();
    r.ui.autoDismiss = true;
    const added: string[] = [];
    const runs: string[] = [];
    const host = new PluginHost({ manifests: INSTALLED_PLUGINS, plugins: GAME_PLUGINS, bundle: buildPluginBundle(creatures().project, records, INSTALLED_PLUGINS) });
    host.activate({
      world: r.world,
      runtime: r.runtime,
      bus: { on: () => () => {}, emit: () => {} },
      scenes: {
        add: (key, scene) => {
          added.push(key);
          expect(typeof (scene as { load?: unknown }).load).toBe("function");
        },
        run: async (key, data) => {
          runs.push(key);
          const s = data!.state as BattleState;
          expect(s.log[0]).toBe("A wild Sproutle appeared!");
          s.player[0].hp = 7;
          return "lost";
        },
      },
    });
    await r.runCommands([cmd("creatures.giveCreature", { species: "embercub", level: 50 })])!.done;
    await r.runCommands([cmd("creatures.startBattle", { kind: "wild", species: "sproutle", level: 3, canLose: true }, branches)])!.done;
    expect(r.ui.texts.map((t) => t.text)).toEqual(["lost"]);
    expect(added).toEqual(["creatures:battle"]);
    expect(runs).toEqual(["creatures:battle"]);
    expect(host.service<Party>("creatures.party")!.party[0].hp).toBe(7);
    host.destroy();
  });
});

describe("the Trainer prefab", () => {
  it("talked to: battles its team; won: its defeat text, self switch A, and afterwards it only talks", async () => {
    const prefab = builtInPrefabs().find((p) => p.id === "creatures.trainer")!;
    const c = componentsOfEntity(prefab.node as EntityNode) as { Event: { states: EventState[] } };
    rig = makeScriptRig({ plugins: { project: { version: 1, enabled: ["creatures"] }, records: { ...records, "creatures.trainers": { version: 1, records: [rec("ana", { team: [{ species: "sproutle", level: 2 }], defeatText: "You win this time." })] } } } });
    await withStrongParty();
    const trainer = rig.add({ id: "ana-npc", collider: false, components: { "creatures.trainerTeam": { trainer: "ana", team: [] } }, states: c.Event.states });
    const run = rig.runtime.start(trainer, 0, undefined, { blocking: true, other: trainer })!;
    let ended = false;
    void run.done.then(() => (ended = true));
    await rig.until(() => ended);
    expect(ended).toBe(true);
    expect(said()).toEqual(["Let's battle!", "You win this time."]);
    expect(rig.ui.texts[1].speaker).toBe("Ana");
    rig.runtime.states.refresh(trainer);
    expect(rig.world.getComponent(trainer, EventComponent)!.activeState).toBe(1);
  });
});
