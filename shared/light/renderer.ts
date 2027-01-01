// The light renderer (docs/lighting.md "How it is drawn"): the sun's shadows, lamps, the light level and the god rays of one view, in
// plain WebGL 1 calls on a context it is given, so the game (inside Phaser's) and the editor (its look canvas) draw the same.
// `prepare` works out the maps, `composite` puts them over the picture; the light map stays for the looks' masks and shaders.
// The caller keeps the context's own state: every call here may change programs, buffers, textures 0 to 3 and blending.
import { deckShadowArea, type DeckShadow } from './bridgeShadow.ts';
import { CUT_MAX, shadowBoxTop, type CutBox, type ShadowBox, type ShadowCut } from '../engine/shadowBody.ts';
import { LIGHT_HEIGHT_MAX } from '../look/schema.ts';
import { lampReaches, lowLight, sameLight, sameNode, type Lamp, type LightFrame, type LightPicture } from './frame.ts';
import { castPlan, castTop, faceMesh, onGrid, pictureTurn, solidMesh, VERTEX_FLOATS, type CastPlan, type Rect } from './mesh.ts';
import {
  BEAMS_FRAG,
  BEAM_SHRINK,
  BLOOM_TAPS,
  BLUR_FRAG,
  BODY_FRAG,
  BODY_VERT,
  COPY_FRAG,
  DRAW_HALO_FRAG,
  DRAW_AIR_FRAG,
  DRAW_LIGHT_FRAG,
  DECK_FRAG,
  DRAW_OVAL_FRAG,
  DRAW_SHADOW_FRAG,
  DRAW_VERT,
  HOLD_MAX,
  LAMP_FRAG,
  PICTURE_FRAG,
  PICTURE_VERT,
  QUAD_VERT,
  RIM_FRAG,
  SHADE_FRAG,
  SMOOTH_FRAG,
  SOLID_FRAG,
  SOLID_VERT,
} from './shaders.ts';

/** The largest side of a texture; a bigger area gets coarser texels. */
const TEXTURE_MAX = 2048;
/** Lamps drawn at once, the brightest first. */
const LAMPS_MAX = 32;
/** A lamp's shadows are looked up this many radii around it (a high point's own light lands further out). */
const LAMP_REACH = 1.6;
const LAMP_TEXTURE_MAX = 1024;
/** Shadows are a dark blue, not black: they read as shade, not as holes. */
const SHADOW_RGB = [0.04, 0.05, 0.12] as const;
/** How far the bloom of a bright edge reaches, map pixels, and the texels of the edges one of its own is. */
const BLOOM_REACH = 26;
const BLOOM_SHRINK = 2;
const FULL_QUAD = new Float32Array([-1, -1, 0, 0, 1, -1, 0, 0, -1, 1, 0, 0, -1, 1, 0, 0, 1, -1, 0, 0, 1, 1, 0, 0]);
/** The texels x0..x1, y0..y1 of a map in which `w` x `h` are in use. */
function quadOf(x0: number, y0: number, x1: number, y1: number, w: number, h: number): Float32Array {
  const [l, r, t, b] = [(x0 / w) * 2 - 1, (x1 / w) * 2 - 1, (y0 / h) * 2 - 1, (y1 / h) * 2 - 1];
  return new Float32Array([l, t, 0, 0, r, t, 0, 0, l, b, 0, 0, l, b, 0, 0, r, t, 0, 0, r, b, 0, 0]);
}

interface Target {
  texture: WebGLTexture;
  framebuffer: WebGLFramebuffer;
  /** Its size, and the part the pass under way uses. */
  width: number;
  height: number;
  usedW: number;
  usedH: number;
  /** Read between its pixels, instead of the nearest one. */
  smooth: boolean;
}

interface Program {
  program: WebGLProgram;
  body: number;
  uniform(name: string): WebGLUniformLocation | null;
}

const PROGRAMS = {
  body: [BODY_VERT, BODY_FRAG],
  solid: [SOLID_VERT, SOLID_FRAG],
  picture: [PICTURE_VERT, PICTURE_FRAG],
  shade: [QUAD_VERT, SHADE_FRAG],
  deck: [QUAD_VERT, DECK_FRAG],
  beams: [QUAD_VERT, BEAMS_FRAG],
  lamp: [QUAD_VERT, LAMP_FRAG],
  rim: [QUAD_VERT, RIM_FRAG],
  blur: [QUAD_VERT, BLUR_FRAG],
  smooth: [QUAD_VERT, SMOOTH_FRAG],
  copy: [QUAD_VERT, COPY_FRAG],
  drawShadow: [DRAW_VERT, DRAW_SHADOW_FRAG],
  drawLight: [DRAW_VERT, DRAW_LIGHT_FRAG],
  drawOval: [DRAW_VERT, DRAW_OVAL_FRAG],
  drawAir: [DRAW_VERT, DRAW_AIR_FRAG],
  drawHalo: [DRAW_VERT, DRAW_HALO_FRAG],
} as const;

/** The light map: where the looks read what the light does (channels: LIGHT_MAP_GLSL in shared/look/shader.ts). */
export interface LightMap {
  texture: WebGLTexture;
  /** Map pixels -> uv: (world - xy) / zw. */
  rect: [number, number, number, number];
}

/** A cast map as the passes look it up. */
interface Casts {
  target: Target;
  region: Rect;
  top: number;
}

interface Prepared {
  frame: LightFrame;
  shade: Rect;
  scale: number;
  lamps: Lamp[];
  /** The part of the map worked out, and whether all of it was asked for. */
  area: Rect;
  whole: boolean;
  grain: number;
  /** Which of the maps this frame has. */
  beams: Target | null;
  lit: Target | null;
  rims: Target | null;
}

export class LightRenderer {
  private readonly gl: WebGLRenderingContext;
  private readonly programs = new Map<keyof typeof PROGRAMS, Program>();
  private readonly targets = new Map<string, Target>();
  private readonly buffer: WebGLBuffer;
  private readonly max: number | null;
  /** The largest side of a map: a bigger area gets coarser texels. */
  private readonly size: number;
  private prepared: Prepared | null = null;
  /** What the last `prepare` worked out, null when it had nothing to light. */
  map: LightMap | null = null;

  constructor(gl: WebGLRenderingContext, size = TEXTURE_MAX) {
    this.gl = gl;
    this.size = size;
    this.buffer = made(gl.createBuffer(), 'buffer');
    // Keeps the higher of two overlapping shadows; without it the later one wins.
    this.max = gl.getExtension('EXT_blend_minmax')?.MAX_EXT ?? ('MAX' in gl ? (gl as unknown as WebGL2RenderingContext).MAX : null);
  }

  dispose(): void {
    const { gl } = this;
    for (const p of this.programs.values()) gl.deleteProgram(p.program);
    for (const t of this.targets.values()) {
      gl.deleteTexture(t.texture);
      gl.deleteFramebuffer(t.framebuffer);
    }
    gl.deleteBuffer(this.buffer);
    this.programs.clear();
    this.targets.clear();
    this.prepared = null;
    this.map = null;
  }

  /**
   * Works out the maps of a frame, into textures of its own. False when nothing in sight is lit or shaded. `whole`: the light map is wanted
   * for all of the area, also where nothing shines (a look reads it). The maps of the last frame stay when its light was the same and they
   * hold the area. `room`: where the view may go on to under the same light; then more than the area is worked out, so the next steps of
   * the way find it there. `grain`: map pixels per texel at least (a view zoomed out shows no finer).
   */
  prepare(frame: LightFrame, whole = false, room?: Rect, grain = 1): boolean {
    const { gl, prepared: last } = this;
    const again = last !== null && last.whole === whole && last.grain === grain && sameLight(last.frame, frame);
    if (again && stillServes(last, frame.area, this.size, grain)) {
      this.prepared = { ...last, frame };
      return true;
    }
    this.prepared = null;
    this.map = null;
    const { sun, rays, sky } = frame;
    if (frame.area.width <= 0 || frame.area.height <= 0) return false;
    const area = steadyArea(again && room ? roomier(frame.area, room, this.size, grain) : frame.area, this.size, grain);
    const tallest = Math.max(0, ...frame.boxes.map(shadowBoxTop), ...frame.pictures.map((p) => p.foot - p.top));
    const lamps = frame.lamps
      .filter((l) => lampReaches(l, area, tallest))
      .sort((a, b) => bright(b) - bright(a))
      .slice(0, LAMPS_MAX);
    const level = frame.level.some((v) => v < 0.998);
    const shines = sun.strength > 0;
    const sunRim = sky !== null && sky.rim > 0 && (frame.pictures.length > 0 || frame.boxes.length > 0);
    const air = sky !== null && (sky.clouds !== null || sky.mist !== null || sky.dust !== null);
    const decks = shines ? (frame.decks ?? []) : [];
    const sunCasts = shines || sunRim ? castPlan(frame.pictures, frame.boxes, sun, area) : null;
    const everywhere = whole || rays !== null || air || sunRim || frame.ovals.length > 0 || decks.length > 0 || lamps.length > 0 || level || (sunCasts?.pictures.length ?? 0) > 0;
    const mesh = faceMesh(shines ? frame.boxes : frame.boxes.map((b) => ({ ...b, casts: false })), sun, area, everywhere);
    if (!mesh) return false;

    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.colorMask(true, true, true, true);
    const { shade } = mesh;
    const scale = Math.max(grain, scaleOf(shade, this.size));
    const seen: Rect = { ...shade, width: Math.ceil(shade.width / scale) * scale, height: Math.ceil(shade.height / scale) * scale };
    const faces = this.target('faces', shade.width / scale, shade.height / scale);
    this.begin(faces);
    let p = this.use('body');
    region(gl, p, seen);
    this.draw(mesh.faces);
    this.pictures(
      frame.pictures.filter((o) => o.left < shade.x + shade.width && o.right > shade.x && o.top < shade.y + shade.height && Math.min(o.bottom, o.foot) > shade.y),
      seen,
      scale,
      0,
    );

    const receive = (name: keyof typeof PROGRAMS, casts: Casts | null) => {
      const q = this.use(name);
      gl.uniform3f(q.uniform('uShade'), shade.x, shade.y, scale);
      gl.uniform2f(q.uniform('uFacesSize'), faces.width, faces.height);
      gl.uniform1f(q.uniform('uBias'), mesh.bias + (casts ? casts.top / 255 : 0));
      bind(gl, 0, faces.texture, q.uniform('uFaces'));
      bind(gl, 1, (casts?.target ?? faces).texture, q.uniform('uCasts'));
      gl.uniform4f(q.uniform('uCastRegion'), casts?.region.x ?? 0, casts?.region.y ?? 0, casts?.region.width ?? 1, casts?.region.height ?? 1);
      gl.uniform2f(q.uniform('uCastUsed'), casts ? casts.target.usedW / casts.target.width : 1, casts ? casts.target.usedH / casts.target.height : 1);
      gl.uniform1f(q.uniform('uTallest'), casts?.top ?? 0);
      return q;
    };
    // Every map a pass reads beside the faces has their size, also the part that is not in use: one uv says the same place in all.
    const like = (name: string) => {
      const t = this.target(name, faces.usedW, faces.usedH, true, faces);
      this.begin(t);
      return t;
    };
    const { clouds } = sky ?? { clouds: null };
    const cloudy = (q: Program) => {
      gl.uniform4f(q.uniform('uClouds'), clouds?.cover ?? 0, clouds?.softness ?? 0, clouds?.size ?? 1, clouds?.dark ?? 0);
      gl.uniform2f(q.uniform('uDrift'), clouds?.x ?? 0, clouds?.y ?? 0);
      gl.uniform2f(q.uniform('uOrigin'), frame.origin?.x ?? 0, frame.origin?.y ?? 0);
    };
    /** Draws a pass over a map, added to what is there. */
    const add = (t: Target, quad: Float32Array = FULL_QUAD) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.framebuffer);
      gl.viewport(0, 0, t.usedW, t.usedH);
      gl.enable(gl.BLEND);
      gl.blendEquation(gl.FUNC_ADD);
      gl.blendFunc(gl.ONE, gl.ONE);
      this.draw(quad);
      gl.disable(gl.BLEND);
    };

    let beams: Target | null = null;
    if (rays) {
      const casts = this.casts('rayCasts', castPlan(frame.pictures, frame.boxes, rays, area, rays.height, HOLD_MAX), rays, grain);
      const raw = this.target('rawBeams', faces.usedW / BEAM_SHRINK, faces.usedH);
      this.begin(raw);
      p = receive('beams', casts);
      cloudy(p);
      gl.uniform2f(p.uniform('uSun'), rays.x, rays.y);
      gl.uniform2f(p.uniform('uShift'), rays.shiftX, rays.shiftY);
      gl.uniform1f(p.uniform('uTime'), rays.time);
      gl.uniform4f(p.uniform('uRays'), 1024 / rays.count, rays.thickness, rays.softness, rays.height);
      gl.uniform1f(p.uniform('uBreaks'), rays.breaks);
      this.draw(FULL_QUAD);
      beams = like('beams');
      p = this.use('smooth');
      bind(gl, 0, raw.texture, p.uniform('uFrom'));
      bind(gl, 1, faces.texture, p.uniform('uFaces'));
      gl.uniform2f(p.uniform('uFromSize'), raw.width, raw.height);
      gl.uniform2f(p.uniform('uFacesSize'), faces.width, faces.height);
      gl.uniform3f(p.uniform('uShade'), shade.x, shade.y, scale);
      this.draw(FULL_QUAD);
    }

    const shadows = this.casts('sunCasts', sunCasts, sun, grain);
    let rims: Target | null = null;
    if (sunRim) {
      rims = like('rims');
      p = receive('rim', shadows);
      cloudy(p);
      gl.uniform2f(p.uniform('uSun'), sun.x, sun.y);
      gl.uniform4f(p.uniform('uLamp'), 0, 0, 1, 0);
      gl.uniform3f(p.uniform('uColor'), sky.color[0] * sky.rim, sky.color[1] * sky.rim, sky.color[2] * sky.rim);
      gl.uniform1f(p.uniform('uRimWidth'), sky.rimWidth);
      gl.uniform1f(p.uniform('uBloom'), sky.rimBloom);
      gl.uniform1f(p.uniform('uHasBeams'), beams ? 1 : 0);
      bind(gl, 2, (beams ?? faces).texture, p.uniform('uBeams'));
      add(rims);
    }

    let lit: Target | null = null;
    if (lamps.length > 0) {
      lit = like('lamps');
      if (!rims && lamps.some((l) => l.rim > 0)) rims = like('rims');
      const lampPass = (name: 'lamp' | 'rim', l: Lamp, casts: Casts | null) => {
        const q = receive(name, casts);
        gl.uniform4f(q.uniform('uLamp'), l.x, l.y, l.reach, l.byHeight ? 1 : 2);
        gl.uniform1f(q.uniform('uBulb'), l.height);
        gl.uniform1f(q.uniform('uRadius'), l.radius);
        gl.uniform4f(q.uniform('uCone'), l.cone?.x ?? 0, l.cone?.y ?? 0, l.cone?.cos ?? -1, l.cone ? 1 : 0);
        gl.uniform1f(q.uniform('uSoftness'), l.softness);
        return q;
      };
      for (const l of lamps) {
        const casts = l.darkness > 0 ? this.lampCasts(l, frame) : null;
        // only where its light can be: the ground around its foot, and what stands there up to its top
        const x0 = Math.max(0, Math.floor((l.x - l.radius - shade.x) / scale));
        const y0 = Math.max(0, Math.floor((l.y - l.radius - tallest - shade.y) / scale));
        const x1 = Math.min(faces.usedW, Math.ceil((l.x + l.radius - shade.x) / scale));
        const y1 = Math.min(faces.usedH, Math.ceil((l.y + l.radius - shade.y) / scale));
        if (x1 <= x0 || y1 <= y0) continue;
        // (a smaller square, not a scissor: the game would have to ask the card for the one it had, and wait)
        const there = quadOf(x0, y0, x1, y1, faces.usedW, faces.usedH);
        p = lampPass('lamp', l, casts);
        gl.uniform3f(p.uniform('uColor'), l.color[0], l.color[1], l.color[2]);
        gl.uniform1f(p.uniform('uDark'), l.darkness);
        gl.uniform1f(p.uniform('uOver'), l.over);
        gl.uniform1f(p.uniform('uBacklight'), l.backlight);
        add(lit, there);
        if (rims && l.rim > 0) {
          p = lampPass('rim', l, casts);
          cloudy(p);
          gl.uniform3f(p.uniform('uColor'), l.color[0] * l.rim, l.color[1] * l.rim, l.color[2] * l.rim);
          gl.uniform1f(p.uniform('uRimWidth'), l.rimWidth);
          gl.uniform1f(p.uniform('uBloom'), l.rimBloom);
          gl.uniform1f(p.uniform('uHasBeams'), 0);
          bind(gl, 2, faces.texture, p.uniform('uBeams'));
          add(rims, there);
        }
      }
    }

    if (rims && ((sunRim && sky.rimBloom > 0) || lamps.some((l) => l.rim > 0 && l.rimBloom > 0))) this.bloom(rims, scale, add);

    const map = like('map');
    p = receive('shade', shines ? shadows : null);
    cloudy(p);
    gl.uniform2f(p.uniform('uSun'), sun.x, sun.y);
    gl.uniform1f(p.uniform('uSoftness'), frame.softness);
    gl.uniform1f(p.uniform('uHeightMax'), LIGHT_HEIGHT_MAX);
    gl.uniform2f(p.uniform('uHas'), beams ? 1 : 0, lit ? 1 : 0);
    bind(gl, 2, (beams ?? faces).texture, p.uniform('uBeams'));
    bind(gl, 3, (lit ?? faces).texture, p.uniform('uLamps'));
    this.draw(FULL_QUAD);
    for (const d of decks) {
      const r = deckShadowArea(d, sun, tallest);
      const x0 = Math.max(0, Math.floor((r.x - shade.x) / scale));
      const y0 = Math.max(0, Math.floor((r.y - shade.y) / scale));
      const x1 = Math.min(map.usedW, Math.ceil((r.x + r.width - shade.x) / scale));
      const y1 = Math.min(map.usedH, Math.ceil((r.y + r.height - shade.y) / scale));
      if (x1 <= x0 || y1 <= y0) continue;
      p = receive('deck', null);
      gl.uniform2f(p.uniform('uSun'), sun.x, sun.y);
      gl.uniform1f(p.uniform('uSoftness'), frame.softness);
      gl.uniform4f(p.uniform('uBox'), ...d.box);
      gl.uniform4f(p.uniform('uEnds'), ...endsOf(d));
      gl.uniform1f(p.uniform('uHeight'), d.height);
      gl.uniform4f(p.uniform('uOn'), ...(d.on ?? EVERYWHERE));
      gl.uniform4fv(p.uniform('uOut'), boxesOf(d.out));
      // over the other shadows: what is dark already gets no darker
      gl.enable(gl.BLEND);
      gl.blendEquation(gl.FUNC_ADD);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_COLOR);
      this.draw(quadOf(x0, y0, x1, y1, map.usedW, map.usedH));
      gl.disable(gl.BLEND);
    }

    this.prepared = { frame, area, whole, grain, shade, scale, lamps, beams, lit, rims };
    this.map = { texture: map.texture, rect: [shade.x, shade.y, map.width * scale, map.height * scale] };
    return true;
  }

  /**
   * Draws the prepared light over the picture in the bound framebuffer. `toClip`: where a map pixel is on it (-1..1, y up); `eye`: the
   * middle of the view in map pixels. Leaves blending on.
   */
  composite(toClip: (x: number, y: number) => readonly [number, number], eye: { x: number; y: number }): void {
    const { gl, prepared, map } = this;
    if (!prepared || !map) return;
    const { frame, shade, scale, lamps, beams, lit, rims } = prepared;
    const { sun, sky, rays, level } = frame;
    const target = this.targets.get('map')!;
    const width = target.usedW * scale;
    const height = target.usedH * scale;
    const uv = [target.usedW / target.width, target.usedH / target.height] as const;
    const corner = (x: number, y: number) => [...toClip(shade.x + x * width, shade.y + y * height), x * uv[0], y * uv[1]];
    const clamp = (v: number) => Math.max(0, Math.min(1, v));
    const quad = new Float32Array(
      (frame.grounds ?? [frame.area]).flatMap((g) => {
        const [x0, x1] = [clamp((g.x - shade.x) / width), clamp((g.x + g.width - shade.x) / width)];
        const [y0, y1] = [clamp((g.y - shade.y) / height), clamp((g.y + g.height - shade.y) / height)];
        return x1 > x0 && y1 > y0 ? [...corner(x0, y0), ...corner(x1, y0), ...corner(x0, y1), ...corner(x0, y1), ...corner(x1, y0), ...corner(x1, y1)] : [];
      }),
    );
    /** A square of `rx` x `ry` around a place, with -1..1 across it. */
    const around = (cx: number, cy: number, rx: number, ry: number) => {
      const at = (x: number, y: number) => [...toClip(cx + x * rx, cy + y * ry), x, y];
      return new Float32Array([...at(-1, -1), ...at(1, -1), ...at(-1, 1), ...at(-1, 1), ...at(1, -1), ...at(1, 1)]);
    };
    const over = (name: keyof typeof PROGRAMS) => {
      const p = this.use(name);
      gl.uniform4f(p.uniform('uWorld'), ...map.rect);
      return p;
    };
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.FUNC_ADD);

    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    if (sun.strength > 0) {
      const p = over('drawShadow');
      bind(gl, 0, map.texture, p.uniform('uMap'));
      const a = sun.strength;
      gl.uniform4f(p.uniform('uColor'), SHADOW_RGB[0] * a, SHADOW_RGB[1] * a, SHADOW_RGB[2] * a, a);
      this.draw(quad);
    }
    const faces = this.targets.get('faces')!;
    for (const o of frame.ovals) {
      if (o.darkness <= 0 || o.x + o.rx < shade.x || o.x - o.rx > shade.x + width || o.y + o.ry < shade.y || o.y - o.ry > shade.y + height) continue;
      const p = this.use('drawOval');
      gl.uniform4f(p.uniform('uWorld'), o.x, o.y, o.rx, o.ry);
      bind(gl, 0, faces.texture, p.uniform('uFaces'));
      gl.uniform2f(p.uniform('uFacesSize'), faces.width, faces.height);
      gl.uniform3f(p.uniform('uShade'), shade.x, shade.y, scale);
      const a = o.darkness;
      gl.uniform4f(p.uniform('uColor'), SHADOW_RGB[0] * a, SHADOW_RGB[1] * a, SHADOW_RGB[2] * a, a);
      gl.uniform1f(p.uniform('uSoftness'), o.softness);
      this.draw(around(o.x, o.y, o.rx, o.ry));
    }
    // What is transparent stays so: only the colours change from here on.
    const pool = rays !== null && rays.pools > 0;
    const things = frame.pictures.length > 0 || frame.boxes.length > 0;
    const patch = sky?.clouds ? sky.clouds.sun : 0;
    const color = sky?.color ?? [0, 0, 0];
    const back = things ? (sky?.backlight ?? 0) * smoothstep(0, 0.45, sun.y) : 0;
    const low = lowLight(level, color, things ? (sky?.lowGlow ?? 0) : 0);
    if (level.some((v) => v < 0.998) || lamps.length > 0 || pool || patch > 0 || back > 0 || low.some((v) => v > 0.002)) {
      const p = over('drawLight');
      bind(gl, 0, (lit ?? target).texture, p.uniform('uLamps'));
      bind(gl, 1, (beams ?? target).texture, p.uniform('uBeams'));
      bind(gl, 2, map.texture, p.uniform('uMap'));
      bind(gl, 3, faces.texture, p.uniform('uFaces'));
      gl.uniform1f(p.uniform('uBacklight'), back);
      gl.uniform3f(p.uniform('uLow'), low[0], low[1], low[2]);
      gl.uniform1f(p.uniform('uLowHeight'), Math.max(1, sky?.lowHeight ?? 1));
      gl.uniform3f(p.uniform('uLevel'), level[0], level[1], level[2]);
      const k = pool ? rays.pools * 0.9 : 0;
      gl.uniform3f(p.uniform('uPool'), color[0] * k, color[1] * k, color[2] * k);
      gl.uniform3f(p.uniform('uPatch'), color[0] * patch * 0.8, color[1] * patch * 0.8, color[2] * patch * 0.8);
      gl.uniform2f(p.uniform('uHas'), pool ? 1 : 0, lit ? 1 : 0);
      gl.blendFuncSeparate(gl.DST_COLOR, gl.SRC_COLOR, gl.ZERO, gl.ONE);
      this.draw(quad);
    }
    // Light in the air is added, softly: it never burns out all at once.
    gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_COLOR, gl.ZERO, gl.ONE);
    const { mist, dust, up } = sky ?? { mist: null, dust: null, up: 0 };
    if (beams || rims || mist || dust) {
      const p = over('drawAir');
      bind(gl, 0, map.texture, p.uniform('uMap'));
      bind(gl, 1, (beams ?? target).texture, p.uniform('uBeams'));
      bind(gl, 2, (lit ?? target).texture, p.uniform('uLamps'));
      bind(gl, 3, (rims ?? target).texture, p.uniform('uRims'));
      gl.uniform3f(p.uniform('uColor'), color[0], color[1], color[2]);
      gl.uniform3f(p.uniform('uHas'), beams ? 1 : 0, rims ? 1 : 0, lit ? 1 : 0);
      gl.uniform2f(p.uniform('uRays'), rays?.intensity ?? 0, (rays?.glow ?? 0) * (rays?.intensity ?? 0));
      // mist is as bright as the map, and takes some of the colour of the sun
      const m = (i: 0 | 1 | 2) => (mist?.amount ?? 0) * 0.62 * level[i] * (0.8 + 0.2 * color[i] * up);
      gl.uniform4f(p.uniform('uMist'), m(0), m(1), m(2), mist?.height ?? 0);
      gl.uniform1f(p.uniform('uMistTime'), mist?.time ?? 0);
      gl.uniform4f(p.uniform('uDust'), dust?.amount ?? 0, dust?.size ?? 1, dust?.time ?? 0, 0.3 * up);
      gl.uniform1f(p.uniform('uHeightMax'), LIGHT_HEIGHT_MAX);
      const from = frame.origin ?? { x: 0, y: 0 };
      gl.uniform2f(p.uniform('uOrigin'), from.x, from.y);
      gl.uniform2f(p.uniform('uEye'), eye.x + from.x, eye.y + from.y);
      this.draw(quad);
    }
    for (const l of lamps) {
      if (l.halo <= 0) continue;
      const p = over('drawHalo');
      const r = 10 + l.radius * 0.4;
      gl.uniform3f(p.uniform('uColor'), l.color[0] * l.halo, l.color[1] * l.halo, l.color[2] * l.halo);
      this.draw(around(l.x, l.y - l.height, r, r));
    }
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  /** The glow around bright edges, added to them: blurred across, then down, at half their size. */
  private bloom(rims: Target, scale: number, add: (t: Target) => void): void {
    const { gl } = this;
    const pass = (from: Target, shrink: number, down: boolean, gain: number) => {
      const p = this.use('blur');
      bind(gl, 0, from.texture, p.uniform('uFrom'));
      gl.uniform2f(p.uniform('uFromSize'), from.width, from.height);
      const step = BLOOM_REACH / BLOOM_TAPS / scale / (from === rims ? 1 : BLOOM_SHRINK);
      gl.uniform2f(p.uniform('uStep'), down ? 0 : step / from.width, down ? step / from.height : 0);
      gl.uniform2f(p.uniform('uMax'), (from.usedW - 0.5) / from.width, (from.usedH - 0.5) / from.height);
      gl.uniform1f(p.uniform('uShrink'), shrink);
      gl.uniform1f(p.uniform('uFirst'), from === rims ? 1 : 0);
      gl.uniform1f(p.uniform('uGain'), gain);
    };
    const [w, h] = [rims.usedW / BLOOM_SHRINK, rims.usedH / BLOOM_SHRINK];
    const across = this.target('bloomAcross', w, h, true);
    this.begin(across);
    pass(rims, BLOOM_SHRINK, false, 2);
    this.draw(FULL_QUAD);
    const both = this.target('bloom', w, h, true);
    this.begin(both);
    pass(across, 1, true, 2);
    this.draw(FULL_QUAD);
    // and back onto the edges, at their size
    const p = this.use('copy');
    bind(gl, 0, both.texture, p.uniform('uFrom'));
    gl.uniform2f(p.uniform('uFromSize'), both.width * BLOOM_SHRINK, both.height * BLOOM_SHRINK);
    add(rims);
  }

  /** The cast map of light along a direction. */
  private casts(name: string, plan: CastPlan<LightPicture> | null, dir: { x: number; y: number }, grain: number): Casts | null {
    if (!plan) return null;
    const scale = Math.max(grain, scaleOf(plan.region, this.size));
    const target = this.target(name, plan.region.width / scale, plan.region.height / scale);
    const region: Rect = { ...plan.region, width: target.usedW * scale, height: target.usedH * scale };
    this.cast(target, region, plan.pictures, plan.boxes, plan.top, [dir.x, dir.y], null);
    return { target, region, top: plan.top };
  }

  /** The cast map of a lamp: everything around it but what it hangs on. */
  private lampCasts(l: Lamp, frame: LightFrame): Casts | null {
    const r = l.radius * LAMP_REACH;
    const near = (left: number, right: number, back: number, front: number) => left < l.x + l.radius && right > l.x - l.radius && back < l.y + l.radius && front > l.y - l.radius;
    const pictures = frame.pictures.filter((o) => o.casts && !sameNode(o.node, l.node) && near(o.left, o.right, o.foot, o.foot));
    const boxes = frame.boxes.filter((b) => b.casts && !sameNode(b.node, l.node) && near(b.left, b.right, b.back, b.front));
    if (pictures.length === 0 && boxes.length === 0) return null;
    const top = castTop([...pictures.map((o) => o.foot - o.top), ...boxes.map(shadowBoxTop)]);
    const scale = Math.max(1, (2 * r) / LAMP_TEXTURE_MAX);
    const target = this.target('lampCasts', (2 * r) / scale, (2 * r) / scale);
    const region: Rect = { x: l.x - r, y: l.y - r, width: target.usedW * scale, height: target.usedH * scale };
    this.cast(target, region, pictures, boxes, top, [0, 0], l);
    return { target, region, top };
  }

  private cast(target: Target, at: Rect, pictures: readonly LightPicture[], boxes: readonly ShadowBox[], top: number, dir: readonly [number, number], lamp: Lamp | null): void {
    const { gl } = this;
    this.begin(target);
    if (this.max !== null) {
      gl.enable(gl.BLEND);
      gl.blendEquation(this.max);
      gl.blendFunc(gl.ONE, gl.ONE);
    }
    for (const some of byCut(boxes)) {
      const solids = solidMesh(some);
      if (solids.length === 0) continue;
      const p = this.use('solid');
      region(gl, p, at);
      light(gl, p, dir, lamp);
      gl.uniform1f(p.uniform('uTallest'), top);
      gl.uniform1f(p.uniform('uTexel'), at.width / target.usedW);
      cut(gl, p, some[0].cut, true);
      this.draw(solids);
    }
    this.pictures(pictures, at, at.width / target.usedW, top, dir, lamp);
    gl.blendEquation(gl.FUNC_ADD);
    gl.disable(gl.BLEND);
  }

  /** Draws upright pictures into the bound target: with their heights where they are seen, or (`tallest` above 0) as shadows. `texel`: map pixels per texel. */
  private pictures(list: readonly LightPicture[], at: Rect, texel: number, tallest: number, dir: readonly [number, number] = [0, 0], lamp: Lamp | null = null): void {
    if (list.length === 0) return;
    const { gl } = this;
    const p = this.use('picture');
    region(gl, p, at);
    light(gl, p, dir, lamp);
    gl.uniform1f(p.uniform('uCast'), tallest > 0 ? 1 : 0);
    gl.uniform1f(p.uniform('uTexel'), texel);
    gl.uniform1f(p.uniform('uTallest'), Math.max(1, tallest));
    // One draw for all that follow each other with the same texture. Of shadows the highest counts, whatever the order.
    const ordered = tallest > 0 && this.max !== null ? byTexture(list) : list;
    const { vertices, runs } = pictureVertices(ordered, lamp);
    const stride = PICTURE_FLOATS * 4;
    const stand = gl.getAttribLocation(p.program, 'aStand');
    gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STREAM_DRAW);
    gl.vertexAttribPointer(p.body, 4, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(stand);
    gl.vertexAttribPointer(stand, 4, gl.FLOAT, false, stride, 16);
    for (const { texture, from, count, cut: left } of runs) {
      cut(gl, p, left, tallest > 0);
      bind(gl, 0, texture, p.uniform('uPicture'));
      gl.drawArrays(gl.TRIANGLES, from, count);
    }
    gl.disableVertexAttribArray(stand);
  }

  private use(name: keyof typeof PROGRAMS): Program {
    const { gl } = this;
    let p = this.programs.get(name);
    if (!p) this.programs.set(name, (p = createProgram(gl, PROGRAMS[name][0], PROGRAMS[name][1])));
    gl.useProgram(p.program);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.enableVertexAttribArray(p.body);
    gl.vertexAttribPointer(p.body, VERTEX_FLOATS, gl.FLOAT, false, 0, 0);
    return p;
  }

  private draw(vertices: Float32Array): void {
    if (vertices.length === 0) return;
    this.gl.bufferData(this.gl.ARRAY_BUFFER, vertices, this.gl.STREAM_DRAW);
    this.gl.drawArrays(this.gl.TRIANGLES, 0, vertices.length / VERTEX_FLOATS);
  }

  /**
   * A texture to draw into with `width` x `height` of it in use; it only ever grows, in steps, so a moving camera does not make it again
   * each frame. `same`: as big as that one in all.
   */
  private target(name: string, width: number, height: number, smooth = false, same?: Target): Target {
    const { gl } = this;
    let t = this.targets.get(name);
    if (!t) this.targets.set(name, (t = { smooth, texture: made(gl.createTexture(), 'texture'), framebuffer: made(gl.createFramebuffer(), 'framebuffer'), width: 0, height: 0, usedW: 0, usedH: 0 }));
    t.usedW = Math.max(1, Math.ceil(width));
    t.usedH = Math.max(1, Math.ceil(height));
    if (same ? t.width === same.width && t.height === same.height : t.usedW <= t.width && t.usedH <= t.height) return t;
    t.width = same?.width ?? Math.max(t.width, Math.ceil(t.usedW / 128) * 128);
    t.height = same?.height ?? Math.max(t.height, Math.ceil(t.usedH / 128) * 128);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, t.texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, t.width, t.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const filter = t.smooth ? gl.LINEAR : gl.NEAREST;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.framebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.texture, 0);
    return t;
  }

  private begin(t: Target): void {
    const { gl } = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.framebuffer);
    gl.viewport(0, 0, t.usedW, t.usedH);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }
}

/** Floats per vertex of a picture: x, y, uv, its foot, its middle and the way its width runs over the ground (`pictureTurn`). */
const PICTURE_FLOATS = 8;

interface PictureRun {
  texture: WebGLTexture;
  from: number;
  count: number;
  cut?: ShadowCut;
}

function byTexture(list: readonly LightPicture[]): LightPicture[] {
  const groups = new Map<WebGLTexture, LightPicture[]>();
  for (const picture of list) {
    const group = groups.get(picture.texture);
    if (group) group.push(picture);
    else groups.set(picture.texture, [picture]);
  }
  return [...groups.values()].flat();
}

/** The bodies that can be drawn at once: those with the same cut. */
function byCut(boxes: readonly ShadowBox[]): ShadowBox[][] {
  const groups = new Map<ShadowCut | undefined, ShadowBox[]>();
  for (const box of boxes) {
    const group = groups.get(box.cut);
    if (group) group.push(box);
    else groups.set(box.cut, [box]);
  }
  return [...groups.values()];
}

/** The triangles of some pictures, and the runs of those with one texture and one cut (in vertices). */
export function pictureVertices(list: readonly LightPicture[], lamp: Pick<Lamp, 'x' | 'y'> | null): { vertices: Float32Array; runs: PictureRun[] } {
  const vertices = new Float32Array(list.length * 6 * PICTURE_FLOATS);
  const runs: PictureRun[] = [];
  let at = 0;
  for (const { texture, uv, left, right, top, bottom, foot, cut } of list) {
    const last = runs.at(-1);
    if (last && last.texture === texture && last.cut === cut) last.count += 6;
    else runs.push({ texture, from: at / PICTURE_FLOATS, count: 6, ...(cut ? { cut } : {}) });
    const turn = lamp ? pictureTurn({ left, right, top, foot }, lamp) : { x: 1, y: 0 };
    const middle = (left + right) / 2;
    const vertex = (x: number, y: number, u: number, v: number) => {
      vertices[at++] = x;
      vertices[at++] = y;
      vertices[at++] = u;
      vertices[at++] = v;
      vertices[at++] = foot;
      vertices[at++] = middle;
      vertices[at++] = turn.x;
      vertices[at++] = turn.y;
    };
    const [ul, vt, ur, vb] = uv;
    vertex(left, top, ul, vt);
    vertex(right, top, ur, vt);
    vertex(left, bottom, ul, vb);
    vertex(left, bottom, ul, vb);
    vertex(right, top, ur, vt);
    vertex(right, bottom, ur, vb);
  }
  return { vertices, runs };
}

const smoothstep = (from: number, to: number, v: number) => {
  const t = Math.max(0, Math.min(1, (v - from) / (to - from)));
  return t * t * (3 - 2 * t);
};
const bright = (l: Lamp) => l.color[0] + l.color[1] + l.color[2];
/** The places the rays are worked out for repeat after this many texels (BEAMS_FRAG: a square of 4 x 4, every second one across). */
const RAY_GRID = { x: 4 * BEAM_SHRINK, y: 4 } as const;
/** An area on the grid of the rays at the scale it is drawn with. */
export function steadyArea(area: Rect, max: number, grain = 1): Rect {
  for (let scale = Math.max(grain, scaleOf(area, max)); ; scale++) {
    const on = onGrid(area, RAY_GRID.x * scale, RAY_GRID.y * scale);
    if (scaleOf(on, max) <= scale) return on;
  }
}
/** Whether maps worked out for an area hold a view too, as finely as its own would be (zoomed in on a big map they would be finer). */
export function stillServes({ area: a, scale }: { area: Rect; scale: number }, view: Rect, max: number, grain = 1): boolean {
  return view.x >= a.x && view.y >= a.y && view.x + view.width <= a.x + a.width && view.y + view.height <= a.y + a.height && scale <= Math.max(grain, scaleOf(view, max));
}
/** An area with half its size more on every side, as far as `room` goes and a map of `max` texels holds it without getting coarser. */
export function roomier(area: Rect, room: Rect, max: number, grain = 1): Rect {
  const along = (from: number, size: number, low: number, high: number) => {
    const more = Math.max(0, Math.min(size / 2, (max * grain - size) / 2 - RAY_GRID.x * grain));
    const start = Math.min(from, Math.max(low, from - more));
    return [start, Math.max(from + size, Math.min(high, from + size + more)) - start] as const;
  };
  const [x, width] = along(area.x, area.width, room.x, room.x + room.width);
  const [y, height] = along(area.y, area.height, room.y, room.y + room.height);
  return { x, y, width, height };
}
const scaleOf = (r: Rect, max: number) => Math.max(1, Math.ceil(Math.max(r.width, r.height) / max));

function region(gl: WebGLRenderingContext, p: Program, r: Rect): void {
  gl.uniform4f(p.uniform('uRegion'), r.x, r.y, r.width, r.height);
}

function light(gl: WebGLRenderingContext, p: Program, dir: readonly [number, number], lamp: Lamp | null): void {
  gl.uniform2f(p.uniform('uSun'), dir[0], dir[1]);
  gl.uniform4f(p.uniform('uLamp'), lamp?.x ?? 0, lamp?.y ?? 0, lamp?.reach ?? 1, lamp ? (lamp.byHeight ? 1 : 2) : 0);
}

/** What the bridges leave of what is drawn next; the deck it stands on only bounds its shadow (`cast`), not itself. */
function cut(gl: WebGLRenderingContext, p: Program, c: ShadowCut | undefined, cast: boolean): void {
  gl.uniform1f(p.uniform('uCut'), c ? 1 : 0);
  if (!c) return;
  gl.uniform4f(p.uniform('uIn'), ...((cast && c.in) || EVERYWHERE));
  gl.uniform4fv(p.uniform('uOut'), boxesOf(c.out));
}
/** Boxes for a `uOut[CUT_MAX]`; the unused ones are empty. */
function boxesOf(boxes: readonly CutBox[]): Float32Array {
  const out = new Float32Array(4 * CUT_MAX);
  boxes.slice(0, CUT_MAX).forEach((box, i) => out.set(box, 4 * i));
  return out;
}
const endsOf = ({ ends }: DeckShadow) => [+ends.includes('left'), +ends.includes('top'), +ends.includes('right'), +ends.includes('bottom')] as const;
const EVERYWHERE = [-1e6, -1e6, 1e6, 1e6] as const;

function bind(gl: WebGLRenderingContext, unit: number, texture: WebGLTexture, location: WebGLUniformLocation | null): void {
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.uniform1i(location, unit);
}

function made<T>(value: T | null, what: string): T {
  if (value === null) throw new Error(`WebGL made no ${what}`);
  return value;
}

function createProgram(gl: WebGLRenderingContext, vert: string, frag: string): Program {
  const program = made(gl.createProgram(), 'program');
  for (const [type, source] of [[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, frag]] as const) {
    const shader = made(gl.createShader(type), 'shader');
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? 'a shader does not compile');
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? 'a program does not link');
  const locations = new Map<string, WebGLUniformLocation | null>();
  return {
    program,
    body: gl.getAttribLocation(program, 'aBody'),
    uniform(name) {
      if (!locations.has(name)) locations.set(name, gl.getUniformLocation(program, name));
      return locations.get(name) ?? null;
    },
  };
}
