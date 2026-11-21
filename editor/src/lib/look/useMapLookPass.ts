// Hooks the map's look onto the canvas's content layer (see lookMapPass): grade after every draw, redraw when the look,
// the profile in view or the shader library changes, and keep redrawing while animated looks are shown.

import { useEffect, useRef, type RefObject } from 'react'
import type Konva from 'konva'
import type { LookSet } from '../../../../shared/look/types'
import { startFrameLoop } from '../frameLoop'
import { takeAnimatedDrawn } from './lookDraw'
import { gradeMapLayer } from './lookMapPass'
import { useLookLibrary } from './lookLibrary'
import { useLookView } from './lookView'

export function useMapLookPass(layerRef: RefObject<Konva.Layer | null>, look: LookSet | undefined, mapW: number, mapH: number): void {
  const view = useLookView()
  const lib = useLookLibrary()
  // The last draw of the layer had something that moves with time (an animated shader or grain, of the map, a layer
  // or a picture): only then does the frame loop redraw it.
  const animated = useRef(false)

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
        gradeMapLayer(this, look, { w: mapW, h: mapH })
        animated.current = takeAnimatedDrawn()
      }
      return r
    }
    layer.batchDraw()
    return () => {
      layer.drawScene = own
    }
  }, [layerRef, look, mapW, mapH, view, lib.shaders])

  // Animated shaders and grain: redraw while the view animates and something shown moves, at a capped rate (a full
  // map redraw plus a WebGL pass at the display's 120-165 Hz kept the GPU busy as long as the editor was open).
  useEffect(() => {
    if (!view.animate || !view.enabled) return
    return startFrameLoop(() => {
      if (animated.current) layerRef.current?.batchDraw()
    })
  }, [layerRef, view.animate, view.enabled])
}
