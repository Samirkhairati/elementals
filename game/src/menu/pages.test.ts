import { afterEach, describe, expect, it, vi } from "vitest";
import { settingsStore } from "@/core/SettingsStore";
import type { SaveSnapshot } from "@/core/saveGame";
import { MENU_ICONS, iconPath } from "./icons";
import { debugPage, frameRateOptions, mapsPage, savePage, settingsPage } from "./pages";
import type { MenuAction, MenuChoice, MenuPage, MenuToggle } from "./types";

const item = <T,>(page: MenuPage, id: string): T => page.items().find((i) => i.id === id) as T;

const debugBefore = { ...settingsStore.debug };
afterEach(() => {
  settingsStore.applyGameSettings(null);
  settingsStore.setDebug(debugBefore);
});

describe("Maps", () => {
  it("lists the maps by name, marks the current one and goes to a picked one", () => {
    const go = vi.fn();
    const page = mapsPage({
      maps: [{ key: "route-10", name: "Route 10", size: { width: 20, height: 14 } }, { key: "route-2", name: "Route 2", size: null }, { key: "attic", name: "attic", size: { width: 5, height: 4 } }],
      current: () => "route-2",
      go,
    });
    expect(page.items().map((i) => i.id)).toEqual(["attic", "route-2", "route-10"]);
    expect(page.start?.()).toBe("route-2");
    expect(page.items().map((i) => (i as MenuAction).badge)).toEqual([undefined, "Here", undefined]);
    expect(page.items().map((i) => (i as MenuAction).detail)).toEqual(["5 by 4 tiles", "route-2", "route-10, 20 by 14 tiles"]);
    const picked = item<MenuAction>(page, "route-10");
    expect(picked.closes).toBe(true);
    void picked.run();
    expect(go).toHaveBeenCalledWith("route-10");
  });
});

describe("Save", () => {
  const snapshot = { map: "city", savedAt: "2026-12-23T10:00:00.000Z" } as SaveSnapshot;

  it("Load waits for a save, then says which", async () => {
    let kept: SaveSnapshot | null = null;
    const saves = { save: async () => ((kept = snapshot), true), load: vi.fn(async () => true), peek: () => kept };
    const page = savePage({ saves, mapName: (id) => id.toUpperCase(), formatTime: () => "today" });
    expect(item<MenuAction>(page, "load").disabled).toBe(true);
    expect(await item<MenuAction>(page, "save").run()).toBe("Game saved");
    expect(item<MenuAction>(page, "load")).toMatchObject({ disabled: false, detail: "CITY, today", closes: true });
    await item<MenuAction>(page, "load").run();
    expect(saves.load).toHaveBeenCalledWith("main");
  });

  it("says when saving failed", async () => {
    const page = savePage({ saves: { save: async () => false, load: async () => false, peek: () => null }, mapName: (id) => id });
    expect(await item<MenuAction>(page, "save").run()).toBe("The game could not be saved");
  });
});

describe("Settings", () => {
  it("changes the running game and leaves full screen out where there is none", () => {
    const refreshView = vi.fn();
    let fps = 75;
    const page = settingsPage({ store: settingsStore, refreshView, frameRate: { get: () => fps, set: (n) => (fps = n) }, language: { list: [{ id: "en", name: "English" }], get: () => "en", set: () => {} }, theme: { list: () => [], get: () => "classic", set: () => {} }, volume: null, fullscreen: null });
    expect(item(page, "fullscreen")).toBeUndefined();
    item<MenuChoice>(page, "movement").set("free");
    expect(settingsStore.tileBasedMovement).toBe(false);
    item<MenuToggle>(page, "integerScaling").set(true);
    expect(settingsStore.display.integerScaling).toBe(true);
    expect(refreshView).toHaveBeenCalledOnce();
    item<MenuChoice>(page, "frameRate").set("0");
    expect(fps).toBe(0);
  });

  it("offers the current frame rate limit even when it is an unusual one", () => {
    expect(frameRateOptions(75).map((o) => o.value)).toEqual(["30", "60", "75", "120", "144", "0"]);
    expect(frameRateOptions(0).map((o) => o.value)).toEqual(["30", "60", "120", "144", "0"]);
  });
});

describe("Debug", () => {
  const make = (available = true) => {
    const view = { colliders: false };
    const setLook = vi.fn();
    const page = debugPage({ available, store: settingsStore, view, profiles: { list: [{ id: "day", name: "Day", begins: 6 }, { id: "rain", name: "Rain", begins: null }], get: () => "day", set: setLook }, reloadMap: () => {} });
    return { page, view, setLook };
  };

  it("is listed only where debugging is allowed", () => {
    expect(make(false).page.visible?.()).toBe(false);
    expect(make().page.visible?.()).toBe(true);
  });

  it("the parts wait for debug mode, then switch one by one", () => {
    const { page, view } = make();
    settingsStore.setDebug({ enabled: false });
    expect(item<MenuToggle>(page, "showGrid").disabled).toBe(true);
    item<MenuToggle>(page, "enabled").set(true);
    expect(item<MenuToggle>(page, "showGrid").disabled).toBe(false);
    item<MenuToggle>(page, "showGrid").set(false);
    expect(settingsStore.debug.showGrid).toBe(false);
    item<MenuToggle>(page, "colliders").set(true);
    expect(view.colliders).toBe(true);
  });

  it("offers the time profiles, and the clock while one goes by it", () => {
    expect(item<MenuChoice>(make().page, "profile").options.map((o) => o.label)).toEqual(["By the clock", "Day", "Rain"]);
  });

  it("has unique ids on every page", () => {
    const ids = make().page.items().map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("icons", () => {
  it("are even rows, drawn run by run", () => {
    for (const rows of Object.values(MENU_ICONS)) expect(new Set(rows.map((r) => r.length)).size).toBe(1);
    expect(iconPath([".##", "#.#"])).toBe("M1 0h2v1h-2zM0 1h1v1h-1zM2 1h1v1h-1z");
  });
});
