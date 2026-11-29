// Declared vars (docs/scripting-v2-plan.md C4): a script's `vars` are variables of its node, shared with the graphs.
import { afterEach, describe, expect, it } from "vitest";
import { defineScript, prop, scriptMetadata } from "@shared/script/index.ts";
import { cmd, state } from "@/test/rig";
import { makeScriptRig, type ScriptRig } from "@/test/scriptRig";

let rig: ScriptRig;
afterEach(() => rig?.dispose());

const counter = defineScript({
  vars: { visits: prop.number(2, { info: "How often" }), open: prop.bool(false), label: prop.text("door") },
  state: () => ({ seen: [] as unknown[] }),
  ready() {
    this.state.seen.push(this.vars.visits, this.vars.open, this.vars.label);
  },
  methods: {
    visit(): number {
      this.vars.visits += 1;
      return this.vars.visits;
    },
  },
});

const ref = (name: string, type: "bool" | "number" | "text") => ({ scope: "node" as const, type, name });

describe("script vars", () => {
  it("are node variables with their initial values, read and written by the script and by graphs", async () => {
    rig = makeScriptRig({ scripts: { "t/c": counter } });
    const writes = [cmd("setVar", { ref: ref("open", "bool"), op: "set", value: true }), cmd("setVar", { ref: ref("visits", "number"), op: "add", operand: "const", value: 10 })];
    const e = rig.add({ id: "door", sprite: false, collider: false, script: { script: "t/c" }, states: [state(writes)] });
    await rig.frames(1);
    expect(rig.host.inspect(e)?.state).toEqual({ seen: [2, false, "door"] });
    // the graph sees them
    expect(rig.runtime.flags.getVar(ref("visits", "number"), "test", "door")).toBe(2);
    // the script writes, the graph reads
    expect(await rig.host.bridge.call({ entity: e }, "visit", [])).toBe(3);
    expect(rig.runtime.flags.getVar(ref("visits", "number"), "test", "door")).toBe(3);
    // the graph writes, the script reads
    await rig.runCommands([], e)!.done;
    expect(await rig.host.bridge.call({ entity: e }, "visit", [])).toBe(14);
    expect(rig.runtime.flags.getVar(ref("open", "bool"), "test", "door")).toBe(true);
  });

  it("a variable the node declares itself keeps its own initial value", async () => {
    rig = makeScriptRig({ scripts: { "t/c": counter } });
    rig.runtime.flags.declare("test", "door", [{ name: "visits", type: "number", initial: 40 }]);
    const e = rig.add({ id: "door", sprite: false, collider: false, script: { script: "t/c" } });
    await rig.frames(1);
    expect(rig.host.inspect(e)?.state).toEqual({ seen: [40, false, "door"] });
  });

  it("each node has its own", async () => {
    rig = makeScriptRig({ scripts: { "t/c": counter } });
    const a = rig.add({ id: "a", sprite: false, collider: false, script: { script: "t/c" } });
    rig.add({ id: "b", sprite: false, collider: false, script: { script: "t/c" } });
    await rig.frames(1);
    await rig.host.bridge.call({ entity: a }, "visit", []);
    expect(rig.runtime.flags.getVar(ref("visits", "number"), "test", "a")).toBe(3);
    expect(rig.runtime.flags.getVar(ref("visits", "number"), "test", "b")).toBe(2);
  });

  it("an autoload's vars are reported (it has no node)", async () => {
    rig = makeScriptRig({ scripts: { "t/c": counter }, autoloads: [{ name: "c", script: "t/c" }] });
    await rig.frames(1);
    expect(rig.warnings.filter((w) => w.includes("`vars` are node variables"))).toHaveLength(1);
  });

  it("the metadata lists them for the editor (only bool, number and text fields)", () => {
    const def = defineScript({ vars: { visits: prop.number(2, { info: "How often" }), open: prop.bool(true), label: prop.text("x"), odd: prop.tile() as never } });
    expect(scriptMetadata(def).vars).toEqual([
      { name: "visits", type: "number", initial: 2, info: "How often" },
      { name: "open", type: "bool", initial: true },
      { name: "label", type: "text", initial: "x" },
    ]);
  });

  it("`vars` is not a method name", async () => {
    const bad = defineScript({ methods: { vars(): number { return 1; } } });
    rig = makeScriptRig({ scripts: { "t/b": bad } });
    rig.add({ id: "n", sprite: false, collider: false, script: { script: "t/b" } });
    await rig.frames(1);
    expect(rig.warnings.some((w) => w.includes('a method cannot be called "vars"'))).toBe(true);
  });
});

describe("game.pack (docs/scripting-v2-plan.md D5)", () => {
  let packRig: ScriptRig | undefined;
  afterEach(() => packRig?.dispose());

  it("gives a pack's name, state and settings (a copy), null for an unknown pack", async () => {
    let seen: unknown = undefined;
    let changed: unknown = undefined;
    const probe = defineScript({
      ready() {
        const pack = this.game.pack("weather");
        seen = JSON.parse(JSON.stringify(pack));
        if (pack) (pack.settings as Record<string, unknown>).rain = 99;
        changed = this.game.pack("weather")?.settings.rain;
        void this.game.pack("nope");
      },
    });
    packRig = makeScriptRig({
      scripts: { "t/probe": probe },
      autoloads: [{ name: "probe", script: "t/probe" }],
      packs: [{ id: "weather", name: "Weather", enabled: false, settings: { rain: 0.2 }, autoloads: [] }],
    });
    await packRig.frames(1);
    expect(seen).toEqual({ id: "weather", name: "Weather", enabled: false, settings: { rain: 0.2 } });
    expect(changed).toBe(0.2);
  });
});
