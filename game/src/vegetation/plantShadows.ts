// The shadows of plants (docs/vegetation.md "Shadows"), for the light renderer: an outline plant is an upright picture like a tree
// with a Shadow Body, a spot plant has a soft oval under its foot. They stand still while the plants sway.
import type { ScatterField } from "@shared/scatter/field.ts";
import type { ScatterMesh } from "@shared/scatter/renderer.ts";
import type { LightPicture } from "@shared/light/frame.ts";
import type { ShadowOval } from "@shared/engine/shadowBody.ts";
import { stripAt } from "@shared/scatter/field.ts";

export interface PlantShadow {
  /** Where the plant is in the draw order. */
  depth: number;
  picture?: LightPicture;
  oval?: ShadowOval;
}

/** One node gives no more than this many: each costs as much as a tree (a whole lawn of outlines would). */
export const PLANT_SHADOWS_MAX = 400;
const SPOT = { darkness: 0.35, softness: 0.6 };

/** `view` is in the node's own map pixels, what comes out in those of the map being played. */
export function plantShadows(field: ScatterField, mesh: Pick<ScatterMesh, "atlas" | "texture">, view: { x: number; y: number; width: number; height: number }, offset: { x: number; y: number }, depthOf: (strip: number) => number): PlantShadow[] {
  const out: PlantShadow[] = [];
  const { first, last } = field.stripsIn(view);
  if (last < first) return out;
  const { width: tw, height: th } = mesh.atlas;
  for (const p of field.plantsOn(first, last)) {
    const { shadow } = field.recipe.plants[p.kind];
    const at = mesh.atlas.places[p.kind];
    if (shadow === "none" || !at) continue;
    const half = (at.w * p.scale) / 2;
    if (p.x + half < view.x || p.x - half > view.x + view.width) continue;
    const x = p.x + offset.x;
    const y = p.y + offset.y;
    const depth = depthOf(stripAt(p.y));
    if (shadow === "spot") out.push({ depth, oval: { x, y: y - 1, rx: half * 0.8, ry: Math.max(2, half * 0.3), ...SPOT } });
    else {
      const [u0, u1] = p.flip ? [at.x + at.w, at.x] : [at.x, at.x + at.w];
      out.push({
        depth,
        picture: { texture: mesh.texture, uv: [u0 / tw, at.y / th, u1 / tw, (at.y + at.h) / th], left: x - half, right: x + half, top: y - at.h * p.scale, bottom: y, foot: y, casts: true },
      });
    }
    if (out.length >= PLANT_SHADOWS_MAX) break;
  }
  return out;
}
