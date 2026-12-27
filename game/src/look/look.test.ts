import { describe, expect, it, vi } from "vitest";
import { LookState } from "./lookState";
import { mapLook, parseLookProp, readLooksFile, shaderIdsOf, startProfile, tileLayerLooks } from "./readLooks";
import { loadedShaders, readShaderManifest } from "./shaderManifest";
import { readImageObjects } from "@/world/imageLayers";

describe("LookState", () => {
  it("switches at once, or blends over a duration and resolves at the end", async () => {
    const s = new LookState();
    s.reset("day");
    await s.setProfile("night");
    expect(s.blend).toEqual({ from: "day", to: "night", t: 1 });

    let done = false;
    const p = s.setProfile("sunset", 1000).then(() => (done = true));
    expect(s.blend.t).toBe(0);
    s.update(500);
    expect(s.blend.t).toBeCloseTo(0.5);
    expect(s.transitioning).toBe(true);
    s.update(600);
    await p;
    expect(done).toBe(true);
    expect(s.blend).toEqual({ from: "night", to: "sunset", t: 1 });
  });

  it("tells listeners about every step", () => {
    const s = new LookState();
    const seen: number[] = [];
    s.subscribe((b) => seen.push(b.t));
    void s.setProfile("night", 100);
    s.update(50);
    s.update(50);
    expect(seen[0]).toBe(0);
    expect(seen[seen.length - 1]).toBe(1);
  });
});

describe("the clock and the time profiles", () => {
  const byClock = (hour: number) => {
    const s = new LookState();
    s.reset("day");
    s.schedule([{ id: "day", name: "Day", begins: 6 }, { id: "night", name: "Night", begins: 18 }, { id: "rain", name: "Rain", begins: null }]);
    s.setHour(hour);
    return s;
  };

  it("the profile goes with the hour, fading, and tells only when something changed", () => {
    const s = byClock(12);
    const seen = vi.fn();
    s.subscribe(seen);
    expect([s.profile, s.followsClock]).toEqual(["day", true]);
    s.setHour(13);
    expect(seen).not.toHaveBeenCalled();
    s.setHour(18.5);
    expect(s.blend).toEqual({ from: "day", to: "night", t: 0.5 });
    expect(seen).toHaveBeenCalledTimes(1);
  });

  it("one picked by hand stays while the hours go by, until the clock has it back", async () => {
    const s = byClock(12);
    void s.setProfile("rain", 100);
    expect(s.blend).toMatchObject({ from: "day", to: "rain", t: 0 });
    s.update(100);
    s.setHour(23);
    expect([s.profile, s.followsClock]).toEqual(["rain", false]);
    void s.followClock(100);
    expect(s.blend).toMatchObject({ from: "rain", to: "night", t: 0 });
    s.update(100);
    expect([s.profile, s.blend.t, s.followsClock]).toEqual(["night", 1, true]);
  });

  it("keeping the one that is still coming in shows all of it", () => {
    const s = byClock(18.75);
    const seen = vi.fn();
    s.subscribe(seen);
    void s.setProfile("night");
    expect(s.blend).toMatchObject({ to: "night", t: 1 });
    expect(seen).toHaveBeenCalled();
  });

  it("without a profile that has an hour the project's start stays", () => {
    const s = new LookState();
    s.reset("rain");
    s.schedule([{ id: "rain", name: "Rain", begins: null }]);
    s.setHour(12);
    expect([s.profile, s.followsClock]).toEqual(["rain", false]);
  });
});

describe("reading looks from a map", () => {
  const look = { default: { adjust: { exposure: -1 } } };
  const raw = {
    properties: [{ name: "look", type: "string", value: JSON.stringify(look) }],
    layers: [
      { type: "tilelayer", name: "Ground", properties: [{ name: "look", type: "string", value: JSON.stringify({ profiles: { night: { adjust: { saturation: -40 } } } }) }] },
      { type: "tilelayer", name: "Plain" },
      {
        type: "objectgroup",
        name: "Pics",
        properties: [{ name: "kind", type: "string", value: "image" }, { name: "look", type: "string", value: JSON.stringify(look) }],
        objects: [{ name: "tree", x: 1, y: 2, properties: [{ name: "graphic", type: "string", value: "a.png" }, { name: "look", type: "string", value: JSON.stringify({ default: { shaders: [{ id: "s", shader: "fx/wave" }] } }) }] }],
      },
    ],
  };

  it("reads the map's, the tile layers' and the pictures' looks", () => {
    expect(mapLook(raw)).toEqual(look);
    expect([...tileLayerLooks(raw).keys()]).toEqual(["Ground"]);
    const [pic] = readImageObjects(raw);
    expect(pic.layerLook).toEqual(look);
    expect(pic.look?.default?.shaders?.[0].shader).toBe("fx/wave");
    expect(shaderIdsOf([mapLook(raw), pic.look, pic.layerLook])).toEqual(["fx/wave"]);
  });

  it("ignores a broken look", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(parseLookProp("{not json")).toBeUndefined();
    expect(parseLookProp(42)).toBeUndefined();
    warn.mockRestore();
  });

  it("starts in the requested profile, else the file's start, else the first", () => {
    const file = readLooksFile({ profiles: [{ id: "day" }, { id: "night" }], start: "night" });
    expect(startProfile(file, "day")).toBe("day");
    expect(startProfile(file)).toBe("night");
    expect(startProfile(readLooksFile({ profiles: [] }))).toBeNull();
    expect(startProfile(readLooksFile(undefined))).toBe("day");
  });
});

describe("shader manifest", () => {
  it("reads entries and parses the loaded sources", () => {
    const manifest = { version: 1, shaders: [{ id: "fx/a", file: "shaders/fx/a.frag" }, { id: "fx/b", file: "shaders/fx/b.frag" }, { bad: 1 }] };
    expect(readShaderManifest(manifest)).toHaveLength(2);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const shaders = loadedShaders(manifest, (k) => (k.endsWith("fx/a") ? "// @name A\nvoid main(){}" : undefined));
    warn.mockRestore();
    expect(shaders.map((s) => s.name)).toEqual(["A"]);
  });
});
