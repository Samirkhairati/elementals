// The map's light and look on the editor canvas: the map content (background, layers, entity sprites) is drawn on its own Konva
// layer; right after it draws, its canvas is lit (mapLight.ts: shadows, lamps, god rays, the game's own renderer), then graded with the
// game's shader (the same LUT, masks, vignette and user shaders as the camera pass, LookPassPipeline) and put back. What lies below the
// map's Look in the scene tree keeps its own colours: the graded picture then goes only where the rest is drawn. Grid, handles and
// overlays sit on another layer, unlit and ungraded.

import type Konva from 'konva'
import { WORLD_SUBJECT } from '../../../../shared/look/shader'
import { intersect } from '../../../../shared/light/mesh'
import { lightsAnything } from '../../../../shared/light/frame'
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

function drawReached(own: SceneCanvas, above: Konva.Group): HTMLCanvasElement {
  const size = { width: own.getWidth() / own.getPixelRatio(), height: own.getHeight() / own.getPixelRatio(), pixelRatio: own.getPixelRatio() }
  if (reached?.getWidth() !== own.getWidth() || reached.getHeight() !== own.getHeight() || reached.getPixelRatio() !== size.pixelRatio) {
    reached = new (own.constructor as new (config: typeof size) => SceneCanvas)(size)
  }
  reached.getContext().clear()
  above.drawScene(reached)
  return reached._canvas
}

/**
 * Lights and grades a Konva layer's canvas in place. `light` null = the map is shown without its light. `above`: the group of what
 * the look reaches, when something lies below it (null = it reaches everything).
 */
export function gradeMapLayer(layer: Konva.Layer, look: LookSet | undefined, mapSize: MapSize, light: LightView | null, above: Konva.Group | null = null): void {
  const gl = lookGL()
  const stage = layer.getStage()
  if (!gl || !stage) return
  const canvas = layer.getCanvas()._canvas as HTMLCanvasElement
  const w = canvas.width
  const h = canvas.height
  if (w < 1 || h < 1) return
  // canvas uv -> map pixels (the stage is scaled and moved; the canvas covers the stage at the pixel ratio)
  const scale = stage.scaleX() || 1
  const uvToWorld: [number, number, number, number] = [-stage.x() / scale, -stage.y() / scale, stage.width() / scale, stage.height() / scale]
  const compiled = compiledFor(look, mapSize)
  const lit = lightCanvas(gl, canvas, uvToWorld, mapSize, light, lightIsRead() || (!!compiled && readsLight(compiled)))
  if (lit) putBack(canvas, gl)
  // before grading: drawing a graded picture or layer uses the renderer too
  const part = look && above && getLookView().enabled ? drawReached(layer.getCanvas(), above) : null
  if (!compiled || !gradeCanvas(gl, canvas, uvToWorld, compiled)) return
  if (!part) return putBack(canvas, gl)
  paint(part, gl.canvas, 'source-in')
  paint(canvas, part, 'source-over')
}

/** `read`: a look reads the light map, so it is made even when nothing shines. */
function lightCanvas(gl: LookGL, canvas: HTMLCanvasElement, view: [number, number, number, number], mapSize: MapSize, light: LightView | null, read: boolean): boolean {
  gl.light = null
  shown = light && { light, mapSize }
  if (!light) return false
  const time = lookTime()
  const frame = lightFrame(light, time, gl.imageTexture)
  if (!lightsAnything(frame, read)) return false
  if (time > 0 && lightMoves(light.lights)) noteAnimated()
  const area = intersect({ x: view[0], y: view[1], width: view[2], height: view[3] }, { x: 0, y: 0, width: mapSize.w, height: mapSize.h })
  return gl.renderLight(canvas, canvas.width, canvas.height, view, { ...frame, area }, read)
}

function gradeCanvas(gl: LookGL, canvas: HTMLCanvasElement, uvToWorld: [number, number, number, number], compiled: CompiledLook): boolean {
  const view = getLookView()
  movesWithTime(compiled, view)
  const frame = { x: uvToWorld[0], y: uvToWorld[1], w: uvToWorld[2], h: uvToWorld[3] }
  const time = lookTime(view)
  return gl.render(
    canvas,
    canvas.width,
    canvas.height,
    // snapped: masks and grain see whole map pixels, like the game at any zoom
    { compiled, uvToWorld, snap: true, placement: { subject: WORLD_SUBJECT, frame, time, preview: previewFor('map', compiled, view) } },
    shaderPasses(compiled, uvToWorld, time)
  )
}

/** What the renderer drew, over the layer's own canvas. */
const putBack = (canvas: HTMLCanvasElement, gl: LookGL): void => paint(canvas, gl.canvas, 'copy')

function paint(canvas: HTMLCanvasElement, picture: HTMLCanvasElement, how: GlobalCompositeOperation): void {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.save()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = how
  ctx.drawImage(picture, 0, 0, canvas.width, canvas.height)
  ctx.restore()
}
