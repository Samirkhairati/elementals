// The plants of the running map and of the maps connected to it (docs/vegetation.md "In the game"). The shared renderer
// (shared/scatter/renderer.ts, the one the editor draws with) draws them on Phaser's own WebGL context. A node whose plants stand
// among the characters is cut into strips, one Phaser object each, so its place in the draw order is decided like a picture's
// (ecs/depth.ts); strips with nothing between them are drawn in one go. The canvas renderer draws them standing still.
import Phaser from "phaser";
import { TransformComponent } from "@/ecs/components/TransformComponent";
import { FreeMovementComponent } from "@/ecs/components/FreeMovementComponent";
import { GridMovementComponent } from "@/ecs/components/GridMovementComponent";
import type { World } from "@/ecs/World";
import { layerDepth } from "@/ecs/depth";
import { outsideLook } from "@/look/outsideLook";
import { pictureTextureKey, type LooseGuest } from "@/world/imageLayers";
import { readScatters, type ExportedScatter } from "@shared/scatter/exported.ts";
import { coverHeight, standsIn } from "@shared/scatter/cover.ts";
import { ScatterField, blockOf, stripStands } from "@shared/scatter/field.ts";
import { Footprints, type Push } from "@shared/scatter/motion.ts";
import { plantPictures, type PlantPictures } from "@shared/scatter/pictures.ts";
import { inArea } from "@shared/scatter/place.ts";
import type { ScatterPlant } from "@shared/scatter/recipe.ts";
import { ScatterRenderer, type ScatterMesh } from "@shared/scatter/renderer.ts";
import { plantShadows, type PlantShadow as ThrownShadow } from "@shared/scatter/shadows.ts";

type Camera = Phaser.Cameras.Scene2D.Camera;
type Matrix = Phaser.GameObjects.Components.TransformMatrix;
/** What Phaser calls to draw an object, on either renderer. */
interface Drawn {
  type: string;
  renderWebGL(renderer: unknown, self: Phaser.GameObjects.GameObject, camera: Camera, parent?: Matrix): void;
  renderCanvas(renderer: unknown, self: Phaser.GameObjects.GameObject, camera: Camera, parent?: Matrix): void;
}
/** The parts of Phaser's WebGL renderer its types leave out. */
interface RendererState {
  currentBlendMode: number;
  nextTypeMatch: boolean;
}

/** Phaser draws neighbours of one type in one batch: this one says strips may wait for each other. */
const STRIP_TYPE = "Vegetation";
/** Around the view: the camera moves on before the next look at what shows. */
const VIEW_MARGIN = 48;
/** Things outside the view still throw shadows into it. */
const SHADOW_MARGIN = 256;

interface Strip {
  strip: number;
  object: Phaser.GameObjects.Extern;
}

/** One Vegetation node. */
interface Meadow {
  def: ExportedScatter;
  field: ScatterField;
  pictures: PlantPictures;
  mesh: ScatterMesh | null;
  offset: { x: number; y: number };
  /** How high it hides who stands in it, pixels above the feet. */
  cover: number;
  /** Among the characters: an object per strip. Else one for all of it. */
  strips: Strip[];
  whole: Phaser.GameObjects.Extern | null;
  /** The strips shown now. */
  first: number;
  last: number;
}

/** The vegetation of one map; `guests` go to its ImageLayerRenderer, which puts them among the characters. */
export interface MapVegetation {
  readonly guests: readonly LooseGuest[];
  destroy(): void;
}

export class Vegetation {
  private readonly scene: Phaser.Scene;
  private readonly renderer: Phaser.Renderer.WebGL.WebGLRenderer | null;
  private drawer: ScatterRenderer | null = null;
  private readonly meadows = new Set<Meadow>();
  private readonly footprints = new Footprints();
  private pushes: readonly Push[] = [];
  private origin = { x: 0, y: 0 };
  /** Strips waiting to be drawn together, from the back to the front. */
  private waiting: { meadow: Meadow; first: number; last: number }[] = [];
  private failed = false;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    const r = scene.game.renderer;
    this.renderer = r instanceof Phaser.Renderer.WebGL.WebGLRenderer ? r : null;
    // After a lost context every WebGL object is gone: they are made again with the next frame.
    this.renderer?.on(Phaser.Renderer.Events.RESTORE_WEBGL, this.forget);
  }

  /** The vegetation of a map, its first pixel at `offset` of the map being played. */
  add(raw: unknown, offset = { x: 0, y: 0 }): MapVegetation {
    const own = readScatters(raw).flatMap((def) => (def.visible && def.area.box ? (this.grow(def, offset) ?? []) : []));
    for (const m of own) this.meadows.add(m);
    const guests = own.flatMap((m) =>
      m.strips.map(({ strip, object }): LooseGuest => {
        const box = m.field.stripBox(strip);
        return {
          y: stripStands(strip, m.def.recipe.contact.cover) + offset.y,
          box: { left: box.left + offset.x, right: box.right + offset.x, top: box.top + offset.y, bottom: box.bottom + offset.y },
          setDepth: (depth) => void object.setDepth(depth),
        };
      }),
    );
    return { guests, destroy: () => own.forEach((m) => this.remove(m)) };
  }

  /** The player crossed into a connected map that begins at (dx, dy) of the last one: what is bent stays bent. */
  crossed(dx: number, dy: number): void {
    this.footprints.shift(dx, dy);
  }

  /** Another map, with nothing of the last one on screen. */
  reset(): void {
    this.footprints.clear();
  }

  /** Every frame, after the world moved. `origin`: where the map lies in its group, so waves roll on across an edge. */
  update(world: World, origin: { x: number; y: number }, delta: number): void {
    this.origin = origin;
    if (this.meadows.size === 0) return;
    const view = this.scene.cameras.main.worldView;
    this.pushes = this.footprints.update(walkersOf(world), { x: view.centerX, y: view.centerY }, delta / 1000);
    for (const m of this.meadows) this.showStrips(m, this.viewOf(m, VIEW_MARGIN));
    for (const step of this.footprints.steps) this.leaves(step);
  }

  /** What the light needs of the plants that throw shadows. */
  shadows(): ThrownShadow[] {
    if (!this.renderer) return [];
    const out: ThrownShadow[] = [];
    for (const m of this.meadows) {
      if (m.def.recipe.plants.every((p) => p.shadow === "none")) continue;
      const mesh = this.meshOf(m, true);
      if (!mesh) continue;
      const depthOf = (strip: number) => (m.whole ?? m.strips[strip - m.field.first].object).depth;
      out.push(...plantShadows(m.field, mesh, this.viewOf(m, SHADOW_MARGIN), m.offset, depthOf));
    }
    return out;
  }

  /** How much of somebody whose feet are at (x, y) the plants hide, pixels above the feet. */
  coverAt(x: number, y: number): number {
    let most = 0;
    for (const m of this.meadows) if (m.cover > most) most = Math.max(most, m.cover * standsIn(m.def.area, x - m.offset.x, y - m.offset.y));
    return most;
  }

  destroy(): void {
    this.renderer?.off(Phaser.Renderer.Events.RESTORE_WEBGL, this.forget);
    for (const m of [...this.meadows]) this.remove(m);
    this.drawer?.dispose();
    this.drawer = null;
  }

  // ── making ──────────────────────────────────────────────────────────────────────────────────────

  private grow(def: ExportedScatter, offset: { x: number; y: number }): Meadow | null {
    const pictures = plantPictures(def.recipe.plants, (p) => this.pictureOf(p, def.name), makeCanvas);
    const { places } = pictures.atlas;
    if (places.every((p) => p === null)) return null;
    const meadow: Meadow = { def, field: new ScatterField(def.recipe, def.area, places), pictures, mesh: null, offset: { ...offset }, cover: coverHeight(def.recipe, places), strips: [], whole: null, first: 0, last: -1 };
    const { field } = meadow;
    if (def.recipe.contact.among) {
      for (let strip = field.first; strip <= field.last; strip++) {
        meadow.strips.push({ strip, object: this.object(def, (camera, parent, object) => this.queue(meadow, strip, strip, object, camera, parent)) });
      }
    } else {
      meadow.whole = this.object(def, (camera, parent, object) => this.queue(meadow, meadow.first, meadow.last, object, camera, parent)).setDepth(layerDepth(def.z, def.topIndex));
    }
    return meadow;
  }

  private object(def: ExportedScatter, draw: (camera: Camera, parent: Matrix | undefined, object: Phaser.GameObjects.GameObject) => void): Phaser.GameObjects.Extern {
    const object = this.scene.add.extern().setVisible(false);
    const drawn = object as unknown as Drawn;
    drawn.type = STRIP_TYPE;
    drawn.renderWebGL = drawn.renderCanvas = (_renderer, self, camera, parent) => draw(camera, parent, self);
    if (!def.mapLook) outsideLook.add(object);
    return object;
  }

  private pictureOf(plant: ScatterPlant, name: string) {
    const key = plant.graphicId ? pictureTextureKey(plant.graphicId) : plant.tilesetId!;
    if (!this.scene.textures.exists(key)) {
      console.warn(`[Vegetation] "${name}": ${plant.graphicId ? "picture" : "tileset"} "${plant.graphicId ?? plant.tilesetId}" is not loaded (run \`npm run assets:sync\`); it does not grow`);
      return null;
    }
    const image = this.scene.textures.get(key).getSourceImage() as HTMLImageElement;
    return { image, width: image.width, height: image.height };
  }

  private remove(m: Meadow): void {
    if (!this.meadows.delete(m)) return;
    if (m.mesh) this.drawer?.drop(m.mesh);
    m.whole?.destroy();
    for (const { object } of m.strips) object.destroy();
  }

  private readonly forget = (): void => {
    this.drawer = null;
    for (const m of this.meadows) m.mesh = null;
  };

  // ── what shows ──────────────────────────────────────────────────────────────────────────────────

  /** The view in a node's own map pixels. */
  private viewOf(m: Meadow, margin: number) {
    const v = this.scene.cameras.main.worldView;
    return { x: v.x - m.offset.x - margin, y: v.y - m.offset.y - margin, width: v.width + 2 * margin, height: v.height + 2 * margin };
  }

  private showStrips(m: Meadow, view: ReturnType<Vegetation["viewOf"]>): void {
    const { first, last } = m.field.stripsIn(view);
    if (last >= first) this.ahead(m, first, last);
    if (first === m.first && last === m.last) return;
    if (m.whole) m.whole.setVisible(last >= first);
    else {
      const at = (strip: number) => m.strips[strip - m.field.first]?.object;
      for (let s = m.first; s <= m.last; s++) if (s < first || s > last) at(s)?.setVisible(false);
      for (let s = first; s <= last; s++) if (s < m.first || s > m.last) at(s)?.setVisible(true);
    }
    m.first = first;
    m.last = last;
  }

  /** Works out the block next to the ones in view before the camera gets there. */
  private ahead(m: Meadow, first: number, last: number): void {
    for (const block of [blockOf(last) + 1, blockOf(first) - 1]) {
      if (m.field.known(block) || block < blockOf(m.field.first) || block > blockOf(m.field.last)) continue;
      m.field.block(block);
      return;
    }
  }

  /** A few bits fly up where somebody stepped into plants that have leaves to lose. */
  private leaves(step: { x: number; y: number }): void {
    for (const m of this.meadows) {
      const { leaves } = m.def.recipe.contact;
      if (!leaves || !inArea(m.def.area, step.x - m.offset.x, step.y - m.offset.y - 0.5)) continue;
      const depth = m.whole?.depth ?? m.strips[0]?.object.depth ?? 0;
      for (let i = 0; i < 3; i++) {
        const side = Math.random() * 2 - 1;
        const bit = this.scene.add.rectangle(step.x + side * 8, step.y - 4 - Math.random() * 6, 2, 2, parseInt(leaves.slice(1), 16)).setDepth(Math.floor(depth) + 0.9995);
        this.scene.tweens.add({ targets: bit, x: bit.x + side * 10, y: { value: bit.y - 10 - Math.random() * 6, ease: "Quad.out" }, alpha: { value: 0, ease: "Quad.in" }, duration: 450 + Math.random() * 200, onComplete: () => bit.destroy() });
      }
    }
  }

  // ── drawing ─────────────────────────────────────────────────────────────────────────────────────

  /** Phaser asks for some strips: they wait while the next thing it draws is a strip too. */
  private queue(meadow: Meadow, first: number, last: number, object: Phaser.GameObjects.GameObject, camera: Camera, parent?: Matrix): void {
    const before = this.waiting[this.waiting.length - 1];
    if (before?.meadow === meadow && before.last + 1 === first) before.last = last;
    else this.waiting.push({ meadow, first, last });
    if (this.renderer && (this.renderer as unknown as RendererState).nextTypeMatch) return;
    const matrix = Phaser.GameObjects.GetCalcMatrix(object, camera, parent as Matrix).calc;
    const waiting = this.waiting;
    this.waiting = [];
    if (!this.renderer) this.drawStill(waiting, matrix, camera);
    else if (!this.failed) this.drawAll(this.renderer, waiting, matrix, camera);
  }

  private drawAll(renderer: Phaser.Renderer.WebGL.WebGLRenderer, waiting: Vegetation["waiting"], m: Matrix, camera: Camera): void {
    const { width, height } = renderer;
    // (what takes the map's look off things draws them with a blend mode of its own, LookReach.ts)
    const blend = (renderer as unknown as RendererState).currentBlendMode;
    renderer.pipelines.clear();
    renderer.setBlendMode(blend);
    const toClip = { x: [(2 * m.a) / width, (2 * m.c) / width, (2 * m.e) / width - 1], y: [(-2 * m.b) / height, (-2 * m.d) / height, 1 - (2 * m.f) / height] } as const;
    try {
      withTexture(renderer.gl, () => {
        for (const { meadow, first, last } of waiting) {
          const mesh = this.meshOf(meadow, false);
          if (!mesh || !this.drawer) continue;
          this.drawer.draw(mesh, first, last, { toClip, time: this.scene.time.now / 1000, pushes: this.pushes, offset: meadow.offset, origin: this.origin, alpha: meadow.def.opacity * camera.alpha });
        }
      });
    } catch (err) {
      // No plants rather than a game that does not draw.
      this.failed = true;
      console.warn("[Vegetation] cannot be drawn:", err);
    }
    renderer.pipelines.rebind();
  }

  /** The plants of a node on the graphics card. `outside`: not while Phaser draws, so its bound texture is put back. */
  private meshOf(m: Meadow, outside: boolean): ScatterMesh | null {
    const { renderer } = this;
    if (m.mesh || !renderer || this.failed) return m.mesh;
    const make = () => {
      this.drawer ??= new ScatterRenderer(renderer.gl);
      m.mesh = this.drawer.mesh(m.field, m.pictures.atlas, m.pictures.canvas);
    };
    if (outside) withTexture(renderer.gl, make);
    else make();
    return m.mesh;
  }

  /** The canvas renderer: the plants as they are painted. */
  private drawStill(waiting: Vegetation["waiting"], matrix: Matrix, camera: Camera): void {
    const ctx = (this.scene.game.renderer as Phaser.Renderer.Canvas.CanvasRenderer).currentContext;
    ctx.save();
    // (set, not multiplied: Phaser leaves the last camera on the context)
    matrix.setToContext(ctx);
    ctx.imageSmoothingEnabled = false;
    for (const { meadow, first, last } of waiting) {
      ctx.globalAlpha = meadow.def.opacity * camera.alpha;
      const { atlas, canvas } = meadow.pictures;
      for (const p of meadow.field.plantsOn(first, last)) {
        const at = atlas.places[p.kind];
        if (!at) continue;
        ctx.save();
        ctx.translate(p.x + meadow.offset.x, p.y + meadow.offset.y);
        ctx.scale(p.flip ? -p.scale : p.scale, p.scale);
        ctx.drawImage(canvas, at.x, at.y, at.w, at.h, -at.w / 2, -at.h, at.w, at.h);
        ctx.restore();
      }
    }
    ctx.restore();
  }
}

/** Who bends the plants: everything that can walk. */
const walkersOf = (world: World): { id: number; x: number; y: number }[] =>
  world
    .view(TransformComponent)
    .filter(([entity]) => world.getComponent(entity, GridMovementComponent) !== undefined || world.getComponent(entity, FreeMovementComponent) !== undefined)
    .map(([entity, t]) => ({ id: entity as number, x: t.x, y: t.y }));

function makeCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

/** Runs `draw`, which uses texture unit 0, and gives Phaser its own texture back. */
function withTexture(gl: WebGLRenderingContext, draw: () => void): void {
  const unit = gl.getParameter(gl.ACTIVE_TEXTURE) as number;
  gl.activeTexture(gl.TEXTURE0);
  const bound = gl.getParameter(gl.TEXTURE_BINDING_2D) as WebGLTexture | null;
  try {
    draw();
  } finally {
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, bound);
    gl.activeTexture(unit);
  }
}
