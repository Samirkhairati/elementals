import { describe, expect, it } from "vitest";
import { connectionsOf, type PlacedMap } from "@shared/mapGroups.ts";
import { crossingAt } from "./connectedMaps";

// town 20x15 at (0, 0); route east of it, 10 rows lower; cave above, offset 5 columns
const maps: PlacedMap[] = [
  { map: "town", group: "g", x: 0, y: 0, width: 20, height: 15 },
  { map: "route", group: "g", x: 20, y: 10, width: 10, height: 30 },
  { map: "cave", group: "g", x: 5, y: -8, width: 8, height: 8 },
];
const town = maps[0];
const links = connectionsOf(maps, "town");

describe("crossingAt", () => {
  it("leads a point past a connected edge into the neighbour's pixels", () => {
    // the tile just right of the town, row 12 (anchor = bottom-centre)
    const c = crossingAt(links, town, 20 * 32 + 16, 13 * 32, 32);
    expect(c).toEqual({ map: "route", x: 16, y: 3 * 32, dx: 20, dy: 10, side: "right" });
  });

  it("crosses upward into a map offset along the edge", () => {
    const c = crossingAt(links, town, 6 * 32 + 16, 0, 32);
    expect(c).toEqual({ map: "cave", x: 32 + 16, y: 8 * 32, dx: 5, dy: -8, side: "up" });
  });

  it("is null where the edge has no neighbour", () => {
    expect(crossingAt(links, town, 20 * 32 + 16, 5 * 32, 32)).toBeNull(); // right edge above the route
    expect(crossingAt(links, town, 2 * 32 + 16, 0, 32)).toBeNull(); // top edge left of the cave
    expect(crossingAt(links, town, 10 * 32 + 16, 16 * 32, 32)).toBeNull(); // bottom edge
  });
});
