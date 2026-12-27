// A map tab behind another one, or the whole Map Editor behind another view, keeps its canvas (so coming back is instant), but it must
// not draw: every open map redrew with every change and every frame of its lights and shaders, also the ones nobody saw. While a stage
// is hidden its layers only note that they should draw; they do it once, before the first paint, when it is shown again.

import { useLayoutEffect, useSyncExternalStore, type RefObject } from 'react'
import type Konva from 'konva'

/** Puts a layer's drawing off until the returned function is called, which draws if it was asked to in between. */
export function holdLayer(layer: Konva.Layer): () => void {
  let asked = false
  layer.batchDraw = () => {
    asked = true
    return layer
  }
  return () => {
    // (the layer's own way to draw again)
    delete (layer as Partial<Konva.Layer>).batchDraw
    if (asked && layer.getStage()) layer.draw()
  }
}

/** `mounted`: there is a stage (it comes and goes with the map). */
export function useStageShown(stageRef: RefObject<Konva.Stage | null>, shown: boolean, mounted: boolean): void {
  useLayoutEffect(() => {
    const stage = stageRef.current
    if (shown || !mounted || !stage) return
    const held = stage.getLayers().map(holdLayer)
    return () => held.forEach((release) => release())
  }, [stageRef, shown, mounted])
}

/** What a dock panel tells about itself. */
interface PanelVisibility {
  readonly isVisible: boolean
  onDidVisibilityChange: (listener: () => void) => { dispose: () => void }
}

/** Whether a dock panel is the one in front of its group. */
export function usePanelShown(api: PanelVisibility): boolean {
  return useSyncExternalStore(
    (changed) => {
      const sub = api.onDidVisibilityChange(changed)
      return () => sub.dispose()
    },
    () => api.isVisible
  )
}
