// The script API of docs/scripting-v2-plan.md "C": commands from scripts (game.run), typed autoload handles, and the rest of
// the game API scripts reach (input, paths, sight, random, ui, camera, spawning) as they land.
import { afterEach, describe, expect, it } from "vitest";
import { defineScript, type NodeRef } from "@shared/script/index.ts";
import { gameState } from "@/core/GameState";
import { makeScriptRig, type ScriptRig } from "@/test/scriptRig";
import { EventBus, Events } from "@/utils/EventBus";
import { heldKeys, keyName } from "@/input/keys";
import { settingsStore } from "@/core/SettingsStore";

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

describe("game.camera", () => {
  it("follows a node, pans to a tile, zooms, offsets and resets; reads back what it shows", async () => {
    rig = makeScriptRig({ scripts: { "t/g": grab } });
    const player = rig.addPlayer(2, 2);
    rig.add({ id: "boat", col: 10, row: 4, sprite: false, collider: false, script: { script: "t/g" } });
    await rig.frames(2);
    const cam = api!.game.camera;
    expect(cam.following?.id).toBe("player");
    expect(cam.position).toEqual({ x: 2 * 32 + 16, y: 3 * 32 - 24 });
    await cam.follow(api!.node);
    await rig.frames(1);
    expect(cam.following?.id).toBe("boat");
    void cam.panTo({ col: 20, row: 10 }, 100);
    await rig.frames(8, 16);
    expect(cam.position).toEqual({ x: 20 * 32 + 16, y: 10 * 32 + 16 });
    expect(cam.following).toBeNull();
    await cam.panTo(api!.game.find("player")!);
    await rig.frames(1);
    expect(cam.position).toEqual({ x: 80, y: 72 });
    const zoomed = cam.zoomTo(2, 64);
    await rig.frames(5, 16);
    await zoomed;
    expect(cam.zoom).toBe(2);
    await cam.reset();
    cam.offset({ x: 10, y: 0 });
    await rig.frames(1);
    expect(cam.position).toEqual({ x: 2 * 32 + 16 + 10, y: 3 * 32 });
    expect(cam.zoom).toBe(1);
    expect(player).toBeGreaterThanOrEqual(0);
  });

  it("makeCurrent makes a node's Camera current (false for a node without one); null = the player again", async () => {
    rig = makeScriptRig({ scripts: { "t/g": grab } });
    rig.addPlayer(2, 2);
    rig.add({ id: "room", col: 10, row: 4, sprite: false, collider: false, camera: { current: false, offsetY: 0, zoom: 2 }, script: { script: "t/g" } });
    rig.add({ id: "rock", col: 12, row: 4, sprite: false, collider: false });
    await rig.frames(2);
    const cam = api!.game.camera;
    expect(cam.following?.id).toBe("player");
    expect(await cam.makeCurrent(api!.node)).toBe(true);
    await rig.frames(1);
    expect(cam.following?.id).toBe("room");
    expect(cam.zoom).toBe(2);
    expect(await cam.makeCurrent(api!.game.find("rock"))).toBe(false);
    await cam.reset();
    await rig.frames(1);
    expect(cam.following?.id).toBe("room");
    expect(await cam.makeCurrent(null)).toBe(true);
    await rig.frames(1);
    expect(cam.following?.id).toBe("player");
  });

  it("shake and fade are the screen commands", async () => {
    rig = makeScriptRig({ scripts: { "t/g": grab } });
    rig.add({ id: "n", sprite: false, collider: false, script: { script: "t/g" } });
    await rig.frames(1);
    void api!.game.camera.shake(4, 0);
    void api!.game.camera.fade("out", 0);
    await rig.frames(1);
    expect(rig.ui.shakes).toEqual([{ power: 4, ms: 0 }]);
    expect(rig.ui.fades).toEqual([{ mode: "out", ms: 0 }]);
  });
});

describe("game.input", () => {
  afterEach(() => heldKeys.clear());

  it("on(key) for any key by name, held(key), the direction held; not while input is locked", async () => {
    let q = 0;
    let up = 0;
    rig = makeScriptRig({
      scripts: {
        "t/keys": defineScript({
          ready() {
            api = { game: this.game, node: this.node };
            this.game.input.on("q", () => q++);
            this.game.input.on("up", () => up++);
          },
        }),
      },
    });
    rig.add({ id: "n", sprite: false, collider: false, script: { script: "t/keys" } });
    await rig.frames(1);
    EventBus.emit(Events.INPUT_KEY, keyName("q"));
    EventBus.emit(Events.INPUT_KEY, keyName("ArrowUp"));
    EventBus.emit(Events.INPUT_KEY, "W");
    expect([q, up]).toEqual([1, 1]);
    const release = gameState.lockInput("test");
    EventBus.emit(Events.INPUT_KEY, "Q");
    release();
    expect(q).toBe(1);

    const input = api!.game.input;
    expect(input.held("left")).toBe(false);
    heldKeys.press("LEFT");
    heldKeys.press("UP");
    expect(input.held("left")).toBe(true);
    expect(input.direction).toBe("up");
    heldKeys.release("UP");
    expect(input.direction).toBe("left");
    heldKeys.press(keyName(" "));
    expect(input.held("action")).toBe(true);
    expect(input.held("SPACE")).toBe(true);
  });
});

describe("game.input and the Input Map", () => {
  const before = settingsStore.controls.actions;
  afterEach(() => {
    heldKeys.clear();
    settingsStore.applyControls({ actions: before });
  });

  it("on / held name a custom action (any of its keys) and follow rebound directions", async () => {
    settingsStore.applyControls({ actions: [{ name: "jump", keys: ["J", "K"] }, { name: "up", keys: ["W"] }] });
    let jumps = 0;
    rig = makeScriptRig({
      scripts: {
        "t/jump": defineScript({
          ready() {
            api = { game: this.game, node: this.node };
            this.game.input.on("jump", () => jumps++);
          },
        }),
      },
    });
    rig.add({ id: "n", sprite: false, collider: false, script: { script: "t/jump" } });
    await rig.frames(1);
    EventBus.emit(Events.INPUT_KEY, "J");
    EventBus.emit(Events.INPUT_KEY, "K");
    EventBus.emit(Events.INPUT_KEY, "SPACE");
    expect(jumps).toBe(2);
    const input = api!.game.input;
    expect(input.held("jump")).toBe(false);
    heldKeys.press("K");
    expect(input.held("jump")).toBe(true);
    heldKeys.press("UP"); // no longer a key of up
    expect(input.direction).toBe(null);
    heldKeys.press("W");
    expect(input.direction).toBe("up");
  });
});

describe("game.random, game.ui, game.findPath, node.canSee", () => {
  it("random: the same seed gives the same numbers; int, pick and chance keep their ranges", async () => {
    rig = makeScriptRig({ scripts: { "t/g": grab } });
    rig.add({ id: "n", sprite: false, collider: false, script: { script: "t/g" } });
    await rig.frames(1);
    const r = api!.game.random;
    r.seed(42);
    const a = [r.next(), r.int(1, 6), r.pick(["a", "b", "c"]), r.chance(0.5)];
    r.seed(42);
    expect([r.next(), r.int(1, 6), r.pick(["a", "b", "c"]), r.chance(0.5)]).toEqual(a);
    for (let i = 0; i < 200; i++) {
      const n = r.int(1, 6);
      expect(n >= 1 && n <= 6 && Number.isInteger(n)).toBe(true);
    }
    expect(r.pick([])).toBeUndefined();
    expect(r.chance(0)).toBe(false);
    expect(r.chance(1)).toBe(true);
  });

  it("ui: a toast and a screen text by id, removed when the script ends", async () => {
    const seen: unknown[] = [];
    const onToast = (p: unknown) => seen.push(["toast", p]);
    const onText = (p: unknown) => seen.push(["text", p]);
    EventBus.on(Events.UI_TOAST, onToast);
    EventBus.on(Events.UI_TEXT, onText);
    try {
      rig = makeScriptRig({ scripts: { "t/g": grab } });
      const e = rig.add({ id: "n", sprite: false, collider: false, script: { script: "t/g" } });
      await rig.frames(1);
      api!.game.ui.toast("Saved!");
      api!.game.ui.text("score", "Score: 1", { x: 0.5, align: "center" });
      api!.game.ui.text("score", "Score: 2");
      rig.world.destroyEntity(e);
      await rig.frames(1);
      expect(seen).toEqual([
        ["toast", { text: "Saved!", ms: 2000 }],
        ["text", { id: "score", text: "Score: 1", options: { x: 0.5, align: "center" } }],
        ["text", { id: "score", text: "Score: 2", options: {} }],
        ["text", { id: "score", text: null, options: {} }],
      ]);
    } finally {
      EventBus.off(Events.UI_TOAST, onToast);
      EventBus.off(Events.UI_TEXT, onText);
    }
  });

  it("ui.menu: resolves with the row, says each move, passes over what is off, and closes with the script", async () => {
    rig = makeScriptRig({ scripts: { "t/g": grab } });
    const e = rig.add({ id: "n", sprite: false, collider: false, script: { script: "t/g" } });
    await rig.frames(1);
    const moved: number[] = [];
    rig.ui.choiceAnswers.push(1);
    const menu = api!.game.ui.menu(["Heal", "Leave"], { title: "Nurse", onMove: (i) => moved.push(i) });
    expect(await menu.result).toBe(1);
    expect(moved).toEqual([1]);
    expect(rig.ui.menus[0].items).toEqual([{ label: "Heal" }, { label: "Leave" }]);

    const picked: number[] = [];
    const bar = api!.game.ui.menu([{ label: "Rod", off: true }, "Bike"], { keys: false, stay: true, onPick: (i) => picked.push(i) });
    bar.pick();
    bar.select(1);
    bar.pick();
    expect([bar.selected, picked, rig.ui.menus[1].closed]).toEqual([1, [1], false]);
    rig.world.destroyEntity(e);
    await rig.frames(1);
    expect(await bar.result).toBeNull();
  });

  it("screen: covers, and opens again when the script ends", async () => {
    rig = makeScriptRig({ scripts: { "t/g": grab } });
    const e = rig.add({ id: "n", sprite: false, collider: false, script: { script: "t/g" } });
    await rig.frames(1);
    const { screen } = api!.game;
    await screen.flash();
    await screen.shake(4, 100);
    expect(rig.ui.shakes).toEqual([{ power: 4, ms: 100 }]);
    await screen.cover("circle", 200);
    expect(screen.covered).toBe(true);
    rig.world.destroyEntity(e);
    await rig.frames(1);
    expect(rig.ui.effectsSeen).toEqual([["flash", "#ffffff", 250], ["shake", 4, 100], ["out", "circle", 200, "#000000"], ["in", "fade", 300, "#000000"]]);
    expect(rig.ui.effects.covered).toBe(false);
  });

  it("findPath walks around walls; null when the tile cannot be reached", async () => {
    // a wall at column 3, rows 0..3, with a gap at row 4
    rig = makeScriptRig({ scripts: { "t/g": grab }, wall: (col, row) => (col === 3 && row <= 3) || (col === 9 && row === 9) });
    rig.add({ id: "n", col: 1, row: 1, sprite: false, collider: { width: 16, height: 8 }, movement: { controller: "none" }, script: { script: "t/g" } });
    await rig.frames(1);
    const path = api!.game.findPath(api!.node, { col: 5, row: 1 });
    expect(path).not.toBeNull();
    let col = 1;
    let row = 1;
    for (const step of path!) {
      col += step === "left" ? -1 : step === "right" ? 1 : 0;
      row += step === "up" ? -1 : step === "down" ? 1 : 0;
      expect(col === 3 && row <= 3).toBe(false);
    }
    expect({ col, row }).toEqual({ col: 5, row: 1 });
    expect(api!.game.findPath(api!.node, { col: 9, row: 9 })).toBeNull();
  });

  it("canSee: the node's Sight sees another node in its shape; not behind it, not without a Sight", async () => {
    rig = makeScriptRig({ scripts: { "t/g": grab } });
    rig.add({ id: "guard", col: 5, row: 5, collider: false, sight: { range: 4, facing: "right", blockedBy: "nothing" }, script: { script: "t/g" } });
    rig.add({ id: "ahead", col: 7, row: 5, sprite: false, collider: false });
    rig.add({ id: "behind", col: 3, row: 5, sprite: false, collider: false });
    await rig.frames(1);
    const g = api!.game;
    expect(api!.node.canSee(g.find("ahead")!)).toBe(true);
    expect(api!.node.canSee(g.find("behind")!)).toBe(false);
    expect(g.find("ahead")!.canSee(api!.node)).toBe(false);
  });
});

describe("game.look", () => {
  it("reads the time profile and fades to another one, like Set Time Profile", async () => {
    const { lookState } = await import("@/look/lookState");
    lookState.reset(null);
    rig = makeScriptRig({ scripts: { "t/g": grab } });
    rig.add({ id: "n", sprite: false, collider: false, script: { script: "t/g" } });
    await rig.frames(1);
    expect(api!.game.look.profile).toBeNull();
    let done = false;
    void api!.game.look.setProfile("night", 100).then(() => (done = true));
    expect(api!.game.look.profile).toBe("night");
    lookState.update(100);
    await Promise.resolve();
    expect(done).toBe(true);
    await api!.game.look.setProfile(null, 0);
    expect(lookState.profile).toBeNull();
  });
});
