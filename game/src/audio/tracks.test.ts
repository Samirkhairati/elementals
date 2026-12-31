import { describe, expect, it } from "vitest";
import { FakeContext, fakeSounds, settle } from "@/test/fakeAudio";
import { Mixer } from "./mixer";
import { SoundBank } from "./soundBank";
import { TrackPlayer } from "./TrackPlayer";

const TRACKS = { "music/a": { seconds: 20, loopStart: 5, loopEnd: 15 }, "music/b": { seconds: 8 } };
function make() {
  const context = new FakeContext();
  const sounds = fakeSounds(TRACKS);
  const bank = new SoundBank(sounds.manifest, sounds.ports);
  return { context, bank, sounds, player: new TrackPlayer(new Mixer(context.asContext), bank, "music") };
}

describe("TrackPlayer", () => {
  it("plays an intro and then its loop, and the same track asked again goes on", async () => {
    const { context, player } = make();
    player.play("music/a", 500);
    await settle();
    context.advance(17);
    player.play("music/a", 500);
    await settle();
    expect(context.sources).toHaveLength(1);
    expect(context.last("music/a")).toMatchObject({ loop: true, loopStart: 5, loopEnd: 15, offset: 0 });
    expect(player.position).toBeCloseTo(7); // 17 s in: 15 to the end of the loop, 2 past its start
  });

  it("fades from one track to the next, and to silence", async () => {
    const { context, player } = make();
    player.play("music/a", 0);
    await settle();
    player.play("music/b", 1000);
    await settle();
    expect(context.heard).toEqual(["music/a", "music/b"]);
    context.advance(1.1);
    expect(context.heard).toEqual(["music/b"]);
    player.play("", 200);
    await settle();
    context.advance(0.3);
    expect(context.heard).toEqual([]);
  });

  it("a track that loads after another was asked for does not start", async () => {
    const { context, player } = make();
    player.play("music/a", 0);
    player.play("music/b", 0);
    await settle();
    expect(context.sources.map((s) => s.buffer?.name)).toEqual(["music/b"]);
  });

  it("goes on after a jingle where it was; another track asked for meanwhile begins at its start", async () => {
    const { context, player } = make();
    player.play("music/a", 0);
    await settle();
    context.advance(3);
    const resume = player.hold(0);
    context.advance(2);
    expect(context.heard).toEqual([]);
    resume(100);
    resume(100);
    await settle();
    expect(context.last("music/a").offset).toBeCloseTo(3);
    const again = player.hold(0);
    player.play("music/b", 0);
    await settle();
    expect(context.sources).toHaveLength(2);
    again(0);
    await settle();
    expect(context.last("music/b").offset).toBe(0);
  });

  it("two jingles at once: the music waits for both", async () => {
    const { context, player } = make();
    player.play("music/a", 0);
    await settle();
    const [one, two] = [player.hold(0), player.hold(0)];
    one(0);
    await settle();
    expect(context.sources).toHaveLength(1);
    two(0);
    await settle();
    expect(context.sources).toHaveLength(2);
  });
});

describe("SoundBank", () => {
  it("loads a sound once, says once that one is missing, and tries the next format", async () => {
    const context = new FakeContext();
    const s = fakeSounds({ a: { files: ["audio/a.ogg", "audio/a.mp3"] }, b: {} });
    const bank = new SoundBank(s.manifest, { ...s.ports, fetch: (url) => (url.endsWith("a.ogg") ? Promise.reject(new Error("404")) : s.ports.fetch(url)) });
    const [one, two] = await Promise.all([bank.load("a"), bank.load("a")]);
    expect(one).toBe(two);
    expect(s.fetched).toEqual(["audio/a.mp3"]);
    expect([await bank.load("x"), await bank.load("x")]).toEqual([null, null]);
    expect(s.warnings).toHaveLength(1);
    void context;
  });

  it("only fetches formats the browser plays", async () => {
    const s = fakeSounds({ a: { files: ["audio/a.ogg", "audio/a.mp3"] } });
    await new SoundBank(s.manifest, { ...s.ports, canPlay: (m) => m === "audio/mpeg" }).load("a");
    expect(s.fetched).toEqual(["audio/a.mp3"]);
  });

  it("keeps short sounds and the last long ones", async () => {
    const s = fakeSounds({ short: { seconds: 1 }, ...Object.fromEntries([1, 2, 3, 4, 5].map((n) => [`music/${n}`, { seconds: 60 }])) });
    const bank = new SoundBank(s.manifest, s.ports);
    for (const id of ["short", "music/1", "music/2", "music/3", "music/4"]) await bank.load(id);
    bank.ready("music/1");
    await bank.load("music/5");
    expect(["short", "music/1", "music/2", "music/3", "music/4", "music/5"].filter((id) => bank.ready(id))).toEqual(["short", "music/1", "music/3", "music/4", "music/5"]);
  });

  it("loads the small effects ahead, no music", async () => {
    const s = fakeSounds({ "sfx/a": {}, "sfx/big": { bytes: 1e6 }, "music/a": {} });
    await new SoundBank(s.manifest, s.ports).preload();
    expect(s.fetched).toEqual(["audio/sfx/a.ogg"]);
  });
});
