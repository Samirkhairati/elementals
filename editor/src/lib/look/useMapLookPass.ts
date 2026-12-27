// Hooks the map's light and look onto the canvas's content layer (see lookMapPass): lit and graded after every draw, redrawn when the
// light, the look, the profile in view or the shader library changes, and again and again while something shown moves by itself.

import { useEffect, useRef, type RefObject } from 'react'
import type Konva from 'konva'
import type { LookSet } from '../../../../shared/look/types'
import { startFrameLoop } from '../frameLoop'
import { takeAnimatedDrawn, takeLightRead } from './lookDraw'
import { gradeMapLayer } from './lookMapPass'
import { onLightDraft, type LightView } from './mapLight'
import { useLookLibrary } from './lookLibrary'
import { useLookView } from './lookView'

/** `aboveRef`: the group of what the look reaches; `partly`: something of the map lies below it (docs/looks.md). */
export function useMapLookPass(layerRef: RefObject<Konva.Layer | null>, look: LookSet | undefined, mapW: number, mapH: number, light: LightView | null, aboveRef?: RefObject<Konva.Group | null>, partly = false): void {
  const view = useLookView()
  const lib = useLookLibrary()
  // The last draw of the layer had something that moves with time (an animated shader or grain, of the map, a layer
  // or a picture): only then does the frame loop redraw it.
  const animated = useRef(false)
  // A layer's look that reads the light map sees the one of the draw before: one more draw brings it up to date.
  const second = useRef(false)
  const lightRef = useRef(light)
  lightRef.current = light

  useEffect(() => {
    const layer = layerRef.current
    if (!layer) return
    // Graded only when the layer draws onto its own canvas (not into an export / cache canvas).
    const own = Object.getPrototypeOf(layer).drawScene as Konva.Layer['drawScene']
    layer.drawScene = function (this: Konva.Layer, ...args: Parameters<Konva.Layer['drawScene']>) {
      const can = args[0]
      const onScreen = !can || can === this.getCanvas()
      if (onScreen) takeAnimatedDrawn()
      const r = own.apply(this, args)
      if (onScreen) {
        gradeMapLayer(this, look, { w: mapW, h: mapH }, lightRef.current, partly ? aboveRef?.current : null)
        animated.current = takeAnimatedDrawn()
        second.current = takeLightRead() && !second.current
        if (second.current) this.batchDraw()
      }
      return r
    }
    layer.batchDraw()
    return () => {
      layer.drawScene = own
    }
  }, [layerRef, look, mapW, mapH, view, lib.shaders, aboveRef, partly])

  // Also while a handle of a light or a Shadow Body is dragged.
  useEffect(() => {
    layerRef.current?.batchDraw()
    return onLightDraft(() => layerRef.current?.batchDraw())
  }, [layerRef, light])

  // Animated shaders and grain: redraw while the view animates and something shown moves, at a capped rate (a full
  // map redraw plus a WebGL pass at the display's 120-165 Hz kept the GPU busy as long as the editor was open).
  useEffect(() => {
    if (!view.animate) return
    return startFrameLoop(() => {
      if (animated.current) layerRef.current?.batchDraw()
    })
  }, [layerRef, view.animate])
}
