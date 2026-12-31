import { describe, expect, it } from "vitest";
import { FakeContext, type FakeParam, type FakeNode } from "@/test/fakeAudio";
import { cutoffFor, echoImpulse, Mixer, sliderGain } from "./mixer";

const buffer = (name: string, duration = 1) => ({ name, duration }) as unknown as AudioBuffer;
const gainOf = (node: FakeNode) => (node as unknown as { gain: FakeParam }).gain.value;
function make() {
  const context = new FakeContext();
  return { context, mixer: new Mixer(context.asContext) };
}

describe("the way of a sound", () => {
  it("one with a place goes through its wall filter, volume, side and group; the menu's miss the tone filter", () => {
    const { context, mixer } = make();
    mixer.play(buffer("a"), { bus: "sounds", placed: true, volume: 0.5, pan: -0.3 });
    mixer.play(buffer("b"), { bus: "ui" });
    mixer.play(buffer("c"), { bus: "music" });
    expect(context.last("a").chain.map((n) => n.kind)).toEqual(["filter", "gain", "panner", "gain", "filter", "gain", "limiter", "destination"]);
    expect(context.last("b").chain.map((n) => n.kind)).toEqual(["gain", "gain", "gain", "limiter", "destination"]);
    expect(context.last("c").chain.map((n) => n.kind)).toEqual(["gain", "gain", "gain", "filter", "gain", "limiter", "destination"]);
    expect([context.last("a").volume, context.last("a").pan]).toEqual([0.5, -0.3]);
  });

  it("volumes follow the ear, for each group and for all", () => {
    const { context, mixer } = make();
    mixer.play(buffer("a"), { bus: "sounds" });
    mixer.setVolume("sounds", 0.5);
    mixer.setVolume("master", 0);
    const gains = context.last("a").chain.filter((n) => n.kind === "gain").map(gainOf);
    expect(gains).toEqual([1, 0.25, 0]);
    expect([sliderGain(0), sliderGain(1), sliderGain(7)]).toEqual([0, 1, 1]);
  });

  it("music is ducked, sounds are not", () => {
    const { context, mixer } = make();
    mixer.play(buffer("m"), { bus: "music" });
    mixer.play(buffer("s"), { bus: "sounds" });
    mixer.duck(0.4);
    expect(context.last("m").chain.filter((n) => n.kind === "gain").map(gainOf)).toEqual([1, 1, 0.4, 1]);
    expect(context.last("s").chain.filter((n) => n.kind === "gain").map(gainOf)).toEqual([1, 1, 1]);
  });
});

describe("a voice", () => {
  it("ends by itself, and says so once", async () => {
    const { context, mixer } = make();
    const voice = mixer.play(buffer("a", 2), { bus: "sounds" });
    context.advance(1);
    expect(voice.playing).toBe(true);
    context.advance(1);
    expect(voice.playing).toBe(false);
    await voice.done;
  });

  it("stops with a fade, and changes nothing after that", () => {
    const { context, mixer } = make();
    const voice = mixer.play(buffer("a", 9), { bus: "sounds", placed: true });
    voice.stop(500);
    voice.volume = 1;
    expect(context.last("a").volume).toBe(0);
    context.advance(0.4);
    expect(context.heard).toEqual(["a"]);
    context.advance(0.2);
    expect(context.heard).toEqual([]);
  });

  it("loops inside its points; an end past the file is the end of the file", () => {
    const { context, mixer } = make();
    mixer.play(buffer("a", 10), { bus: "music", loop: { start: 2, end: 8 } });
    mixer.play(buffer("b", 10), { bus: "music", loop: { start: 0, end: 0 } });
    mixer.play(buffer("c", 10), { bus: "music", loop: { start: 0, end: 12 } });
    expect(["a", "b", "c"].map((n) => [context.last(n).loopStart, context.last(n).loopEnd])).toEqual([[2, 8], [0, 10], [0, 10]]);
  });
});

describe("the filters", () => {
  it("close evenly for the ear", () => {
    expect(cutoffFor(0, 500)).toBe(20000);
    expect(cutoffFor(1, 500)).toBeCloseTo(500);
    expect(cutoffFor(0.5, 500)).toBeCloseTo(Math.sqrt(20000 * 500));
  });
});

describe("the echo", () => {
  it("dies away, its two sides differ, and comes after its delay", () => {
    const context = new FakeContext();
    let seed = 1;
    const impulse = echoImpulse(context.asContext, "cave", () => (seed = (seed * 16807) % 2147483647) / 2147483647);
    const [left, right] = [impulse.getChannelData(0), impulse.getChannelData(1)];
    const power = (d: Float32Array, from: number, to: number) => d.slice(from, to).reduce((sum, v) => sum + v * v, 0);
    expect(impulse.duration).toBeGreaterThan(2.8);
    expect(left[0]).toBe(0);
    expect(power(left, 0, 60)).toBeGreaterThan(20 * power(left, 120, 180));
    expect([...left]).not.toEqual([...right]);
  });

  it("is on the sounds and voices only, and another room fades over to the second echo", () => {
    const { mixer } = make();
    const slots = (mixer as unknown as { slots: { send: FakeNode; convolver: { buffer: unknown } }[] }).slots;
    const sends = () => slots.map((s) => gainOf(s.send));
    mixer.echo("cave", 0.6);
    expect(sends()).toEqual([0, 0.6]);
    mixer.echo("hall", 0.3);
    expect(sends()).toEqual([0.3, 0]);
    mixer.echo("none", 1);
    expect(sends()).toEqual([0, 0]);
    expect(slots[0].convolver.buffer).not.toBe(slots[1].convolver.buffer);
  });
});
