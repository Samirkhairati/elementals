// Which map the game starts on, and Play scene's play map (world/startMap.ts, docs/scripting-v2-plan.md S5).
import { describe, it, expect } from "vitest";
import { playMapKey, playMapUrl, playStartOf, startMapKey, withPlayMap } from "./startMap";
import { parseBootParams } from "@/core/bootParams";

const maps = [
  { key: "city", url: "data/maps/city.json" },
  { key: "route-1", url: "data/maps/route-1.json" },
];

describe("start map", () => {
  it("the first map, ?map=<id>, or the first with a warning for one the game does not have", () => {
    expect(startMapKey(maps, {})).toEqual({ key: "city" });
    expect(startMapKey(maps, { map: "route-1" })).toEqual({ key: "route-1" });
    expect(startMapKey(maps, { map: "nowhere" })).toEqual({ key: "city", warning: '?map=nowhere: no such map, starting on "city"' });
  });

  it("?scene=<id> starts on the scene's play map, which joins the maps", () => {
    const params = parseBootParams("?scene=demo/camp&map=city");
    expect(params.scene).toBe("demo/camp");
    const all = withPlayMap(maps, params.scene);
    expect(all.at(-1)).toEqual({ key: "scene:demo/camp", url: "data/scene-maps/demo/camp.json" });
    expect(startMapKey(all, params)).toEqual({ key: playMapKey("demo/camp") });
    expect(withPlayMap(maps, undefined)).toEqual(maps);
    expect(parseBootParams("?scene=").scene).toBeUndefined();
    expect(playMapUrl("a b/c")).toBe("data/scene-maps/a%20b/c.json");
  });

  it("a play map names the player's start tile; other maps have none", () => {
    expect(playStartOf({ properties: [{ name: "playStart", type: "string", value: "10,9" }] })).toEqual({ col: 10, row: 9 });
    expect(playStartOf({ properties: [{ name: "playStart", value: "x" }] })).toBeUndefined();
    expect(playStartOf({})).toBeUndefined();
  });
});
