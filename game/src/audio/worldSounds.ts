// The Sound components of the running map and of the maps around it (docs/audio.md "Sounds in the world"): each frame every
// one gets its loudness, side and walls from where the player stands. One out of reach does not play, and comes back where it
// would be by then. They are known by map and node id, so one goes on when the player walks over into its map.

import type { SoundProps } from "@shared/engine/types.ts";
import { loudnessAt, nearestInField, panAt, wallBetween, WALL_LOUDNESS, type SoundField, type SoundPoint } from "@shared/engine/sound.ts";
import type { Mixer, Voice } from "./mixer";
import type { SoundBank } from "./soundBank";

const TILE = 32;
/** This many are heard at once: the loudest. */
export const MAX_WORLD_VOICES = 16;
/** How long one that is gone (its node destroyed, the map left) fades. */
const GONE_MS = 300;
/** Below this it is silence. */
const SILENT = 0.002;

export interface WorldSound {
  /** `<map>/<node id>`. */
  key: string;
  props: Readonly<SoundProps>;
  /** The node's anchor, in pixels of the current map. */
  x: number;
  y: number;
  /** `from: 'area'`: where it sounds, from the anchor. */
  field: SoundField | null;
  playing: boolean;
  starts: number;
}

export interface Hearing {
  ear: SoundPoint;
  /** The middle of the view and half its width, in map pixels: which side a sound is on. */
  viewX: number;
  halfView: number;
  /** Game Settings › Sound › Left and right. */
  pan: number;
  isWall(x: number, y: number): boolean;
}

export interface Placed {
  volume: number;
  pan: number;
  wall: number;
}

/** How something at `at` is heard. */
export function placeSound(at: SoundPoint, hearing: Hearing, reach: { inner: number; outer: number; walls: boolean }): Placed {
  const loud = loudnessAt(Math.hypot(at.x - hearing.ear.x, at.y - hearing.ear.y), reach.inner * TILE, reach.outer * TILE);
  const wall = reach.walls && loud > 0 ? wallBetween(at, hearing.ear, hearing.isWall) : 0;
  return { volume: loud * (1 - wall * (1 - WALL_LOUDNESS)), pan: panAt(at.x - hearing.viewX, hearing.halfView, hearing.pan), wall };
}

interface Playing {
  voice: Voice | null;
  /** When it began (the audio clock): a loop that comes back is where it would be. */
  since: number;
  /** `repeat`: when it plays next. */
  next: number;
  /** `once`: the start it has played. */
  played: number;
}

export class WorldSounds {
  private readonly mixer: Mixer;
  private readonly bank: SoundBank;
  private readonly random: () => number;
  private readonly known = new Map<string, Playing>();

  constructor(mixer: Mixer, bank: SoundBank, random: () => number = Math.random) {
    this.mixer = mixer;
    this.bank = bank;
    this.random = random;
  }

  /** How many are heard now. */
  get voices(): number {
    return [...this.known.values()].filter((k) => k.voice?.playing).length;
  }

  update(sounds: readonly WorldSound[], hearing: Hearing): void {
    const heard = sounds.flatMap((sound) => {
      const entry = this.bank.entry(sound.props.sound);
      if (!entry) {
        if (sound.props.sound !== "") void this.bank.load(sound.props.sound); // says once that it is missing
        return [];
      }
      const { props } = sound;
      const from = { x: hearing.ear.x - sound.x, y: hearing.ear.y - sound.y };
      const near = props.from === "area" ? sound.field && nearestInField(sound.field, from) : { x: props.offsetX, y: props.offsetY };
      const placed = near ? placeSound({ x: sound.x + near.x, y: sound.y + near.y }, hearing, props) : { volume: 0, pan: 0, wall: 0 };
      return [{ sound, entry, placed: { ...placed, volume: sound.playing ? placed.volume * props.volume * entry.volume : 0 } }];
    });
    const limit = heard.length <= MAX_WORLD_VOICES ? 0 : heard.map((h) => h.placed.volume).sort((a, b) => b - a)[MAX_WORLD_VOICES - 1];

    const now = this.mixer.context.currentTime;
    const present = new Set<string>();
    for (const { sound, entry, placed } of heard) {
      present.add(sound.key);
      let state = this.known.get(sound.key);
      if (!state) {
        // The first call of a bird comes at some moment of its pause, not when the map is entered.
        state = { voice: null, since: now, next: now + this.random() * sound.props.wait, played: 0 };
        this.known.set(sound.key, state);
      }
      const audible = placed.volume > SILENT && placed.volume >= limit;
      if (state.voice && !state.voice.playing) state.voice = null;
      if (state.voice) {
        if (!sound.playing || (!audible && sound.props.mode === "loop")) {
          state.voice.stop(80);
          state.voice = null;
        } else {
          state.voice.volume = placed.volume;
          state.voice.pan = placed.pan;
          state.voice.wall = placed.wall;
        }
        continue;
      }
      if (!sound.playing) {
        state.since = now;
        continue;
      }
      if (sound.props.mode === "loop") {
        if (audible) this.start(state, sound, placed, true);
        continue;
      }
      if (sound.props.mode === "once") {
        if (state.played > sound.starts) continue;
        // Out of earshot it is over as well, but one that is still loading is waited for.
        if (audible && !this.start(state, sound, placed, false)) continue;
        state.played = sound.starts + 1;
        continue;
      }
      if (now < state.next) continue;
      if (audible && !this.start(state, sound, placed, false)) continue;
      const length = this.bank.ready(entry.id)?.duration ?? 0;
      state.next = now + length + sound.props.wait + this.random() * sound.props.waitVary;
    }

    for (const [key, state] of this.known) {
      if (present.has(key)) continue;
      state.voice?.stop(GONE_MS);
      this.known.delete(key);
    }
  }

  /** False while it is not loaded. */
  private start(state: Playing, sound: WorldSound, placed: Placed, loop: boolean): boolean {
    const id = sound.props.sound;
    const entry = this.bank.entry(id);
    const buffer = this.bank.ready(id);
    if (!entry || !buffer) {
      void this.bank.load(id);
      return false;
    }
    const at = this.mixer.context.currentTime - state.since;
    const end = entry.loopEnd || buffer.duration;
    const offset = !loop ? 0 : at < end ? at : entry.loopStart + ((at - entry.loopStart) % (end - entry.loopStart));
    state.voice = this.mixer.play(buffer, {
      bus: entry.group,
      loop: loop ? { start: entry.loopStart, end: entry.loopEnd } : null,
      offset,
      // a loop walked up to swells; a call is there at once
      fadeIn: loop ? 0.15 : 0,
      placed: true,
      rate: loop ? 1 : 1 + (this.random() * 2 - 1) * entry.pitchVary,
      ...placed,
    });
    return true;
  }

  destroy(): void {
    for (const { voice } of this.known.values()) voice?.stop(0);
    this.known.clear();
  }
}
