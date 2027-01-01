// The editor's look renderer: one small WebGL canvas that runs the game's own grading shader (shared/look/shader.ts)
// and the user shaders over a picture, a tile layer or the whole stage, so the preview is the game's code.
//
// Texture convention: v = 0 is the image's top everywhere. Passes into an intermediate texture keep that order; the
// last pass, into the canvas, flips (GL's canvas origin is bottom-left).

import { LOOK_DETAIL_FRAG, LOOK_PASS_FRAG, lookDetailUniforms, lookMaskUniforms, lookUniforms, type LookPlacement, type UniformValue } from '../../../../shared/look/shader'
import { hasDetail, type CompiledLook } from '../../../../shared/look/compile'
import { LightRenderer } from '../../../../shared/light/renderer'
import type { Rect } from '../../../../shared/light/mesh'
import { sameFrame, type LightFrame } from '../../../../shared/light/frame'
import { maskedShaderSource, SHADER_HEADER_LINES, shaderParamValues, shaderSource, type ShaderInfo } from '../../../../shared/look/userShaders'

const VERT = `
attribute vec2 aPos;
uniform float uFlipY;
varying vec2 outTexCoord;
void main() {
  outTexCoord = vec2(aPos.x, uFlipY > 0.5 ? 1.0 - aPos.y : aPos.y);
  gl_Position = vec4(aPos * 2.0 - 1.0, 0.0, 1.0);
}
`

export interface GradePass {
  compiled: CompiledLook
  placement: LookPlacement
  /** uv (0..1, v down) -> map pixels: world = xy + uv * zw. */
  uvToWorld: [number, number, number, number]
  /** Snap world positions to pixel centres (screen-resolution sources). */
  snap: boolean
}

export interface ShaderPass {
  info: ShaderInfo
  params?: Record<string, number | number[]>
  uvToWorld: [number, number, number, number]
  time: number
  /** Kept to one mask of a compiled look (its index) by the masked variant of the shader. */
  mask?: { compiled: CompiledLook; index: number; subject: LookPlacement['subject'] }
}

/** The light map of the frame being drawn (docs/lighting.md): what the looks' light masks and shaders read. */
export interface LightMapRef {
  tex: WebGLTexture
  /** Map pixels -> uv: (world - xy) / zw. */
  rect: [number, number, number, number]
}

interface DrawTarget {
  tex: WebGLTexture
  fb: WebGLFramebuffer
  w: number
  h: number
}

/** What a look is drawn over: a picture, or the map kept by `keepScene`, as it is or with its light. */
export type LookSource = TexImageSource | KeptPicture | 'scene' | 'lit'

/** A picture that stays on the graphics card until it is released. */
export interface KeptPicture {
  readonly tex: WebGLTexture
}

interface Program {
  program: WebGLProgram
  uniforms: Map<string, WebGLUniformLocation | null>
}

/** The longest side of the light map of a whole map. */
const WHOLE_LIGHT_PX = 512

const holds = (a: Rect, b: Rect): boolean => a.x <= b.x && a.y <= b.y && a.x + a.width >= b.x + b.width && a.y + a.height >= b.y + b.height

export class LookGL {
  private readonly canvas: HTMLCanvasElement
  /** The part of the canvas (its bottom left) the last picture is on. */
  private drawn = { w: 0, h: 0 }
  readonly gl: WebGLRenderingContext
  light: LightMapRef | null = null
  private lights: LightRenderer | null = null
  /** What `lights` has worked out. */
  private lightOf: { frame: LightFrame; read: boolean; grain: number } | null = null
  private coarse: LightRenderer | null = null
  private lightFailed = false
  private readonly images = new WeakMap<object, WebGLTexture>()
  private readonly quad: WebGLBuffer
  private readonly programs = new Map<string, Program | { error: string }>()
  private readonly srcTex: WebGLTexture
  private targets: DrawTarget[] = []
  /** The map as its canvas drew it last, kept so that light and shaders can move over it without it being drawn or sent again. */
  private scene: { tex: WebGLTexture; w: number; h: number; owner: object } | null = null
  /** The scene with its light. */
  private litScene: DrawTarget | null = null
  /** The looks' colour tables and brush masks, by what is in them: looks that differ elsewhere share them. */
  private readonly luts = new Map<string, WebGLTexture>()
  private readonly brushes = new Map<string, WebGLTexture>()

  static create(): LookGL | null {
    try {
      const canvas = document.createElement('canvas')
      const gl = canvas.getContext('webgl', { premultipliedAlpha: true, preserveDrawingBuffer: true, antialias: false, alpha: true })
      return gl ? new LookGL(canvas, gl) : null
    } catch {
      return null
    }
  }

  private constructor(canvas: HTMLCanvasElement, gl: WebGLRenderingContext) {
    this.canvas = canvas
    this.gl = gl
    this.quad = gl.createBuffer()!
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 1]), gl.STATIC_DRAW)
    this.srcTex = this.texture(true)
  }

  private texture(linear: boolean): WebGLTexture {
    const gl = this.gl
    const t = gl.createTexture()!
    gl.bindTexture(gl.TEXTURE_2D, t)
    const f = linear ? gl.LINEAR : gl.NEAREST
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    return t
  }

  /** Compiles (once) a fragment shader; an error string when it does not compile. */
  program(key: string, frag: string): Program | { error: string } {
    const cached = this.programs.get(key)
    if (cached) return cached
    const gl = this.gl
    const compile = (type: number, src: string) => {
      const s = gl.createShader(type)!
      gl.shaderSource(s, src)
      gl.compileShader(s)
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        const log = gl.getShaderInfoLog(s) ?? 'compile error'
        gl.deleteShader(s)
        throw new Error(log)
      }
      return s
    }
    let result: Program | { error: string }
    try {
      const p = gl.createProgram()!
      gl.attachShader(p, compile(gl.VERTEX_SHADER, VERT))
      gl.attachShader(p, compile(gl.FRAGMENT_SHADER, frag))
      gl.bindAttribLocation(p, 0, 'aPos')
      gl.linkProgram(p)
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'link error')
      result = { program: p, uniforms: new Map() }
    } catch (e) {
      result = { error: e instanceof Error ? e.message : String(e) }
    }
    this.programs.set(key, result)
    return result
  }

  /** Compile errors of a user shader (line numbers of the user's file), or null when it compiles. */
  shaderError(info: ShaderInfo): string | null {
    const p = this.program(userKey(info), shaderSource(info.source))
    if (!('error' in p)) return null
    // ERROR: 0:42: ... -> line of the user's file
    return p.error.replace(/(ERROR: \d+:)(\d+)/g, (_m, pre: string, n: string) => `${pre}${Math.max(1, Number(n) - SHADER_HEADER_LINES - 1)}`)
  }

  private loc(p: Program, name: string): WebGLUniformLocation | null {
    if (!p.uniforms.has(name)) p.uniforms.set(name, this.gl.getUniformLocation(p.program, name))
    return p.uniforms.get(name)!
  }

  private lookTex(c: CompiledLook): { lut: WebGLTexture; brush: WebGLTexture | null } {
    return {
      lut: this.dataTexture(this.luts, 64, c.lutKey, c.lut, c.lutWidth, c.lutHeight),
      brush: c.brush ? this.dataTexture(this.brushes, 12, c.brushKey, c.brush, c.brushSize, c.brushSize) : null,
    }
  }

  /** A texture of bytes, sent once; the ones not used for longest make room. */
  private dataTexture(kept: Map<string, WebGLTexture>, max: number, key: string, data: Uint8Array, w: number, h: number): WebGLTexture {
    const gl = this.gl
    let t = kept.get(key)
    if (t) {
      kept.delete(key)
    } else {
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
      if (kept.size >= max) {
        // (the oldest one's memory is written again rather than given back)
        const [oldest, old] = kept.entries().next().value!
        kept.delete(oldest)
        gl.bindTexture(gl.TEXTURE_2D, (t = old))
      } else t = this.texture(true)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, data)
    }
    kept.set(key, t)
    return t
  }

  private target(i: number, w: number, h: number): DrawTarget {
    return (this.targets[i] = this.sized(this.targets[i], w, h))
  }

  /** `t` (made when there is none) at a size. */
  private sized(t: DrawTarget | null | undefined, w: number, h: number): DrawTarget {
    const gl = this.gl
    t ??= { tex: this.texture(true), fb: gl.createFramebuffer()!, w: 0, h: 0 }
    if (t.w !== w || t.h !== h) {
      gl.bindTexture(gl.TEXTURE_2D, t.tex)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb)
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.tex, 0)
      t.w = w
      t.h = h
    }
    return t
  }

  /** The texture of a loaded picture (made once); null while it cannot be read. */
  imageTexture = (img: TexImageSource & object): WebGLTexture | null => {
    const known = this.images.get(img)
    if (known) return known
    const gl = this.gl
    const t = this.texture(false)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
    try {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img)
    } catch {
      gl.deleteTexture(t)
      return null
    }
    this.images.set(img, t)
    return t
  }

  /** Sends the picture of a map to the graphics card, where it stays for `renderLight` and `render`. `owner`: whose it is. */
  keepScene(source: TexImageSource, w: number, h: number, owner: object): boolean {
    const gl = this.gl
    if (gl.isContextLost() || w < 1 || h < 1) return false
    const tex = this.scene?.tex ?? this.texture(true)
    this.upload(tex, source)
    this.scene = { tex, w, h, owner }
    return true
  }

  /** Sends a picture to the graphics card to be graded over and over (`render` takes it); `release` gives its memory back. */
  keep(source: TexImageSource): KeptPicture {
    const tex = this.texture(true)
    this.upload(tex, source)
    return { tex }
  }

  release(kept: KeptPicture): void {
    this.gl.deleteTexture(kept.tex)
  }

  /** Whether the picture kept is still that of `owner`, at this size. */
  hasScene(owner: object, w: number, h: number): boolean {
    return !!this.scene && this.scene.owner === owner && this.scene.w === w && this.scene.h === h && !this.gl.isContextLost()
  }

  private upload(tex: WebGLTexture, source: TexImageSource): void {
    const gl = this.gl
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source)
  }

  private bindQuad(): void {
    const gl = this.gl
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad)
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
  }

  /** Copies a texture into a target, or (null) onto the canvas. */
  private copy(from: WebGLTexture, to: DrawTarget | null, w: number, h: number): void {
    const gl = this.gl
    gl.disable(gl.BLEND)
    gl.bindFramebuffer(gl.FRAMEBUFFER, to ? to.fb : null)
    gl.viewport(0, 0, w, h)
    this.bindQuad()
    const copy = this.program('copy', COPY_FRAG) as Program
    gl.useProgram(copy.program)
    gl.uniform1f(this.loc(copy, 'uFlipY'), to ? 0 : 1)
    gl.uniform1i(this.loc(copy, 'uMainSampler'), 0)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, from)
    gl.drawArrays(gl.TRIANGLES, 0, 6)
  }

  /** Room for a picture. The canvas only grows: a frame draws small pictures and the whole map in turn, and each new size is a new buffer. */
  private size(w: number, h: number): void {
    if (this.canvas.width < w) this.canvas.width = w
    if (this.canvas.height < h) this.canvas.height = h
    this.drawn = { w, h }
  }

  /** Draws what `render` or `show` left (right away: the next one overwrites it) at x, y, in its own size or `w` x `h`. */
  drawTo(ctx: CanvasRenderingContext2D, x = 0, y = 0, w = this.drawn.w, h = this.drawn.h): void {
    ctx.drawImage(this.canvas, 0, this.canvas.height - this.drawn.h, this.drawn.w, this.drawn.h, x, y, w, h)
  }

  /** Draws the kept map, as it is or with its light, for `drawTo`. */
  show(what: 'scene' | 'lit'): void {
    const from = what === 'lit' ? this.litScene : this.scene
    if (!from) return
    this.size(from.w, from.h)
    this.copy(from.tex, null, from.w, from.h)
  }

  /**
   * Lights the kept map (which shows `uvToWorld`) by a frame: `render` and `show` take it as 'lit', the light map is in `this.light`.
   * False when there is nothing to light (the light map is null then). `read`: a look reads the light map. Shadows and rays are the
   * costly part, so they are worked out again only when something of the frame is another than last time (plants in the wind, a brush
   * stroke and animated tiles leave them as they are), and no finer than the map is shown. `room`: a bit more than the frame's area, which
   * a panned map is lit for, so the next steps of the pan find it done.
   */
  renderLight(uvToWorld: readonly [number, number, number, number], frame: LightFrame, read = false, room: Rect = frame.area): boolean {
    this.light = null
    const { gl, scene } = this
    if (!scene || this.lightFailed || gl.isContextLost()) return false
    try {
      this.lights ??= new LightRenderer(gl)
      const grain = Math.max(1, Math.round(uvToWorld[2] / scene.w))
      const { lightOf } = this
      const same = !!lightOf && lightOf.read === read && lightOf.grain === grain && sameFrame({ ...lightOf.frame, area: null }, { ...frame, area: null })
      if (!same || !holds(lightOf!.frame.area, frame.area)) {
        this.lightOf = null
        const lit = same ? { ...frame, area: room } : frame
        if (!this.lights.prepare(lit, read, grain)) return false
        this.lightOf = { frame: lit, read, grain }
      }
      const map = this.lights.map!
      this.light = { tex: map.texture, rect: map.rect }
      const lit = (this.litScene = this.sized(this.litScene, scene.w, scene.h))
      this.copy(scene.tex, lit, scene.w, scene.h)
      const [x0, y0, ww, wh] = uvToWorld
      this.lights.composite((x, y) => [((x - x0) / ww) * 2 - 1, ((y - y0) / wh) * 2 - 1], { x: x0 + ww / 2, y: y0 + wh / 2 })
      gl.disable(gl.BLEND)
      return true
    } catch (e) {
      // The map without its light rather than no map.
      this.lightFailed = true
      this.light = null
      console.error('[light] shadows and lights are not previewed:', e)
      return false
    }
  }

  /** The light map of a whole map, coarse (for the previews of masks); null when nothing is lit. */
  wholeLight(frame: LightFrame): LightMapRef | null {
    if (this.lightFailed || this.gl.isContextLost()) return null
    this.coarse ??= new LightRenderer(this.gl, WHOLE_LIGHT_PX)
    const map = this.coarse.prepare(frame, true) ? this.coarse.map : null
    return map && { tex: map.texture, rect: map.rect }
  }

  /**
   * Runs the grade (if any) then the shaders over `source` (w x h pixels) and leaves the result for `drawTo`
   * (draw it right away: the next call overwrites it). Returns false when nothing could be drawn.
   */
  render(source: LookSource, w: number, h: number, grade: GradePass | null, shaders: readonly ShaderPass[] = []): boolean {
    const gl = this.gl
    if (gl.isContextLost() || w < 1 || h < 1) return false
    const passes: ({ kind: 'grade'; p: GradePass } | { kind: 'detail'; p: GradePass } | { kind: 'shader'; p: ShaderPass })[] = []
    if (grade && !grade.compiled.gradeNeutral) passes.push({ kind: 'grade', p: grade })
    // Texture, clarity and dehaze look at the pixels around: a pass of their own over what the grade drew.
    if (grade && hasDetail(grade.compiled)) passes.push({ kind: 'detail', p: grade })
    for (const s of shaders) passes.push({ kind: 'shader', p: s })
    if (passes.length === 0) return false
    const kept = source === 'scene' ? this.scene : source === 'lit' ? this.litScene : 'tex' in source ? source : null
    if (typeof source === 'string' && !kept) return false
    this.size(w, h)
    if (typeof source !== 'string' && !('tex' in source)) this.upload(this.srcTex, source)

    gl.disable(gl.BLEND)
    this.bindQuad()

    let input = kept?.tex ?? this.srcTex
    let drawn = 0
    passes.forEach((pass, i) => {
      const last = i === passes.length - 1
      const prog = pass.kind === 'grade' ? this.program('grade', LOOK_PASS_FRAG) : pass.kind === 'detail' ? this.program('detail', LOOK_DETAIL_FRAG) : this.userProgram(pass.p)
      if ('error' in prog) {
        if (pass.kind !== 'shader') console.error(`[looks] ${pass.kind} shader failed:`, prog.error)
        if (!last) return
        // A broken last shader: still show what came before it.
      }
      const out = last ? null : this.target(i % 2, w, h)
      gl.bindFramebuffer(gl.FRAMEBUFFER, out ? out.fb : null)
      gl.viewport(0, 0, w, h)
      const p = 'error' in prog ? (this.program('copy', COPY_FRAG) as Program) : prog
      gl.useProgram(p.program)
      gl.uniform1f(this.loc(p, 'uFlipY'), last ? 1 : 0)
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, input)
      gl.uniform1i(this.loc(p, 'uMainSampler'), 0)
      if (!('error' in prog)) {
        if (pass.kind === 'grade') this.setGrade(p, pass.p)
        else if (pass.kind === 'detail') this.setDetail(p, pass.p)
        else this.setShader(p, pass.p, w, h)
      }
      gl.drawArrays(gl.TRIANGLES, 0, 6)
      if (out) input = out.tex
      drawn++
    })
    return drawn > 0
  }

  private userProgram(s: ShaderPass): Program | { error: string } {
    return s.mask ? this.program(`${userKey(s.info)}@mask`, maskedShaderSource(s.info.source)) : this.program(userKey(s.info), shaderSource(s.info.source))
  }

  /** The light map on unit 3 (none = the shader is told there is no light). */
  private setLight(p: Program): void {
    const gl = this.gl
    const l = this.light
    gl.uniform4f(this.loc(p, 'uLookLightRect'), ...(l?.rect ?? ([0, 0, 0, 0] as const)))
    if (!l) return
    gl.activeTexture(gl.TEXTURE3)
    gl.bindTexture(gl.TEXTURE_2D, l.tex)
    gl.uniform1i(this.loc(p, 'uLookLight'), 3)
  }

  private setValues(p: Program, values: readonly UniformValue[]): void {
    const gl = this.gl
    for (const u of values) {
      const l = this.loc(p, u.name)
      const v = u.value as number[]
      if (u.type === '1f') gl.uniform1f(l, u.value as number)
      else if (u.type === '3f') gl.uniform3f(l, v[0], v[1], v[2])
      else if (u.type === '4f') gl.uniform4f(l, v[0], v[1], v[2], v[3])
      else gl.uniform4fv(l, u.value as Float32Array)
    }
  }

  private setGrade(p: Program, g: GradePass): void {
    const gl = this.gl
    // (creating the textures binds them to the active unit: never unit 0, which holds the input)
    gl.activeTexture(gl.TEXTURE1)
    const tex = this.lookTex(g.compiled)
    gl.bindTexture(gl.TEXTURE_2D, tex.lut)
    gl.activeTexture(gl.TEXTURE2)
    gl.bindTexture(gl.TEXTURE_2D, tex.brush ?? tex.lut)
    gl.uniform1i(this.loc(p, 'uLookLut'), 1)
    gl.uniform1i(this.loc(p, 'uLookBrush'), 2)
    gl.uniform4f(this.loc(p, 'uLookUvToWorld'), ...g.uvToWorld)
    gl.uniform1f(this.loc(p, 'uLookSnap'), g.snap ? 1 : 0)
    this.setLight(p)
    this.setValues(p, lookUniforms(g.compiled, g.placement))
  }

  private setDetail(p: Program, g: GradePass): void {
    const gl = this.gl
    gl.uniform4f(this.loc(p, 'uLookUvToWorld'), ...g.uvToWorld)
    this.setValues(p, lookDetailUniforms(g.compiled))
  }

  private setShader(p: Program, s: ShaderPass, w: number, h: number): void {
    const gl = this.gl
    gl.uniform1f(this.loc(p, 'uTime'), s.time)
    gl.uniform2f(this.loc(p, 'uResolution'), w, h)
    gl.uniform4f(this.loc(p, 'uWorld'), ...s.uvToWorld)
    gl.uniform2f(this.loc(p, 'uWorldPixel'), 1 / s.uvToWorld[2], 1 / s.uvToWorld[3])
    this.setLight(p)
    if (s.mask) {
      gl.activeTexture(gl.TEXTURE2)
      const tex = this.lookTex(s.mask.compiled)
      gl.bindTexture(gl.TEXTURE_2D, tex.brush ?? tex.lut)
      gl.uniform1i(this.loc(p, 'uLookBrush'), 2)
      gl.uniform1f(this.loc(p, 'uLookShaderMask'), s.mask.index)
      this.setValues(p, lookMaskUniforms(s.mask.compiled, s.mask.subject))
    }
    for (const [name, value] of Object.entries(shaderParamValues(s.info, s.params))) {
      const l = this.loc(p, name)
      if (typeof value === 'number') gl.uniform1f(l, value)
      else if (value.length === 2) gl.uniform2f(l, value[0], value[1])
      else if (value.length === 3) gl.uniform3f(l, value[0], value[1], value[2])
      else gl.uniform4f(l, value[0], value[1], value[2], value[3])
    }
  }
}

const COPY_FRAG = `precision mediump float;
uniform sampler2D uMainSampler;
varying vec2 outTexCoord;
void main() { gl_FragColor = texture2D(uMainSampler, outTexCoord); }
`

const userKey = (info: ShaderInfo) => `user:${info.id}:${info.source.length}:${hash(info.source)}`
const hash = (s: string) => {
  let h = 0
  for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) | 0
  return h
}

let shared: LookGL | null | undefined
/** The editor's one look renderer (null when WebGL is not available: looks are then not previewed). */
export function lookGL(): LookGL | null {
  if (shared === undefined) shared = typeof document !== 'undefined' ? LookGL.create() : null
  return shared
}
