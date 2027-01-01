// Scatter nodes on the editor's canvas and in its previews (docs/scatter.md "In the editor"): the game's own placement and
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
  cellSize: ScatterNode['cellSize']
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
  const sameArea = !!old && old.data === node.data && old.cellAnchor === node.cellAnchor && old.cellSize === node.cellSize && old.children === node.children && old.mapWidth === mapWidth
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
  const next: Kept = { recipe, area, field, pictures, data: node.data, cellAnchor: node.cellAnchor, cellSize: node.cellSize, children: node.children, mapWidth, images, mesh }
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
    const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, preserveDrawingBuffer: true })
    if (!gl) throw new Error('no WebGL')
    surface = { canvas, gl, renderer: new ScatterRenderer(gl) }
    canvas.addEventListener('webglcontextlost', () => {
      surface = null
      forgetSheet()
      for (const k of kept.values()) k.mesh = null
    })
  } catch {
    noWebGL = true
  }
  return surface
}

export interface ScatterView {
  /** Seconds; null = the plants stand still. */
  time: number | null
  /** Drawn this far from where it is (its Node is being dragged). */
  offset?: { x: number; y: number }
}

/** The part of a node on a canvas: its strips in view and the pixels they can be on. */
interface Part {
  first: number
  last: number
  x: number
  y: number
  w: number
  h: number
}

function partOn({ field }: GrownPlants, m: DOMMatrix, width: number, height: number, offset: { x: number; y: number }): Part | null {
  // The part of the map on the canvas (never turned: the stage only pans and zooms).
  const { first, last } = field.stripsIn({ x: -m.e / m.a - offset.x, y: -m.f / m.d - offset.y, width: width / m.a, height: height / m.d })
  if (last < first || width < 1 || height < 1) return null
  const side = field.reach.side + field.reach.up
  const box = field.area.box!
  const x = Math.max(0, Math.floor((box.left - side + offset.x) * m.a + m.e))
  const y = Math.max(0, Math.floor((field.stripBox(first).top - 2 + offset.y) * m.d + m.f))
  const w = Math.min(width, Math.ceil((box.right + side + offset.x) * m.a + m.e)) - x
  const h = Math.min(height, Math.ceil((field.stripBox(last).bottom + 2 + offset.y) * m.d + m.f)) - y
  return w < 1 || h < 1 ? null : { first, last, x, y, w, h }
}

// Handing the hidden canvas over to the map's is what costs (1 to 2 ms each time, however little is on it), drawing plants is not. So the
// nodes of a map are drawn together, side by side on one sheet, and the sheet stays until the view, a recipe or the wind's time changes:
// plants that stand still cost no more than a picture.
interface Slot {
  plants: Kept
  part: Part
  time: number | null
  offset: { x: number; y: number }
  /** Its lower left corner on the sheet. */
  left: number
  bottom: number
}
/** What the sheet was drawn for: the place of the map on a canvas of a size. */
let sheetFor: readonly number[] = []
const sheet = new Map<string, Slot>()
/** The nodes drawn lately, which the next sheet holds too. */
const lately = new Map<string, { moving: boolean; offset: { x: number; y: number }; at: number }>()
const LATELY_MS = 1000
const SHEET_SIDE = 4096
const SHEET_PIXELS = 16_000_000

/** Draws a sheet with `id` on it, and as many of the other nodes drawn lately as fit. */
function drawSheet({ canvas, gl, renderer }: Surface, id: string, m: DOMMatrix, width: number, height: number, time: number | null): void {
  const now = performance.now()
  const ids = [...lately.keys()]
  const from = ids.indexOf(id)
  sheet.clear()
  const widest = Math.min(SHEET_SIDE, width)
  let [left, bottom, shelf, used] = [0, 0, 0, 0]
  for (const other of [...ids.slice(from), ...ids.slice(0, from)]) {
    const { moving, offset, at } = lately.get(other)!
    const plants = kept.get(other)
    if (!plants || now - at > LATELY_MS) {
      lately.delete(other)
      continue
    }
    const part = partOn(plants, m, width, height, offset)
    if (!part) continue
    const [x, y] = left + part.w > widest ? [0, bottom + shelf] : [left, bottom]
    if (sheet.size > 0 && (y + part.h > SHEET_SIDE || widest * (y + part.h) > SHEET_PIXELS)) continue
    shelf = y === bottom ? Math.max(shelf, part.h) : part.h
    bottom = y
    left = x + part.w
    used = Math.max(used, left)
    sheet.set(other, { plants, part, time: moving ? time : null, offset, left: x, bottom: y })
  }
  const [w, h] = [Math.ceil(used / 128) * 128, Math.ceil((bottom + shelf) / 128) * 128]
  if (canvas.width < w || canvas.height < h || canvas.width * canvas.height > 4 * w * h) {
    canvas.width = w
    canvas.height = h
  }
  sheetFor = [m.a, m.d, m.e, m.f, width, height]
  gl.disable(gl.SCISSOR_TEST)
  gl.clearColor(0, 0, 0, 0)
  gl.clear(gl.COLOR_BUFFER_BIT)
  gl.enable(gl.BLEND)
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
  gl.enable(gl.SCISSOR_TEST)
  for (const { plants, part, time: at, offset, left: x, bottom: y } of sheet.values()) {
    plants.mesh ??= renderer.mesh(plants.field, plants.pictures.atlas, plants.pictures.canvas)
    gl.viewport(x, y, part.w, part.h)
    gl.scissor(x, y, part.w, part.h)
    const toClip = { x: [(2 * m.a) / part.w, 0, (2 * (m.e - part.x)) / part.w - 1], y: [0, (-2 * m.d) / part.h, 1 - (2 * (m.f - part.y)) / part.h] } as const
    renderer.draw(plants.mesh, part.first, part.last, { toClip, scale: m.a, time: at ?? 0, still: at === null, pushes: [], offset })
  }
}

/** Draws a node's plants; `ctx`'s transform maps map pixels to its canvas, its alpha is kept. Returns whether any of them are on it. */
export function drawScatter(ctx: CanvasRenderingContext2D, node: ScatterNode, mapWidth: number, sources: PlantSources, view: ScatterView = { time: null }): boolean {
  const plants = grownPlants(node, mapWidth, sources) as Kept | null
  if (!plants || plants.pictures.atlas.places.every((p) => p === null)) return false
  const m = ctx.getTransform()
  const { width, height } = ctx.canvas
  const offset = view.offset ?? { x: 0, y: 0 }
  const part = partOn(plants, m, width, height, offset)
  if (!part) return false
  const on = drawingSurface()
  if (!on) {
    drawFlat(ctx, plants, part.first, part.last, offset)
    return true
  }
  lately.set(node.id, { moving: view.time !== null, offset, at: performance.now() })
  const place = [m.a, m.d, m.e, m.f, width, height]
  const fits = (s: Slot | undefined) => !!s && s.plants === plants && s.time === view.time && s.offset.x === offset.x && s.offset.y === offset.y
  if (place.some((v, i) => v !== sheetFor[i]) || !fits(sheet.get(node.id))) drawSheet(on, node.id, m, width, height, view.time)
  const { left, bottom } = sheet.get(node.id)!
  ctx.save()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(on.canvas, left, on.canvas.height - bottom - part.h, part.w, part.h, part.x, part.y, part.w, part.h)
  ctx.restore()
  return true
}

/** Seconds for the wind of everything drawn in one go: one time, so one sheet serves all of it. */
let windClock = -Infinity
export function windTime(): number {
  const now = performance.now()
  if (now - windClock > 20) windClock = now
  return windClock / 1000
}

function forgetSheet(): void {
  sheet.clear()
  sheetFor = []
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
export function clearScatter(): void {
  for (const k of kept.values()) if (k.mesh) surface?.renderer.drop(k.mesh)
  kept.clear()
  lately.clear()
  forgetSheet()
}
