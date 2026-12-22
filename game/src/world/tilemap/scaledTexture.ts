// A tileset picture whose atlas tiles are smaller than the 32 px cell (16 px art, docs/tilesets.md) is drawn bigger: the
// exported map lists it in 32 px tiles with `scaleX` / `scaleY` (shared/tileExport.ts), and the game makes one scaled
// copy of its texture, nearest-neighbour, the first time a map needs it.

import { finiteOr, isRecord, tiledProps } from "@/world/tiledRaw";

/** A tileset's scale from its Tiled properties (1 x 1 without). */
export function tilesetScale(properties: unknown): { x: number; y: number } {
  const out = { x: 1, y: 1 };
  if (!Array.isArray(properties)) return out;
  for (const p of properties) {
    if (!isRecord(p)) continue;
    if (p.name === "scaleX") out.x = Math.max(0.01, finiteOr(p.value, 1));
    if (p.name === "scaleY") out.y = Math.max(0.01, finiteOr(p.value, 1));
  }
  return out;
}

/** The tileset whose picture an exported tileset uses: its `texture` property (an entry for smaller cells, `name@16`), else itself. */
export function tilesetTexture(ts: { name?: unknown; properties?: unknown }): string {
  const texture = tiledProps(ts).texture;
  return typeof texture === "string" && texture !== "" ? texture : String(ts.name ?? "");
}

export const scaledTextureKey = (key: string, sx: number, sy: number): string => (sx === 1 && sy === 1 ? key : `${key}@${sx}x${sy}`);

/** What the scaling needs from Phaser's texture manager (faked in tests). */
export interface TexturesLike {
  exists(key: string): boolean;
  get(key: string): { getSourceImage(): unknown };
  createCanvas(key: string, width: number, height: number): { getContext(): CanvasRenderingContext2D; refresh(): unknown } | null;
}

/** The key of `key`'s texture scaled by `sx, sy` (made once); `key` itself at 1 x 1 or when it is not loaded. */
export function scaledTexture(textures: TexturesLike, key: string, sx: number, sy: number): string {
  const scaled = scaledTextureKey(key, sx, sy);
  if (scaled === key || textures.exists(scaled)) return scaled;
  if (!textures.exists(key)) return key;
  const source = textures.get(key).getSourceImage() as CanvasImageSource & { width: number; height: number };
  const w = Math.max(1, Math.round(source.width * sx));
  const h = Math.max(1, Math.round(source.height * sy));
  const canvas = textures.createCanvas(scaled, w, h);
  if (!canvas) return key;
  const ctx = canvas.getContext();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(source, 0, 0, w, h);
  canvas.refresh();
  return scaled;
}
