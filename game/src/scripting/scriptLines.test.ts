// Script errors name the line of the source (docs/scripting-v2-plan.md B3): the dev server strips the scripts' types in place
// (vite-plugin-script-lines.ts), errors read the place from the stack (errors.ts), and `game.log` writes the script log.
import { afterEach, describe, expect, it } from "vitest";
import { fileURLToPath, URL } from "node:url";
import { defineScript } from "@shared/script/index.ts";
import { missingSdkValues, sdkRuntimeExports, stripKeepingLines, SCRIPT_FILE } from "../../vite-plugin-script-lines";
import { ScriptErrors, ScriptLogs, formatLocation, formatLogValue, scriptLocationOf } from "./errors";
import { makeScriptRig, type ScriptRig } from "@/test/scriptRig";

const SDK = fileURLToPath(new URL("../../../shared/script", import.meta.url));

describe("the dev server keeps script lines", () => {
  const runtime = sdkRuntimeExports(SDK);

  it("knows what the SDK exports at run time (not its types)", () => {
    for (const name of ["defineScript", "prop", "defineResource", "cleanPropValues"]) expect(runtime.has(name)).toBe(true);
    expect(runtime.has("NodeRef")).toBe(false);
  });

  it("strips types in place: the same lines and columns", () => {
    const code = "import { defineScript } from 'elementals'\nimport type { NodeRef } from 'elementals'\nexport default defineScript({\n  methods: { go(a: number, b: NodeRef | null): number { return a } },\n})\n";
    const out = stripKeepingLines(code, runtime)!;
    expect(out.split("\n")).toHaveLength(code.split("\n").length);
    expect(out.split("\n")[3].indexOf("return a")).toBe(code.split("\n")[3].indexOf("return a"));
    expect(out).not.toContain("NodeRef");
  });

  it("leaves to esbuild what the stripper cannot take: an enum, an SDK type imported as a value", () => {
    expect(stripKeepingLines("enum A { x }\nexport default A\n", runtime)).toBeNull();
    expect(missingSdkValues("import { defineScript, NodeRef, type GameApi } from 'elementals'", runtime)).toEqual(["NodeRef"]);
    expect(stripKeepingLines("import { NodeRef } from 'elementals'\nexport const a = 1\n", runtime)).toBeNull();
  });

  it("applies to the copies of the project's scripts only", () => {
    expect(SCRIPT_FILE.test("/repo/game/src/project-scripts/demo/elevator.ts")).toBe(true);
    expect(SCRIPT_FILE.test("/repo/game/src/scripting/ScriptHost.ts")).toBe(false);
  });
});

describe("error locations", () => {
  it("are read from Chrome, Firefox and Node stacks", () => {
    const chrome = Object.assign(new Error("x"), { stack: "Error: x\n    at Object.ready (http://localhost:5175/src/project-scripts/demo/elevator.ts?t=17:14:22)\n    at ScriptHost.invoke" });
    expect(scriptLocationOf(chrome)).toEqual({ file: "demo/elevator", line: 14, col: 22 });
    const firefox = Object.assign(new Error("x"), { stack: "ready@http://localhost:5175/src/project-scripts/lib/a.ts:3:9\n" });
    expect(scriptLocationOf(firefox)).toEqual({ file: "lib/a", line: 3, col: 9 });
    const node = Object.assign(new Error("x"), { stack: "Error: x\n    at go (/repo/project/scripts/demo/b.ts:7:5)" });
    expect(formatLocation(scriptLocationOf(node)!)).toBe("demo/b.ts:7:5");
    expect(scriptLocationOf("a string")).toBeNull();
    expect(scriptLocationOf(new Error("no script frame"))).toBeNull();
  });

  it("are kept with the problem and shown in the first report", () => {
    const errors = new ScriptErrors();
    const logged: string[] = [];
    errors.log = (m) => logged.push(m);
    errors.report("demo/a", "ready", Object.assign(new Error("boom"), { stack: "at x (/s/project-scripts/demo/a.ts:2:3)" }));
    expect(errors.list()[0].at).toEqual({ file: "demo/a", line: 2, col: 3 });
    expect(logged[0]).toBe("[Script] demo/a: ready failed: boom (demo/a.ts:2:3)");
  });
});

let rig: ScriptRig | undefined;
afterEach(() => rig?.dispose());

describe("game.log", () => {
  it("writes a line marked with the script and its node; values become text", async () => {
    const logs = new ScriptLogs();
    const out: string[] = [];
    logs.out = (m) => out.push(m);
    rig = makeScriptRig({
      scripts: { "t/l": defineScript({ ready() { this.game.log("hello", 3, { a: 1 }, this.node); } }), "t/auto": defineScript({ ready() { this.game.log("up"); } }) },
      autoloads: [{ name: "clock", script: "t/auto" }],
      logs,
    });
    rig.add({ id: "n1", sprite: false, collider: false, script: { script: "t/l", props: {} } });
    await rig.frames(1);
    expect(logs.list().map((l) => [l.source, l.text])).toEqual([
      ["t/auto (clock)", "up"],
      ["t/l:n1", 'hello 3 {"a":1} <node n1>'],
    ]);
    expect(out[1]).toBe('[Script log] t/l:n1: hello 3 {"a":1} <node n1>');
  });

  it("formats what JSON cannot", () => {
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;
    expect(formatLogValue(cyclic)).toBe("[object Object]");
    expect(formatLogValue(undefined)).toBe("undefined");
    expect(formatLogValue(() => 1)).toBe("[function]");
  });
});
