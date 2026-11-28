// The demo scripts of phase 4 (project/scripts, copied to src/project-scripts by the asset sync): an elevator, a surf-like ability,
// boulders on switches, a clock autoload and a resource table. They run here against the real systems (movement, routes, platforms,
// triggers); the Script Lab map that uses them comes later.
import { describe, it, expect, afterEach } from "vitest";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { cmd, state } from "@/test/rig";
import { makeScriptRig, nodes, when, type ScriptRig } from "@/test/scriptRig";
import { TransformComponent } from "@/ecs/components/TransformComponent";
import { GridMovementComponent } from "@/ecs/components/GridMovementComponent";
import { WalkOnComponent } from "@/ecs/components/WalkOnComponent";
import { CarriedComponent } from "@/ecs/components/PlatformComponent";
import { gameState } from "@/core/GameState";
import { EventBus, Events } from "@/utils/EventBus";
import elevator from "@/project-scripts/demo/elevator";
import surf from "@/project-scripts/demo/surf";
import boulder from "@/project-scripts/demo/boulder";
import switchboard from "@/project-scripts/demo/switchboard";
import clock from "@/project-scripts/autoload/clock";
import clocksign from "@/project-scripts/demo/clocksign";
import questboard from "@/project-scripts/demo/questboard";
import * as resourcesModule from "@/project-scripts/demo/resources";
import { definitionsOf } from "./registry";
import { readResourceRecords } from "./data";

let rig: ScriptRig;
afterEach(() => rig?.dispose());

const tileOf = (e: number) => {
  const t = rig.world.getComponent(e, TransformComponent)!;
  return { col: Math.floor(t.x / 32), row: Math.floor((t.y - 1) / 32) };
};
const sw = (id: string) => rig.runtime.flags.getSwitch(id);

/** Runs frames until the promise settles and gives what it resolved with (routes and waits need frames to go on). */
async function finish<T>(promise: Promise<T> | null): Promise<T | undefined> {
  let value: T | undefined;
  let done = false;
  void promise?.then((v) => {
    value = v;
    done = true;
  });
  await rig.until(() => done, 800);
  return value;
}
const call = (entity: number, method: string, ...args: unknown[]) => finish(rig.host.bridge.call({ entity }, method, args));

/** Holds a direction for the entity's next step, then lets the step finish. */
async function walk(entity: number, dir: "left" | "right" | "up" | "down", settle = 14, hold = 1) {
  const grid = rig.world.getComponent(entity, GridMovementComponent)!;
  grid.pendingDirection = dir;
  grid.holdDuration = 500;
  await rig.frames(hold);
  grid.pendingDirection = null;
  grid.holdDuration = 0;
  await rig.frames(settle);
}

describe("demo/elevator", () => {
  const platform = (props: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) =>
    rig.add({
      id: "lift",
      col: 5,
      row: 10,
      sprite: false,
      collider: false,
      area: {},
      movement: { controller: "platform", speed: 320, platformAuto: false },
      script: { script: "demo/elevator", props: { floors: 3, floorHeight: 2, ...props } },
      ...extra,
    });

  it("goTo moves its Platform with a Move Route, one floor height at a time, and sends arrived", async () => {
    rig = makeScriptRig({ scripts: { "demo/elevator": elevator }, player: true });
    const lift = platform();
    const arrived: string[] = [];
    rig.runtime.onSignal((s) => arrived.push(s.name));
    await rig.frames(1);

    expect(await call(lift, "goTo", 2)).toBe(true);
    expect(tileOf(lift)).toEqual({ col: 5, row: 6 });
    expect(arrived).toEqual(["arrived"]);
    expect(await call(lift, "currentFloor")).toBe(2);

    // already there: it does not go; down again; floors beyond the last are the last
    expect(await call(lift, "goTo", 2)).toBe(false);
    expect(await call(lift, "goTo", 0)).toBe(true);
    expect(tileOf(lift)).toEqual({ col: 5, row: 10 });
    expect(await call(lift, "goTo", 99)).toBe(true);
    expect(tileOf(lift)).toEqual({ col: 5, row: 6 });
    expect(arrived).toEqual(["arrived", "arrived", "arrived"]);
  });

  it("a second call while it moves is refused; it carries the player standing on it", async () => {
    rig = makeScriptRig({ scripts: { "demo/elevator": elevator } });
    const player = rig.addPlayer(5, 10, "up");
    const lift = platform();
    await rig.frames(1);
    const first = call(lift, "goTo", 1);
    await rig.frames(2);
    expect(await call(lift, "goTo", 2)).toBe(false);
    expect(await first).toBe(true);
    expect(tileOf(lift)).toEqual({ col: 5, row: 8 });
    await rig.until(() => !rig.world.hasComponent(player, CarriedComponent));
    expect(tileOf(player)).toEqual({ col: 5, row: 8 });
  });

  it("its graph node and condition: a floor button calls Elevator: go to floor; states can ask Elevator is at floor", async () => {
    rig = makeScriptRig({ scripts: { "demo/elevator": elevator }, player: true });
    const lift = platform(
      {},
      {
        states: [
          { ...state([cmd("script.demo/elevator.goToFloor", { floor: 1 }), cmd("setSwitch", { id: "s2", value: true })], { trigger: "onActive" }), name: "going" },
          { ...state([cmd("setSwitch", { id: "s1", value: true })], { trigger: "onActive" }), name: "there", conditions: [{ kind: "script.demo/elevator.atFloor", floor: 1 }] },
        ],
      },
    );
    await rig.until(() => sw("s1"));
    expect(tileOf(lift)).toEqual({ col: 5, row: 8 });
    expect(sw("s1")).toBe(true);
  });

  it("a floor button on another node calls it through Call Script", async () => {
    rig = makeScriptRig({ scripts: { "demo/elevator": elevator }, player: true });
    const lift = platform();
    rig.add({ id: "button", sprite: false, collider: false, states: [state([cmd("callScript", { target: { entity: "lift" }, method: "goTo", args: [{ value: "1" }], wait: true }), cmd("setSwitch", { id: "s3", value: true })], { trigger: "onActive" })] });
    await rig.until(() => sw("s3"));
    expect(tileOf(lift)).toEqual({ col: 5, row: 8 });
    expect(rig.errors.list()).toEqual([]);
  });
});

describe("demo/surf", () => {
  // Land up to column 6, water from column 7 on (the map blocks water; it is a Terrain kind "water").
  const setup = () => {
    rig = makeScriptRig({
      scripts: { "demo/surf": surf },
      wall: (c, r) => c >= 7 && r === 5,
      terrain: (c, r) => (c >= 7 && r === 5 ? "water" : ""),
    });
    const player = rig.addPlayer(6, 5, "right");
    rig.add({ id: "surfer", script: { script: "demo/surf" }, sprite: false, collider: false });
    rig.ui.autoDismiss = true;
    return player;
  };
  const press = async () => {
    EventBus.emit(Events.INPUT_ACTION);
    await rig.frames(3);
  };

  it("facing water, the action key asks Surf?; on yes the player walks on water until stepping on land", async () => {
    const player = setup();
    rig.ui.choiceAnswers = [0];
    await rig.frames(1);
    await walk(player, "right");
    expect(tileOf(player)).toEqual({ col: 6, row: 5 }); // water blocks

    await press();
    expect(rig.ui.texts.map((t) => t.text)).toEqual(["The water is deep. Surf across it?"]);
    expect(rig.ui.choices[0].options).toEqual(["Yes", "No"]);
    expect(gameState.isInputLocked).toBe(false);
    expect(rig.world.hasComponent(player, WalkOnComponent)).toBe(true);

    await walk(player, "right");
    await walk(player, "right");
    expect(tileOf(player)).toEqual({ col: 8, row: 5 });
    expect(rig.world.hasComponent(player, WalkOnComponent)).toBe(true);

    // back to land: surfing ends once they stand on it
    await walk(player, "left");
    await walk(player, "left");
    expect(tileOf(player)).toEqual({ col: 6, row: 5 });
    await rig.frames(2);
    expect(rig.world.hasComponent(player, WalkOnComponent)).toBe(false);
    await walk(player, "right");
    expect(tileOf(player)).toEqual({ col: 6, row: 5 }); // water blocks again
  });

  it("answering no, or not facing water, does not start surfing", async () => {
    const player = setup();
    rig.ui.choiceAnswers = [1];
    await rig.frames(1);
    await press();
    expect(rig.ui.choices).toHaveLength(1);
    expect(rig.world.hasComponent(player, WalkOnComponent)).toBe(false);

    rig.runtime.ops.setFacing(player, "up");
    await press();
    expect(rig.ui.choices).toHaveLength(1); // nothing asked
  });

  it("it does not ask while input is locked (a cutscene) or twice at once", async () => {
    setup();
    await rig.frames(1);
    gameState.setInputLocked(true, "menu");
    await press();
    expect(rig.ui.choices).toHaveLength(0);
    gameState.setInputLocked(false);
    rig.ui.autoDismiss = false;
    await press();
    await press();
    expect(rig.ui.texts).toHaveLength(1); // the first question is still waiting
  });
});

describe("demo/boulder and demo/switchboard", () => {
  const board = () => {
    rig = makeScriptRig({ scripts: { "demo/boulder": boulder, "demo/switchboard": switchboard }, wall: (c) => c === 10 });
    const player = rig.addPlayer(5, 5, "right");
    const rock = (id: string, col: number, row: number) =>
      rig.add({
        id,
        col,
        row,
        sprite: false,
        groups: ["boulders"],
        script: { script: "demo/boulder" },
        states: [nodes(when("onBump", { blocks: false }, [cmd("script.demo/boulder.slide")]))],
      });
    rig.triggers.resetTouchState(rig.world);
    return { player, rock };
  };

  it("bumped by the player it slides one tile away from them when that tile is free, and sends moved", async () => {
    const { player, rock } = board();
    const b = rock("b1", 6, 5);
    const moved: string[] = [];
    rig.runtime.onSignal((s) => moved.push(`${s.name} ${s.senderId}`));
    await rig.frames(1);
    await walk(player, "right", 70, 3);
    expect(tileOf(b)).toEqual({ col: 7, row: 5 });
    expect(moved).toEqual(["moved b1"]);
    await walk(player, "right", 70, 3);
    await walk(player, "right", 70, 3);
    expect(tileOf(b)).toEqual({ col: 8, row: 5 });
    expect(tileOf(player)).toEqual({ col: 6, row: 5 });
    expect(rig.host.inspect(b)!.state).toEqual({ moves: 2 });
  });

  it("it does not slide into a wall or another boulder, and sends nothing then", async () => {
    const { player, rock } = board();
    const b1 = rock("b1", 6, 5);
    rock("b2", 7, 5);
    rock("b3", 9, 8);
    const moved: string[] = [];
    rig.runtime.onSignal((s) => moved.push(s.name));
    await rig.frames(1);
    await walk(player, "right", 70, 3); // b1 against b2
    await walk(player, "right", 70, 3);
    expect(tileOf(b1)).toEqual({ col: 6, row: 5 });
    expect(moved).toEqual([]);
    // the wall: a boulder next to column 10 cannot go into it
    const wallBoulder = rig.add({ id: "b4", col: 9, row: 2, sprite: false, groups: ["boulders"], script: { script: "demo/boulder" } });
    const at = rig.world.getComponent(player, TransformComponent)!;
    at.x = 8 * 32 + 16;
    at.y = 3 * 32; // the player stands at (8, 2), west of it
    await rig.frames(1);
    expect(await call(wallBoulder, "slideFrom")).toBe(false);
    expect(tileOf(wallBoulder)).toEqual({ col: 9, row: 2 });
    expect(moved).toEqual([]);
  });

  it("the switchboard sends solved when every switch has a boulder on it, unsolved when one leaves", async () => {
    const { player, rock } = board();
    const b1 = rock("b1", 6, 5);
    const b2 = rock("b2", 6, 7);
    const mark = (id: string, col: number, row: number) => rig.add({ id, col, row, sprite: false, collider: false, groups: ["switches"] });
    mark("sw1", 8, 5);
    mark("sw2", 8, 7);
    const boardNode = rig.add({ id: "board", sprite: false, collider: false, script: { script: "demo/switchboard" }, states: [nodes(when("onSignal", { signal: "solved", from: "self", blocks: false }, [cmd("setSwitch", { id: "s1", value: true })]))] });
    const heard: string[] = [];
    rig.runtime.onSignal((s) => s.senderId === "board" && heard.push(s.name));
    await rig.frames(2);
    expect(rig.host.inspect(boardNode)!.state).toEqual({ solved: false });

    // slide both with the player on their left: b1 (6,5) -> (8,5), b2 (6,7) -> (8,7)
    const standAt = (col: number, row: number) => {
      const t = rig.world.getComponent(player, TransformComponent)!;
      t.x = col * 32 + 16;
      t.y = (row + 1) * 32;
    };
    standAt(5, 5); // west of b1
    expect(await call(b1, "slideFrom")).toBe(true);
    expect(await call(b1, "slideFrom")).toBe(true);
    await rig.frames(2);
    expect(heard).toEqual([]);
    standAt(5, 7); // west of b2
    expect(await call(b2, "slideFrom")).toBe(true);
    expect(await call(b2, "slideFrom")).toBe(true);
    await rig.frames(3);
    expect(tileOf(b2)).toEqual({ col: 8, row: 7 });
    expect(heard).toEqual(["solved"]);
    expect(sw("s1")).toBe(true);
    expect(await call(boardNode, "isSolved")).toBe(true);

    // one boulder leaves its switch (pushed from the right: the player stands east of it)
    standAt(12, 7);
    expect(await call(b2, "slideFrom")).toBe(true);
    await rig.frames(2);
    expect(heard).toEqual(["solved", "unsolved"]);
  });
});

describe("autoload/clock", () => {
  it("counts in-game minutes as an autoload: time() / minutes() / set(), paused during cutscenes", async () => {
    rig = makeScriptRig({ scripts: { "autoload/clock": clock }, autoloads: [{ name: "clock", script: "autoload/clock" }], player: true });
    const handle = rig.host.autoload("clock")!;
    const time = () => (handle.time as () => string)();
    expect(time()).toBe("08:00");
    await rig.frames(1, 1000);
    expect(time()).toBe("08:01");
    await rig.frames(1, 59 * 1000); // the 59 minutes left of the hour
    expect(time()).toBe("09:00");

    // a cutscene: the clock waits
    rig.runCommands([cmd("showText", { text: "..." })]);
    await rig.frames(3, 5000);
    expect(time()).toBe("09:00");
    rig.ui.dismiss();
    await rig.frames(2);

    (handle.set as (h: number, m?: number) => void)(23, 59);
    expect(time()).toBe("23:59");
    await rig.frames(1, 1000);
    expect(time()).toBe("00:00");
    expect((handle.minutes as () => number)()).toBe(24 * 60);
  });

  it("is reachable from other scripts and from graphs, and goes on across a map change", async () => {
    let seen = "";
    rig = makeScriptRig({
      scripts: { "autoload/clock": clock, "t/reader": (await import("elementals")).defineScript({ ready() { seen = String((this.game.autoload("clock")?.time as () => string)()); } }) },
      autoloads: [{ name: "clock", script: "autoload/clock" }],
    });
    rig.add({ id: "reader", sprite: false, collider: false, script: { script: "t/reader" } });
    await rig.frames(1);
    expect(seen).toBe("08:00");
    await rig.frames(1, 120000);
    rig.world.clear();
    rig.runtime.onMapLoaded("elsewhere");
    await rig.frames(1);
    expect((rig.host.autoload("clock")!.time as () => string)()).toBe("10:00");
  });
});

describe("demo/resources", () => {
  it("declares the demo.quests table; its records (synced, cleaned) are what game.resources gives", async () => {
    const found = definitionsOf({ "../project-scripts/demo/resources.ts": resourcesModule });
    expect(found.scripts.size).toBe(0); // no default export: the file only declares a resource
    expect([...found.resources.keys()]).toEqual(["demo.quests"]);
    expect(found.resources.get("demo.quests")!.fields.map((f) => f.key)).toEqual(["description", "reward", "repeatable"]);

    const file = fileURLToPath(new URL("../../public/data/resources/demo.quests.json", import.meta.url));
    const records = readResourceRecords(JSON.parse(fs.readFileSync(file, "utf8")));
    expect(records.map((r) => [r.id, r.name, r.reward])).toEqual([["boulders", "Boulders on switches", 50], ["elevator", "Top floor", 20]]);

    let names: string[] = [];
    rig = makeScriptRig({
      resources: new Map([["demo.quests", records]]),
      scripts: { "t/quests": (await import("elementals")).defineScript({ ready() { names = this.game.resources("demo.quests").map((q) => `${q.name}:${String(q.reward)}`); } }) },
    });
    rig.add({ id: "q", sprite: false, collider: false, script: { script: "t/quests" } });
    await rig.frames(1);
    expect(names).toEqual(["Boulders on switches:50", "Top floor:20"]);
  });
});

describe("demo/clocksign and demo/questboard (the Script Lab signs)", () => {
  it("the clock sign's graph node says the autoload's time", async () => {
    rig = makeScriptRig({ scripts: { "autoload/clock": clock, "demo/clocksign": clocksign }, autoloads: [{ name: "clock", script: "autoload/clock" }], player: true });
    rig.ui.autoDismiss = true;
    rig.add({ id: "sign", sprite: false, collider: false, script: { script: "demo/clocksign" }, states: [state([cmd("script.demo/clocksign.readTime")], { trigger: "onActive" })] });
    await rig.until(() => rig.ui.texts.length > 0);
    expect(rig.ui.texts.map((t) => t.text)).toEqual(["The clock reads 08:00."]);
    expect(rig.errors.list()).toEqual([]);
  });

  it("without the autoload the clock sign says so", async () => {
    rig = makeScriptRig({ scripts: { "demo/clocksign": clocksign }, player: true });
    rig.ui.autoDismiss = true;
    rig.add({ id: "sign", sprite: false, collider: false, script: { script: "demo/clocksign" }, states: [state([cmd("script.demo/clocksign.readTime")], { trigger: "onActive" })] });
    await rig.until(() => rig.ui.texts.length > 0);
    expect(rig.ui.texts[0].text).toMatch(/not running/);
  });

  it("the quest board reads one line per record of demo.quests", async () => {
    const records = [
      { id: "a", name: "First", description: "Do it.", reward: 5, repeatable: false },
      { id: "b", name: "Second", description: "Again.", reward: 7, repeatable: true },
    ];
    rig = makeScriptRig({ scripts: { "demo/questboard": questboard }, resources: new Map([["demo.quests", records]]), player: true });
    rig.ui.autoDismiss = true;
    rig.add({ id: "board", sprite: false, collider: false, script: { script: "demo/questboard" }, states: [state([cmd("script.demo/questboard.readQuests")], { trigger: "onActive" })] });
    await rig.until(() => rig.ui.texts.length >= 2);
    expect(rig.ui.texts.map((t) => t.text)).toEqual(["First: Do it. Reward: 5 coins.", "Second: Again. Reward: 7 coins (can be done again)."]);
  });
});
