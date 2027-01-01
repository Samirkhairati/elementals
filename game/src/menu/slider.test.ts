import { describe, expect, it } from "vitest";
import { settingsPage } from "./pages";
import { MenuModel } from "./MenuModel";
import { MenuRegistry } from "./registry";
import { settingsStore } from "@/core/SettingsStore";
import type { MenuSlider } from "./types";

describe("the volume sliders", () => {
  function make() {
    const volumes: Record<string, number> = { master: 1, music: 0.5, sounds: 1, ambience: 1, voices: 1 };
    const registry = new MenuRegistry();
    registry.register(settingsPage({ store: settingsStore, refreshView: () => {}, frameRate: { get: () => 60, set: () => {} }, language: { list: [], get: () => "en", set: () => {} }, theme: { list: () => [], get: () => "classic", set: () => {} }, volume: { get: (w) => volumes[w], set: (w, v) => (volumes[w] = v) }, fullscreen: null }));
    const model = new MenuModel(registry);
    model.open();
    model.selectItem("volume-music");
    return { volumes, model };
  }

  it("left and right step the value and stop at its ends", () => {
    const { volumes, model } = make();
    model.side(1);
    expect(volumes.music).toBe(0.55);
    for (let i = 0; i < 20; i++) model.side(1);
    expect(volumes.music).toBe(1);
    for (let i = 0; i < 30; i++) model.side(-1);
    expect(volumes.music).toBe(0);
  });

  it("a dragged one takes its nearest step, and confirming does nothing", () => {
    const { volumes, model } = make();
    const slider = model.selected as MenuSlider;
    model.slide(slider, 0.333);
    expect(volumes.music).toBe(0.35);
    expect(slider.text(0.35)).toBe("35%");
    model.confirm();
    expect(volumes.music).toBe(0.35);
  });

  it("are not there without sound", () => {
    const page = settingsPage({ store: settingsStore, refreshView: () => {}, frameRate: { get: () => 60, set: () => {} }, language: { list: [], get: () => "en", set: () => {} }, theme: { list: () => [], get: () => "classic", set: () => {} }, volume: null, fullscreen: null });
    expect(page.items().some((i) => i.id.includes("volume"))).toBe(false);
  });
});
