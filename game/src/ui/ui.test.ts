import { describe, expect, it, vi } from "vitest";
import { CLASSIC_THEME, normalizeTheme, type UiTheme } from "@shared/uiTheme.ts";
import { dialogueBoxMetrics, dialogueStyleOf, dialogueTextArea } from "@shared/text/layout.ts";
import { captureWhilePaused, keyCapture } from "@/input/keyCapture";
import { heldKeys } from "@/input/keys";
import { gaugeState, moveInGrid } from "./gridCursor";
import { PageReveal } from "./pageReveal";
import { textRuns } from "@shared/text/runs.ts";
import { ThemeStore, type ThemePorts } from "./theme";
import { themeCss, type ThemePicture } from "@shared/uiThemeCss.ts";

const pixel = normalizeTheme({
  id: "pixel",
  layout: { lines: 2, dialogue: "screen", letterMs: 20 },
  frames: { dialogue: { kind: "cut", picture: "ui/box.png", cut: 8, padding: { top: 10, right: 12, bottom: 10, left: 12 } }, battler: { kind: "whole", picture: "ui/hp.png", width: 100, height: 30 } },
  morePicture: "ui/more.png",
}) as UiTheme;
const picture = (id: string): ThemePicture => ({ url: `http://x/${id}`, width: 9, height: 6 });

describe("typing a page", () => {
  it("shows a page at once, up to its pauses", () => {
    const r = new PageReveal(10, [{ at: 4, ms: 500 }], 0);
    expect(r.shown).toBe(4);
    expect(r.update(499)).toBe(false);
    expect(r.update(1)).toBe(true);
    expect(r.done).toBe(true);
  });

  it("letter by letter, whatever the frame rate", () => {
    const steps = (ms: number) => {
      const r = new PageReveal(20, [{ at: 5, ms: 100 }], 20);
      for (let t = 0; t < 300; t += ms) r.update(ms);
      return r.shown;
    };
    // 5 letters in 100 ms, 100 ms of waiting, 5 more
    expect([steps(10), steps(50), steps(300)]).toEqual([10, 10, 10]);
  });

  it("a pause before the first letter holds the page back, and finish brings it all", () => {
    const r = new PageReveal(3, [{ at: 0, ms: 200 }], 0);
    expect(r.shown).toBe(0);
    r.finish();
    expect(r.done).toBe(true);
  });

  it("an empty page is done", () => expect(new PageReveal(0, [], 30).done).toBe(true));
});

describe("runs of one colour", () => {
  const colors = [{ start: 4, length: 3, color: "#ff0000" }];
  it("splits a page at its colours", () => {
    expect(textRuns("the red one", colors, 99)).toEqual([{ text: "the ", color: "" }, { text: "red", color: "#ff0000" }, { text: " one", color: "" }]);
  });
  it("ends where the typing is", () => {
    expect(textRuns("the red one", colors, 5)).toEqual([{ text: "the ", color: "" }, { text: "r", color: "#ff0000" }]);
    expect(textRuns("the red one", colors, 0)).toEqual([]);
  });
});

describe("moving in lists and grids", () => {
  it("a list goes round and has no left or right", () => {
    expect([moveInGrid(0, "up", 3), moveInGrid(2, "down", 3), moveInGrid(1, "left", 3), moveInGrid(0, "down", 0)]).toEqual([2, 0, 1, 0]);
  });
  it("a grid goes round within its row and column, also where the last row is short", () => {
    // 0 1 / 2
    expect(moveInGrid(0, "right", 3, 2)).toBe(1);
    expect(moveInGrid(2, "right", 3, 2)).toBe(2);
    expect(moveInGrid(1, "down", 3, 2)).toBe(1);
    expect(moveInGrid(0, "up", 3, 2)).toBe(2);
  });
  it("a bar warns below a half and a fifth", () => {
    expect(gaugeState(60, 100)).toEqual({ fraction: 0.6, state: "high" });
    expect([gaugeState(50, 100).state, gaugeState(20, 100).state, gaugeState(5, 0).fraction, gaugeState(9, 5).fraction]).toEqual(["half", "low", 0, 1]);
  });
});

describe("the theme as CSS", () => {
  it("cuts a picture in nine, in pixels of the font", () => {
    const css = themeCss(pixel, new Map([["ui/box.png", picture("box.png")], ["ui/more.png", picture("more.png")], ["ui/hp.png", picture("hp.png")]]));
    expect(css).toContain('[data-frame="dialogue"]::before { border: 0 solid transparent; border-image: url("http://x/box.png") 8 8 8 8 fill / calc(8 * var(--px))');
    expect(css).toContain('[data-frame="battler"] { width: calc(100 * var(--px)); height: calc(30 * var(--px))');
    expect(css).toContain(".ui-more:not(.is-last) { width: calc(9 * var(--px))");
    // what the theme leaves out looks like its window
    expect(css).toMatch(/\[data-frame="toast"\]::before \{ border: 4px solid/);
  });
  it("draws Classic without a picture", () => expect(themeCss(CLASSIC_THEME, new Map())).not.toContain("url("));
});

describe("the dialogue box in a theme", () => {
  it("has the theme's lines, width and padding", () => {
    const m = dialogueBoxMetrics(1280, 720, dialogueStyleOf(pixel));
    expect(m).toMatchObject({ line: 48, maxLines: 2, insets: { top: 30, right: 36, bottom: 30, left: 36 }, h: 156 });
    expect(m.w).toBeGreaterThan(dialogueBoxMetrics(1280, 720).w);
    expect(dialogueTextArea(m, true).portrait?.size).toBe(96);
  });
});

describe("which theme is shown", () => {
  const ports = (stored: string | null, has = true): ThemePorts & { write: ReturnType<typeof vi.fn> } => ({ picture: async (id) => (has ? picture(id) : null), read: () => stored, write: vi.fn() });
  const settings = { theme: "classic", playerPicks: true, themes: [pixel] };

  it("the player's, when the game lets them pick and still has it", async () => {
    const shown = async (stored: string | null, over: object = {}) => {
      const store = new ThemeStore(ports(stored));
      await store.start({ ...settings, ...over });
      return store.current.id;
    };
    expect([await shown(null), await shown("pixel"), await shown("gone"), await shown("pixel", { playerPicks: false })]).toEqual(["classic", "pixel", "classic", "classic"]);
  });

  it("tells the windows, and remembers what was picked", async () => {
    const p = ports(null);
    const store = new ThemeStore(p);
    await store.start(settings);
    const changed = vi.fn();
    store.subscribe(changed);
    await store.pick("pixel");
    expect(changed).toHaveBeenCalledOnce();
    expect(p.write).toHaveBeenCalledWith("pixel");
    expect(store.choices.map((c) => c.id)).toEqual(["classic", "pixel"]);
  });

  it("draws plain frames where the pictures are missing", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const store = new ThemeStore(ports("pixel", false));
    await store.start(settings);
    expect(store.current.frames.dialogue?.kind).toBe("plain");
    expect(store.current.morePicture).toBeUndefined();
    expect(warn).toHaveBeenCalledTimes(3);
    warn.mockRestore();
  });

  it("a slow theme does not replace one picked after it", async () => {
    let release = () => {};
    const store = new ThemeStore({ ...ports(null), picture: (id) => new Promise((r) => (release = () => r(picture(id)))) });
    void store.start({ ...settings, theme: "pixel" });
    await store.use("classic");
    release();
    await Promise.resolve();
    expect(store.current.id).toBe("classic");
  });
});

describe("who has the keys", () => {
  it("the window opened last, then the one under it", () => {
    const [a, b] = [vi.fn(), vi.fn()];
    const endA = keyCapture.push(a);
    const endB = keyCapture.push(b);
    expect(keyCapture.handler).toBe(b);
    endA(); // closed under the other
    expect(keyCapture.handler).toBe(b);
    endB();
    expect(keyCapture.handler).toBeNull();
  });

  it("while the map is paused keys still reach the window, and a key let go is let go", () => {
    const on = new Map<string, (e: KeyboardEvent) => void>();
    const target = { addEventListener: (t: string, l: never) => void on.set(t, l), removeEventListener: (t: string) => void on.delete(t) };
    const handler = vi.fn();
    const release = keyCapture.push(handler);
    const end = captureWhilePaused(target as never);
    heldKeys.press("UP");
    on.get("keydown")?.({ key: "Enter" } as KeyboardEvent);
    on.get("keyup")?.({ key: "ArrowUp" } as KeyboardEvent);
    expect(handler).toHaveBeenCalledWith("ENTER", expect.any(Array), expect.anything());
    expect(heldKeys.has("UP")).toBe(false);
    end();
    release();
    expect(on.size).toBe(0);
  });
});
