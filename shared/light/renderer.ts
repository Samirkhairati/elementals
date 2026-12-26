// The light renderer (docs/lighting.md "How it is drawn"): the sun's shadows, lamps, the light level and the god rays of one view, in
// plain WebGL 1 calls on a context it is given, so the game (inside Phaser's) and the editor (its look canvas) draw the same.
// `prepare` works out the maps, `composite` puts them over the picture; the light map stays for the looks' masks and shaders.
// The caller keeps the context's own state: every call here may change programs, buffers, textures 0 to 3 and blending.
import { shadowBoxTop } from '../engine/shadowBody.ts';
import { LIGHT_HEIGHT_MAX } from '../look/schema.ts';
import { lampReaches, sameNode, type Lamp, type LightFrame, type LightPicture } from './frame.ts';
import { castPlan, faceMesh, solidMesh, VERTEX_FLOATS, type CastPlan, type Rect } from './mesh.ts';
import {
  BEAMS_FRAG,
  BODY_FRAG,
  BODY_VERT,
  DRAW_HALO_FRAG,
  DRAW_LIGHT_FRAG,
  DRAW_RAYS_FRAG,
  DRAW_SHADOW_FRAG,
  DRAW_VERT,
  LAMP_FRAG,
  PICTURE_FRAG,
  PICTURE_VERT,
  QUAD_VERT,
  SHADE_FRAG,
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
const FULL_QUAD = new Float32Array([-1, -1, 0, 0, 1, -1, 0, 0, -1, 1, 0, 0, -1, 1, 0, 0, 1, -1, 0, 0, 1, 1, 0, 0]);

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
  beams: [QUAD_VERT, BEAMS_FRAG],
  lamp: [QUAD_VERT, LAMP_FRAG],
  drawShadow: [DRAW_VERT, DRAW_SHADOW_FRAG],
  drawLight: [DRAW_VERT, DRAW_LIGHT_FRAG],
  drawRays: [DRAW_VERT, DRAW_RAYS_FRAG],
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
}

export class LightRenderer {
  private readonly gl: WebGLRenderingContext;
  private readonly programs = new Map<keyof typeof PROGRAMS, Program>();
  private readonly targets = new Map<string, Target>();
  private readonly buffer: WebGLBuffer;
  private readonly max: number | null;
  private prepared: Prepared | null = null;
  /** What the last `prepare` worked out, null when it had nothing to light. */
  map: LightMap | null = null;

  constructor(gl: WebGLRenderingContext) {
    this.gl = gl;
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

  /** Works out the maps of a frame, into textures of its own. False when nothing in sight is lit or shaded. `whole`: the light map is wanted for all of the area. */
  prepare(frame: LightFrame, whole = false): boolean {
    const { gl } = this;
    this.prepared = null;
    this.map = null;
    const { area, sun, rays } = frame;
    if (area.width <= 0 || area.height <= 0) return false;
    const tallest = Math.max(0, ...frame.boxes.map(shadowBoxTop), ...frame.pictures.map((p) => p.foot - p.top));
    const lamps = frame.lamps
      .filter((l) => lampReaches(l, area, tallest))
      .sort((a, b) => bright(b) - bright(a))
      .slice(0, LAMPS_MAX);
    const level = frame.level.some((v) => v < 0.998);
    const shines = sun.strength > 0;
    const sunCasts = shines ? castPlan(frame.pictures, frame.boxes, sun, area) : null;
    const mesh = faceMesh(shines ? frame.boxes : frame.boxes.map((b) => ({ ...b, casts: false })), sun, area, whole || rays !== null || lamps.length > 0 || level || (sunCasts?.pictures.length ?? 0) > 0);
    if (!mesh) return false;

    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.colorMask(true, true, true, true);
    const { shade } = mesh;
    const scale = scaleOf(shade, TEXTURE_MAX);
    const seen: Rect = { ...shade, width: Math.ceil(shade.width / scale) * scale, height: Math.ceil(shade.height / scale) * scale };
    const faces = this.target('faces', shade.width / scale, shade.height / scale);
    this.begin(faces);
    let p = this.use('body');
    region(gl, p, seen);
    this.draw(mesh.faces);
    this.pictures(
      frame.pictures.filter((o) => o.left < shade.x + shade.width && o.right > shade.x && o.top < shade.y + shade.height && Math.min(o.bottom, o.foot) > shade.y),
      seen,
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
    const like = (name: string) => {
      const t = this.target(name, faces.usedW, faces.usedH, true);
      this.begin(t);
      return t;
    };

    let beams: Target | null = null;
    if (rays) {
      const casts = this.casts('rayCasts', castPlan(frame.pictures, frame.boxes, rays, area, rays.length), rays);
      beams = like('beams');
      p = receive('beams', casts);
      gl.uniform2f(p.uniform('uSun'), rays.x, rays.y);
      gl.uniform1f(p.uniform('uTime'), frame.time);
      gl.uniform4f(p.uniform('uRays'), rays.count, rays.width, rays.softness, rays.length);
      gl.uniform3f(p.uniform('uAir'), rays.breaks, rays.clouds, rays.rim > 0 ? rays.rimWidth : 0);
      this.draw(FULL_QUAD);
    }

    let lit: Target | null = null;
    if (lamps.length > 0) {
      lit = like('lamps');
      const sum = lit;
      for (const l of lamps) {
        const casts = l.darkness > 0 ? this.lampCasts(l, frame) : null;
        gl.bindFramebuffer(gl.FRAMEBUFFER, sum.framebuffer);
        gl.viewport(0, 0, sum.usedW, sum.usedH);
        p = receive('lamp', casts);
        gl.uniform4f(p.uniform('uLamp'), l.x, l.y, l.height, 1);
        gl.uniform3f(p.uniform('uColor'), l.color[0], l.color[1], l.color[2]);
        gl.uniform1f(p.uniform('uRadius'), l.radius);
        gl.uniform4f(p.uniform('uCone'), l.cone?.x ?? 0, l.cone?.y ?? 0, l.cone?.cos ?? -1, l.cone ? 1 : 0);
        gl.uniform1f(p.uniform('uDark'), l.darkness);
        gl.uniform1f(p.uniform('uSoftness'), l.softness);
        gl.enable(gl.BLEND);
        gl.blendEquation(gl.FUNC_ADD);
        gl.blendFunc(gl.ONE, gl.ONE);
        this.draw(FULL_QUAD);
        gl.disable(gl.BLEND);
      }
    }

    const shadows = this.casts('sunCasts', sunCasts, sun);
    const map = like('map');
    p = receive('shade', shadows);
    gl.uniform2f(p.uniform('uSun'), sun.x, sun.y);
    gl.uniform1f(p.uniform('uSoftness'), frame.softness);
    gl.uniform1f(p.uniform('uHeightMax'), LIGHT_HEIGHT_MAX);
    gl.uniform2f(p.uniform('uHas'), beams ? 1 : 0, lit ? 1 : 0);
    bind(gl, 2, (beams ?? faces).texture, p.uniform('uBeams'));
    bind(gl, 3, (lit ?? faces).texture, p.uniform('uLamps'));
    this.draw(FULL_QUAD);

    this.prepared = { frame, shade, scale, lamps };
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
    const { frame, shade, scale, lamps } = prepared;
    const { sun, rays, level } = frame;
    const target = this.targets.get('map')!;
    const width = target.usedW * scale;
    const height = target.usedH * scale;
    const uv = [target.usedW / target.width, target.usedH / target.height] as const;
    const corner = (x: number, y: number) => [...toClip(shade.x + x * width, shade.y + y * height), x * uv[0], y * uv[1]];
    const quad = new Float32Array([...corner(0, 0), ...corner(1, 0), ...corner(0, 1), ...corner(0, 1), ...corner(1, 0), ...corner(1, 1)]);
    const over = (name: keyof typeof PROGRAMS) => {
      const p = this.use(name);
      gl.uniform4f(p.uniform('uWorld'), ...map.rect);
      return p;
    };
    const beams = this.targets.get('beams');
    const lit = this.targets.get('lamps');
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.FUNC_ADD);

    if (sun.strength > 0) {
      const p = over('drawShadow');
      bind(gl, 0, map.texture, p.uniform('uMap'));
      const a = sun.strength;
      gl.uniform4f(p.uniform('uColor'), SHADOW_RGB[0] * a, SHADOW_RGB[1] * a, SHADOW_RGB[2] * a, a);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      this.draw(quad);
    }
    // What is transparent stays so: only the colours change from here on.
    gl.blendEquation(gl.FUNC_ADD);
    const pool = rays && rays.pools > 0;
    if (level.some((v) => v < 0.998) || lamps.length > 0 || pool) {
      const p = over('drawLight');
      bind(gl, 0, (lit ?? target).texture, p.uniform('uLamps'));
      bind(gl, 1, (beams ?? target).texture, p.uniform('uBeams'));
      gl.uniform3f(p.uniform('uLevel'), level[0], level[1], level[2]);
      const k = pool ? rays.pools * rays.brightness * 1.3 : 0;
      gl.uniform3f(p.uniform('uPool'), (rays?.color[0] ?? 0) * k, (rays?.color[1] ?? 0) * k, (rays?.color[2] ?? 0) * k);
      gl.uniform2f(p.uniform('uHas'), pool ? 1 : 0, lamps.length > 0 ? 1 : 0);
      gl.blendFuncSeparate(gl.DST_COLOR, gl.SRC_COLOR, gl.ZERO, gl.ONE);
      this.draw(quad);
    }
    // Light in the air is added, softly: it never burns out all at once.
    gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_COLOR, gl.ZERO, gl.ONE);
    if (rays && beams && rays.brightness > 0) {
      const p = over('drawRays');
      bind(gl, 0, beams.texture, p.uniform('uBeams'));
      const k = rays.brightness;
      gl.uniform3f(p.uniform('uColor'), rays.color[0] * k, rays.color[1] * k, rays.color[2] * k);
      gl.uniform3f(p.uniform('uAmounts'), rays.haze, rays.rim, rays.dust);
      gl.uniform1f(p.uniform('uTime'), frame.time);
      gl.uniform2f(p.uniform('uEye'), eye.x, eye.y);
      this.draw(quad);
    }
    for (const l of lamps) {
      if (l.halo <= 0) continue;
      const p = over('drawHalo');
      const r = 10 + l.radius * 0.4;
      const at = (x: number, y: number) => [...toClip(l.x + x * r, l.y - l.height + y * r), x, y];
      gl.uniform3f(p.uniform('uColor'), l.color[0] * l.halo, l.color[1] * l.halo, l.color[2] * l.halo);
      this.draw(new Float32Array([...at(-1, -1), ...at(1, -1), ...at(-1, 1), ...at(-1, 1), ...at(1, -1), ...at(1, 1)]));
    }
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  /** The cast map of light along a direction. */
  private casts(name: string, plan: CastPlan<LightPicture> | null, dir: { x: number; y: number }): Casts | null {
    if (!plan) return null;
    const scale = scaleOf(plan.region, TEXTURE_MAX);
    const target = this.target(name, plan.region.width / scale, plan.region.height / scale);
    const region: Rect = { ...plan.region, width: target.usedW * scale, height: target.usedH * scale };
    this.cast(target, region, plan.pictures, solidMesh(plan.boxes), plan.top, [dir.x, dir.y], null);
    return { target, region, top: plan.top };
  }

  /** The cast map of a lamp: everything around it but what it hangs on. */
  private lampCasts(l: Lamp, frame: LightFrame): Casts | null {
    const r = l.radius * LAMP_REACH;
    const near = (left: number, right: number, back: number, front: number) => left < l.x + l.radius && right > l.x - l.radius && back < l.y + l.radius && front > l.y - l.radius;
    const pictures = frame.pictures.filter((o) => o.casts && !sameNode(o.node, l.node) && near(o.left, o.right, o.foot, o.foot));
    const boxes = frame.boxes.filter((b) => b.casts && !sameNode(b.node, l.node) && near(b.left, b.right, b.back, b.front));
    if (pictures.length === 0 && boxes.length === 0) return null;
    const top = Math.max(1, ...pictures.map((o) => o.foot - o.top), ...boxes.map(shadowBoxTop));
    const scale = Math.max(1, (2 * r) / LAMP_TEXTURE_MAX);
    const target = this.target('lampCasts', (2 * r) / scale, (2 * r) / scale);
    const region: Rect = { x: l.x - r, y: l.y - r, width: target.usedW * scale, height: target.usedH * scale };
    this.cast(target, region, pictures, solidMesh(boxes), top, [0, 0], l);
    return { target, region, top };
  }

  private cast(target: Target, at: Rect, pictures: readonly LightPicture[], solids: Float32Array, top: number, dir: readonly [number, number], lamp: Lamp | null): void {
    const { gl } = this;
    this.begin(target);
    if (this.max !== null) {
      gl.enable(gl.BLEND);
      gl.blendEquation(this.max);
      gl.blendFunc(gl.ONE, gl.ONE);
    }
    if (solids.length > 0) {
      const p = this.use('solid');
      region(gl, p, at);
      light(gl, p, dir, lamp);
      gl.uniform1f(p.uniform('uTallest'), top);
      this.draw(solids);
    }
    this.pictures(pictures, at, top, dir, lamp);
    gl.blendEquation(gl.FUNC_ADD);
    gl.disable(gl.BLEND);
  }

  /** Draws upright pictures into the bound target: with their heights where they are seen, or (`tallest` above 0) as shadows. */
  private pictures(list: readonly LightPicture[], at: Rect, tallest: number, dir: readonly [number, number] = [0, 0], lamp: Lamp | null = null): void {
    if (list.length === 0) return;
    const { gl } = this;
    const p = this.use('picture');
    region(gl, p, at);
    light(gl, p, dir, lamp);
    gl.uniform1f(p.uniform('uCast'), tallest > 0 ? 1 : 0);
    gl.uniform1f(p.uniform('uTallest'), Math.max(1, tallest));
    for (const { texture, uv, left, right, top, bottom, foot } of list) {
      const [ul, vt, ur, vb] = uv;
      bind(gl, 0, texture, p.uniform('uPicture'));
      gl.uniform1f(p.uniform('uFoot'), foot);
      this.draw(new Float32Array([left, top, ul, vt, right, top, ur, vt, left, bottom, ul, vb, left, bottom, ul, vb, right, top, ur, vt, right, bottom, ur, vb]));
    }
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

  /** A texture to draw into with `width` x `height` of it in use; it only ever grows, in steps, so a moving camera does not make it again each frame. */
  private target(name: string, width: number, height: number, smooth = false): Target {
    const { gl } = this;
    let t = this.targets.get(name);
    if (!t) this.targets.set(name, (t = { smooth, texture: made(gl.createTexture(), 'texture'), framebuffer: made(gl.createFramebuffer(), 'framebuffer'), width: 0, height: 0, usedW: 0, usedH: 0 }));
    t.usedW = Math.max(1, Math.ceil(width));
    t.usedH = Math.max(1, Math.ceil(height));
    if (t.usedW <= t.width && t.usedH <= t.height) return t;
    t.width = Math.max(t.width, Math.ceil(t.usedW / 128) * 128);
    t.height = Math.max(t.height, Math.ceil(t.usedH / 128) * 128);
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

const bright = (l: Lamp) => l.color[0] + l.color[1] + l.color[2];
const scaleOf = (r: Rect, max: number) => Math.max(1, Math.ceil(Math.max(r.width, r.height) / max));

function region(gl: WebGLRenderingContext, p: Program, r: Rect): void {
  gl.uniform4f(p.uniform('uRegion'), r.x, r.y, r.width, r.height);
}

function light(gl: WebGLRenderingContext, p: Program, dir: readonly [number, number], lamp: Lamp | null): void {
  gl.uniform2f(p.uniform('uSun'), dir[0], dir[1]);
  gl.uniform4f(p.uniform('uLamp'), lamp?.x ?? 0, lamp?.y ?? 0, lamp?.height ?? 1, lamp ? 1 : 0);
}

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
