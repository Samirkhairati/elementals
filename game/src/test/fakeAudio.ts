// A stand-in for the browser's Web Audio in tests: nodes that remember what they are connected to, values that jump to where
// they glide, and a clock moved by hand (`advance`), which ends the sounds that are over.

import { readAudioManifest, type AudioManifest } from "@shared/audio.ts";
import type { SoundBankPorts } from "@/audio/soundBank";

export class FakeParam {
  value: number;
  constructor(value: number) {
    this.value = value;
  }
  setValueAtTime(v: number) {
    this.value = v;
  }
  linearRampToValueAtTime(v: number) {
    this.value = v;
  }
  setTargetAtTime(v: number) {
    this.value = v;
  }
  cancelScheduledValues() {}
}

export class FakeNode {
  readonly kind: string;
  readonly to: FakeNode[] = [];
  constructor(kind: string) {
    this.kind = kind;
  }
  connect(node: FakeNode) {
    this.to.push(node);
    return node;
  }
  disconnect() {
    this.to.length = 0;
  }
}

export interface FakeBuffer {
  name: string;
  duration: number;
}

export class FakeSource extends FakeNode {
  buffer: FakeBuffer | null = null;
  readonly playbackRate = new FakeParam(1);
  loop = false;
  loopStart = 0;
  loopEnd = 0;
  onended: (() => void) | null = null;
  offset = 0;
  endsAt = Infinity;
  ended = false;
  /** The volume, side and wall filter it was made with (they stay when the source is over). */
  chain: FakeNode[] = [];
  private readonly context: FakeContext;
  constructor(context: FakeContext) {
    super("source");
    this.context = context;
  }
  start(_when: number, offset: number) {
    this.offset = offset;
    this.context.sources.push(this);
    for (let node: FakeNode | undefined = this.to[0]; node; node = node.to[0]) this.chain.push(node);
    if (!this.loop) this.endsAt = this.context.currentTime + ((this.buffer?.duration ?? 0) - offset) / this.playbackRate.value;
  }
  stop(at: number) {
    this.endsAt = Math.min(this.endsAt, at);
  }
  get volume(): number {
    return (this.chain.find((n) => n.kind === "gain") as unknown as { gain: FakeParam }).gain.value;
  }
  get pan(): number | undefined {
    return (this.chain.find((n) => n.kind === "panner") as unknown as { pan: FakeParam } | undefined)?.pan.value;
  }
  /** The wall filter's frequency; undefined for a sound without a place. */
  get cutoff(): number | undefined {
    return this.chain[0].kind === "filter" ? (this.chain[0] as unknown as { frequency: FakeParam }).frequency.value : undefined;
  }
}

export class FakeContext {
  state = "running";
  currentTime = 0;
  readonly sampleRate = 100;
  readonly destination = new FakeNode("destination");
  readonly sources: FakeSource[] = [];

  createBufferSource() {
    return new FakeSource(this);
  }
  createGain() {
    return Object.assign(new FakeNode("gain"), { gain: new FakeParam(1) });
  }
  createStereoPanner() {
    return Object.assign(new FakeNode("panner"), { pan: new FakeParam(0) });
  }
  createBiquadFilter() {
    return Object.assign(new FakeNode("filter"), { type: "", frequency: new FakeParam(350), Q: new FakeParam(1) });
  }
  createDynamicsCompressor() {
    return Object.assign(new FakeNode("limiter"), { threshold: new FakeParam(0), knee: new FakeParam(0), ratio: new FakeParam(1), attack: new FakeParam(0), release: new FakeParam(0) });
  }
  createConvolver() {
    return Object.assign(new FakeNode("convolver"), { buffer: null as unknown });
  }
  createBuffer(channels: number, length: number, rate: number) {
    const data = Array.from({ length: channels }, () => new Float32Array(length));
    return { duration: length / rate, length, sampleRate: rate, numberOfChannels: channels, getChannelData: (c: number) => data[c] };
  }

  /** Moves the clock and ends what is over. */
  advance(seconds: number) {
    this.currentTime += seconds;
    for (const s of this.sources) {
      if (s.ended || s.endsAt > this.currentTime) continue;
      s.ended = true;
      s.onended?.();
    }
  }

  /** The names of what sounds now (a stopped one until its fade is over). */
  get heard(): string[] {
    return this.sources.filter((s) => !s.ended).map((s) => s.buffer?.name ?? "?");
  }

  last(name: string): FakeSource {
    const found = this.sources.findLast((s) => s.buffer?.name === name);
    if (!found) throw new Error(`"${name}" was not played (${this.sources.map((s) => s.buffer?.name).join(", ")})`);
    return found;
  }

  get asContext(): BaseAudioContext {
    return this as unknown as BaseAudioContext;
  }
}

export interface FakeSounds {
  manifest: AudioManifest;
  ports: SoundBankPorts;
  warnings: string[];
  fetched: string[];
}

/** Sounds by id with their length in seconds and what differs from the defaults. */
export function fakeSounds(sounds: Record<string, { seconds?: number } & Record<string, unknown>>, footsteps?: unknown): FakeSounds {
  const manifest = readAudioManifest({ sounds: Object.entries(sounds).map(([id, s]) => ({ id, files: [`audio/${id}.ogg`], bytes: 100, ...s })), footsteps });
  const warnings: string[] = [];
  const fetched: string[] = [];
  return {
    manifest,
    warnings,
    fetched,
    ports: {
      fetch: async (url) => {
        fetched.push(url);
        return new TextEncoder().encode(url).buffer as ArrayBuffer;
      },
      decode: async (data) => {
        const name = new TextDecoder().decode(data).replace(/^audio\//, "").replace(/\.[a-z0-9]+$/, "");
        return { name, duration: sounds[name]?.seconds ?? 1 } as unknown as AudioBuffer;
      },
      canPlay: () => true,
      warn: (m) => warnings.push(m),
    },
  };
}

/** Lets loading promises settle. */
export const settle = async (): Promise<void> => {
  for (let i = 0; i < 12; i++) await Promise.resolve();
};
