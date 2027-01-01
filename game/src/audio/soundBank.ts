// The sounds of data/audio.json: fetched and decoded when they are first needed, short ones kept, of the long ones (music,
// ambience) only the last few, because a decoded minute takes about 20 MB.

import type { AudioManifest, AudioManifestEntry } from "@shared/audio.ts";
import { audioMime } from "@shared/audio.ts";

/** Decoded sounds longer than this (seconds) are given up again. */
const LONG = 10;
const LONG_KEPT = 4;
/** Files up to this size (bytes) are loaded ahead. */
const SMALL = 64 * 1024;

export interface SoundBankPorts {
  fetch(url: string): Promise<ArrayBuffer>;
  decode(data: ArrayBuffer): Promise<AudioBuffer>;
  /** Whether the browser says it can play a type (`audio/ogg`). */
  canPlay(mime: string): boolean;
  warn(message: string): void;
}

export class SoundBank {
  private readonly entries: Map<string, AudioManifestEntry>;
  private readonly ports: SoundBankPorts;
  private readonly buffers = new Map<string, AudioBuffer>();
  private readonly loading = new Map<string, Promise<AudioBuffer | null>>();
  private readonly failed = new Set<string>();

  constructor(manifest: AudioManifest, ports: SoundBankPorts) {
    this.entries = new Map(manifest.sounds.map((s) => [s.id, s]));
    this.ports = ports;
  }

  entry(id: string): AudioManifestEntry | undefined {
    return this.entries.get(id);
  }

  /** The sound when it can be played this moment. */
  ready(id: string): AudioBuffer | undefined {
    const buffer = this.buffers.get(id);
    if (buffer) this.keep(id, buffer);
    return buffer;
  }

  /** Null (said once) when there is no such sound or it cannot be played. */
  async load(id: string): Promise<AudioBuffer | null> {
    const ready = this.ready(id);
    if (ready) return ready;
    if (this.failed.has(id)) return null;
    let loading = this.loading.get(id);
    if (!loading) {
      loading = this.read(id).finally(() => this.loading.delete(id));
      this.loading.set(id, loading);
    }
    return loading;
  }

  /** Loads the small effects one after the other, so the first door makes its sound in time. */
  async preload(): Promise<void> {
    for (const s of this.entries.values()) if (s.bytes <= SMALL && s.group !== "music" && s.group !== "ambience") await this.load(s.id);
  }

  private async read(id: string): Promise<AudioBuffer | null> {
    const entry = this.entries.get(id);
    if (!entry) return this.fail(id, `there is no sound "${id}" (Database › Audio; run npm run assets:sync)`);
    const playable = entry.files.filter((f) => this.ports.canPlay(audioMime(f)));
    // A browser may not know what it can play: then every file is tried.
    for (const file of playable.length > 0 ? playable : entry.files) {
      try {
        const buffer = await this.ports.decode(await this.ports.fetch(file));
        this.keep(id, buffer);
        return buffer;
      } catch {
        // the next format
      }
    }
    return this.fail(id, `"${id}" could not be loaded (${entry.files.join(", ")})`);
  }

  private fail(id: string, message: string): null {
    this.failed.add(id);
    this.ports.warn(`[Audio] ${message}`);
    return null;
  }

  /** The most recently used is last. */
  private keep(id: string, buffer: AudioBuffer): void {
    this.buffers.delete(id);
    this.buffers.set(id, buffer);
    const long = [...this.buffers].filter(([, b]) => b.duration > LONG);
    for (const [old] of long.slice(0, Math.max(0, long.length - LONG_KEPT))) this.buffers.delete(old);
  }
}
