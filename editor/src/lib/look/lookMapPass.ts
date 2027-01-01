// The map's light and look on the editor canvas: the map content (background, layers, entity sprites) is drawn on its own Konva
// layer; right after it draws, its canvas is lit (mapLight.ts: shadows, lamps, god rays, the game's own renderer), then graded with the
// game's shader (the same LUT, masks, vignette and user shaders as the camera pass, LookPassPipeline) and put back. What lies below the
// map's Look in the scene tree keeps its own colours: the graded picture then goes only where the rest is drawn. Grid, handles and
// overlays sit on another layer, unlit and ungraded.

import type Konva from 'konva'
import { WORLD_SUBJECT } from '../../../../shared/look/shader'
import { intersect } from '../../../../shared/light/mesh'
import { lightsAnything, type LightFrame } from '../../../../shared/light/frame'
import type { CompiledLook } from '../../../../shared/look/compile'
import type { LookSet } from '../../../../shared/look/types'
import { lookGL, type LightMapRef, type LookGL } from './lookGL'
import { compileCached, worldStack } from './lookSubjects'
import { getLookView } from './lookView'
import { lightIsRead, lookTime, movesWithTime, noteAnimated, previewFor, readsLight, shaderPasses } from './lookDraw'
import { lightFrame, lightMoves, type LightView } from './mapLight'

type MapSize = { w: number; h: number }

/** The light the canvas was drawn with last. */
let shown: { light: LightView; mapSize: MapSize } | null = null

/** The light map of the whole open map, as the canvas shows it now, for a look that reads it. */
export function mapLightNow(gl: LookGL): LightMapRef | null {
  if (!shown) return null
  const frame = lightFrame(shown.light, lookTime(), gl.imageTexture)
  if (!lightsAnything(frame, true)) return null
  return gl.wholeLight({ ...frame, area: { x: 0, y: 0, width: shown.mapSize.w, height: shown.mapSize.h } })
}

/** The map's look in the profile shown; null = it changes nothing. */
function compiledFor(look: LookSet | undefined, mapSize: MapSize): CompiledLook | null {
  const view = getLookView()
  if (!view.enabled || !look) return null
  const stack = worldStack(look, view.profile)
  if (stack.length === 0) return null
  const compiled = compileCached(stack, { subjectSize: mapSize, mapSize })
  return compiled.neutral && compiled.shaders.length === 0 ? null : compiled
}

type SceneCanvas = ReturnType<Konva.Layer['getCanvas']>

/** What the map's look reaches, drawn alone: where it is opaque the graded picture shows. Kept between draws. */
let reached: SceneCanvas | null = null
/** The same before anything was painted on it, for the frames in which only light and shaders move. */
const reachedKept: { canvas: HTMLCanvasElement | null; of: Konva.Group | null } = { canvas: null, of: null }

function drawReached(own: SceneCanvas, above: Konva.Group, still: boolean): HTMLCanvasElement {
  if (still && reached && reachedKept.canvas && reachedKept.of === above) {
    paint(reached._canvas, reachedKept.canvas, 'copy')
    return reached._canvas
  }
  const size = { width: own.getWidth() / own.getPixelRatio(), height: own.getHeight() / own.getPixelRatio(), pixelRatio: own.getPixelRatio() }
  if (reached?.getWidth() !== own.getWidth() || reached.getHeight() !== own.getHeight() || reached.getPixelRatio() !== size.pixelRatio) {
    reached = new (own.constructor as new (config: typeof size) => SceneCanvas)(size)
  }
  reached.getContext().clear()
  above.drawScene(reached)
  reachedKept.of = null
  if (getLookView().animate) {
    const canvas = (reachedKept.canvas ??= document.createElement('canvas'))
    if (canvas.width !== reached._canvas.width) canvas.width = reached._canvas.width
    if (canvas.height !== reached._canvas.height) canvas.height = reached._canvas.height
    paint(canvas, reached._canvas, 'copy')
    reachedKept.of = above
  }
  return reached._canvas
}

export interface MapPassOptions {
  /** The group of what the look reaches, when something lies below it (null = it reaches everything). */
  above?: Konva.Group | null
  /** Nothing on the layer changed since it was drawn, only its light and shaders moved: the map kept then is used again. */
  still?: boolean
}

/**
 * Lights and grades a Konva layer's canvas in place. `light` null = the map is shown without its light. False: `still` was asked for,
 * but the map is not kept any more (another canvas was drawn since): the layer has to draw.
 */
export function gradeMapLayer(layer: Konva.Layer, look: LookSet | undefined, mapSize: MapSize, light: LightView | null, { above = null, still = false }: MapPassOptions = {}): boolean {
  const gl = lookGL()
  const stage = layer.getStage()
  if (!gl || !stage) return true
  const canvas = layer.getCanvas()._canvas as HTMLCanvasElement
  const w = canvas.width
  const h = canvas.height
  if (w < 1 || h < 1) return true
  if (still && !gl.hasScene(layer, w, h)) return false
  // canvas uv -> map pixels (the stage is scaled and moved; the canvas covers the stage at the pixel ratio)
  const scale = stage.scaleX() || 1
  const uvToWorld: View = [-stage.x() / scale, -stage.y() / scale, stage.width() / scale, stage.height() / scale]
  const compiled = compiledFor(look, mapSize)
  const read = lightIsRead() || (!!compiled && readsLight(compiled))
  const frame = frameOf(light, uvToWorld, mapSize, read)
  if (!frame) gl.light = null
  if (!compiled && !frame) return true
  if (!still && !gl.keepScene(canvas, w, h, layer)) return true
  const from = frame && gl.renderLight(uvToWorld, frame, read, roomAround(frame.area, mapSize)) ? 'lit' : 'scene'
  const ungraded = () => {
    if (from === 'scene' && !still) return
    gl.show(from)
    putBack(canvas, gl)
  }
  if (!compiled) {
    ungraded()
    return true
  }
  const part = look && above && getLookView().enabled
  // before grading: what lies below the look shows without it, and drawing a graded picture or layer uses the renderer too
  if (part) ungraded()
  const reach = part ? drawReached(layer.getCanvas(), above, still) : null
  if (!grade(gl, from, w, h, uvToWorld, compiled)) {
    if (!part) ungraded()
    return true
  }
  if (!reach) putBack(canvas, gl)
  else {
    paint(reach, gl, 'source-in')
    paint(canvas, reach, 'source-over')
  }
  return true
}

type View = [number, number, number, number]

/** How far past the view a panned map is lit, in map pixels. */
const LIGHT_ROOM = 160
const roomAround = ({ x, y, width, height }: LightFrame['area'], { w, h }: MapSize) =>
  intersect({ x: x - LIGHT_ROOM, y: y - LIGHT_ROOM, width: width + 2 * LIGHT_ROOM, height: height + 2 * LIGHT_ROOM }, { x: 0, y: 0, width: w, height: h })

/** The light to draw, null when there is none. `read`: a look reads the light map, so it is made even when nothing shines. */
function frameOf(light: LightView | null, view: View, mapSize: MapSize, read: boolean): LightFrame | null {
  const gl = lookGL()
  shown = light && { light, mapSize }
  if (!light || !gl) return null
  const time = lookTime()
  const frame = lightFrame(light, time, gl.imageTexture)
  if (!lightsAnything(frame, read)) return null
  if (time > 0 && lightMoves(light)) noteAnimated()
  return { ...frame, area: intersect({ x: view[0], y: view[1], width: view[2], height: view[3] }, { x: 0, y: 0, width: mapSize.w, height: mapSize.h }) }
}

function grade(gl: LookGL, from: 'scene' | 'lit', w: number, h: number, uvToWorld: View, compiled: CompiledLook): boolean {
  const view = getLookView()
  movesWithTime(compiled, view)
  const frame = { x: uvToWorld[0], y: uvToWorld[1], w: uvToWorld[2], h: uvToWorld[3] }
  const time = lookTime(view)
  return gl.render(
    from,
    w,
    h,
    // snapped: masks and grain see whole map pixels, like the game at any zoom
    { compiled, uvToWorld, snap: true, placement: { subject: WORLD_SUBJECT, frame, time, preview: previewFor(view.mask?.subject === 'map', compiled, view) } },
    shaderPasses(compiled, uvToWorld, time)
  )
}

/** What the renderer drew, over the layer's own canvas. */
const putBack = (canvas: HTMLCanvasElement, gl: LookGL): void => paint(canvas, gl, 'copy')

function paint(canvas: HTMLCanvasElement, picture: HTMLCanvasElement | LookGL, how: GlobalCompositeOperation): void {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.save()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = how
  if (picture instanceof HTMLCanvasElement) ctx.drawImage(picture, 0, 0, canvas.width, canvas.height)
  else picture.drawTo(ctx, 0, 0, canvas.width, canvas.height)
  ctx.restore()
}
