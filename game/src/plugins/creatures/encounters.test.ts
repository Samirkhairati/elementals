// Wild encounters of the Creatures plugin (docs/phase6-plan.md B2): encounter ground (terrain kinds an Encounter table
// names), the Areas of a node with Wild Encounters, the old Encounters layer, On Wild Encounter and the battle it starts
// when nobody listens.
import { afterEach, describe, expect, it, vi } from "vitest";
import { defineScript } from "@shared/script/index.ts";
import { CREATURE_EVENTS } from "@shared/plugins/creatures/manifest.ts";
import type { PluginRecord } from "@shared/plugins/index.ts";
import { cmd } from "@/test/rig";
import { makeScriptRig, nodes, when, type ScriptRig } from "@/test/scriptRig";
import { GridMovementComponent } from "@/ecs/components/GridMovementComponent";
import { TransformComponent } from "@/ecs/components/TransformComponent";
import type { Entity } from "@/ecs/Entity";
import { PlayerControlComponent } from "@/ecs/components/PlayerControlComponent";
import { gameState } from "@/core/GameState";
import { legacyEncounterCells, pickEncounter, readEntries } from "./encounters";

const rec = (id: string, fields: Record<string, unknown>): PluginRecord => ({ id, name: id, ...fields }) as PluginRecord;
const SPECIES = { version: 1, records: [rec("sproutle", { hp: 40 }), rec("embercub", { hp: 40, attack: 90 })] };
const TABLES = [rec("meadow", { ground: "grass", rate: 100, entries: [{ species: "sproutle", minLevel: 3, maxLevel: 3, weight: 1 }] }), rec("old", { ground: "encounters", rate: 100, entries: [{ species: "embercub", minLevel: 7, maxLevel: 7, weight: 1 }] })];

describe("encounter tables", () => {
  it("read the entries a file holds and pick by weight, at a level of the range", () => {
    expect(readEntries([{ species: "a", minLevel: 5, maxLevel: 2 }, { species: "" }, "x", { species: "b", weight: 3 }])).toEqual([
      { species: "a", minLevel: 5, maxLevel: 5, weight: 1 },
      { species: "b", minLevel: 3, maxLevel: 3, weight: 3 },
    ]);
    const entries = [{ species: "a", minLevel: 2, maxLevel: 4, weight: 1 }, { species: "b", minLevel: 9, maxLevel: 9, weight: 3 }];
    expect(pickEncounter(entries, () => 0)).toEqual({ species: "a", level: 2 });
    expect(pickEncounter(entries, () => 0.99)).toEqual({ species: "b", level: 9 });
    const rolls = [0.1, 0.99];
    expect(pickEncounter(entries, () => rolls.shift()!)).toEqual({ species: "a", level: 4 });
    expect(pickEncounter([], () => 0)).toBeNull();
  });

  it("the old Encounters layer's cells come from the exported hidden layer", () => {
    const raw = { layers: [{ type: "tilelayer", width: 3, data: [0, 1, 0, 0, 0, 1], properties: [{ name: "kind", value: "creatures.encounters" }] }, { type: "tilelayer", width: 3, data: [1, 1, 1] }] };
    expect([...legacyEncounterCells(raw)]).toEqual(["1,0", "2,1"]);
  });
});

let rig: ScriptRig;
afterEach(() => {
  rig?.dispose();
  vi.restoreAllMocks();
});

const battles: unknown[] = [];
const referee = defineScript({
  hooks: {
    "creatures.battle"(input) {
      battles.push(input.foes);
      return "won";
    },
  },
});

function setup(options: { terrain?: (col: number, row: number) => string; settings?: Record<string, unknown> } = {}) {
  battles.length = 0;
  vi.spyOn(Math, "random").mockReturnValue(0);
  rig = makeScriptRig({
    player: true,
    terrain: options.terrain,
    scripts: { "t/ref": referee },
    autoloads: [{ name: "ref", script: "t/ref" }],
    plugins: { project: { version: 1, enabled: ["creatures"], settings: { creatures: options.settings ?? {} } }, records: { "creatures.species": SPECIES, "creatures.encounter-tables": { version: 1, records: TABLES } } },
  });
  rig.ui.autoDismiss = true;
}

const player = (): Entity => [...rig.world.view(PlayerControlComponent)][0][0];
/** The player takes one grid step onto (col, row): moving onto a neighbouring tile is what counts. */
async function stepTo(col: number, row: number) {
  const grid = rig.world.getComponent(player(), GridMovementComponent)!;
  const t = rig.world.getComponent(player(), TransformComponent)!;
  grid.isMoving = true;
  await rig.frames(1);
  t.x = col * 32 + 16;
  t.y = (row + 1) * 32;
  grid.isMoving = false;
  await rig.frames(3);
}

/** The player walks freely (no grid step): its feet move a few pixels at a time from where they are to (col, row). */
async function walkTo(col: number, row: number) {
  const t = rig.world.getComponent(player(), TransformComponent)!;
  const to = { x: col * 32 + 16, y: (row + 1) * 32 };
  for (let i = 0; i < 16; i++) {
    t.x += (to.x - t.x) / (16 - i);
    t.y += (to.y - t.y) / (16 - i);
    await rig.frames(1);
  }
}

async function givePartner() {
  await rig.runCommands([cmd("creatures.giveCreature", { species: "embercub", level: 30 })])!.done;
}

describe("wild encounters", () => {
  it("a step on encounter ground (a table's Ground) starts a battle with one of its creatures when nobody listens", async () => {
    setup({ terrain: (col) => (col >= 42 ? "grass" : "") });
    await rig.frames(1);
    await givePartner();
    await stepTo(41, 40);
    expect(battles).toEqual([]);
    await stepTo(42, 40);
    expect(battles).toEqual([[{ species: "sproutle", level: 3 }]]);
  });

  it("On Wild Encounter on any node hears ground encounters and gets the species and level; the battle does not start by itself", async () => {
    setup({ terrain: () => "grass" });
    rig.add({ id: "ranger", collider: false, states: [nodes(when(CREATURE_EVENTS.wildEncounter, { blocks: false }, [cmd("showText", { text: { $signal: "species" } }), cmd("showText", { text: "lv" })]))] });
    await rig.frames(1);
    await givePartner();
    await stepTo(41, 40);
    expect(rig.ui.texts.map((t) => t.text)).toEqual(["sproutle", "lv"]);
    expect(battles).toEqual([]);
  });

  it("the Areas of a node with Wild Encounters use its own list and chance; nothing outside them", async () => {
    setup();
    rig.add({ id: "tallgrass", col: 45, row: 40, collider: false, area: {}, components: { "creatures.wildEncounters": { table: "", rate: 100, entries: [{ species: "embercub", minLevel: 12, maxLevel: 12 }] } } });
    await rig.frames(1);
    await givePartner();
    await stepTo(44, 40);
    expect(battles).toEqual([]);
    await stepTo(45, 40);
    expect(battles).toEqual([[{ species: "embercub", level: 12 }]]);
  });

  it("ground encounters do not start the On Wild Encounter of a node with its own Wild Encounters (it hears its own Areas only)", async () => {
    setup({ terrain: (col) => (col < 45 ? "grass" : "") });
    rig.add({ id: "reeds", col: 45, row: 40, collider: false, area: {}, components: { "creatures.wildEncounters": { rate: 100, entries: [{ species: "embercub", minLevel: 9, maxLevel: 9 }] } }, states: [nodes(when(CREATURE_EVENTS.wildEncounter, { blocks: false }, [cmd("showText", { text: "reeds" })]))] });
    await rig.frames(1);
    await givePartner();
    await stepTo(41, 40);
    expect(rig.ui.texts.map((t) => t.text)).toEqual([]);
    expect(battles).toEqual([[{ species: "sproutle", level: 3 }]]);
    await stepTo(44, 40);
    await stepTo(45, 40);
    expect(rig.ui.texts.map((t) => t.text)).toEqual(["reeds"]);
  });

  it("the old Encounters layer's cells count as ground `encounters`", async () => {
    setup();
    rig.plugins!.onMapLoaded("old", { layers: [{ type: "tilelayer", width: 50, data: Object.assign(new Array(50 * 41).fill(0), { [40 * 50 + 46]: 1 }), properties: [{ name: "kind", value: "creatures.encounters" }] }] });
    await rig.frames(1);
    await givePartner();
    await stepTo(45, 40);
    await stepTo(46, 40);
    expect(battles).toEqual([[{ species: "embercub", level: 7 }]]);
  });

  it("nothing happens with the setting off, when the chance roll fails, or while input is locked (a cutscene)", async () => {
    setup({ terrain: () => "grass", settings: { wildEncounters: false } });
    await rig.frames(1);
    await givePartner();
    await stepTo(41, 40);
    expect(battles).toEqual([]);
    rig.dispose();

    setup();
    rig.add({ id: "patch", col: 41, row: 40, collider: false, area: {}, components: { "creatures.wildEncounters": { rate: 50, entries: [{ species: "sproutle", minLevel: 2, maxLevel: 2 }] } } });
    await rig.frames(1);
    await givePartner();
    vi.spyOn(Math, "random").mockReturnValue(0.6); // 60 >= 50
    await stepTo(41, 40);
    expect(battles).toEqual([]);
    vi.spyOn(Math, "random").mockReturnValue(0.1);
    gameState.setInputLocked(true);
    await stepTo(40, 40);
    await stepTo(41, 40);
    expect(battles).toEqual([]);
    gameState.setInputLocked(false);
    await stepTo(40, 40);
    await stepTo(41, 40);
    expect(battles).toHaveLength(1);
  });

  it("free movement counts each tile walked onto; a warp, standing still or a new map does not", async () => {
    setup({ terrain: () => "grass" });
    await rig.frames(1);
    await givePartner();
    await rig.frames(5);
    expect(battles).toEqual([]);
    await walkTo(41, 40);
    expect(battles).toHaveLength(1);
    const t = rig.world.getComponent(player(), TransformComponent)!;
    t.x = 50 * 32 + 16; // a warp: several tiles at once
    await rig.frames(3);
    expect(battles).toHaveLength(1);
    rig.plugins!.onMapLoaded("next", { layers: [] });
    t.x = 51 * 32 + 16;
    await rig.frames(3);
    expect(battles).toHaveLength(1);
    await walkTo(52, 40);
    expect(battles).toHaveLength(2);
  });
});
