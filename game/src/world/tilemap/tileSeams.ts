// Tiles that meet without a line between them, at any zoom. A tile's edge seldom falls on a screen pixel, and two things go wrong
// then: the pixel on the edge reads the tileset just past the tile (a line in the colours of the tile beside it there, e.g. blue
// beside water), or the edges of two tiles that touch are rounded apart (a hairline of what is behind them, mostly black).
import * as Phaser from "phaser";

/** How far inside its own picture a quad reads, in texels: too little to see, more than the graphics card's rounding. */
const INSET = 1 / 64;
/** How much bigger a tile is drawn (a tile of 50 pixels by 0.05), so that its neighbours always overlap it. */
const GROW = 1 / 1024;

/** The corners of a quad (x, y four times over) moved out from its middle: neighbours that shared an edge overlap by a hair. */
export function grown(quad: readonly number[], by = GROW): number[] {
  const cx = (quad[0] + quad[4]) / 2;
  const cy = (quad[1] + quad[5]) / 2;
  return quad.map((v, i) => v + (v - (i % 2 ? cy : cx)) * by);
}

/** A stretch of a texture (0-1, either way round) pulled in by a hair at both ends. */
export function inset(from: number, to: number, size: number, by = INSET): [number, number] {
  const d = (Math.sign(to - from) * by) / size;
  return Math.abs(to - from) * size > 2 * by ? [from + d, to - d] : [from, to];
}

type Quad = [number, number, number, number, number, number, number, number];
type BatchQuad = (gameObject: unknown, ...rest: [...Quad, u0: number, v0: number, u1: number, v1: number, ...more: unknown[]]) => boolean;

/** Fixes both for every sprite and tile the game draws (WebGL): once, before the first scene draws. */
export function closeTileSeams(renderer: Phaser.Renderer.WebGL.WebGLRenderer): void {
  for (const pipeline of [renderer.pipelines.MULTI_PIPELINE, renderer.pipelines.MOBILE_PIPELINE]) {
    if (!pipeline) continue;
    const batchQuad = (pipeline.batchQuad as unknown as BatchQuad).bind(pipeline);
    const patched: BatchQuad = (object, x0, y0, x1, y1, x2, y2, x3, y3, u0, v0, u1, v1, ...more) => {
      const texture = more[5] as { width?: number; height?: number } | undefined;
      const [ua, ub] = texture?.width ? inset(u0, u1, texture.width) : [u0, u1];
      const [va, vb] = texture?.height ? inset(v0, v1, texture.height) : [v0, v1];
      const corners = [x0, y0, x1, y1, x2, y2, x3, y3];
      return batchQuad(object, ...((object instanceof Phaser.Tilemaps.TilemapLayer ? grown(corners) : corners) as Quad), ua, va, ub, vb, ...more);
    };
    pipeline.batchQuad = patched as unknown as typeof pipeline.batchQuad;
  }
}
