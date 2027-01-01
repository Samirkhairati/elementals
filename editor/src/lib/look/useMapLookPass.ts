// Hooks the map's light and look onto the canvas's content layer (see lookMapPass): lit and graded after every draw, redrawn when the
// light, the look, the profile in view or the shader library changes, and again and again while something shown moves by itself.

import { useEffect, useRef, type RefObject } from 'react'
import type Konva from 'konva'
import type { LookSet } from '../../../../shared/look/types'
import { startFrameLoop } from '../frameLoop'
import { lightIsRead, takeAnimatedDrawn, takeLightRead } from './lookDraw'
import { gradeMapLayer } from './lookMapPass'
import { onLookDraft } from './lookDraft'
import { onLightDraft, type LightView } from './mapLight'
import { useLookLibrary } from './lookLibrary'
import { useLookView } from './lookView'

export interface MapLookPassOptions {
  /** The group of what the look reaches. */
  aboveRef?: RefObject<Konva.Group | null>
  /** Something of the map lies below its look (docs/looks.md). */
  partly?: boolean
  /** The canvas is on screen: a hidden one does not move. */
  shown?: boolean
}

export function useMapLookPass(layerRef: RefObject<Konva.Layer | null>, look: LookSet | undefined, mapW: number, mapH: number, light: LightView | null, { aboveRef, partly = false, shown = true }: MapLookPassOptions = {}): void {
  const view = useLookView()
  const lib = useLookLibrary()
  // What moved with time in the last draw (an animated shader or grain of the map, a layer or a picture, the light): `all` = something the
  // layer draws itself, so every frame draws it all; `pass` = only the map's own light and look, laid over the map as it was drawn.
  const moves = useRef<'none' | 'pass' | 'all'>('none')
  // A layer's look that reads the light map sees the one of the draw before: one more draw brings it up to date.
  const second = useRef(false)
  const lightRef = useRef(light)
  lightRef.current = light
  /** Lights and grades what the layer drew, or (`still`) what it drew last. */
  const pass = useRef<(layer: Konva.Layer, still: boolean) => boolean>(() => false)

  useEffect(() => {
    const layer = layerRef.current
    if (!layer) return
    pass.current = (on, still) => gradeMapLayer(on, look, { w: mapW, h: mapH }, lightRef.current, { above: partly ? aboveRef?.current : null, still })
    // Graded only when the layer draws onto its own canvas (not into an export / cache canvas).
    const own = Object.getPrototypeOf(layer).drawScene as Konva.Layer['drawScene']
    layer.drawScene = function (this: Konva.Layer, ...args: Parameters<Konva.Layer['drawScene']>) {
      const can = args[0]
      const onScreen = !can || can === this.getCanvas()
      if (onScreen) takeAnimatedDrawn()
      const r = own.apply(this, args)
      if (onScreen) {
        const inside = takeAnimatedDrawn()
        const reads = lightIsRead()
        pass.current(this, false)
        const over = takeAnimatedDrawn()
        // what reads the light map moves with the light
        moves.current = inside || (over && reads) ? 'all' : over ? 'pass' : 'none'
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
  // And while a look is.
  useEffect(() => onLookDraft(() => layerRef.current?.batchDraw()), [layerRef])

  // Redraw while the view animates and something shown moves, at a capped rate (a full map redraw plus a WebGL pass at the display's
  // 120-165 Hz kept the GPU busy as long as the editor was open), and only as much of it as moves.
  useEffect(() => {
    if (!view.animate || !shown) return
    return startFrameLoop(() => {
      const layer = layerRef.current
      if (!layer || moves.current === 'none') return
      if (moves.current === 'all' || !pass.current(layer, true)) layer.batchDraw()
      else takeAnimatedDrawn()
    })
  }, [layerRef, view.animate, shown])
}
