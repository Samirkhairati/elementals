// Image layers of a map: pictures and sprites the editor placed freely (exported as an `objectgroup` with the
// property `kind=image`, see docs/maps.md). Pictures are drawn from ONE texture per picture file; every distinct
// crop is a frame of that texture, so showing ten parts of a sheet costs one image. Sizes are rounded to whole
// pixels and textures are filtered nearest-neighbour (the game runs with `pixelArt`).

import { normalizeProps } from "@shared/engine/index.ts";
import type { SpriteRegistry } from "@/data/spriteRegistry";
import { buildSpriteComponents } from "@/sprites/spriteState";
import { YSortField, layerDepth, ySortDrawOrder, type DepthRect } from "@/ecs/depth";
import { finiteOr as num, isRecord, rawLayers, tiledProps } from "./tiledRaw";
import { outsideLook } from "@/look/outsideLook";
import { parseLookProp } from "@/look/readLooks";
import type { LookSet } from "@shared/look/types.ts";
import { scaledTexture, tilesetScale, tilesetTexture, type TexturesLike } from "@/world/tilemap/scaledTexture";

export interface ImageObjectDef {
  name: string;
  /** Depth of the layer (its `z` property): the same one tile layers use. */
  depth: number;
  /** A character / sprite asset id, or ... */
  sprite?: string;
  /** ... a picture of the graphics library (`images/tree.png`), or ... */
  graphic?: string;
  /** ... a tile of a tileset drawn as a picture (a big, offset or y-sorted tile; shared/tileExport.ts), with its scale. */
  tileset?: string;
  tilesetScale?: { x: number; y: number };
  /** Godot's modulate of the tile (#rrggbb). */
  tint?: string;
  /** The part of the picture to show (picture pixels). */
  crop?: { x: number; y: number; w: number; h: number };
  /** The anchor: where the origin point of the image sits (default its bottom-centre). */
  x: number;
  y: number;
  /** The point of the image on the anchor, as fractions of its size; also what it turns around. */
  originX: number;
  originY: number;
  /** Degrees, clockwise, around the origin. */
  rotation: number;
  scale: number;
  flipX: boolean;
  flipY: boolean;
  opacity: number;
  /** Draws among the characters by its anchor's y instead of at the layer's depth (resolved by the exporter). */
  ySort: boolean;
  /** Editor id of the entity it sits in: it moves, turns and hides with it (world/attachedImages.ts). */
  parent?: string;
  /** Editor id of the bridge it is the art of (world/bridgeDecks.ts). */
  bridge?: string;
  /** The picture's own look and its layer's (docs/looks.md). */
  look?: LookSet;
  layerLook?: LookSet;
  /** False: it lies below the map's Look, which leaves it alone. */
  mapLook?: false;
}

/** Every image of every visible image layer of a raw (exported) map: layers in file order, items as exported; `depth` orders them. */
export function readImageObjects(raw: unknown): ImageObjectDef[] {
  const out: ImageObjectDef[] = [];
  const scales = new Map<string, { x: number; y: number }>();
  const textures = new Map<string, string>();
  for (const ts of isRecord(raw) && Array.isArray(raw.tilesets) ? raw.tilesets : []) {
    if (!isRecord(ts) || typeof ts.name !== "string") continue;
    scales.set(ts.name, tilesetScale(ts.properties));
    textures.set(ts.name, tilesetTexture(ts));
  }
  for (const [topIndex, layer] of rawLayers(raw).entries()) {
    if (!isRecord(layer) || layer.type !== "objectgroup" || layer.visible === false) continue;
    const layerProps = tiledProps(layer);
    if (layerProps.kind !== "image") continue;
    // Same depth rule as tile layers: equal-z layers keep the editor's order.
    const depth = layerDepth(num(layerProps.z, 0), topIndex);
    const layerLook = parseLookProp(layerProps.look);
    for (const obj of Array.isArray(layer.objects) ? layer.objects : []) {
      if (!isRecord(obj) || obj.visible === false) continue;
      const p = tiledProps(obj);
      const graphic = typeof p.graphic === "string" && p.graphic !== "" ? p.graphic : undefined;
      const tileset = !graphic && typeof p.tileset === "string" && p.tileset !== "" ? p.tileset : undefined;
      const sprite = !graphic && !tileset && typeof p.sprite === "string" && p.sprite !== "" ? p.sprite : undefined;
      if (!graphic && !sprite && !tileset) continue;
      const crop =
        (graphic || tileset) && [p.cropX, p.cropY, p.cropW, p.cropH].every((n) => typeof n === "number")
          ? { x: p.cropX as number, y: p.cropY as number, w: p.cropW as number, h: p.cropH as number }
          : undefined;
      out.push({
        name: typeof obj.name === "string" ? obj.name : "",
        depth,
        sprite,
        graphic,
        ...(tileset ? { tileset: textures.get(tileset) ?? tileset, tilesetScale: scales.get(tileset) ?? { x: 1, y: 1 } } : {}),
        ...(typeof p.tint === "string" && /^#[0-9a-f]{6}$/i.test(p.tint) ? { tint: p.tint } : {}),
        crop,
        x: num(obj.x, 0),
        y: num(obj.y, 0),
        originX: num(p.originX, 0.5),
        originY: num(p.originY, 1),
        rotation: num(obj.rotation, 0),
        scale: Math.max(0.01, num(p.scale, 1)),
        flipX: p.flipX === true,
        flipY: p.flipY === true,
        opacity: Math.min(1, Math.max(0, num(p.opacity, 1))),
        ySort: p.ySort === true,
        ...(typeof p.parent === "string" && p.parent !== "" ? { parent: p.parent } : {}),
        ...(typeof layerProps.bridge === "string" ? { bridge: layerProps.bridge } : {}),
        ...lookFields(parseLookProp(p.look), layerLook),
        ...(layerProps.mapLook === false ? { mapLook: false as const } : {}),
      });
    }
  }
  return out;
}

const lookFields = (look: LookSet | undefined, layerLook: LookSet | undefined) => ({ ...(look ? { look } : {}), ...(layerLook ? { layerLook } : {}) });

/** Picture files a map's image layers use (each once, however many crops). */
export const imagePictureIds = (raw: unknown): string[] => [...new Set(readImageObjects(raw).flatMap((o) => (o.graphic ? [o.graphic] : [])))].sort();

/** Characters / sprites a map's image layers use. */
export const imageSpriteIds = (raw: unknown): string[] => [...new Set(readImageObjects(raw).flatMap((o) => (o.sprite ? [o.sprite] : [])))].sort();

export const pictureTextureKey = (id: string): string => `picture:${id}`;
export { pictureUrl } from "./pictureUrl";
/** Phaser's frame for the whole picture. */
export const WHOLE_PICTURE_FRAME = "__BASE";
export const cropFrameName = (c: { x: number; y: number; w: number; h: number }): string => `crop:${c.x},${c.y},${c.w},${c.h}`;

/** Size on screen: whole pixels, never below 1. */
export function displaySize(w: number, h: number, scale: number): { w: number; h: number } {
  return { w: Math.max(1, Math.round(w * scale)), h: Math.max(1, Math.round(h * scale)) };
}

// ── drawing ─────────────────────────────────────────────────────────────────────────────────────

/** What a drawn image needs from Phaser (faked in tests). */
export interface ImageObject {
  width: number;
  height: number;
  setOrigin(x: number, y: number): unknown;
  /** Phaser's origin (default: picture bottom-centre), for the box the y-sorting tests characters against. */
  originX?: number;
  originY?: number;
  setDepth(depth: number): unknown;
  setAlpha(alpha: number): unknown;
  setFlip(x: boolean, y: boolean): unknown;
  setAngle?(degrees: number): unknown;
  setPosition?(x: number, y: number): unknown;
  setVisible?(visible: boolean): unknown;
  x?: number;
  y?: number;
  depth?: number;
  visible?: boolean;
  angle?: number;
  setDisplaySize(w: number, h: number): unknown;
  setTint?(color: number): unknown;
  destroy(): void;
}

export interface ImageSceneLike {
  textures: {
    exists(key: string): boolean;
    get(key: string): {
      has(frame: string): boolean;
      add(frame: string, sourceIndex: number, x: number, y: number, w: number, h: number): unknown;
      getSourceImage(): { width: number; height: number };
    };
    /** Makes the scaled copy of a tileset of small tiles (world/tilemap/scaledTexture.ts). */
    createCanvas?: TexturesLike["createCanvas"];
  };
  add: { image(x: number, y: number, texture: string, frame?: string | number): ImageObject };
}

/** Something else that stands among the characters by its y and is stacked by nobody: a strip of a Scatter (scatter/). */
export interface LooseGuest {
  y: number;
  box: DepthRect;
  setDepth(depth: number): void;
}

/**
 * Creates the Phaser images of a map's image layers. `clear()` destroys them (map change). Anything whose texture
 * is missing is skipped with a warning, so a bad picture never stops the map.
 */
export class ImageLayerRenderer {
  private shown: ImageObject[] = [];
  /** Every drawn image with what it was made from (the looks read these). */
  private drawn: { image: ImageObject; def: ImageObjectDef }[] = [];
  /** The y-sorted ones, with the box they cover. */
  private standing: { image: ImageObject; def: ImageObjectDef; box: DepthRect }[] = [];
  private guests: readonly LooseGuest[] = [];
  private ySortDepth = 20;
  private readonly scene: ImageSceneLike;
  private readonly sprites: SpriteRegistry;
  private readonly warn: (message: string) => void;

  constructor(scene: ImageSceneLike, sprites: SpriteRegistry, warn: (message: string) => void = (m) => console.warn(m)) {
    this.scene = scene;
    this.sprites = sprites;
    this.warn = warn;
  }

  get count(): number {
    return this.shown.length;
  }

  /** The images of the map shown last, with their definitions. */
  get items(): readonly { image: ImageObject; def: ImageObjectDef }[] {
    return this.drawn;
  }

  clear(): void {
    for (const image of this.shown) image.destroy();
    this.shown = [];
    this.drawn = [];
    this.standing = [];
    this.guests = [];
    this.ySort.clear();
  }

  /** Where characters stand among the y-sorted pictures (share it with the RenderBridgeSystem). */
  public readonly ySort = new YSortField();

  /**
   * Draws a map's image layers. `ySortDepth` is the depth the characters stand at (the map's player depth). Every
   * picture keeps its place in the draw order of its layer (and of the layers, by z) against the pictures it overlaps
   * (others go by anchor y, see `ySortDrawOrder`); y-sorting only decides, per
   * picture, whether a character is in front of it or behind it, by comparing the character's y with that picture's
   * anchor y (see `YSortField`). `guests` stand among them (the strips of the map's Scatter nodes).
   */
  show(raw: unknown, options: { ySortDepth?: number; offset?: { x: number; y: number }; guests?: readonly LooseGuest[] } = {}): void {
    this.clear();
    this.guests = options.guests ?? [];
    this.ySortDepth = options.ySortDepth ?? 20;
    const ox = options.offset?.x ?? 0;
    const oy = options.offset?.y ?? 0;
    for (const read of readImageObjects(raw)) {
      const def = ox || oy ? { ...read, x: read.x + ox, y: read.y + oy } : read;
      const image = def.graphic || def.tileset ? this.picture(def) : this.sprite(def);
      if (!image) continue;
      if (def.tint) image.setTint?.(parseInt(def.tint.slice(1), 16));
      image.setDepth(def.depth);
      image.setAlpha(def.opacity);
      image.setFlip(def.flipX, def.flipY);
      if (def.rotation) image.setAngle?.(def.rotation);
      let w = image.width;
      let h = image.height;
      if (def.scale !== 1) {
        const size = displaySize(image.width, image.height, def.scale);
        image.setDisplaySize(size.w, size.h);
        w = size.w;
        h = size.h;
      }
      // A picture inside an entity draws with it (attachedImages), not at a fixed place among the characters.
      if (def.ySort && !def.parent) {
        const left = def.x - (image.originX ?? 0.5) * w;
        const top = def.y - (image.originY ?? 1) * h;
        this.standing.push({ image, def, box: { left, top, right: left + w, bottom: top + h } });
      }
      if (def.mapLook === false) outsideLook.add(image);
      this.shown.push(image);
      this.drawn.push({ image, def });
    }
    this.arrange();
  }

  /**
   * The y-sorted pictures (`others`: those of the connected maps, which stand among the same characters) in the order the layers
   * draw them (`depth`: z, then the editor's order), where they overlap; the ones that do not overlap go by anchor y
   * (`ySortDrawOrder`). Each gets a fixed depth in the characters' band, so only the characters move between them.
   */
  arrange(others: readonly ImageLayerRenderer[] = []): void {
    const sorted = [this, ...others].flatMap((r) => r.standing).sort((a, b) => a.def.depth - b.def.depth);
    const standing: LooseGuest[] = sorted.map((s) => ({ y: s.def.y, box: s.box, setDepth: (depth) => void s.image.setDepth(depth) }));
    for (const r of [this, ...others]) for (const guest of r.guests) standing.push(guest);
    const order = ySortDrawOrder(standing.map((s) => s.y), standing.map((s) => s.box), sorted.length).map((k) => standing[k]);
    this.ySort.set(this.ySortDepth, order.map((s) => s.y), order.map((s) => s.box));
    order.forEach((s, i) => s.setDepth(this.ySort.pictureDepth(i)));
  }

  private picture(def: ImageObjectDef): ImageObject | null {
    const id = def.graphic ?? def.tileset!;
    let key = def.graphic ? pictureTextureKey(id) : id;
    if (!this.scene.textures.exists(key)) {
      this.warn(`[ImageLayers] ${def.graphic ? "picture" : "tileset"} "${id}" is not loaded (run \`npm run assets:sync\`); "${def.name}" is skipped`);
      return null;
    }
    // A tileset of tiles smaller than 32 px: its crop is in the scaled copy's pixels.
    const s = def.tilesetScale;
    if (def.tileset && s && (s.x !== 1 || s.y !== 1) && this.scene.textures.createCanvas) {
      key = scaledTexture(this.scene.textures as TexturesLike, key, s.x, s.y);
    }
    const texture = this.scene.textures.get(key);
    // Always name the frame: adding a crop frame makes it the texture's default one, so an unnamed frame would show
    // a crop on the next visit to a map (Phaser's whole-picture frame is `__BASE`).
    let frame = WHOLE_PICTURE_FRAME;
    if (def.crop) {
      const source = texture.getSourceImage();
      const c = def.crop;
      if (c.w < 1 || c.h < 1 || c.x < 0 || c.y < 0 || c.x + c.w > source.width || c.y + c.h > source.height) {
        this.warn(`[ImageLayers] "${def.name}": crop ${c.x},${c.y} ${c.w}x${c.h} is outside the ${source.width}x${source.height} picture; showing all of it`);
      } else {
        frame = cropFrameName(c);
        if (!texture.has(frame)) texture.add(frame, 0, c.x, c.y, c.w, c.h);
      }
    }
    const image = this.scene.add.image(def.x, def.y, key, frame);
    image.setOrigin(def.originX, def.originY);
    return image;
  }

  private sprite(def: ImageObjectDef): ImageObject | null {
    const props = normalizeProps("Sprite", { asset: def.sprite });
    const built = buildSpriteComponents(props, this.sprites);
    if (!built.ok) {
      this.warn(`[ImageLayers] "${def.name}": ${built.reason}; it is skipped`);
      return null;
    }
    const { texture, frame, originX, originY } = built.value.sprite;
    if (!this.scene.textures.exists(texture)) {
      this.warn(`[ImageLayers] sprite "${def.sprite}" is not loaded; "${def.name}" is skipped`);
      return null;
    }
    const image = this.scene.add.image(def.x, def.y, texture, frame);
    image.setOrigin(originX, originY);
    return image;
  }
}
