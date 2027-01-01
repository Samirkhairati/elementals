// Draws the plants of Scatter nodes in plain WebGL 1 on a context it is given (docs/scatter.md "How it is drawn"), so the game
// (inside Phaser's) and the editor (a canvas of its own) show the same. The plants of a block are sent to the graphics card once;
// a frame sends the time, the wind and who walks where. The caller keeps the context's own state: `draw` changes the program, the
// buffers, the attributes and texture 0, and leaves blending as it is (what comes out is premultiplied).

import { CORNER_BYTES, STRIPS_PER_BLOCK, blockOf, plantCorners, type ScatterField } from './field.ts'
import type { AtlasPlan } from './atlas.ts'
import { PUSHES_MAX, windAt, type Push } from './motion.ts'
import { PLANT_FRAG, PLANT_VERT } from './shaders.ts'

/** Plants per draw call: their corners are counted with 16 bits. */
const QUADS_MAX = 16383
const ATTRIBUTES = ['aFoot', 'aSize', 'aRect', 'aPlant'] as const
const UNIFORMS = ['uX', 'uY', 'uWind', 'uOwn', 'uPush[0]', 'uPushes', 'uBend', 'uPicture', 'uPictureSize', 'uAlpha', 'uPixels', 'uScale'] as const

/** The plants of one node on the graphics card. */
export interface ScatterMesh {
  field: ScatterField
  atlas: AtlasPlan
  texture: WebGLTexture
  buffers: Map<number, WebGLBuffer>
}

export interface ScatterView {
  /** Map pixels to clip space: x = a*x + b*y + c. */
  toClip: { x: readonly [number, number, number]; y: readonly [number, number, number] }
  /** Pixels of the canvas per map pixel: what a smooth sway blends over. */
  scale: number
  /** Seconds. */
  time: number
  /** The wind is off (the editor's View menu). */
  still?: boolean
  pushes: readonly Push[]
  /** Where the node's map begins, map pixels: a map beside the one played stands somewhere else. */
  offset?: { x: number; y: number }
  /** Where map pixel (0, 0) lies in its group: the wind's waves count from there. */
  origin?: { x: number; y: number }
  alpha?: number
}

/** The numbers a view with a scale and a place gives: `scale` clip units per map pixel, map pixel (`left`, `top`) at the top left. */
export function clipOf(view: { x: number; y: number; width: number; height: number }): ScatterView['toClip'] {
  return { x: [2 / view.width, 0, -1 - (2 * view.x) / view.width], y: [0, -2 / view.height, 1 + (2 * view.y) / view.height] }
}

export class ScatterRenderer {
  private readonly gl: WebGLRenderingContext
  private readonly program: WebGLProgram
  private readonly at: Record<(typeof ATTRIBUTES)[number], number>
  private readonly uniform: Record<(typeof UNIFORMS)[number], WebGLUniformLocation | null>
  private readonly corners: WebGLBuffer
  private readonly meshes = new Set<ScatterMesh>()
  private readonly pushes = new Float32Array(3 * PUSHES_MAX)

  constructor(gl: WebGLRenderingContext) {
    this.gl = gl
    this.program = link(gl, PLANT_VERT, PLANT_FRAG)
    this.at = Object.fromEntries(ATTRIBUTES.map((n) => [n, gl.getAttribLocation(this.program, n)])) as ScatterRenderer['at']
    this.uniform = Object.fromEntries(UNIFORMS.map((n) => [n, gl.getUniformLocation(this.program, n)])) as ScatterRenderer['uniform']
    this.corners = made(gl.createBuffer(), 'buffer')
    const order = new Uint16Array(QUADS_MAX * 6)
    for (let q = 0; q < QUADS_MAX; q++) order.set([4 * q, 4 * q + 1, 4 * q + 2, 4 * q + 2, 4 * q + 1, 4 * q + 3], 6 * q)
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.corners)
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, order, gl.STATIC_DRAW)
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null)
  }

  /** `picture`: the plants' pictures drawn at their places of `atlas`, exactly that big. Changes texture 0. */
  mesh(field: ScatterField, atlas: AtlasPlan, picture: TexImageSource): ScatterMesh {
    const { gl } = this
    const texture = made(gl.createTexture(), 'texture')
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture)
    filter(gl, gl.NEAREST)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    const mesh: ScatterMesh = { field, atlas, texture, buffers: new Map() }
    this.meshes.add(mesh)
    return mesh
  }

  /** The strips `first`..`last` of a node, from the back to the front. Returns how many plants that were. */
  draw(mesh: ScatterMesh, first: number, last: number, view: ScatterView): number {
    const { gl, at, uniform } = this
    const { field } = mesh
    const from = Math.max(first, field.first)
    const to = Math.min(last, field.last)
    if (to < from) return 0
    const { recipe } = field
    const { x, y } = view.toClip
    const ox = view.offset?.x ?? 0
    const oy = view.offset?.y ?? 0
    gl.useProgram(this.program)
    gl.uniform3f(uniform.uX, x[0], x[1], x[2] + x[0] * ox + x[1] * oy)
    gl.uniform3f(uniform.uY, y[0], y[1], y[2] + y[0] * ox + y[1] * oy)
    const wind = windAt(recipe.wind, view.time, { x: ox + (view.origin?.x ?? 0), y: oy + (view.origin?.y ?? 0) })
    gl.uniform4f(uniform.uWind, wind.cycle, view.still ? 0 : wind.strength, wind.delayX, wind.delayY)
    gl.uniform1f(uniform.uOwn, wind.own)
    const count = recipe.contact.bend > 0 ? Math.min(view.pushes.length, this.pushes.length / 3) : 0
    for (let i = 0; i < count; i++) {
      const p = view.pushes[i]
      this.pushes[3 * i] = p.x - ox
      this.pushes[3 * i + 1] = p.y - oy
      this.pushes[3 * i + 2] = p.amount
    }
    gl.uniform3fv(uniform['uPush[0]'], this.pushes)
    gl.uniform1i(uniform.uPushes, count)
    gl.uniform2f(uniform.uBend, recipe.contact.bend, recipe.contact.reach)
    gl.uniform1f(uniform.uAlpha, view.alpha ?? 1)
    const smooth = !recipe.wind.pixels
    gl.uniform1f(uniform.uPixels, smooth ? 0 : 1)
    gl.uniform1f(uniform.uScale, view.scale)
    gl.uniform2f(uniform.uPictureSize, mesh.atlas.width, mesh.atlas.height)
    gl.uniform1i(uniform.uPicture, 0)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, mesh.texture)
    if (smooth) filter(gl, gl.LINEAR)
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.corners)
    for (const name of ATTRIBUTES) gl.enableVertexAttribArray(at[name])
    let drawn = 0
    for (let b = blockOf(from); b <= blockOf(to); b++) {
      const { plants, starts } = field.block(b)
      const start = starts[Math.max(0, from - b * STRIPS_PER_BLOCK)]
      const end = starts[Math.min(STRIPS_PER_BLOCK, to - b * STRIPS_PER_BLOCK + 1)]
      if (end <= start) continue
      let buffer = mesh.buffers.get(b)
      if (!buffer) {
        buffer = made(gl.createBuffer(), 'buffer')
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
        gl.bufferData(gl.ARRAY_BUFFER, plantCorners(plants, recipe, mesh.atlas.places), gl.STATIC_DRAW)
        mesh.buffers.set(b, buffer)
      } else gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
      for (let q = start; q < end; q += QUADS_MAX) {
        const byte = q * 4 * CORNER_BYTES
        gl.vertexAttribPointer(at.aFoot, 2, gl.FLOAT, false, CORNER_BYTES, byte)
        gl.vertexAttribPointer(at.aSize, 2, gl.FLOAT, false, CORNER_BYTES, byte + 8)
        gl.vertexAttribPointer(at.aRect, 4, gl.UNSIGNED_SHORT, false, CORNER_BYTES, byte + 16)
        gl.vertexAttribPointer(at.aPlant, 4, gl.UNSIGNED_BYTE, true, CORNER_BYTES, byte + 24)
        gl.drawElements(gl.TRIANGLES, Math.min(QUADS_MAX, end - q) * 6, gl.UNSIGNED_SHORT, 0)
      }
      drawn += end - start
    }
    for (const name of ATTRIBUTES) gl.disableVertexAttribArray(at[name])
    // (the shadows read the same texture, and theirs are of whole pixels)
    if (smooth) filter(gl, gl.NEAREST)
    return drawn
  }

  /** The mesh shows another field of the same pictures from now on; the blocks in `same` stay on the graphics card. */
  renew(mesh: ScatterMesh, field: ScatterField, same: ReadonlySet<number>): void {
    mesh.field = field
    for (const [index, buffer] of mesh.buffers) {
      if (same.has(index)) continue
      this.gl.deleteBuffer(buffer)
      mesh.buffers.delete(index)
    }
  }

  /** Takes a node's plants off the graphics card. */
  drop(mesh: ScatterMesh): void {
    if (!this.meshes.delete(mesh)) return
    for (const buffer of mesh.buffers.values()) this.gl.deleteBuffer(buffer)
    mesh.buffers.clear()
    this.gl.deleteTexture(mesh.texture)
  }

  dispose(): void {
    for (const mesh of [...this.meshes]) this.drop(mesh)
    this.gl.deleteBuffer(this.corners)
    this.gl.deleteProgram(this.program)
  }
}

/** How the bound texture is read between its pixels. */
function filter(gl: WebGLRenderingContext, how: number): void {
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, how)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, how)
}

function made<T>(thing: T | null, what: string): T {
  if (!thing) throw new Error(`WebGL gave no ${what}`)
  return thing
}

function link(gl: WebGLRenderingContext, vert: string, frag: string): WebGLProgram {
  const program = made(gl.createProgram(), 'program')
  for (const [type, source] of [[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, frag]] as const) {
    const shader = made(gl.createShader(type), 'shader')
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(`Scatter shader: ${gl.getShaderInfoLog(shader)}`)
    gl.attachShader(program, shader)
    gl.deleteShader(shader)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(`Scatter shader: ${gl.getProgramInfoLog(program)}`)
  return program
}
