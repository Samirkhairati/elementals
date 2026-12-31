import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { convertEditorMapToTiled } from "@shared/mapExport.ts";
import { SpriteRegistry } from "@/data/spriteRegistry";
import { charactersForMap } from "@/sprites/preloadSets";
import {
  ImageLayerRenderer,
  cropFrameName,
  displaySize,
  imagePictureIds,
  imageSpriteIds,
  pictureTextureKey,
  pictureUrl,
  readImageObjects,
  type ImageObject,
  type ImageSceneLike,
} from "./imageLayers";

/** An editor map as the editor saves it, exported with the real exporter so the test follows the real format. */
function exported(images: object[], layerExtra: object = {}) {
  const map = {
    name: "town",
    width: 4,
    height: 4,
    layers: [{ id: "i", name: "Sky", type: "image", visible: true, locked: false, z: 5, images, ...layerExtra }],
    entities: [],
  };
  return JSON.parse(JSON.stringify(convertEditorMapToTiled(map as never, [])));
}

const realSprites = new SpriteRegistry();
realSprites.load(JSON.parse(readFileSync(new URL("../../public/data/characters.json", import.meta.url), "utf8")));

class FakeImage implements ImageObject {
  x: number;
  y: number;
  texture: string;
  frame: string | number | undefined;
  width: number;
  height: number;
  origin = [0, 0];
  depth = 0;
  alpha = 1;
  flip = [false, false];
  display: [number, number] | null = null;
  destroyed = false;
  constructor(x: number, y: number, texture: string, frame: string | number | undefined, size: { width: number; height: number }) {
    this.x = x;
    this.y = y;
    this.texture = texture;
    this.frame = frame;
    this.width = size.width;
    this.height = size.height;
  }
  setOrigin(x: number, y: number) { this.origin = [x, y]; }
  setDepth(d: number) { this.depth = d; }
  setAlpha(a: number) { this.alpha = a; }
  setFlip(x: boolean, y: boolean) { this.flip = [x, y]; }
  angle = 0;
  setAngle(a: number) { this.angle = a; }
  setDisplaySize(w: number, h: number) { this.display = [w, h]; }
  destroy() { this.destroyed = true; }
}

function fakeScene(pictures: Record<string, { width: number; height: number }>) {
  const frames = new Map<string, Set<string>>();
  const added: FakeImage[] = [];
  const scene: ImageSceneLike = {
    textures: {
      exists: (key) => key in pictures || key.startsWith("sprite:"),
      get: (key) => {
        const set = frames.get(key) ?? frames.set(key, new Set()).get(key)!;
        return { has: (f) => set.has(f), add: (f) => set.add(f), getSourceImage: () => pictures[key] };
      },
    },
    add: {
      image: (x, y, texture, frame) => {
        const img = new FakeImage(x, y, texture, frame, pictures[texture] ?? { width: 16, height: 16 });
        added.push(img);
        return img;
      },
    },
  };
  return { scene, added, frames };
}

describe("readImageObjects", () => {
  it("reads what the exporter writes: picture, crop, scale, flips, opacity, the layer's depth", () => {
    const raw = exported([
      { id: "a", graphicId: "images/sky.png", x: 40, y: 64, name: "Cloud" },
      { id: "b", graphicId: "images/sky.png", x: 8, y: 9, crop: { x: 16, y: 0, w: 16, h: 8 }, scale: 1.5, flipX: true, flipY: true, opacity: 0.5 },
      { id: "c", assetId: "objects/chest", x: 1, y: 2 },
    ]);
    const [a, b, c] = readImageObjects(raw);
    expect(a).toMatchObject({ name: "Cloud", graphic: "images/sky.png", x: 40, y: 64, depth: 5, scale: 1, flipX: false, opacity: 1 });
    expect(a.crop).toBeUndefined();
    expect(b).toMatchObject({ crop: { x: 16, y: 0, w: 16, h: 8 }, scale: 1.5, flipX: true, flipY: true, opacity: 0.5 });
    expect(c).toMatchObject({ sprite: "objects/chest", graphic: undefined });
  });

  it("of two layers with the same z, the one higher in the editor's list draws on top, as in the editor", () => {
    const map = {
      name: "town",
      width: 4,
      height: 4,
      layers: [
        { id: "u", name: "Upper", type: "image", visible: true, locked: false, z: 26, images: [{ id: "a", graphicId: "up.png", x: 0, y: 0 }] },
        { id: "l", name: "Lower", type: "image", visible: true, locked: false, z: 26, images: [{ id: "b", graphicId: "low.png", x: 0, y: 0 }] },
      ],
      entities: [],
    };
    const [up, low] = readImageObjects(JSON.parse(JSON.stringify(convertEditorMapToTiled(map as never, []))));
    expect(up.graphic).toBe("up.png");
    expect(up.depth).toBeGreaterThan(low.depth);
    expect(Math.round(up.depth)).toBe(26);
    expect(Math.round(low.depth)).toBe(26);
  });

  it("what lies below the map's Look is told apart, so the look leaves it alone", () => {
    const node = (id: string) => ({ id, type: "group", name: id, children: [{ id: `${id}-p`, type: "picture", name: id, graphicId: "images/sky.png", x: 40, y: 64, children: [] }] });
    const look = { id: "l", type: "look", name: "Look", look: { default: { adjust: { exposure: 1 } } } };
    const map = { name: "town", width: 4, height: 4, schemaVersion: 13, nodes: [node("below"), look, node("above")], entities: [] };
    const raw = JSON.parse(JSON.stringify(convertEditorMapToTiled(map as never, [])));
    expect(readImageObjects(raw).map((d) => d.mapLook).sort()).toEqual([false, undefined]);
  });

  it("skips hidden layers, other object groups and objects without a picture or sprite", () => {
    expect(readImageObjects(exported([{ id: "a", graphicId: "x.png", x: 0, y: 0 }], { visible: false }))).toEqual([]);
    const raw = exported([{ id: "a", graphicId: "x.png", x: 0, y: 0 }]);
    raw.layers[0].properties = [];
    expect(readImageObjects(raw)).toEqual([]);
    expect(readImageObjects(null)).toEqual([]);
    expect(readImageObjects({ layers: [{ type: "objectgroup", properties: [{ name: "kind", value: "image" }], objects: [{ properties: [] }] }] })).toEqual([]);
  });

  it("lists each picture and sprite once, however many crops use them", () => {
    const raw = exported([
      { id: "a", graphicId: "images/sky.png", x: 0, y: 0, crop: { x: 0, y: 0, w: 8, h: 8 } },
      { id: "b", graphicId: "images/sky.png", x: 0, y: 0, crop: { x: 8, y: 0, w: 8, h: 8 } },
      { id: "c", assetId: "objects/chest", x: 0, y: 0 },
    ]);
    expect(imagePictureIds(raw)).toEqual(["images/sky.png"]);
    expect(imageSpriteIds(raw)).toEqual(["objects/chest"]);
  });

  it("makes the characters of image-layer sprites load with the map", () => {
    const raw = exported([{ id: "c", assetId: "objects/chest", x: 0, y: 0 }]);
    expect(charactersForMap(raw)).toContain("objects/chest");
  });
});

describe("names and sizes", () => {
  it("one texture key per picture file, an encoded URL, one frame name per crop", () => {
    expect(pictureTextureKey("images/sky.png")).toBe("picture:images/sky.png");
    expect(pictureUrl("images/my sky#1.png")).toBe("graphics/images/my%20sky%231.png");
    expect(cropFrameName({ x: 1, y: 2, w: 3, h: 4 })).toBe("crop:1,2,3,4");
  });

  it("scaled sizes are whole pixels, never below 1", () => {
    expect(displaySize(15, 15, 1.5)).toEqual({ w: 23, h: 23 });
    expect(displaySize(3, 3, 0.1)).toEqual({ w: 1, h: 1 });
  });
});

describe("ImageLayerRenderer", () => {
  const sky = { width: 64, height: 32 };
  const key = pictureTextureKey("images/sky.png");

  it("draws a picture on its bottom-centre anchor with the layer's depth, flips and opacity", () => {
    const { scene, added } = fakeScene({ [key]: sky });
    const r = new ImageLayerRenderer(scene, realSprites);
    r.show(exported([{ id: "a", graphicId: "images/sky.png", x: 40, y: 64, flipX: true, opacity: 0.5 }]));
    expect(added).toHaveLength(1);
    expect(added[0]).toMatchObject({ x: 40, y: 64, texture: key, frame: "__BASE", origin: [0.5, 1], depth: 5, alpha: 0.5, flip: [true, false], display: null });
  });

  it("a picture turned and with its own origin: the origin sits on the anchor and it turns around it, as in the editor", () => {
    const { scene, added } = fakeScene({ [key]: sky });
    const r = new ImageLayerRenderer(scene, realSprites);
    // A schema 8 tree (old image layers have no rotation or origin to migrate).
    const map = {
      name: "town", width: 4, height: 4, schemaVersion: 8,
      nodes: [{ id: "g", type: "group", name: "Sky", children: [{ id: "a", type: "picture", name: "a", graphicId: "images/sky.png", x: 40, y: 64, rotation: 30, originX: 0, originY: 0.5, children: [] }] }],
    };
    r.show(JSON.parse(JSON.stringify(convertEditorMapToTiled(map as never, []))));
    expect(added[0]).toMatchObject({ x: 40, y: 64, origin: [0, 0.5], angle: 30 });
    const [def] = readImageObjects(exported([{ id: "b", graphicId: "images/sky.png", x: 1, y: 2 }]));
    expect(def).toMatchObject({ originX: 0.5, originY: 1, rotation: 0 });
  });

  it("a y-sorted picture (in a YSort) draws among the characters by its anchor's y, the others at the layer's depth", () => {
    const { scene, added } = fakeScene({ [key]: sky });
    const r = new ImageLayerRenderer(scene, realSprites);
    // A y-sorted picture of an old image layer is wrapped in a YSort; the other one stays in the layer (now a Node).
    r.show(exported([{ id: "a", graphicId: "images/sky.png", x: 40, y: 64, ySort: true }, { id: "b", graphicId: "images/sky.png", x: 40, y: 96 }]), { ySortDepth: 20 });
    const a = added.find((img) => img.y === 64)!;
    const b = added.find((img) => img.y === 96)!;
    expect(a.depth).toBeGreaterThan(20);
    expect(a.depth).toBeLessThan(21);
    // A character above its anchor is behind it, one below is in front of it.
    expect(r.ySort.entityDepth(20, 40)).toBeLessThan(a.depth);
    expect(r.ySort.entityDepth(20, 70)).toBeGreaterThan(a.depth);
    expect(b.depth).toBe(5);
  });

  it("y-sorted pictures that overlap keep the layer's draw order, whatever their y: only the characters move between them", () => {
    const { scene, added } = fakeScene({ [key]: sky });
    const r = new ImageLayerRenderer(scene, realSprites);
    // 64 x 32 pictures stacked so each overlaps the next: boxes 168-200, 148-180, 188-220.
    r.show(
      exported([
        { id: "a", graphicId: "images/sky.png", x: 0, y: 200 },
        { id: "b", graphicId: "images/sky.png", x: 0, y: 180 },
        { id: "c", graphicId: "images/sky.png", x: 0, y: 220 },
      ], { ySort: true }),
      { ySortDepth: 20 },
    );
    const [a, b, c] = added.map((i) => i.depth);
    expect(a).toBeLessThan(b);
    expect(b).toBeLessThan(c);
    expect(a).toBeGreaterThan(20);
    expect(c).toBeLessThan(21);
    // A character stands in front of / behind each picture by comparing its own y with that picture's.
    expect(r.ySort.entityDepth(20, 210)).toBeGreaterThan(b); // below a (200) and b (180), behind c (220)
    expect(r.ySort.entityDepth(20, 210)).toBeLessThan(c);
    expect(r.ySort.entityDepth(20, 190)).toBeLessThan(a); // behind a (200), so behind b too
    expect(r.ySort.entityDepth(20, 300)).toBeGreaterThan(c);
  });

  it("y-sorted pictures that do not overlap draw by anchor y, so a character between them is right for both", () => {
    const { scene, added } = fakeScene({ [key]: sky });
    const r = new ImageLayerRenderer(scene, realSprites);
    r.show(
      exported([
        { id: "a", graphicId: "images/sky.png", x: 0, y: 200 },
        { id: "b", graphicId: "images/sky.png", x: 0, y: 50 },
        { id: "c", graphicId: "images/sky.png", x: 0, y: 300 },
      ], { ySort: true }),
      { ySortDepth: 20 },
    );
    const [a, b, c] = added.map((i) => i.depth);
    expect(b).toBeLessThan(a);
    expect(a).toBeLessThan(c);
    // Between b (50) and a (200): in front of b, behind a.
    expect(r.ySort.entityDepth(20, 120)).toBeGreaterThan(b);
    expect(r.ySort.entityDepth(20, 120)).toBeLessThan(a);
  });

  it("strips of vegetation stand among the y-sorted pictures and the characters by their own y", () => {
    const { scene, added } = fakeScene({ [key]: sky });
    const r = new ImageLayerRenderer(scene, realSprites);
    const strip = (y: number) => {
      const guest = { y, box: { left: 0, right: 64, top: y - 24, bottom: y }, depth: 0, setDepth: (d: number) => void (guest.depth = d) };
      return guest;
    };
    const guests = [strip(190), strip(210), strip(230)];
    r.show(exported([{ id: "a", graphicId: "images/sky.png", x: 32, y: 200 }], { ySort: true }), { ySortDepth: 20, guests });
    const [far, near, nearest] = guests.map((g) => g.depth);
    expect(far).toBeGreaterThan(20);
    expect(added[0].depth).toBeGreaterThan(far);
    expect(near).toBeGreaterThan(added[0].depth);
    expect(nearest).toBeGreaterThan(near);
    expect(nearest).toBeLessThan(21);
    // Somebody whose feet are at 220 is hidden by the last strip only.
    expect(r.ySort.entityDepth(20, 220)).toBeGreaterThan(near);
    expect(r.ySort.entityDepth(20, 220)).toBeLessThan(nearest);
  });

  it("crops are frames of the one picture texture: each distinct crop is added once, never a copy of the picture", () => {
    const { scene, added, frames } = fakeScene({ [key]: sky });
    const r = new ImageLayerRenderer(scene, realSprites);
    r.show(exported([
      { id: "a", graphicId: "images/sky.png", x: 0, y: 0, crop: { x: 0, y: 0, w: 16, h: 16 } },
      { id: "b", graphicId: "images/sky.png", x: 20, y: 0, crop: { x: 0, y: 0, w: 16, h: 16 } },
      { id: "c", graphicId: "images/sky.png", x: 40, y: 0, crop: { x: 16, y: 0, w: 16, h: 16 } },
    ]));
    expect(new Set(added.map((i) => i.texture))).toEqual(new Set([key]));
    expect([...frames.get(key)!].sort()).toEqual(["crop:0,0,16,16", "crop:16,0,16,16"]);
    expect(added.map((i) => i.frame)).toEqual(["crop:0,0,16,16", "crop:0,0,16,16", "crop:16,0,16,16"]);
  });

  it("a whole picture always names its own frame, so a crop added earlier (Phaser makes it the default) never replaces it", () => {
    const { scene, added } = fakeScene({ [key]: sky });
    const r = new ImageLayerRenderer(scene, realSprites);
    const raw = exported([
      { id: "a", graphicId: "images/sky.png", x: 0, y: 0, crop: { x: 0, y: 0, w: 16, h: 16 } },
      { id: "b", graphicId: "images/sky.png", x: 20, y: 0 },
    ]);
    r.show(raw);
    r.show(raw);
    expect(added.map((i) => i.frame)).toEqual(["crop:0,0,16,16", "__BASE", "crop:0,0,16,16", "__BASE"]);
  });

  it("scales to whole pixels", () => {
    const { scene, added } = fakeScene({ [key]: { width: 15, height: 15 } });
    new ImageLayerRenderer(scene, realSprites).show(exported([{ id: "a", graphicId: "images/sky.png", x: 0, y: 0, scale: 1.5 }]));
    expect(added[0].display).toEqual([23, 23]);
  });

  it("a crop outside the picture shows the whole picture and warns; a missing picture is skipped with a warning", () => {
    const { scene, added } = fakeScene({ [key]: sky });
    const warn = vi.fn();
    new ImageLayerRenderer(scene, realSprites, warn).show(exported([
      { id: "a", graphicId: "images/sky.png", x: 0, y: 0, crop: { x: 60, y: 0, w: 16, h: 16 } },
      { id: "b", graphicId: "images/gone.png", x: 0, y: 0 },
    ]));
    expect(added.map((i) => i.frame)).toEqual(["__BASE"]);
    expect(warn).toHaveBeenCalledTimes(2);
    expect(warn.mock.calls[0][0]).toMatch(/outside/);
    expect(warn.mock.calls[1][0]).toMatch(/not loaded/);
  });

  it("draws a sprite item with the character's own texture, frame and pivot", () => {
    const { scene, added } = fakeScene({});
    const r = new ImageLayerRenderer(scene, realSprites);
    r.show(exported([{ id: "c", assetId: "objects/chest", x: 48, y: 96 }]));
    expect(added).toHaveLength(1);
    expect(added[0].texture).toMatch(/^sprite:objects\/chest:/);
    expect(added[0]).toMatchObject({ x: 48, y: 96, depth: 5 });
  });

  it("an unknown sprite is skipped with a warning", () => {
    const { scene, added } = fakeScene({});
    const warn = vi.fn();
    new ImageLayerRenderer(scene, realSprites, warn).show(exported([{ id: "c", assetId: "objects/nope", x: 0, y: 0 }]));
    expect(added).toEqual([]);
    expect(warn.mock.calls[0][0]).toMatch(/unknown sprite asset/);
  });

  it("showing another map destroys the old images", () => {
    const { scene, added } = fakeScene({ [key]: sky });
    const r = new ImageLayerRenderer(scene, realSprites);
    r.show(exported([{ id: "a", graphicId: "images/sky.png", x: 0, y: 0 }]));
    r.show(exported([]));
    expect(added[0].destroyed).toBe(true);
    expect(r.count).toBe(0);
  });
});
