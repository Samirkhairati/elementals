// The map's light and look on the editor canvas: the map content (background, layers, entity sprites) is drawn on its own Konva
// layer; right after it draws, its canvas is lit (mapLight.ts: shadows, lamps, god rays, the game's own renderer), then graded with the
// game's shader (the same LUT, masks, vignette and user shaders as the camera pass, LookPassPipeline) and put back. Grid, handles and
// overlays sit on another layer, unlit and ungraded.

import type Konva from 'konva'
import { WORLD_SUBJECT } from '../../../../shared/look/shader'
import { intersect } from '../../../../shared/light/mesh'
import { lightsAnything } from '../../../../shared/light/frame'
import type { LookSet } from '../../../../shared/look/types'
import { lookGL, type LightMapRef, type LookGL } from './lookGL'
import { compileCached, worldStack } from './lookSubjects'
import { getLookView } from './lookView'
import { lookTime, movesWithTime, noteAnimated, previewFor, shaderPasses } from './lookDraw'
import { lightFrame, lightMoves, type LightView } from './mapLight'

type MapSize = { w: number; h: number }

/** The light the canvas was drawn with last. */
let shown: { light: LightView; mapSize: MapSize } | null = null

/** The light map of the whole open map, as the canvas shows it now. */
export function mapLightNow(gl: LookGL): LightMapRef | null {
  if (!shown) return null
  const frame = lightFrame(shown.light, lookTime(), gl.imageTexture)
  if (!lightsAnything(frame)) return null
  return gl.wholeLight({ ...frame, area: { x: 0, y: 0, width: shown.mapSize.w, height: shown.mapSize.h } })
}

/** Lights and grades a Konva layer's canvas in place. `light` null = the map is shown without its light. */
export function gradeMapLayer(layer: Konva.Layer, look: LookSet | undefined, mapSize: MapSize, light: LightView | null): void {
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
  const lit = lightCanvas(gl, canvas, uvToWorld, mapSize, light)
  if (lit) putBack(canvas, gl)
  if (gradeCanvas(gl, canvas, uvToWorld, mapSize, look)) putBack(canvas, gl)
}

function lightCanvas(gl: LookGL, canvas: HTMLCanvasElement, view: [number, number, number, number], mapSize: MapSize, light: LightView | null): boolean {
  gl.light = null
  shown = light && { light, mapSize }
  if (!light) return false
  const time = lookTime()
  const frame = lightFrame(light, time, gl.imageTexture)
  if (!lightsAnything(frame)) return false
  if (time > 0 && lightMoves(light.lights)) noteAnimated()
  const area = intersect({ x: view[0], y: view[1], width: view[2], height: view[3] }, { x: 0, y: 0, width: mapSize.w, height: mapSize.h })
  return gl.renderLight(canvas, canvas.width, canvas.height, view, { ...frame, area })
}

function gradeCanvas(gl: LookGL, canvas: HTMLCanvasElement, uvToWorld: [number, number, number, number], mapSize: MapSize, look: LookSet | undefined): boolean {
  const view = getLookView()
  if (!view.enabled || !look) return false
  const stack = worldStack(look, view.profile)
  if (stack.length === 0) return false
  const compiled = compileCached(stack, { subjectSize: mapSize, mapSize })
  if (compiled.neutral && compiled.shaders.length === 0) return false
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
function putBack(canvas: HTMLCanvasElement, gl: LookGL): void {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.save()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'copy'
  ctx.drawImage(gl.canvas, 0, 0, canvas.width, canvas.height)
  ctx.restore()
}
