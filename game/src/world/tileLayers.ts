// What the TileSet adds to a map's tile layers in the game (shared/tileExport.ts, docs/tilesets.md):
//   * animated tiles: the tileset's Tiled `tiles[].animation` (+ `animationMode=random`); Phaser does not play them, so
//     `AnimatedTiles` steps the painted tiles' index, frame-rate independent (the time, not the frame count, picks a frame);
//   * tints: the layer's `tileTints` (cell index -> #rrggbb), Godot's modulate of a tile or its alternative.

import { cellSeed } from "@shared/tileset.ts";
import { finiteOr, isRecord, tiledProps } from "./tiledRaw";

export interface TileAnimation {
  /** The gid shown by each frame. */
  frames: number[];
  /** How long each frame shows (ms). */
  durations: number[];
  total: number;
  /** Each cell starts on its own frame (Godot's random start times). */
  random: boolean;
}

/** The animated tiles of a raw map's tilesets, by the gid that is painted (the first frame). */
export function readTileAnimations(raw: unknown): Map<number, TileAnimation> {
  const out = new Map<number, TileAnimation>();
  const tilesets = isRecord(raw) && Array.isArray(raw.tilesets) ? raw.tilesets : [];
  for (const ts of tilesets) {
    if (!isRecord(ts) || !Array.isArray(ts.tiles)) continue;
    const first = finiteOr(ts.firstgid, 1);
    for (const tile of ts.tiles) {
      if (!isRecord(tile) || !Array.isArray(tile.animation) || typeof tile.id !== "number") continue;
      const frames: number[] = [];
      const durations: number[] = [];
      for (const f of tile.animation) {
        if (!isRecord(f) || typeof f.tileid !== "number") continue;
        frames.push(first + f.tileid);
        durations.push(Math.max(1, finiteOr(f.duration, 100)));
      }
      if (frames.length < 2) continue;
      out.set(first + tile.id, { frames, durations, total: durations.reduce((a, b) => a + b, 0), random: tiledProps(tile).animationMode === "random" });
    }
  }
  return out;
}

/** The gid an animation shows at `timeMs`; `seed` (the cell's) picks the starting frame in random mode. */
export function frameAt(anim: TileAnimation, timeMs: number, seed = 0): number {
  const start = anim.random ? anim.durations.slice(0, Math.abs(Math.floor(seed)) % anim.frames.length).reduce((a, b) => a + b, 0) : 0;
  let t = (((timeMs + start) % anim.total) + anim.total) % anim.total;
  for (let i = 0; i < anim.frames.length; i++) {
    if (t < anim.durations[i]) return anim.frames[i];
    t -= anim.durations[i];
  }
  return anim.frames[anim.frames.length - 1];
}

/** What is needed of a Phaser tile. */
export interface TileLike {
  index: number;
  x: number;
  y: number;
  tint: number;
}

/** What is needed of a Phaser tilemap layer. */
export interface TileLayerLike {
  layer: { data: (TileLike | null)[][] };
}

/** Plays a map's animated tiles. `track` each tile layer after it is made; `update(delta)` every frame; `clear()` on a map change. */
export class AnimatedTiles {
  private tiles: { tile: TileLike; anim: TileAnimation; seed: number }[] = [];
  private time = 0;

  get count(): number {
    return this.tiles.length;
  }

  track(layer: TileLayerLike, animations: Map<number, TileAnimation>): void {
    if (animations.size === 0) return;
    for (const row of layer.layer.data) {
      for (const tile of row) {
        const anim = tile && tile.index > 0 ? animations.get(tile.index) : undefined;
        if (tile && anim) this.tiles.push({ tile, anim, seed: cellSeed(tile.x, tile.y) });
      }
    }
    this.step();
  }

  update(delta: number): void {
    if (this.tiles.length === 0) return;
    this.time += delta;
    this.step();
  }

  clear(): void {
    this.tiles = [];
  }

  private step(): void {
    for (const t of this.tiles) {
      const gid = frameAt(t.anim, this.time, t.seed);
      if (t.tile.index !== gid) t.tile.index = gid;
    }
  }
}

/** Tints a layer's tiles from its `tileTints` property. */
export function applyTileTints(layer: TileLayerLike, properties: unknown, width: number): void {
  const raw = tiledProps({ properties }).tileTints;
  if (typeof raw !== "string") return;
  let tints: unknown;
  try {
    tints = JSON.parse(raw);
  } catch {
    return;
  }
  if (!isRecord(tints) || width <= 0) return;
  for (const [index, hex] of Object.entries(tints)) {
    const i = Number(index);
    if (typeof hex !== "string" || !/^#[0-9a-f]{6}$/i.test(hex) || !Number.isInteger(i)) continue;
    const tile = layer.layer.data[Math.floor(i / width)]?.[i % width];
    if (tile) tile.tint = parseInt(hex.slice(1), 16);
  }
}
