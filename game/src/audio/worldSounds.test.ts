import { describe, expect, it } from "vitest";
import { DEFAULT_SOUND } from "@shared/engine/sound.ts";
import type { SoundProps } from "@shared/engine/types.ts";
import { FakeContext, fakeSounds, settle } from "@/test/fakeAudio";
import { Mixer } from "./mixer";
import { SoundBank } from "./soundBank";
import { MAX_WORLD_VOICES, WorldSounds, type Hearing, type WorldSound } from "./worldSounds";

async function make() {
  const context = new FakeContext();
  const sounds = fakeSounds({ fire: { seconds: 4, loop: true }, bird: { seconds: 1 }, quiet: { volume: 0.5, seconds: 4 } });
  const bank = new SoundBank(sounds.manifest, sounds.ports);
  await bank.preload();
  return { context, sounds, world: new WorldSounds(new Mixer(context.asContext), bank, () => 0.5) };
}
const hearing = (x: number, over: Partial<Hearing> = {}): Hearing => ({ ear: { x, y: 0 }, viewX: x, halfView: 320, pan: 0.6, isWall: () => false, ...over });
const sound = (props: Partial<SoundProps>, over: Partial<WorldSound> = {}): WorldSound => ({ key: "m/a", props: { ...DEFAULT_SOUND, sound: "fire", inner: 1, outer: 5, offsetY: 0, ...props }, x: 0, y: 0, field: null, playing: true, starts: 0, ...over });

describe("a sound with a place", () => {
  it("gets louder and comes from its side as one walks up to it", async () => {
    const { context, world } = await make();
    world.update([sound({})], hearing(-96));
    expect(context.last("fire")).toMatchObject({ loop: true, volume: 0.25 });
    expect(context.last("fire").pan).toBeCloseTo(0.18);
    world.update([sound({})], hearing(20));
    expect(context.sources).toHaveLength(1);
    expect(context.last("fire").volume).toBe(1);
    expect(context.last("fire").pan).toBeLessThan(0);
  });

  it("is silent out of reach and comes back where it would be by then", async () => {
    const { context, world } = await make();
    world.update([sound({})], hearing(0));
    world.update([sound({})], hearing(999));
    context.advance(5);
    expect(context.heard).toEqual([]);
    world.update([sound({})], hearing(0));
    expect(context.last("fire").offset).toBeCloseTo(1); // 5 s into a loop of 4
  });

  it("is muffled and quieter behind a wall, unless walls do not matter to it", async () => {
    const { context, world } = await make();
    const wall = hearing(96, { isWall: (x) => x >= 32 && x < 64 });
    world.update([sound({}), sound({ walls: false }, { key: "m/b" })], wall);
    const [behind, open] = context.sources;
    expect([behind.cutoff, open.cutoff]).toEqual([expect.closeTo(500), 20000]);
    expect(behind.volume).toBeCloseTo(open.volume * 0.45);
  });

  it("an area is full inside and fades from its nearest edge", async () => {
    const { context, world } = await make();
    const river = sound({ from: "area" }, { field: { rects: [{ left: -200, top: -32, right: 200, bottom: 32 }], shapes: [] } });
    world.update([river], hearing(150));
    expect(context.last("fire")).toMatchObject({ volume: 1, pan: 0 });
    world.update([river], hearing(200 + 96));
    expect(context.last("fire").volume).toBe(0.25);
  });

  it("times its own volume and the sound's", async () => {
    const { context, world } = await make();
    world.update([sound({ sound: "quiet", volume: 0.5 })], hearing(0));
    expect(context.last("quiet").volume).toBe(0.25);
  });

  it("stops when it is switched off, fades when its node is gone", async () => {
    const { context, world } = await make();
    world.update([sound({})], hearing(0));
    world.update([sound({}, { playing: false })], hearing(0));
    context.advance(0.2);
    expect(context.heard).toEqual([]);
    world.update([sound({})], hearing(0));
    world.update([], hearing(0));
    expect(context.heard).toEqual(["fire"]);
    context.advance(0.4);
    expect(context.heard).toEqual([]);
  });

  it("goes on when its map becomes the running one", async () => {
    const { context, world } = await make();
    world.update([sound({}, { key: "next/a", x: 640 })], hearing(620));
    world.update([sound({}, { key: "next/a", x: 0 })], hearing(-20));
    expect(context.sources).toHaveLength(1);
  });
});

describe("again and again, and once", () => {
  it("rests between two calls, a little longer at random", async () => {
    const { context, world } = await make();
    const bird = sound({ sound: "bird", mode: "repeat", wait: 4, waitVary: 2 });
    const times: number[] = [];
    for (let i = 0; i < 120; i++) {
      const before = context.sources.length;
      world.update([bird], hearing(0));
      if (context.sources.length > before) times.push(context.currentTime);
      context.advance(0.125);
    }
    expect(times).toEqual([2, 8, 14]); // half the pause first, then 1 s of song + 4 s + half of 2 s
  });

  it("once per start", async () => {
    const { context, world } = await make();
    const once = (starts: number) => sound({ sound: "bird", mode: "once" }, { starts });
    for (let i = 0; i < 30; i++) {
      world.update([once(0)], hearing(0));
      context.advance(0.1);
    }
    expect(context.sources).toHaveLength(1);
    world.update([once(1)], hearing(0));
    world.update([once(1)], hearing(0));
    expect(context.sources).toHaveLength(2);
  });
});

describe("many at once", () => {
  it("only the loudest are heard", async () => {
    const { context, world } = await make();
    const fires = Array.from({ length: MAX_WORLD_VOICES + 5 }, (_, i) => sound({}, { key: `m/${i}`, x: 40 + i * 4 }));
    world.update(fires, hearing(0));
    expect(world.voices).toBe(MAX_WORLD_VOICES);
    expect(context.heard).toHaveLength(MAX_WORLD_VOICES);
  });

  it("one that does not exist is said once", async () => {
    const { sounds, world } = await make();
    for (let i = 0; i < 3; i++) {
      world.update([sound({ sound: "nope" }), sound({ sound: "" }, { key: "m/c" })], hearing(0));
      await settle();
    }
    expect(sounds.warnings).toHaveLength(1);
  });
});
