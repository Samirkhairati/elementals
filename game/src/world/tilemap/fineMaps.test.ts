import { describe, expect, it, vi } from "vitest";
import { readTileData } from "../tileData";
import { MapParser } from "./MapParser";
import { TilesetManager } from "./TilesetManager";
import { MapTilemaps, rawOfCell, type FineMapScene } from "./fineMaps";
import { tilesetTexture } from "./scaledTexture";
import { outsideLook } from "@/look/outsideLook";

const fineProps = [{ name: "cellSize", type: "int", value: 16 }];
const raw = {
  width: 2,
  height: 1,
  tilewidth: 32,
  tileheight: 32,
  tilesets: [
    { firstgid: 1, name: "grass", tilewidth: 32, tileheight: 32, columns: 2, tilecount: 2, tiles: [{ id: 0, properties: [{ name: "ground", value: "grass" }] }] },
    { firstgid: 3, name: "path@16", tilewidth: 16, tileheight: 16, columns: 2, tilecount: 2, properties: [{ name: "texture", value: "path" }], tiles: [{ id: 0, properties: [{ name: "ground", value: "path" }] }, { id: 1, properties: [{ name: "ground", value: "stone" }] }] },
  ],
  layers: [
    { type: "tilelayer", name: "path", width: 4, height: 2, data: [4, 0, 0, 0, 0, 3, 0, 0], properties: fineProps },
    { type: "tilelayer", name: "grass", width: 2, height: 1, data: [1, 1] },
  ],
};

describe("TileMaps of smaller cells", () => {
  it("are a map of their own: their layers and tilesets, that many more tiles", () => {
    const fine = rawOfCell(raw, 16) as unknown as typeof raw;
    expect(fine).toMatchObject({ width: 4, height: 2, tilewidth: 16, tileheight: 16 });
    expect(fine.layers.map((l) => l.name)).toEqual(["path"]);
    expect(fine.tilesets.map((t) => t.name)).toEqual(["path@16"]);
  });

  it("get their layers from the tilemap of their size, all destroyed together", () => {
    const made: Record<string, { layers: string[]; tilesets: string[]; destroy: ReturnType<typeof vi.fn> }> = {};
    const cache: Record<string, { format: number; data: unknown }> = { town: { format: 1, data: raw } };
    const scene = {
      cache: { tilemap: { get: (k: string) => cache[k], add: (k: string, e: { format: number; data: unknown }) => (cache[k] = e) } },
      make: {
        tilemap: ({ key }: { key: string }) => {
          const m = (made[key] = { layers: [] as string[], tilesets: [] as string[], destroy: vi.fn() });
          return {
            addTilesetImage: (name: string, texture: string) => (m.tilesets.push(`${name}=${texture}`), { name }),
            createLayer: (name: string, _t: unknown, x: number, y: number) => (m.layers.push(`${name}@${x},${y}`), { name }),
            destroy: m.destroy,
          };
        },
      },
    } as unknown as FineMapScene;
    const tilesets = new TilesetManager();
    for (const name of ["grass", "path"]) tilesets.registerTileset(name, name);
    const parsed = MapParser.parse(raw as never);
    const maps = new MapTilemaps(scene, "town", parsed, tilesets);
    for (const layer of parsed.layers) maps.createLayer(layer, 64, 0);
    expect(made.town).toMatchObject({ layers: ["grass@64,0"], tilesets: ["grass=grass"] });
    expect(made["town#16"]).toMatchObject({ layers: ["path@64,0"], tilesets: ["path@16=path"] });
    maps.destroy();
    expect([made.town.destroy, made["town#16"].destroy].map((d) => d.mock.calls.length)).toEqual([1, 1]);
  });

  it("a layer below the map's Look says so when it is made", () => {
    const layer = { ...raw.layers[1], properties: [{ name: "mapLook", type: "bool", value: false }] };
    const below = { ...raw, layers: [layer, { ...raw.layers[1], name: "roof" }] };
    const made: Record<string, object> = {};
    const scene = {
      cache: { tilemap: { get: () => ({ format: 1, data: below }), add: () => undefined } },
      make: { tilemap: () => ({ addTilesetImage: (name: string) => ({ name }), createLayer: (name: string) => (made[name] = { name }), destroy: () => undefined }) },
    } as unknown as FineMapScene;
    const tilesets = new TilesetManager();
    tilesets.registerTileset("grass", "grass");
    const parsed = MapParser.parse(below as never);
    const maps = new MapTilemaps(scene, "look", parsed, tilesets);
    for (const l of parsed.layers) maps.createLayer(l, 0, 0);
    expect([outsideLook.has(made.grass), outsideLook.has(made.roof)]).toEqual([true, false]);
  });

  it("answer tile data for the map tile they lie on: the cell nearest the feet first, then the layer below", () => {
    const data = readTileData(raw);
    expect(data.valueAt(0, 0, "ground")).toBe("path");
    expect(data.valueAt(1, 0, "ground")).toBe("grass");
    expect(data.valueAt(2, 0, "ground")).toBeUndefined();
  });

  it("name the picture they are drawn from", () => {
    expect(raw.tilesets.map(tilesetTexture)).toEqual(["grass", "path"]);
  });
});
