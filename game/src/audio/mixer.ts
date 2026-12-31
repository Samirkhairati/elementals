// The game's mixing desk, on the browser's Web Audio (docs/audio.md "The mixer"):
//
//   sound -> [wall filter] -> volume -> left / right -> its group ─┬─> (music, ambience: quieter in a dialogue) ─> tone -> master -> limiter
//                                                                 └─> (sounds, voices) echo ─────────────────────^
//   the menu's own sounds go straight to the master: the tone filter (muffled in the menu, under water) does not touch them.
//
// Every value glides to its new one: a jump would click. Knows nothing of the game; GameAudio drives it. It also runs on an
// OfflineAudioContext, which is how what it plays can be measured.

import { ECHOES, type EchoKind, type SoundGroup } from "@shared/audio.ts";
import { WALL_CUTOFF_HZ } from "@shared/engine/sound.ts";

export type Bus = SoundGroup | "ui";

/** Seconds a glide takes to cover most of its way. */
const GLIDE = 0.04;
const TONE_GLIDE = 0.12;
const DUCK_IN = 0.08;
const DUCK_OUT = 0.35;
/** The filters when they do nothing, and the tone filter when it does the most. */
const OPEN_HZ = 20000;
const MUFFLED_HZ = 320;
/** Ends of sounds cut off at once are faded this long (seconds). */
export const CUT = 0.02;

/** Loudness is heard on a curve: half way on a volume slider sounds half as loud. */
export const sliderGain = (v: number): number => Math.max(0, Math.min(1, v)) ** 2;

/** From open (0) to `end` Hz (1), even steps for the ear. */
export const cutoffFor = (amount: number, end: number): number => OPEN_HZ * (end / OPEN_HZ) ** Math.max(0, Math.min(1, amount));

export interface VoiceOptions {
  bus: Bus;
  volume?: number;
  /** Playing speed: 2 = an octave higher. */
  rate?: number;
  loop?: { start: number; end: number } | null;
  /** Where in the file it begins (seconds). */
  offset?: number;
  /** Seconds until it is at its volume. */
  fadeIn?: number;
  /** It has a place: `pan` and `wall` may be set. */
  placed?: boolean;
  pan?: number;
  wall?: number;
}

/** One sound that is playing. */
export class Voice {
  /** Resolves when it ended or was stopped. */
  readonly done: Promise<void>;
  playing = true;
  private readonly source: AudioBufferSourceNode;
  private readonly level: GainNode;
  private readonly panner: StereoPannerNode | null = null;
  private readonly filter: BiquadFilterNode | null = null;
  private readonly context: BaseAudioContext;
  private readonly last = new Map<AudioParam, number>();
  private finish: () => void = () => {};

  constructor(context: BaseAudioContext, target: AudioNode, buffer: AudioBuffer, options: VoiceOptions) {
    this.context = context;
    this.done = new Promise((resolve) => (this.finish = resolve));
    const now = context.currentTime;
    const source = (this.source = context.createBufferSource());
    source.buffer = buffer;
    source.playbackRate.value = options.rate ?? 1;
    if (options.loop) {
      source.loop = true;
      source.loopStart = options.loop.start;
      source.loopEnd = options.loop.end > 0 ? Math.min(options.loop.end, buffer.duration) : buffer.duration;
    }
    const level = (this.level = context.createGain());
    const volume = options.volume ?? 1;
    if (options.fadeIn) {
      level.gain.setValueAtTime(0, now);
      level.gain.linearRampToValueAtTime(volume, now + options.fadeIn);
    } else level.gain.value = volume;
    this.last.set(level.gain, volume);
    let node: AudioNode = source;
    if (options.placed) {
      this.filter = context.createBiquadFilter();
      this.filter.type = "lowpass";
      this.filter.frequency.value = cutoffFor(options.wall ?? 0, WALL_CUTOFF_HZ);
      node = node.connect(this.filter);
    }
    node = node.connect(level);
    if (options.placed) {
      this.panner = context.createStereoPanner();
      this.panner.pan.value = options.pan ?? 0;
      node = node.connect(this.panner);
    }
    node.connect(target);
    source.onended = () => this.end(node);
    const offset = Math.max(0, options.offset ?? 0);
    source.start(0, offset % Math.max(buffer.duration, 0.001));
  }

  set volume(v: number) {
    this.glide(this.level.gain, v, GLIDE);
  }

  set pan(v: number) {
    if (this.panner) this.glide(this.panner.pan, v, GLIDE);
  }

  /** 0 = nothing in the way, 1 = behind walls. */
  set wall(v: number) {
    if (this.filter) this.glide(this.filter.frequency, cutoffFor(v, WALL_CUTOFF_HZ), TONE_GLIDE);
  }

  /** Fades out over `ms` and ends. */
  stop(ms = 0): void {
    if (!this.playing) return;
    this.playing = false;
    const seconds = Math.max(CUT, ms / 1000);
    const now = this.context.currentTime;
    const { gain } = this.level;
    const from = gain.value;
    gain.cancelScheduledValues(now);
    gain.setValueAtTime(from, now);
    gain.linearRampToValueAtTime(0, now + seconds);
    this.source.stop(now + seconds + 0.01);
    this.finish();
  }

  private glide(param: AudioParam, to: number, seconds: number): void {
    if (!this.playing || Math.abs((this.last.get(param) ?? Number.NaN) - to) < 0.0005) return;
    this.last.set(param, to);
    param.setTargetAtTime(to, this.context.currentTime, seconds);
  }

  private end(last: AudioNode): void {
    this.playing = false;
    last.disconnect();
    this.finish();
  }
}

/** The ring of a room: noise that dies away, its high tones first. Two different sides, so it is all around. */
export function echoImpulse(context: BaseAudioContext, kind: Exclude<EchoKind, "none">, random: () => number = Math.random): AudioBuffer {
  const { seconds, damping, delay } = ECHOES[kind];
  const rate = context.sampleRate;
  const length = Math.ceil((seconds + delay) * rate);
  const buffer = context.createBuffer(2, length, rate);
  const start = Math.floor(delay * rate);
  for (let c = 0; c < 2; c++) {
    const data = buffer.getChannelData(c);
    let smooth = 0;
    for (let i = start; i < length; i++) {
      const t = (i - start) / (length - start);
      // a one-pole low-pass that closes as it rings
      const open = 1 - damping * Math.sqrt(t) * 0.97;
      smooth += ((random() * 2 - 1) - smooth) * open;
      data[i] = smooth * Math.exp(-6 * t);
    }
  }
  return buffer;
}

interface EchoSlot {
  convolver: ConvolverNode;
  send: GainNode;
}

export class Mixer {
  readonly context: BaseAudioContext;
  private readonly master: GainNode;
  private readonly duckGain: GainNode;
  private readonly tone: BiquadFilterNode;
  private readonly buses: Record<Bus, GainNode>;
  /** Two echoes, so one fades out while the next fades in. */
  private readonly slots: [EchoSlot, EchoSlot];
  private slot = 0;
  private echoKind: EchoKind = "none";
  private echoAmount = 0;
  private readonly impulses = new Map<EchoKind, AudioBuffer>();
  private readonly set = new Map<AudioParam, number>();

  constructor(context: BaseAudioContext) {
    this.context = context;
    const limiter = context.createDynamicsCompressor();
    limiter.threshold.value = -6;
    limiter.knee.value = 6;
    limiter.ratio.value = 12;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.2;
    limiter.connect(context.destination);
    this.master = context.createGain();
    this.master.connect(limiter);
    this.tone = context.createBiquadFilter();
    this.tone.type = "lowpass";
    this.tone.frequency.value = OPEN_HZ;
    this.tone.connect(this.master);
    this.duckGain = context.createGain();
    this.duckGain.connect(this.tone);
    const bus = (to: AudioNode) => {
      const gain = context.createGain();
      gain.connect(to);
      return gain;
    };
    this.buses = { music: bus(this.duckGain), ambience: bus(this.duckGain), sounds: bus(this.tone), voices: bus(this.tone), ui: bus(this.master) };
    const slot = (): EchoSlot => {
      const convolver = context.createConvolver();
      const send = context.createGain();
      send.gain.value = 0;
      this.buses.sounds.connect(send);
      this.buses.voices.connect(send);
      send.connect(convolver);
      convolver.connect(this.tone);
      return { convolver, send };
    };
    this.slots = [slot(), slot()];
  }

  play(buffer: AudioBuffer, options: VoiceOptions): Voice {
    return new Voice(this.context, this.buses[options.bus], buffer, options);
  }

  /** `v`: a slider's 0..1. The menu's sounds go with the sounds. */
  setVolume(what: SoundGroup | "master", v: number): void {
    const gain = sliderGain(v);
    if (what === "master") return this.glide(this.master.gain, gain, GLIDE);
    this.glide(this.buses[what].gain, gain, GLIDE);
    if (what === "sounds") this.glide(this.buses.ui.gain, gain, GLIDE);
  }

  /** Music and ambience at this share of their volume. */
  duck(to: number): void {
    const { gain } = this.duckGain;
    this.glide(gain, to, to < (this.set.get(gain) ?? 1) ? DUCK_IN : DUCK_OUT);
  }

  /** 0 = clear, 1 = under water. */
  muffle(amount: number): void {
    this.glide(this.tone.frequency, cutoffFor(amount, MUFFLED_HZ), TONE_GLIDE);
  }

  echo(kind: EchoKind, amount: number): void {
    const to = kind === "none" ? 0 : Math.max(0, Math.min(1, amount));
    if (kind === this.echoKind && to === this.echoAmount) return;
    if (kind !== this.echoKind && kind !== "none") {
      this.glide(this.slots[this.slot].send.gain, 0, 0.3);
      this.slot = 1 - this.slot;
      let impulse = this.impulses.get(kind);
      if (!impulse) this.impulses.set(kind, (impulse = echoImpulse(this.context, kind)));
      this.slots[this.slot].convolver.buffer = impulse;
    }
    this.echoKind = kind;
    this.echoAmount = to;
    this.glide(this.slots[this.slot].send.gain, to, 0.3);
  }

  destroy(): void {
    this.glide(this.master.gain, 0, 0.01);
    this.master.disconnect();
  }

  private glide(param: AudioParam, to: number, seconds: number): void {
    if (Math.abs((this.set.get(param) ?? param.value) - to) < 0.0005) return;
    this.set.set(param, to);
    param.setTargetAtTime(to, this.context.currentTime, seconds);
  }
}
