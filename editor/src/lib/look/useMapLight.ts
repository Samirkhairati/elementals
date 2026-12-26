// The light of the open map for the canvas: what shines and throws shadows in its tree, kept while the tree stays the same, and its sun
// told to `lib/gameView.ts` (the preview hour and the arrow on the map read it), also while its arrow is dragged.
import { useEffect, useMemo, type RefObject } from 'react'
import type { EntityData } from '@/types/editor'
import type { SpriteAssetInfo } from '../../../../shared/engine/types'
import { setMapSun, useSunPreview } from '../gameView'
import type { SceneIndex } from '../sceneIndex'
import { useSpriteImagesVersion } from '../spriteImages'
import { collectLights, draftOf, onLightDraft, type LightView } from './mapLight'

/** Null while `on` is off. */
export function useMapLight(index: SceneIndex, entities: readonly EntityData[], assets: Record<string, SpriteAssetInfo>, at: RefObject<(e: EntityData) => { x: number; y: number }>, on: boolean): LightView | null {
  const lights = useMemo(() => collectLights(index, entities), [index, entities])
  const { sun: node } = lights
  useEffect(() => {
    const tell = () => setMapSun(node && draftOf(node.id, node.props))
    tell()
    return onLightDraft(tell)
  }, [node])
  useEffect(() => () => setMapSun(null), [])
  const sun = useSunPreview()
  const images = useSpriteImagesVersion()
  // eslint-disable-next-line react-hooks/exhaustive-deps -- a picture that finished loading makes a new view, which draws again
  return useMemo(() => (on ? { lights, assets, at: (e: EntityData) => at.current(e), sun } : null), [on, lights, assets, at, sun, images])
}
