import { describe, expect, it } from "vitest";
import { cleanFootsteps, cleanMapAudio } from "@shared/audio.ts";
import { DEFAULT_SOUND_ZONE } from "@shared/engine/sound.ts";
import { Footsteps } from "./footsteps";
import { Soundscape } from "./soundscape";

const STEPS = cleanFootsteps({ kinds: { grass: ["g1", "g2"], snow: [] }, other: ["o"] });

function walk(steps: Footsteps, from: number, to: number, speed: number, ground = "grass") {
  const out: string[] = [];
  for (let x = from; x <= to; x += speed) out.push(...steps.update([{ key: "p", x, y: 0 }], () => ground, 16).map((s) => s.sound));
  return out;
}

describe("Footsteps", () => {
  it("one per stretch of way, whatever the speed, never the same sound twice in a row", () => {
    const slow = walk(new Footsteps(STEPS, () => 0), 0, 320, 1);
    const fast = walk(new Footsteps(STEPS, () => 0), 0, 320, 8);
    expect(slow).toHaveLength(10);
    expect(fast).toHaveLength(10);
    expect(slow.slice(0, 4)).toEqual(["g1", "g2", "g1", "g2"]);
  });

  it("goes by the ground; a kind with no sounds is silent", () => {
    expect(walk(new Footsteps(STEPS), 0, 64, 2, "lava")[0]).toBe("o");
    expect(walk(new Footsteps(STEPS), 0, 64, 2, "snow")).toEqual([]);
  });

  it("a warp makes no step, standing starts over", () => {
    const steps = new Footsteps(STEPS);
    steps.update([{ key: "p", x: 0, y: 0 }], () => "", 16);
    expect(steps.update([{ key: "p", x: 900, y: 0 }], () => "", 16)).toEqual([]);
    expect(walk(steps, 900, 918, 2)).toEqual([]);
    for (let i = 0; i < 10; i++) steps.update([{ key: "p", x: 918, y: 0 }], () => "", 16);
    expect(walk(steps, 918, 934, 2)).toEqual([]);
  });
});

describe("Soundscape", () => {
  const zone = (over: object) => ({ ...DEFAULT_SOUND_ZONE, echo: "none" as const, ...over });

  it("an event's music wins over the zone's, the zone's over the map's", () => {
    const s = new Soundscape();
    s.enterMap(cleanMapAudio({ music: "map", ambience: "wind", profiles: { night: { music: "night" } } }));
    expect(s.now(null, [])).toMatchObject({ music: "map", ambience: "wind", echo: "none" });
    expect(s.now("night", []).music).toBe("night");
    expect(s.now("night", [zone({ music: "shop" })]).music).toBe("shop");
    s.askMusic("boss");
    expect(s.now("night", [zone({ music: "shop" })]).music).toBe("boss");
    s.askMusic("");
    expect(s.now(null, []).music).toBe("");
    s.askMusic(undefined);
    expect(s.now(null, []).music).toBe("map");
  });

  it("a map without music of its own goes on with what played, also out of a zone", () => {
    const s = new Soundscape();
    s.enterMap(cleanMapAudio({ music: "town" }));
    s.now(null, []);
    s.enterMap(undefined);
    expect(s.now(null, []).music).toBe("town");
    expect(s.now(null, [zone({ music: "shop" })]).music).toBe("shop");
    expect(s.now(null, [])).toEqual({ music: "town", ambience: "", echo: "none", echoAmount: 0, muffle: 0 });
    s.enterMap(cleanMapAudio({ music: "" }));
    expect(s.now(null, []).music).toBe("");
  });

  it("a zone has the say about the echo, the most muffled one about the muffling", () => {
    const s = new Soundscape();
    s.enterMap(cleanMapAudio({ echo: "hall", echoAmount: 0.2 }));
    expect(s.now(null, [])).toMatchObject({ echo: "hall", echoAmount: 0.2 });
    expect(s.now(null, [zone({ muffle: 0.9 }), zone({ echo: "cave", echoAmount: 0.7, muffle: 0.1 })])).toMatchObject({ echo: "cave", echoAmount: 0.7, muffle: 0.9 });
  });
});
