import { describe, expect, it } from "vitest";
import { AnimatedTiles, applyTileTints, frameAt, readTileAnimations, type TileLike } from "./tileLayers";
import { readTileData } from "./tileData";
import { scaledTexture, scaledTextureKey, tilesetScale } from "./tilemap/scaledTexture";
import { readImageObjects } from "./imageLayers";

const raw = {
  tilesets: [
    {
      firstgid: 1,
      name: "garden",
      columns: 4,
      tiles: [
        { id: 1, properties: [{ name: "ground", value: "sand" }, { name: "slow", value: true }] },
        { id: 4, animation: [{ tileid: 4, duration: 250 }, { tileid: 5, duration: 250 }], properties: [{ name: "animationMode", value: "random" }] },
        { id: 6, animation: [{ tileid: 6, duration: 100 }, { tileid: 7, duration: 300 }] },
      ],
      properties: [{ name: "scaleX", value: 2 }, { name: "scaleY", value: 2 }],
    },
  ],
  layers: [
    { type: "objectgroup", name: "top (tiles)", properties: [{ name: "kind", value: "image" }], objects: [{ name: "garden 2,0", x: 32, y: 96, properties: [{ name: "tileset", value: "garden" }, { name: "cropX", value: 128 }, { name: "cropY", value: 0 }, { name: "cropW", value: 128 }, { name: "cropH", value: 128 }, { name: "tint", value: "#ff0000" }] }] },
    { type: "tilelayer", name: "top", width: 2, data: [0, 0, 0, 0], properties: [{ name: "hiddenGids", value: JSON.stringify({ 3: 2 }) }] },
    { type: "tilelayer", name: "ground", width: 2, data: [(2 | 0x80000000) >>> 0, 0, 1, 0] },
    { type: "tilelayer", name: "collision", width: 2, data: [9, 9, 9, 9] },
  ],
};

describe("tile animations", () => {
  const anims = readTileAnimations(raw);

  it("are read by the painted gid, with their frames' gids and times", () => {
    expect([...anims.keys()]).toEqual([5, 7]);
    expect(anims.get(7)).toMatchObject({ frames: [7, 8], durations: [100, 300], total: 400, random: false });
    expect(anims.get(5)!.random).toBe(true);
  });

  it("pick the frame by time, uneven durations too, and a random one starts on the cell's frame", () => {
    const a = anims.get(7)!;
    expect([0, 99, 100, 399, 400, 450].map((t) => frameAt(a, t))).toEqual([7, 7, 8, 8, 7, 7]);
    const r = anims.get(5)!;
    expect(frameAt(r, 0, 0)).toBe(5);
    expect(frameAt(r, 0, 1)).toBe(6);
  });

  it("AnimatedTiles steps the tracked tiles by the time that passed, whatever the frame rate", () => {
    const tile: TileLike = { index: 7, x: 0, y: 0, tint: 0xffffff };
    const other: TileLike = { index: 3, x: 1, y: 0, tint: 0xffffff };
    const playing = new AnimatedTiles();
    playing.track({ layer: { data: [[tile, other, null]] } }, anims);
    expect(playing.count).toBe(1);
    for (let i = 0; i < 6; i++) playing.update(25); // 150 ms in small steps
    expect(tile.index).toBe(8);
    playing.update(300);
    expect(tile.index).toBe(7);
    expect(other.index).toBe(3);
    playing.clear();
    playing.update(100);
    expect(tile.index).toBe(7);
  });
});

describe("tile tints", () => {
  it("colour the cells the layer names", () => {
    const tiles = [[{ index: 1, x: 0, y: 0, tint: 0xffffff }, { index: 1, x: 1, y: 0, tint: 0xffffff }]];
    applyTileTints({ layer: { data: tiles } }, [{ name: "tileTints", value: JSON.stringify({ 1: "#00ff00", 5: "#123456", 0: "nope" }) }], 2);
    expect(tiles[0].map((t) => t.tint)).toEqual([0xffffff, 0x00ff00]);
  });
});

describe("tile data", () => {
  const data = readTileData(raw);

  it("is the topmost tile's value at a cell, flipped tiles and tiles drawn as pictures included", () => {
    expect(data.valueAt(0, 0, "ground")).toBe("sand");
    expect(data.valueAt(0, 0, "slow")).toBe(true);
    // (1, 1): the big tile of `top` (its gid kept in hiddenGids) over nothing
    expect(data.valueAt(1, 1, "slow")).toBe(true);
    expect(data.valueAt(0, 1, "ground")).toBeUndefined();
    expect(data.valueAt(5, 0, "ground")).toBeUndefined();
    expect(data.valueAt(0, 0, "animationMode")).toBeUndefined();
  });

  it("knows nothing on a map without tile data", () => {
    expect(readTileData({ layers: [], tilesets: [] }).valueAt(0, 0, "ground")).toBeUndefined();
    expect(readTileData(null).valueAt(0, 0, "ground")).toBeUndefined();
  });
});

describe("tilesets of small tiles", () => {
  it("read their scale and make one scaled copy of the texture", () => {
    expect(tilesetScale(raw.tilesets[0].properties)).toEqual({ x: 2, y: 2 });
    expect(tilesetScale(undefined)).toEqual({ x: 1, y: 1 });
    const made: string[] = [];
    const drawn: unknown[] = [];
    const ctx = { imageSmoothingEnabled: true, drawImage: (...a: unknown[]) => drawn.push(a) };
    const textures = {
      exists: (k: string) => k === "garden" || made.includes(k),
      get: () => ({ getSourceImage: () => ({ width: 64, height: 32 }) }),
      createCanvas: (k: string, w: number, h: number) => (made.push(k), { getContext: () => ctx as unknown as CanvasRenderingContext2D, refresh: () => drawn.push([w, h]) }),
    };
    expect(scaledTexture(textures, "garden", 2, 2)).toBe(scaledTextureKey("garden", 2, 2));
    expect(scaledTexture(textures, "garden", 2, 2)).toBe("garden@2x2");
    expect(made).toEqual(["garden@2x2"]);
    expect(ctx.imageSmoothingEnabled).toBe(false);
    expect(drawn.at(-1)).toEqual([128, 64]);
    expect(scaledTexture(textures, "garden", 1, 1)).toBe("garden");
    expect(scaledTexture(textures, "missing", 2, 2)).toBe("missing");
  });
});

describe("tiles drawn as pictures", () => {
  it("are image objects of their tileset with its scale, a crop and a tint", () => {
    const [def] = readImageObjects(raw);
    expect(def).toMatchObject({ tileset: "garden", tilesetScale: { x: 2, y: 2 }, crop: { x: 128, y: 0, w: 128, h: 128 }, tint: "#ff0000", x: 32, y: 96 });
    expect(def.graphic).toBeUndefined();
  });
});
