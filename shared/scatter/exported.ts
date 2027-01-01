// Scatter in an exported map (docs/scatter.md "In the exported map"): an empty object group with `kind=scatter` whose
// property `scatter` holds the recipe and the area. The plants are not written: the game works them out like the editor does.
// The editor's side writes (mapExport.ts), the game's reads; both here, so they cannot drift apart. Pure.

import { isRecord } from '../engine/util.ts'
import { isCellSize } from '../cellKeys.ts'
import { cleanPoints, type ShapePoint } from '../collisionShapes.ts'
import { cellRuns, scatterArea, solidBoxes, tileInArea, type CellRun, type ScatterArea } from './place.ts'
import { cleanRecipe, recipeOf, type ScatterRecipe } from './recipe.ts'

export const SCATTER_KIND = 'scatter'

/** The `scatter` property: the area's painted cells as runs (`cell` = their size when it is not a tile), its shapes as flat x, y lists. */
export function scatterProperty(recipe: unknown, cells: Iterable<{ col: number; row: number }>, shapes: readonly (readonly ShapePoint[])[], cell = 32): string {
  const round = (v: number) => Math.round(v * 100) / 100
  return JSON.stringify({ recipe: recipeOf(recipe), ...(cell === 32 ? {} : { cell }), cells: cellRuns(cells), shapes: shapes.map((s) => s.flatMap((p) => [round(p.x), round(p.y)])) })
}

export interface ExportedScatter {
  name: string
  /** Its place in the exported layer list (top first), which decides between equal z. */
  topIndex: number
  z: number
  opacity: number
  visible: boolean
  /** False: the map's Look leaves it alone. */
  mapLook: boolean
  recipe: ScatterRecipe
  area: ScatterArea
}

function readRuns(raw: unknown): CellRun[] {
  if (!Array.isArray(raw)) return []
  return raw.filter((r): r is CellRun => Array.isArray(r) && r.length === 3 && r.every((n) => Number.isInteger(n)) && r[2] > 0)
}

function readShapes(raw: unknown): ShapePoint[][] {
  if (!Array.isArray(raw)) return []
  return raw.flatMap((flat) => {
    if (!Array.isArray(flat)) return []
    const points: { x: unknown; y: unknown }[] = []
    for (let i = 0; i + 1 < flat.length; i += 2) points.push({ x: flat[i], y: flat[i + 1] })
    const clean = cleanPoints(points)
    return clean.length > 2 ? [clean] : []
  })
}

const read = new WeakMap<object, readonly ExportedScatter[]>()

/** The Scatter of a raw exported map, in file order (top first); read once per map. */
export function readScatters(raw: unknown): readonly ExportedScatter[] {
  if (!isRecord(raw) || !Array.isArray(raw.layers)) return []
  let out = read.get(raw)
  if (!out) read.set(raw, (out = raw.layers.flatMap((layer, i) => readLayer(layer, i) ?? [])))
  return out
}

function readLayer(layer: unknown, topIndex: number): ExportedScatter | null {
  if (!isRecord(layer) || layer.type !== 'objectgroup' || !Array.isArray(layer.properties)) return null
  const props: Record<string, unknown> = {}
  for (const p of layer.properties) if (isRecord(p) && typeof p.name === 'string') props[p.name] = p.value
  if (props.kind !== SCATTER_KIND || typeof props.scatter !== 'string') return null
  let data: unknown
  try {
    data = JSON.parse(props.scatter)
  } catch {
    return null
  }
  if (!isRecord(data)) return null
  return {
    name: typeof layer.name === 'string' ? layer.name : '',
    topIndex,
    z: typeof props.z === 'number' && Number.isFinite(props.z) ? props.z : 0,
    opacity: typeof layer.opacity === 'number' ? Math.min(1, Math.max(0, layer.opacity)) : 1,
    visible: layer.visible !== false,
    mapLook: props.mapLook !== false,
    recipe: cleanRecipe(data.recipe),
    area: scatterArea(readRuns(data.cells), readShapes(data.shapes), isCellSize(data.cell) ? data.cell : undefined),
  }
}

/** The kind of ground a map's Scatter gives a tile: the topmost one's that covers it; null = none. (Hidden = nothing grows.) */
export function scatterGroundAt(raw: unknown, col: number, row: number): string | null {
  for (const s of readScatters(raw)) if (s.visible && s.recipe.ground && tileInArea(s.area, col, row)) return s.recipe.ground
  return null
}

/** The boxes a map's solid plants block (closed shapes, map pixels). */
export const scatterSolids = (raw: unknown): ShapePoint[][] => readScatters(raw).flatMap((s) => (s.visible ? solidBoxes(s.recipe, s.area) : []))

/** The pictures and tilesets a map's plants are drawn from, each once. */
export function scatterPictures(raw: unknown): { graphics: string[]; tilesets: string[] } {
  const plants = readScatters(raw).flatMap((s) => s.recipe.plants)
  return {
    graphics: [...new Set(plants.flatMap((p) => p.graphicId ?? []))].sort(),
    tilesets: [...new Set(plants.flatMap((p) => p.tilesetId ?? []))].sort(),
  }
}
