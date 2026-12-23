// The sun's shadows of the map's Shadow Bodies (docs/lighting.md), drawn over the world and under the emotes, debug drawings and
// the UI. One Phaser Extern object that talks to WebGL itself:
//   1. the casting bodies seen from above, their height as the colour (the height map);
//   2. every body's wall and roof where they are on the picture, with their height (what each pixel shows);
//   3. per map pixel, the walk from what it shows toward the sun: a body higher than the ray = in shadow;
//   4. that, stretched over the view and blended in dark.
// Bodies are read every frame, so moving ones work. The canvas renderer has no shadows.
import Phaser from "phaser";
import type { World } from "@/ecs/World";
import { settingsStore } from "@/core/SettingsStore";
import type { ShadowBox } from "@shared/engine/shadowBody.ts";
import type { SunLight } from "@shared/sun.ts";
import { shadowBoxesOf } from "./shadowBoxes";
import { sunState } from "./sunState";
import { buildShadowMesh, intersect, VERTEX_FLOATS, type Rect, type ShadowMesh } from "./shadowMesh";
import { BODY_FRAG, BODY_VERT, DRAW_FRAG, DRAW_VERT, MARCH_STEPS, QUAD_VERT, SHADE_FRAG } from "./shadowShaders";

/** Above every layer and character, below the debug grid. */
const SHADOW_DEPTH = 99;
/** Extra pixels around the view, so a camera shake shows no edge. */
const VIEW_MARGIN = 16;
/** The largest side of a texture; a bigger area gets coarser texels. */
const TEXTURE_MAX = 2048;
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
}

interface Program {
  program: WebGLProgram;
  body: number;
  uniform(name: string): WebGLUniformLocation | null;
}

interface Resources {
  body: Program;
  shade: Program;
  draw: Program;
  buffer: WebGLBuffer;
  ground: Target;
  faces: Target;
  shadeMap: Target;
}

export class SunShadows {
  private readonly scene: Phaser.Scene;
  private readonly renderer: Phaser.Renderer.WebGL.WebGLRenderer | null;
  private readonly object: Phaser.GameObjects.Extern | null = null;
  private resources: Resources | null = null;
  private boxes: ShadowBox[] = [];
  private limits: Rect | null = null;
  private sun: SunLight = { x: 0, y: 0, strength: 0, night: false };
  private failed = false;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    const r = scene.game.renderer;
    this.renderer = r instanceof Phaser.Renderer.WebGL.WebGLRenderer ? r : null;
    if (!this.renderer) return;
    this.object = scene.add.extern().setDepth(SHADOW_DEPTH).setVisible(false);
    (this.object as unknown as { render: (renderer: unknown, camera: unknown, matrix: Phaser.GameObjects.Components.TransformMatrix) => void }).render = (_r, _c, matrix) => this.render(matrix);
    // After a lost context every WebGL object is gone: they are made again with the next frame.
    this.renderer.on(Phaser.Renderer.Events.RESTORE_WEBGL, this.forget);
  }

  /** Every frame, after the world moved. `limits`: where there is ground (the map and its connected ones); no shadow falls past it. */
  update(world: World, limits: Rect | null): void {
    if (!this.object) return;
    this.sun = sunState.light(settingsStore.sun);
    this.limits = limits;
    this.boxes = this.failed || this.sun.strength <= 0 ? [] : shadowBoxesOf(world);
    this.object.setVisible(this.boxes.length > 0);
  }

  destroy(): void {
    this.renderer?.off(Phaser.Renderer.Events.RESTORE_WEBGL, this.forget);
    this.object?.destroy();
    const gl = this.renderer?.gl;
    const r = this.resources;
    this.resources = null;
    if (!gl || !r) return;
    for (const p of [r.body, r.shade, r.draw]) gl.deleteProgram(p.program);
    for (const t of [r.ground, r.faces, r.shadeMap]) {
      gl.deleteTexture(t.texture);
      gl.deleteFramebuffer(t.framebuffer);
    }
    gl.deleteBuffer(r.buffer);
  }

  private readonly forget = (): void => {
    this.resources = null;
  };

  private render(matrix: Phaser.GameObjects.Components.TransformMatrix): void {
    const renderer = this.renderer;
    if (!renderer || this.failed) return;
    const v = this.scene.cameras.main.worldView;
    const view: Rect = { x: v.x - VIEW_MARGIN, y: v.y - VIEW_MARGIN, width: v.width + 2 * VIEW_MARGIN, height: v.height + 2 * VIEW_MARGIN };
    const mesh = buildShadowMesh(this.boxes, this.sun, this.limits ? intersect(view, this.limits) : view);
    if (!mesh) return;
    const gl = renderer.gl;
    // Phaser's own state, put back at the end (its pipelines set the rest again in `rebind`).
    const framebuffer = gl.getParameter(gl.FRAMEBUFFER_BINDING) as WebGLFramebuffer | null;
    const viewport = gl.getParameter(gl.VIEWPORT) as Int32Array;
    const scissor = gl.isEnabled(gl.SCISSOR_TEST);
    const clear = gl.getParameter(gl.COLOR_CLEAR_VALUE) as Float32Array;
    const unit = gl.getParameter(gl.ACTIVE_TEXTURE) as number;
    const bound = [0, 1].map((i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      return gl.getParameter(gl.TEXTURE_BINDING_2D) as WebGLTexture | null;
    });
    (renderer as unknown as { vaoExtension: OES_vertex_array_object | null }).vaoExtension?.bindVertexArrayOES(null);
    try {
      this.resources ??= createResources(gl);
      const r = this.resources;
      gl.disable(gl.SCISSOR_TEST);
      gl.disable(gl.BLEND);
      gl.bindBuffer(gl.ARRAY_BUFFER, r.buffer);
      this.passes(gl, r, mesh);

      gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
      gl.viewport(viewport[0], viewport[1], viewport[2], viewport[3]);
      if (scissor) gl.enable(gl.SCISSOR_TEST);
      gl.enable(gl.BLEND);
      gl.blendEquation(gl.FUNC_ADD);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      this.overlay(gl, r, mesh, matrix, renderer.width, renderer.height);
    } catch (err) {
      // No shadows rather than a game that does not draw.
      this.failed = true;
      console.warn("[Shadows] the sun's shadows are off:", err);
      gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
      if (scissor) gl.enable(gl.SCISSOR_TEST);
      gl.enable(gl.BLEND);
    }
    gl.clearColor(clear[0], clear[1], clear[2], clear[3]);
    bound.forEach((texture, i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, texture);
    });
    gl.activeTexture(unit);
  }

  /** Passes 1 to 3: the heights and the shade map. */
  private passes(gl: WebGLRenderingContext, r: Resources, mesh: ShadowMesh): void {
    const { shade, ground } = mesh;
    const drawBodies = (target: Target, region: Rect, scale: number, vertices: Float32Array) => {
      resize(gl, target, Math.ceil(region.width / scale), Math.ceil(region.height / scale));
      begin(gl, target);
      use(gl, r.body);
      gl.uniform4f(r.body.uniform("uRegion"), region.x, region.y, target.usedW * scale, target.usedH * scale);
      draw(gl, vertices);
      return { width: target.usedW * scale, height: target.usedH * scale };
    };
    const groundScale = Math.max(1, Math.ceil(Math.max(ground.width, ground.height) / TEXTURE_MAX));
    const shadeScale = Math.max(1, Math.ceil(Math.max(shade.width, shade.height) / TEXTURE_MAX));
    const covered = drawBodies(r.ground, ground, groundScale, mesh.casters);
    drawBodies(r.faces, shade, shadeScale, mesh.faces);

    resize(gl, r.shadeMap, r.faces.usedW, r.faces.usedH);
    begin(gl, r.shadeMap);
    use(gl, r.shade);
    const p = r.shade;
    bind(gl, 0, r.faces.texture, p.uniform("uFaces"));
    bind(gl, 1, r.ground.texture, p.uniform("uGround"));
    gl.uniform3f(p.uniform("uShade"), shade.x, shade.y, shadeScale);
    gl.uniform4f(p.uniform("uGroundRegion"), ground.x, ground.y, covered.width, covered.height);
    gl.uniform2f(p.uniform("uFacesSize"), r.faces.width, r.faces.height);
    gl.uniform2f(p.uniform("uGroundUsed"), r.ground.usedW / r.ground.width, r.ground.usedH / r.ground.height);
    gl.uniform2f(p.uniform("uSun"), this.sun.x, this.sun.y);
    gl.uniform1f(p.uniform("uTop"), mesh.top);
    gl.uniform1f(p.uniform("uBias"), mesh.bias);
    // One map pixel of ground per step, longer ones when the way is longer than the steps reach.
    gl.uniform1f(p.uniform("uStep"), Math.max(1 / Math.max(1, Math.hypot(this.sun.x, this.sun.y)), mesh.top / MARCH_STEPS));
    draw(gl, FULL_QUAD);
  }

  /** Pass 4: the shade map where the camera shows it. */
  private overlay(gl: WebGLRenderingContext, r: Resources, mesh: ShadowMesh, m: Phaser.GameObjects.Components.TransformMatrix, width: number, height: number): void {
    const { shade } = mesh;
    const scale = Math.max(1, Math.ceil(Math.max(shade.width, shade.height) / TEXTURE_MAX));
    const w = r.shadeMap.usedW * scale;
    const h = r.shadeMap.usedH * scale;
    const corner = (x: number, y: number) => {
      const wx = shade.x + x * w;
      const wy = shade.y + y * h;
      const sx = m.a * wx + m.c * wy + m.e;
      const sy = m.b * wx + m.d * wy + m.f;
      return [(sx / width) * 2 - 1, 1 - (sy / height) * 2, (x * r.shadeMap.usedW) / r.shadeMap.width, (y * r.shadeMap.usedH) / r.shadeMap.height];
    };
    use(gl, r.draw);
    bind(gl, 0, r.shadeMap.texture, r.draw.uniform("uShadeMap"));
    const a = this.sun.strength;
    gl.uniform4f(r.draw.uniform("uColor"), SHADOW_RGB[0] * a, SHADOW_RGB[1] * a, SHADOW_RGB[2] * a, a);
    draw(gl, new Float32Array([...corner(0, 0), ...corner(1, 0), ...corner(0, 1), ...corner(0, 1), ...corner(1, 0), ...corner(1, 1)]));
  }
}

function made<T>(value: T | null, what: string): T {
  if (value === null) throw new Error(`WebGL made no ${what}`);
  return value;
}

function createProgram(gl: WebGLRenderingContext, vert: string, frag: string): Program {
  const program = made(gl.createProgram(), "program");
  for (const [type, source] of [[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, frag]] as const) {
    const shader = made(gl.createShader(type), "shader");
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? "a shader does not compile");
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? "a program does not link");
  const locations = new Map<string, WebGLUniformLocation | null>();
  return {
    program,
    body: gl.getAttribLocation(program, "aBody"),
    uniform(name) {
      if (!locations.has(name)) locations.set(name, gl.getUniformLocation(program, name));
      return locations.get(name) ?? null;
    },
  };
}

function createTarget(gl: WebGLRenderingContext): Target {
  return { texture: made(gl.createTexture(), "texture"), framebuffer: made(gl.createFramebuffer(), "framebuffer"), width: 0, height: 0, usedW: 0, usedH: 0 };
}

function createResources(gl: WebGLRenderingContext): Resources {
  return {
    body: createProgram(gl, BODY_VERT, BODY_FRAG),
    shade: createProgram(gl, QUAD_VERT, SHADE_FRAG),
    draw: createProgram(gl, DRAW_VERT, DRAW_FRAG),
    buffer: made(gl.createBuffer(), "buffer"),
    ground: createTarget(gl),
    faces: createTarget(gl),
    shadeMap: createTarget(gl),
  };
}

/** Uses `width` x `height` of the target; it only ever grows, in steps, so a moving camera does not make it again each frame. */
function resize(gl: WebGLRenderingContext, t: Target, width: number, height: number): void {
  t.usedW = Math.max(1, width);
  t.usedH = Math.max(1, height);
  if (t.usedW <= t.width && t.usedH <= t.height) return;
  t.width = Math.max(t.width, Math.ceil(t.usedW / 128) * 128);
  t.height = Math.max(t.height, Math.ceil(t.usedH / 128) * 128);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, t.texture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, t.width, t.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, name, value);
  gl.bindFramebuffer(gl.FRAMEBUFFER, t.framebuffer);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.texture, 0);
}

function begin(gl: WebGLRenderingContext, t: Target): void {
  gl.bindFramebuffer(gl.FRAMEBUFFER, t.framebuffer);
  gl.viewport(0, 0, t.usedW, t.usedH);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
}

function use(gl: WebGLRenderingContext, p: Program): void {
  gl.useProgram(p.program);
  gl.enableVertexAttribArray(p.body);
  gl.vertexAttribPointer(p.body, VERTEX_FLOATS, gl.FLOAT, false, 0, 0);
}

function bind(gl: WebGLRenderingContext, unit: number, texture: WebGLTexture, location: WebGLUniformLocation | null): void {
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.uniform1i(location, unit);
}

function draw(gl: WebGLRenderingContext, vertices: Float32Array): void {
  gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STREAM_DRAW);
  gl.drawArrays(gl.TRIANGLES, 0, vertices.length / VERTEX_FLOATS);
}
