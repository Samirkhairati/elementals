// The pictures of a recipe's plants on one canvas, ready to become the texture they are drawn from (docs/vegetation.md "How it is
// drawn"): the empty space around each is left out, so no time goes into drawing nothing. The game and the editor hand in where a
// picture comes from and how a canvas is made; no DOM access of its own.

import { planAtlas, type AtlasPlan } from './atlas.ts'
import type { ScatterPlant } from './recipe.ts'

/** A loaded picture with its size in pixels. */
export interface PlantPicture {
  image: CanvasImageSource
  width: number
  height: number
}

export interface PlantPictures {
  atlas: AtlasPlan
  canvas: HTMLCanvasElement
}

/**
 * The part of a picture that is worth drawing: without its empty rows on top and as many empty columns as both sides have, so its
 * foot (the middle of its lower edge) stays where it is. null = nothing in it. `alpha`: RGBA bytes.
 */
export function trimmed(data: ArrayLike<number>, w: number, h: number): { x: number; y: number; w: number; h: number } | null {
  let top = h
  let left = w
  let right = -1
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] === 0) continue
      if (top === h) top = y
      if (x < left) left = x
      if (x > right) right = x
    }
  }
  if (right < 0) return null
  const side = Math.min(left, w - 1 - right)
  return { x: side, y: top, w: w - 2 * side, h: h - top }
}

/** `pictureOf` gives null for a picture that is missing or not loaded: its plants are not drawn. */
export function plantPictures(plants: readonly ScatterPlant[], pictureOf: (plant: ScatterPlant) => PlantPicture | null, makeCanvas: (w: number, h: number) => HTMLCanvasElement): PlantPictures {
  const parts = plants.map((plant) => {
    const picture = pictureOf(plant)
    if (!picture) return null
    const c = plant.crop ?? { x: 0, y: 0, w: picture.width, h: picture.height }
    const w = Math.min(c.w, picture.width - c.x)
    const h = Math.min(c.h, picture.height - c.y)
    if (w < 1 || h < 1) return null
    const probe = makeCanvas(w, h)
    const ctx = probe.getContext('2d', { willReadFrequently: true })
    if (!ctx) return null
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(picture.image, c.x, c.y, w, h, 0, 0, w, h)
    const part = trimmed(ctx.getImageData(0, 0, w, h).data, w, h)
    return part && { ...part, probe }
  })
  const atlas = planAtlas(parts)
  const canvas = makeCanvas(atlas.width, atlas.height)
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.imageSmoothingEnabled = false
    parts.forEach((part, i) => {
      const at = atlas.places[i]
      if (part && at) ctx.drawImage(part.probe, part.x, part.y, part.w, part.h, at.x, at.y, at.w, at.h)
    })
  }
  return { atlas, canvas }
}
