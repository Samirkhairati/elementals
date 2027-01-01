import { describe, expect, it } from "vitest";
import { ScatterField, stripAt } from "@shared/scatter/field.ts";
import { planAtlas } from "@shared/scatter/atlas.ts";
import { scatterArea } from "@shared/scatter/place.ts";
import { cleanRecipe, type PlantShadow } from "@shared/scatter/recipe.ts";
import { PLANT_SHADOWS_MAX, plantShadows } from "@shared/scatter/shadows.ts";

const texture = {} as WebGLTexture;
const everything = { x: 0, y: 0, width: 2000, height: 2000 };

function field(shadow: PlantShadow, tiles = 2, spacing = 32, flip = false) {
  const atlas = planAtlas([{ w: 16, h: 24 }]);
  const recipe = cleanRecipe({ plants: [{ id: "a", graphicId: "tree.png", shadow }], layout: "aligned", spacingX: spacing, spacingY: spacing, flip });
  return { field: new ScatterField(recipe, scatterArea(Array.from({ length: tiles }, (_, row) => [row, 0, tiles] as [number, number, number]), []), atlas.places), mesh: { atlas, texture } };
}

describe("plantShadows", () => {
  it("an outline plant is an upright picture that stands on its foot and throws a shadow", () => {
    const { field: f, mesh } = field("outline");
    const shadows = plantShadows(f, mesh, everything, { x: 100, y: 0 }, (strip) => strip / 1000);
    const plants = [...f.plantsOn(f.first, f.last)];
    expect(shadows).toHaveLength(plants.length);
    const p = plants[0];
    expect(shadows[0].depth).toBe(stripAt(p.y) / 1000);
    expect(shadows[0].picture).toMatchObject({ texture, casts: true, foot: p.y, bottom: p.y, left: p.x + 100 - 8 * p.scale, right: p.x + 100 + 8 * p.scale, top: p.y - 24 * p.scale });
  });

  it("a flipped plant's shadow is flipped too", () => {
    const { field: f, mesh } = field("outline", 6, 16, true);
    const plants = [...f.plantsOn(f.first, f.last)];
    const uv = plantShadows(f, mesh, everything, { x: 0, y: 0 }, () => 0).map((s) => s.picture!.uv);
    expect(new Set(plants.map((p) => p.flip)).size).toBe(2);
    plants.forEach((p, i) => expect(uv[i][0] > uv[i][2]).toBe(p.flip));
  });

  it("a spot plant has an oval under its foot, one without a shadow nothing", () => {
    const spot = field("spot");
    const [first] = plantShadows(spot.field, spot.mesh, everything, { x: 0, y: 0 }, () => 0);
    expect(first.picture).toBeUndefined();
    expect(first.oval!.rx).toBeGreaterThan(first.oval!.ry);
    const none = field("none");
    expect(plantShadows(none.field, none.mesh, everything, { x: 0, y: 0 }, () => 0)).toEqual([]);
  });

  it("only what the view asks for, and never too many", () => {
    const { field: f, mesh } = field("outline", 40, 16);
    expect(plantShadows(f, mesh, everything, { x: 0, y: 0 }, () => 0)).toHaveLength(PLANT_SHADOWS_MAX);
    const few = plantShadows(f, mesh, { x: 0, y: 0, width: 64, height: 64 }, { x: 0, y: 0 }, () => 0);
    expect(few.length).toBeLessThan(80);
    expect(few.every((s) => s.picture!.left <= 64)).toBe(true);
  });
});
