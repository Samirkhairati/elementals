// One track at a time (the music, the ambience): fades from one to the next, plays an intro once and then its loop, and can be
// held for a jingle and go on where it was.

import type { Mixer, Voice } from "./mixer";
import type { SoundBank } from "./soundBank";

export class TrackPlayer {
  /** The track asked for; '' = silence. */
  wanted = "";
  private readonly mixer: Mixer;
  private readonly bank: SoundBank;
  private readonly bus: "music" | "ambience";
  private voice: Voice | null = null;
  /** What `voice` plays, and when it would have begun at its start. */
  private playing = "";
  private began = 0;
  private holds = 0;
  /** Where the held track goes on. */
  private resumeAt: { track: string; at: number } | null = null;
  /** Counts requests: a track that loads too late does not start. */
  private request = 0;

  constructor(mixer: Mixer, bank: SoundBank, bus: "music" | "ambience") {
    this.mixer = mixer;
    this.bank = bank;
    this.bus = bus;
  }

  /** Fades over to a track; the one that plays already goes on. */
  play(track: string, fadeMs: number): void {
    if (track === this.wanted) return;
    this.wanted = track;
    this.resumeAt = null;
    if (this.holds === 0) void this.start(fadeMs, 0);
  }

  /** Seconds into the track, as the file counts them (inside the loop once it has begun to repeat). */
  get position(): number {
    const entry = this.bank.entry(this.playing);
    const buffer = this.bank.ready(this.playing);
    if (!this.voice || !entry || !buffer) return 0;
    const at = this.mixer.context.currentTime - this.began;
    const end = entry.loopEnd || buffer.duration;
    if (!entry.loop || at < end) return Math.min(at, buffer.duration);
    return entry.loopStart + ((at - entry.loopStart) % (end - entry.loopStart));
  }

  /** Quiet until the returned function is called; then it goes on where it was. */
  hold(fadeMs: number): (resumeFadeMs: number) => void {
    if (this.holds++ === 0) {
      this.resumeAt = this.voice?.playing ? { track: this.playing, at: this.position } : null;
      this.request++;
      this.silence(fadeMs);
    }
    let held = true;
    return (resumeFadeMs) => {
      if (!held) return;
      held = false;
      if (--this.holds > 0) return;
      const at = this.resumeAt?.track === this.wanted ? this.resumeAt.at : 0;
      this.resumeAt = null;
      void this.start(resumeFadeMs, at);
    };
  }

  private async start(fadeMs: number, at: number): Promise<void> {
    const request = ++this.request;
    const track = this.wanted;
    const buffer = track === "" ? null : await this.bank.load(track);
    if (request !== this.request) return;
    const over = this.voice?.playing ?? false;
    this.silence(fadeMs);
    const entry = this.bank.entry(track);
    if (!buffer || !entry) return;
    this.playing = track;
    this.began = this.mixer.context.currentTime - at;
    // Out of silence a track begins as it was made; over another one, or in its middle, it fades in.
    const fadeIn = over || at > 0 ? fadeMs / 1000 : 0;
    this.voice = this.mixer.play(buffer, { bus: this.bus, volume: entry.volume, loop: entry.loop ? { start: entry.loopStart, end: entry.loopEnd } : null, offset: at, fadeIn });
  }

  private silence(fadeMs: number): void {
    this.voice?.stop(fadeMs);
    this.voice = null;
    this.playing = "";
  }

  destroy(): void {
    this.request++;
    this.silence(0);
  }
}
