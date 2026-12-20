// Tileset pictures loaded once per data URL for the small canvases that draw tiles outside the map (the alternatives strip,
// the TileSet editor's previews, the Patterns tab's thumbnails).

import { useEffect, useState } from 'react'

const pictures = new Map<string, HTMLImageElement>()
const ready = (img: HTMLImageElement | undefined): boolean => !!img && img.complete && img.naturalWidth > 0

function pictureOf(url: string): HTMLImageElement {
  let img = pictures.get(url)
  if (!img) {
    img = new Image()
    img.src = url
    pictures.set(url, img)
  }
  return img
}

/** The pictures of these URLs by URL, each once it has loaded (the map grows as they come in). */
export function usePictures(urls: readonly string[]): ReadonlyMap<string, HTMLImageElement> {
  const key = urls.join('\n')
  const [loaded, setLoaded] = useState<ReadonlyMap<string, HTMLImageElement>>(() => new Map(urls.filter((u) => ready(pictures.get(u))).map((u) => [u, pictures.get(u)!])))
  useEffect(() => {
    let live = true
    const list = key ? key.split('\n') : []
    const update = () => live && setLoaded(new Map(list.filter((u) => ready(pictures.get(u))).map((u) => [u, pictures.get(u)!])))
    update()
    for (const url of list) {
      const img = pictureOf(url)
      if (!ready(img)) img.addEventListener('load', update, { once: true })
    }
    return () => {
      live = false
    }
  }, [key])
  return loaded
}

/** One tileset picture (null until it has loaded). */
export function usePicture(url: string): HTMLImageElement | null {
  return usePictures([url]).get(url) ?? null
}
