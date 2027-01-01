// Vegetation nodes on the editor's canvas and in its previews (docs/vegetation.md "In the editor"): the game's own placement and
// renderer (shared/scatter/), drawn on one hidden WebGL canvas and copied from there to where the caller draws. What is worked out
// for a node (its plants, their pictures on one texture) is kept by its id, so painting only works out the rows it touches.

import type { SpriteAssetInfo } from '../../../shared/engine/types'
import type { ScatterNode } from '../../../shared/sceneTree'
import { ScatterField } from '../../../shared/scatter/field'
import { scatterAreaOf } from '../../../shared/scatter/node'
import { blows } from '../../../shared/scatter/motion'
import { plantPictures, type PlantPicture, type PlantPictures } from '../../../shared/scatter/pictures'
import type { ScatterArea } from '../../../shared/scatter/place'
import { recipeOf, type ScatterPlant, type ScatterRecipe } from '../../../shared/scatter/recipe'
import { ScatterRenderer, type ScatterMesh } from '../../../shared/scatter/renderer'
import { resolveImageItem } from './imageItems'

/** Where the pictures of plants come from. */
export interface PlantSources {
  /** Tileset pictures by tileset id. */
  tilesets: { get(id: string): HTMLImageElement | undefined } | Record<string, HTMLImageElement>
  /** Pictures by `imagePickKey`. */
  assets: Record<string, SpriteAssetInfo>
}

/** What is known of a node's plants. */
export interface GrownPlants {
  recipe: ScatterRecipe
  area: ScatterArea
  field: ScatterField
  pictures: PlantPictures
}

interface Kept extends GrownPlants {
  data: ScatterNode['data']
  cellAnchor: ScatterNode['cellAnchor']
  children: ScatterNode['children']
  mapWidth: number
  images: readonly (CanvasImageSource | null)[]
  mesh: ScatterMesh | null
}

const loaded = (img: HTMLImageElement | undefined): img is HTMLImageElement => !!img && img.complete && img.naturalWidth > 0

/** The picture of a plant, or null while it loads or when it is gone. */
export function plantPicture(plant: Pick<ScatterPlant, 'graphicId' | 'tilesetId'>, { tilesets, assets }: PlantSources): PlantPicture | null {
  if (plant.graphicId) {
    // (of a GIF its first frame)
    const r = resolveImageItem({ graphicId: plant.graphicId }, assets)
    return r && { image: r.img, width: r.src.x + r.src.w, height: r.src.y + r.src.h }
  }
  const id = plant.tilesetId ?? ''
  const img = typeof tilesets.get === 'function' ? (tilesets as { get(id: string): HTMLImageElement | undefined }).get(id) : (tilesets as Record<string, HTMLImageElement>)[id]
  return loaded(img) ? { image: img, width: img.naturalWidth, height: img.naturalHeight } : null
}

/** Whether a plant's picture is not there yet: who draws only once draws again. */
export const plantsLoading = (node: ScatterNode, sources: PlantSources): boolean => recipeOf(node.recipe).plants.some((p) => !plantPicture(p, sources))

const makeCanvas = (width: number, height: number): HTMLCanvasElement => {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas
}

/** The latest of each node; the ones drawn longest ago go first. */
const kept = new Map<string, Kept>()
const KEPT_MAX = 64

const same = (a: readonly unknown[], b: readonly unknown[]) => a.length === b.length && a.every((v, i) => v === b[i])

/** The plants of a node; null when nothing can grow. */
export function grownPlants(node: ScatterNode, mapWidth: number, sources: PlantSources): GrownPlants | null {
  const recipe = recipeOf(node.recipe)
  if (recipe.plants.length === 0) return null
  const old = kept.get(node.id)
  const found = recipe.plants.map((p) => plantPicture(p, sources))
  const images = found.map((p) => p?.image ?? null)
  const sameArea = !!old && old.data === node.data && old.cellAnchor === node.cellAnchor && old.children === node.children && old.mapWidth === mapWidth
  const samePictures = !!old && (old.recipe === recipe || samePlants(old.recipe, recipe)) && same(old.images, images)
  if (old && sameArea && samePictures && old.recipe === recipe) {
    kept.delete(node.id)
    kept.set(node.id, old)
    return old
  }
  const area = sameArea ? old.area : scatterAreaOf(node, mapWidth)
  const pictures = samePictures ? old.pictures : plantPictures(recipe.plants, (p) => found[recipe.plants.indexOf(p)], makeCanvas)
  const field = new ScatterField(recipe, area, pictures.atlas.places)
  let mesh = old?.mesh ?? null
  if (mesh && surface) {
    if (samePictures) surface.renderer.renew(mesh, field, field.adopt(old!.field))
    else {
      surface.renderer.drop(mesh)
      mesh = null
    }
  }
  const next: Kept = { recipe, area, field, pictures, data: node.data, cellAnchor: node.cellAnchor, children: node.children, mapWidth, images, mesh }
  kept.delete(node.id)
  kept.set(node.id, next)
  if (kept.size > KEPT_MAX) {
    const [id, first] = kept.entries().next().value!
    if (first.mesh) surface?.renderer.drop(first.mesh)
    kept.delete(id)
  }
  return next
}

/** The same pictures in the same order (weights, sizes and the rest may differ). */
const samePlants = (a: ScatterRecipe, b: ScatterRecipe): boolean =>
  a.plants.length === b.plants.length &&
  a.plants.every((p, i) => {
    const q = b.plants[i]
    return p.graphicId === q.graphicId && p.tilesetId === q.tilesetId && p.crop?.x === q.crop?.x && p.crop?.y === q.crop?.y && p.crop?.w === q.crop?.w && p.crop?.h === q.crop?.h
  })

// ── drawing ─────────────────────────────────────────────────────────────────────────────────────────

interface Surface {
  canvas: HTMLCanvasElement
  gl: WebGLRenderingContext
  renderer: ScatterRenderer
}
let surface: Surface | null = null
let noWebGL = false

function drawingSurface(): Surface | null {
  if (surface || noWebGL) return surface
  try {
    const canvas = makeCanvas(1, 1)
    const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false })
    if (!gl) throw new Error('no WebGL')
    surface = { canvas, gl, renderer: new ScatterRenderer(gl) }
    canvas.addEventListener('webglcontextlost', () => {
      surface = null
      for (const k of kept.values()) k.mesh = null
    })
  } catch {
    noWebGL = true
  }
  return surface
}

export interface VegetationView {
  /** Seconds; null = the plants stand still. */
  time: number | null
  /** Drawn this far from where it is (its Node is being dragged). */
  offset?: { x: number; y: number }
}

/** Draws a node's plants; `ctx`'s transform maps map pixels to its canvas, its alpha is kept. Returns false while no picture is there. */
export function drawVegetation(ctx: CanvasRenderingContext2D, node: ScatterNode, mapWidth: number, sources: PlantSources, view: VegetationView = { time: null }): boolean {
  const plants = grownPlants(node, mapWidth, sources)
  if (!plants || plants.pictures.atlas.places.every((p) => p === null)) return false
  const m = ctx.getTransform()
  const { width, height } = ctx.canvas
  const offset = view.offset ?? { x: 0, y: 0 }
  // The part of the map on the canvas (never turned: the stage only pans and zooms).
  const shown = { x: -m.e / m.a - offset.x, y: -m.f / m.d - offset.y, width: width / m.a, height: height / m.d }
  const { field } = plants
  const { first, last } = field.stripsIn(shown)
  if (last < first || width < 1 || height < 1) return true
  // The pixels of the canvas they can be on.
  const side = field.reach.side + field.reach.up
  const box = field.area.box!
  const x0 = Math.max(0, Math.floor((box.left - side + offset.x) * m.a + m.e))
  const y0 = Math.max(0, Math.floor((field.stripBox(first).top - 2 + offset.y) * m.d + m.f))
  const x1 = Math.min(width, Math.ceil((box.right + side + offset.x) * m.a + m.e))
  const y1 = Math.min(height, Math.ceil((field.stripBox(last).bottom + 2 + offset.y) * m.d + m.f))
  const w = x1 - x0
  const h = y1 - y0
  if (w < 1 || h < 1) return true
  const on = drawingSurface()
  if (!on) {
    drawFlat(ctx, plants, first, last, offset)
    return true
  }
  const { canvas, gl, renderer } = on
  if (canvas.width < w || canvas.height < h) {
    canvas.width = Math.max(canvas.width, w)
    canvas.height = Math.max(canvas.height, h)
  }
  const mesh = ((plants as Kept).mesh ??= renderer.mesh(field, plants.pictures.atlas, plants.pictures.canvas))
  // What is drawn lies in the lower left corner of the hidden canvas.
  gl.viewport(0, 0, w, h)
  gl.enable(gl.SCISSOR_TEST)
  gl.scissor(0, 0, w, h)
  gl.clearColor(0, 0, 0, 0)
  gl.clear(gl.COLOR_BUFFER_BIT)
  gl.enable(gl.BLEND)
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
  const toClip = { x: [(2 * m.a) / w, 0, (2 * (m.e - x0)) / w - 1], y: [0, (-2 * m.d) / h, 1 - (2 * (m.f - y0)) / h] } as const
  renderer.draw(mesh, first, last, { toClip, time: view.time ?? 0, still: view.time === null, pushes: [], offset })
  ctx.save()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(canvas, 0, canvas.height - h, w, h, x0, y0, w, h)
  ctx.restore()
  return true
}

/** Without WebGL: one picture after the other, no more than a browser draws in a moment. */
const FLAT_MAX = 20_000
function drawFlat(ctx: CanvasRenderingContext2D, { field, pictures }: GrownPlants, first: number, last: number, offset: { x: number; y: number }): void {
  let left = FLAT_MAX
  ctx.save()
  ctx.imageSmoothingEnabled = false
  for (const p of field.plantsOn(first, last)) {
    const at = pictures.atlas.places[p.kind]
    if (!at) continue
    if (left-- <= 0) break
    const w = at.w * p.scale
    const h = at.h * p.scale
    ctx.save()
    ctx.translate(p.x + offset.x, p.y + offset.y)
    if (p.flip) ctx.scale(-1, 1)
    ctx.drawImage(pictures.canvas, at.x, at.y, at.w, at.h, -w / 2, -h, w, h)
    ctx.restore()
  }
  ctx.restore()
}

/** Whether a node's plants move while the wind is shown. */
export const sways = (node: ScatterNode): boolean => blows(recipeOf(node.recipe).wind)

/** Tests, and a closed project: forgets every node. */
export function clearVegetation(): void {
  for (const k of kept.values()) if (k.mesh) surface?.renderer.drop(k.mesh)
  kept.clear()
}
