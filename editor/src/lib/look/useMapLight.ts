// The light of the open map for the canvas: what shines and throws shadows in its tree, kept while the tree stays the same, and its sun
// told to `lib/gameView.ts` (the preview hour and the arrow on the map read it), also while its arrow is dragged.
import { useEffect, useMemo, type RefObject } from 'react'
import type { EntityData } from '@/types/editor'
import type { SpriteAssetInfo } from '../../../../shared/engine/types'
import { lightIn } from '../../../../shared/engine/light'
import { setMapSun, useSunPreview } from '../gameView'
import { useTimeProfile } from '../timeProfile'
import type { SceneIndex } from '../sceneIndex'
import { useSpriteImagesVersion } from '../spriteImages'
import { collectLights, draftOf, onLightDraft, type LightView } from './mapLight'

/** Null while `on` is off. `active`: this is the map being edited; every open tab has a canvas, only that one's sun counts. */
export function useMapLight(index: SceneIndex, entities: readonly EntityData[], assets: Record<string, SpriteAssetInfo>, at: RefObject<(e: EntityData) => { x: number; y: number }>, on: boolean, active = true, plants?: { tilesets: Record<string, HTMLImageElement>; mapWidth: number }): LightView | null {
  const lights = useMemo(() => collectLights(index, entities), [index, entities])
  const { sun: node } = lights
  const profile = useTimeProfile()
  useEffect(() => {
    if (!active) return
    const tell = () => setMapSun(node && draftOf(node.id, lightIn(node.props, profile)))
    tell()
    return onLightDraft(tell)
  }, [active, node, profile])
  useEffect(() => (active ? () => setMapSun(null) : undefined), [active])
  const sun = useSunPreview()
  const images = useSpriteImagesVersion()
  // eslint-disable-next-line react-hooks/exhaustive-deps -- a picture that finished loading makes a new view, which draws again
  return useMemo(() => (on ? { lights, assets, at: (e: EntityData) => at.current(e), sun, profile, ...(lights.plants.length > 0 ? { tilesets: plants?.tilesets, mapWidth: plants?.mapWidth } : {}) } : null), [on, lights, assets, at, sun, profile, images, plants?.tilesets, plants?.mapWidth])
}
