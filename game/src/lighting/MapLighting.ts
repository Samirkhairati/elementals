// The light of the running map (docs/lighting.md): the sun's shadows of the Shadow Bodies, the lamps, the light level and the god
// rays, drawn over the world and under the UI. One Phaser Extern object that hands Phaser's WebGL context to the shared renderer
// (shared/light/renderer.ts, the one the editor draws with) and puts Phaser's own state back after it. Everything is read from the
// world every frame, so moving things and lights work. The light map it makes is what the looks' light masks and shaders read; a
// layer's look, drawn before this, reads the last frame's. The canvas renderer has no light.
import Phaser from "phaser";
import type { Entity } from "@/ecs/Entity";
import type { World } from "@/ecs/World";
import { settingsStore } from "@/core/SettingsStore";
import { lookState } from "@/look/lookState";
import { lookView } from "@/look/pipelines";
import { lightIn } from "@shared/engine/light.ts";
import type { LightProps } from "@shared/engine/types.ts";
import { boxAround, intersect, type Rect } from "@shared/light/mesh.ts";
import { crossDaylight, daylightOf, type Daylight } from "@shared/light/daylight.ts";
import { lightsAnything, type LightFrame, type LightPicture } from "@shared/light/frame.ts";
import { LightRenderer } from "@shared/light/renderer.ts";
import { lampsOf, sunNodeOf } from "./lights";
import { bridgeShadowsOf, shadowBoxesOf, shadowOvalsOf } from "./shadowBoxes";
import { outlinesOf, type DrawnPicture, type Outline } from "./shadowPictures";
import { sunState } from "./sunState";
import type { PlantShadow } from "@shared/scatter/shadows.ts";

/** Above every layer and character, below the debug grid. */
const LIGHT_DEPTH = 99;
/** Extra pixels around the view, so a camera shake shows no edge. */
const VIEW_MARGIN = 16;
const TEXTURE_UNITS = [0, 1, 2, 3] as const;

/** What throws shadows besides the bodies (the scene's drawn pictures). */
export interface LightSources {
  pictures: () => readonly { image: DrawnPicture; parent?: string }[];
  spriteOf: (entity: Entity) => DrawnPicture | undefined;
}

/** A connected map's entities, at its place beside the current one. */
export interface MapBeside extends LightSources {
  key: string;
  world: World;
}

/** What is around the map being played. */
export interface Surroundings {
  /** Where there is ground (the map and its connected ones); no light falls beside it. */
  grounds: readonly Rect[];
  maps: readonly MapBeside[];
  /** The shadows of the scattered plants of all of them. */
  plants?: readonly PlantShadow[];
  /** How much of somebody standing at a place the plants hide, pixels above the feet. */
  coverAt?: (x: number, y: number) => number;
  /** Where the map lies in its group, so clouds and rays go on across an edge. */
  origin: { x: number; y: number };
}

export class MapLighting {
  private readonly scene: Phaser.Scene;
  private readonly renderer: Phaser.Renderer.WebGL.WebGLRenderer | null;
  private readonly object: Phaser.GameObjects.Extern | null = null;
  private readonly sources: LightSources;
  private lights: LightRenderer | null = null;
  /** A look read the light map in the last frame. */
  private read = false;
  private frame: Omit<LightFrame, "area"> | null = null;
  /** The box around the ground. */
  private limits: Rect | null = null;
  /** The light of a map as it is at a time, for the one shown now and the one just left. */
  private daylight: ((time: number) => Daylight) | null = null;
  private fade: { from: (time: number) => Daylight; start: number; ms: number } | null = null;
  private failed = false;

  constructor(scene: Phaser.Scene, sources: LightSources) {
    this.scene = scene;
    this.sources = sources;
    const r = scene.game.renderer;
    this.renderer = r instanceof Phaser.Renderer.WebGL.WebGLRenderer ? r : null;
    if (!this.renderer) return;
    this.object = scene.add.extern().setDepth(LIGHT_DEPTH).setVisible(false);
    (this.object as unknown as { render: (renderer: unknown, camera: unknown, matrix: Phaser.GameObjects.Components.TransformMatrix) => void }).render = (_r, _c, matrix) => this.render(matrix);
    // After a lost context every WebGL object is gone: they are made again with the next frame.
    this.renderer.on(Phaser.Renderer.Events.RESTORE_WEBGL, this.forget);
  }

  /** The player walks into a connected map: its light comes in over the one shown now, instead of at once. */
  crossing(ms: number): void {
    if (this.daylight) this.fade = { from: this.now(this.daylight), start: this.scene.time.now, ms };
  }

  /** Another map is shown: unless it was walked into just now, its light is there at once. */
  mapEntered(): void {
    if (this.fade?.start !== this.scene.time.now) this.fade = null;
  }

  /** `light` with what is left of the fade that goes on now. */
  private now(light: (time: number) => Daylight): (time: number) => Daylight {
    const { fade } = this;
    if (!fade) return light;
    const t = Math.min(1, (this.scene.time.now - fade.start) / fade.ms);
    const eased = t * t * (3 - 2 * t);
    return (time) => crossDaylight(fade.from(time), light(time), eased);
  }

  /** Every frame, after the world moved. */
  update(world: World, around: Surroundings): void {
    const sun = sunNodeOf(world);
    const { blend } = lookState;
    const now = sun && lightIn(sun, blend.to);
    const before = sun && blend.t < 1 ? lightIn(sun, blend.from) : now;
    sunState.node = blend.t < 0.5 ? before : now;
    if (!this.object) return;
    this.limits = boxAround(around.grounds);
    const settings = sunState.settings(settingsStore.sun);
    const time = this.scene.time.now / 1000;
    const lightOf = (node: LightProps | null) => {
      const own = sunState.settings(settingsStore.sun, node);
      const hour = sunState.hourFor(node);
      return (at: number) => daylightOf(node, own, hour, at);
    };
    const [from, to] = [lightOf(before), lightOf(now)];
    this.daylight = before === now ? to : (at) => crossDaylight(from(at), to(at), blend.t);
    if (this.fade && this.scene.time.now >= this.fade.start + this.fade.ms) this.fade = null;
    const maps: MapBeside[] = [{ key: "", world, ...this.sources }, ...around.maps];
    this.frame = {
      ...this.now(this.daylight)(time),
      ...(this.limits ? { grounds: around.grounds } : {}),
      origin: around.origin,
      lamps: maps.flatMap((m) => lampsOf(m.world, blend, time, m.key)),
      boxes: maps.flatMap((m) => shadowBoxesOf(m.world, m.key)),
      ovals: [...maps.flatMap((m) => shadowOvalsOf(m.world)), ...(around.plants ?? []).flatMap((p) => p.oval ?? [])],
      decks: maps.flatMap((m) => bridgeShadowsOf(m.world)),
      pictures: [
        ...maps.flatMap((m) => picturesOf(outlinesOf(m.world, { pictures: m.pictures(), spriteOf: m.spriteOf, characters: settings.characters, map: m.key, coverAt: around.coverAt }))),
        ...(around.plants ?? []).flatMap((p) => (p.picture ? [{ depth: p.depth, picture: p.picture }] : [])),
      ]
        .sort((a, b) => a.depth - b.depth)
        .map((p) => p.picture),
    };
    this.read = lookView.lightRead;
    lookView.lightRead = false;
    const shown = !this.failed && lightsAnything(this.frame, this.read);
    this.object.setVisible(shown);
    if (!shown) lookView.light = null;
  }

  destroy(): void {
    this.renderer?.off(Phaser.Renderer.Events.RESTORE_WEBGL, this.forget);
    this.object?.destroy();
    lookView.light = null;
    sunState.node = null;
    this.lights?.dispose();
    this.lights = null;
  }

  private readonly forget = (): void => {
    this.lights = null;
    lookView.light = null;
  };

  private render(matrix: Phaser.GameObjects.Components.TransformMatrix): void {
    const { renderer, frame } = this;
    if (!renderer || !frame || this.failed) return;
    const v = this.scene.cameras.main.worldView;
    const view: Rect = { x: v.x - VIEW_MARGIN, y: v.y - VIEW_MARGIN, width: v.width + 2 * VIEW_MARGIN, height: v.height + 2 * VIEW_MARGIN };
    const area = this.limits ? intersect(view, this.limits) : view;
    const gl = renderer.gl;
    // Phaser's own state, put back at the end (its pipelines set the rest again in `rebind`, and whoever clears sets the colour first).
    // Only what the browser knows by itself: the scissor's box and the clear colour have to come back from the graphics card, and waiting took a
    // third of the game's own time per frame (the renderer leaves the one alone and nobody needs the other).
    const framebuffer = gl.getParameter(gl.FRAMEBUFFER_BINDING) as WebGLFramebuffer | null;
    const viewport = gl.getParameter(gl.VIEWPORT) as Int32Array;
    const scissor = gl.isEnabled(gl.SCISSOR_TEST);
    const unit = gl.getParameter(gl.ACTIVE_TEXTURE) as number;
    const bound = TEXTURE_UNITS.map((i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      return gl.getParameter(gl.TEXTURE_BINDING_2D) as WebGLTexture | null;
    });
    (renderer as unknown as { vaoExtension: OES_vertex_array_object | null }).vaoExtension?.bindVertexArrayOES(null);
    const home = () => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
      gl.viewport(viewport[0], viewport[1], viewport[2], viewport[3]);
      if (scissor) gl.enable(gl.SCISSOR_TEST);
    };
    try {
      this.lights ??= new LightRenderer(gl);
      const lit = this.lights.prepare({ ...frame, area }, this.read);
      home();
      if (lit) {
        const { width, height } = renderer;
        const m = matrix;
        this.lights.composite((x, y) => [((m.a * x + m.c * y + m.e) / width) * 2 - 1, 1 - ((m.b * x + m.d * y + m.f) / height) * 2], { x: v.centerX, y: v.centerY });
      }
      const { map } = this.lights;
      lookView.light = map && { tex: map.texture, rect: map.rect };
    } catch (err) {
      // No light rather than a game that does not draw.
      this.failed = true;
      lookView.light = null;
      console.warn("[Light] shadows and lights are off:", err);
      home();
    }
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.FUNC_ADD);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    bound.forEach((texture, i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, texture);
    });
    gl.activeTexture(unit);
  }
}

/** The outlines with the texture and the part of it they show, and where each is in the draw order. */
function picturesOf(outlines: readonly Outline[]): { depth: number; picture: LightPicture }[] {
  return outlines.flatMap(({ image, shown = 1, ...place }) => {
    const texture = (image.frame.glTexture as unknown as { webGLTexture?: WebGLTexture | null } | null)?.webGLTexture;
    if (!texture) return [];
    const { u0, v0, u1, v1 } = image.frame;
    const [top, bottom] = image.flipY ? [v1, v0] : [v0, v1];
    return [{ depth: image.depth, picture: { ...place, texture, uv: [image.flipX ? u1 : u0, top, image.flipX ? u0 : u1, top + (bottom - top) * shown] as const } }];
  });
}
