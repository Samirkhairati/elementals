import { afterEach, describe, expect, it } from "vitest";
import { settingsStore } from "@/core/SettingsStore";
import { HeldKeys, actionsOf, keysOf } from "./keys";
import { heldDirection, readMoveInput } from "./moveInput";
import { defaultInputMap } from "@shared/inputMap.ts";

const before = settingsStore.controls.actions;
afterEach(() => settingsStore.applyControls({ actions: before }));

describe("keysOf (the Input Map)", () => {
  it("gives an action's keys, the built-in ones by default", () => {
    expect(keysOf("action")).toEqual(["C", "SPACE", "E", "Z"]);
    expect(keysOf("cancel")).toEqual(["ESCAPE", "BACKSPACE"]);
    expect(keysOf("menu")).toEqual(["ENTER"]);
    expect(keysOf("run")).toEqual(["X"]);
    expect(keysOf("UP")).toEqual(["UP"]); // the up action (case does not matter)
  });

  it("gives a custom action's keys, and a key's own name when there is no such action", () => {
    settingsStore.applyControls({ actions: [{ name: "jump", keys: ["j", " "] }, { name: "run", keys: ["Shift"] }] });
    expect(keysOf("jump")).toEqual(["J", "SPACE"]);
    expect(keysOf("Jump")).toEqual(["J", "SPACE"]);
    expect(keysOf("run")).toEqual(["SHIFT"]);
    expect(keysOf("q")).toEqual(["Q"]);
    expect(keysOf(" ")).toEqual(["SPACE"]);
    expect(actionsOf("SPACE")).toEqual(["action", "jump"]);
    expect(actionsOf("ArrowLeft")).toEqual(["left"]);
  });
});

describe("movement input", () => {
  it("walks the direction pressed last, adds up the held ones and runs while a run key is held", () => {
    const map = defaultInputMap().map((a) => (a.name === "up" ? { ...a, keys: ["UP", "W"] } : a));
    const held = new HeldKeys();
    expect(readMoveInput(held, map, 0)).toEqual({ direction: null, vector: { x: 0, y: 0 }, isRunning: false, holdDuration: 0 });
    held.press("LEFT", 100);
    held.press("W", 150);
    held.press("X", 150);
    const snap = readMoveInput(held, map, 400);
    expect(snap.direction).toBe("up");
    expect(snap.vector).toEqual({ x: -1, y: -1 });
    expect(snap.isRunning).toBe(true);
    expect(snap.holdDuration).toBe(250);
    held.release("W");
    expect(heldDirection(held, map)).toEqual({ direction: "left", key: "LEFT" });
  });
});
