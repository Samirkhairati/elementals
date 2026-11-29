// Params that take their value when the command runs (shared/engine/paramSources.ts, docs/scripting-v2-plan.md E1): the
// interpreter replaces `{ $var }` / `{ $signal }` right before the handler, from the variables then and the data of the signal
// that started the run.
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { EVENT_NODE_DEFS, commandsToGraph, type Command, type EventState, type GraphNode, type VarRef } from "@shared/engine/index.ts";
import { makeRig, cmd, flush, type Rig } from "@/test/rig";
import { TriggerSystem } from "./TriggerSystem";
import { gameState } from "@/core/GameState";
import type { Entity } from "@/ecs/Entity";

let rig: Rig;
let triggers: TriggerSystem;
let n = 0;

function when(type: string, params: Record<string, unknown>, commands: Command[]): GraphNode[] {
  const id = `w${++n}`;
  const graph = commandsToGraph(commands, () => id, { layout: false });
  return graph.nodes.map((node) => (node.type === "start" ? { ...node, type, params: { ...EVENT_NODE_DEFS[type].defaultParams, ...params } } : node));
}

function nodes(...entries: GraphNode[][]): EventState {
  return { id: `s${++n}`, name: "S", conditions: [], graph: { nodes: entries.flat(), frames: [] }, solid: null, appearance: {} };
}

const game = (name: string): VarRef => ({ scope: "game", type: "number", name });
const setNumber = (name: string, value: unknown) => cmd("setVar", { ref: game(name), op: "set", operand: "const", value });
const variable = (id: string) => rig.runtime.flags.getVariable(id);

async function step(ms = 16) {
  rig.world.update(ms);
  await flush();
}

beforeEach(() => {
  rig = makeRig();
  triggers = new TriggerSystem(rig.runtime);
  rig.world.addSystem(triggers);
  rig.ui.autoDismiss = true;
});
afterEach(() => {
  triggers.detach();
  gameState.setInputLocked(false);
});

describe("signal data", () => {
  it("an On Signal run reads the data its signal carries, inside records too; data it lacks leaves the default", async () => {
    rig.addPlayer(5, 5);
    const sender = rig.add({ id: "lift", col: 0, row: 0, sprite: false, collider: false });
    rig.add({
      id: "panel",
      col: 1,
      row: 0,
      sprite: false,
      collider: false,
      states: [nodes(when("onSignal", { signal: "arrived", from: "lift", blocks: false }, [setNumber("v1", { $signal: "floor" }), setNumber("v2", { $signal: "at.col" }), cmd("showText", { speaker: { $signal: "who" }, text: { $signal: "floor" } })]))],
    });
    triggers.resetTouchState(rig.world);
    await step();
    rig.runtime.sendSignal(sender, "arrived", undefined, undefined, { floor: 3, at: { col: 9 } });
    await step();
    await step();
    expect(variable("v1")).toBe(3);
    expect(variable("v2")).toBe(9);
    // a number for a text field is said as text; no `who`: the speaker is left out (the default, no name)
    expect(rig.ui.texts).toEqual([{ speaker: "", text: "3" }]);
  });

  it("a run without signal data (another event node) gets nothing: the command's default", async () => {
    const owner = rig.add({ id: "box", col: 0, row: 0, sprite: false, collider: false, states: [nodes(when("onActivated", {}, [setNumber("v2", { $signal: "floor" })]))] });
    await step();
    triggers.fire(rig.world, "onActivated", { entity: owner as Entity });
    await step();
    // Set Variable without a value: the variable's type's default
    expect(variable("v2")).toBe(0);
  });

  it("a plugin's fire passes data like a signal does", async () => {
    const owner = rig.add({ id: "box", col: 0, row: 0, sprite: false, collider: false, states: [nodes(when("onActivated", {}, [setNumber("v3", { $signal: "level" })]))] });
    await step();
    triggers.fire(rig.world, "onActivated", { entity: owner, data: { level: 12 } });
    await step();
    expect(variable("v3")).toBe(12);
  });
});

describe("variables", () => {
  it("a param reads the variable when the command runs, not when the run starts", async () => {
    const owner = rig.add({
      id: "box",
      col: 0,
      row: 0,
      sprite: false,
      collider: false,
      states: [nodes(when("onActivated", {}, [setNumber("v1", 4), setNumber("v3", { $var: game("v1") }), cmd("showText", { text: { $var: game("v2") } })]))],
    });
    await step();
    triggers.fire(rig.world, "onActivated", { entity: owner });
    await step();
    expect(variable("v3")).toBe(4);
    expect(rig.ui.texts.map((t) => t.text)).toEqual(["5"]);
  });

  it("node variables of the event's own node are read like Set Variable reads them", async () => {
    const owner = rig.add({
      id: "box",
      col: 0,
      row: 0,
      sprite: false,
      collider: false,
      states: [nodes(when("onActivated", {}, [setNumber("v1", { $var: { scope: "node", type: "number", name: "steps" } })]))],
    });
    rig.runtime.flags.declare(rig.runtime.mapId, "box", [{ name: "steps", type: "number", initial: 6 }]);
    await step();
    triggers.fire(rig.world, "onActivated", { entity: owner });
    await step();
    expect(variable("v1")).toBe(6);
  });
});
