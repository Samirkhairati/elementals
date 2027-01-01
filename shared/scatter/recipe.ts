// The recipe of a Scatter node (docs/scatter.md): which plants grow in its area, how they are laid out, how the wind and the
// people walking through move them, and what ground they are. The node keeps the recipe and the area; the plants themselves are
// worked out from it (place.ts), the same ones every time, by the editor, the export and the game. Pure; type-strippable.

import { isRecord } from '../engine/util.ts'
import { cleanTerrainName } from '../terrain.ts'

export type ScatterLayout = 'aligned' | 'shifted' | 'random'
export const SCATTER_LAYOUTS: readonly ScatterLayout[] = ['aligned', 'shifted', 'random']

export type WindStyle = 'none' | 'sync' | 'rows' | 'wave' | 'random'
export const WIND_STYLES: readonly WindStyle[] = ['none', 'sync', 'rows', 'wave', 'random']

/** none; a soft spot under its foot; its own outline, thrown by the sun and the lamps. */
export type PlantShadow = 'none' | 'spot' | 'outline'
export const PLANT_SHADOWS: readonly PlantShadow[] = ['none', 'spot', 'outline']

/** One kind of plant: a picture of the graphics library (or a part of it), or a part of a tileset. */
export interface ScatterPlant {
  id: string
  graphicId?: string
  /** A tileset's file name, as painted tiles name it. */
  tilesetId?: string
  /** The part of the picture, in its own pixels (absent = all of it). */
  crop?: { x: number; y: number; w: number; h: number }
  /** How often it is picked next to the others. */
  weight: number
  /** Its size: a random one between the two. */
  scaleMin: number
  scaleMax: number
  /** 0..1: the part of its height, from the foot, the wind and the walkers leave alone (a trunk). */
  still: number
  /** Blocks who walks into it: a box this big on its foot (pixels). Absent = one walks through. */
  solid?: { width: number; height: number }
  shadow: PlantShadow
}

export interface ScatterWind {
  style: WindStyle
  /** How far the top moves, as a part of the plant's height. */
  strength: number
  /** Swings per second. */
  speed: number
  /** `rows`, `wave`: how much later the next tile swings, in swings. */
  delay: number
  /** Moves by whole pixels of the picture, so pixel art keeps its pixels (small plants); off = smoothly, with soft edges (trees). */
  pixels: boolean
}

export interface ScatterContact {
  /** Characters stand among the plants (sorted by their feet); off = all plants are drawn at the node's z, like a TileMap. */
  among: boolean
  /** 0..1: how much of the tile a character stands on grows in front of it and hides its legs. */
  cover: number
  /** 0..1: how far plants bend away from who walks through. */
  bend: number
  /** How far around the feet they bend (pixels). */
  reach: number
  /** Colour of the bits that fly up at each step (`#rrggbb`), '' = none. */
  leaves: string
}

export interface ScatterRecipe {
  plants: ScatterPlant[]
  layout: ScatterLayout
  /** Pixels from one spot to the next, across and down. */
  spacingX: number
  spacingY: number
  /** `random`: 0..1, how far a plant may stand from its spot (1 = half the way to the next). */
  jitter: number
  /** 0..1: how many of the spots have a plant. */
  density: number
  /** Another number, another arrangement. */
  seed: number
  /** Turns half of them left to right. */
  flip: boolean
  wind: ScatterWind
  contact: ScatterContact
  /** The kind of ground it is ("tall grass"): On Terrain, encounters and footsteps read it. '' = what is under it. */
  ground: string
}

/** The closest two spots may be. 4 px on a 500 x 500 map would be millions of plants, so the total is limited too (place.ts). */
export const SPACING_MIN = 4
export const SPACING_MAX = 512
export const PLANTS_MAX = 24

export const DEFAULT_WIND: ScatterWind = { style: 'wave', strength: 0.15, speed: 0.4, delay: 0.12, pixels: true }
export const DEFAULT_CONTACT: ScatterContact = { among: true, cover: 0.15, bend: 0.6, reach: 20, leaves: '' }
export const DEFAULT_RECIPE: ScatterRecipe = {
  plants: [],
  layout: 'random',
  spacingX: 12,
  spacingY: 10,
  jitter: 1,
  density: 1,
  seed: 1,
  flip: true,
  wind: DEFAULT_WIND,
  contact: DEFAULT_CONTACT,
  ground: '',
}
export const DEFAULT_PLANT: Omit<ScatterPlant, 'id'> = { weight: 10, scaleMin: 1, scaleMax: 1, still: 0, shadow: 'none' }

const num = (v: unknown, fallback: number, min: number, max: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback)
const int = (v: unknown, fallback: number, min: number, max: number): number => Math.round(num(v, fallback, min, max))
const oneOf = <T extends string>(v: unknown, list: readonly T[], fallback: T): T => (list.includes(v as T) ? (v as T) : fallback)
const flag = (v: unknown, fallback: boolean): boolean => (typeof v === 'boolean' ? v : fallback)

function cleanCrop(raw: unknown): ScatterPlant['crop'] {
  if (!isRecord(raw)) return undefined
  const [x, y, w, h] = [raw.x, raw.y, raw.w, raw.h].map((v) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : -1))
  return x >= 0 && y >= 0 && w > 0 && h > 0 ? { x, y, w, h } : undefined
}

/** A plant as read from data; null for one without a picture. */
export function cleanPlant(raw: unknown, index = 0): ScatterPlant | null {
  if (!isRecord(raw)) return null
  const graphicId = typeof raw.graphicId === 'string' && raw.graphicId !== '' ? raw.graphicId : undefined
  const tilesetId = !graphicId && typeof raw.tilesetId === 'string' && raw.tilesetId !== '' ? raw.tilesetId : undefined
  if (!graphicId && !tilesetId) return null
  const crop = cleanCrop(raw.crop)
  const a = num(raw.scaleMin, 1, 0.1, 16)
  const b = num(raw.scaleMax, a, 0.1, 16)
  const solid = isRecord(raw.solid) ? { width: int(raw.solid.width, 16, 1, 512), height: int(raw.solid.height, 8, 1, 512) } : undefined
  return {
    id: typeof raw.id === 'string' && raw.id !== '' ? raw.id : `plant-${index + 1}`,
    ...(graphicId ? { graphicId } : { tilesetId }),
    ...(crop ? { crop } : {}),
    weight: num(raw.weight, DEFAULT_PLANT.weight, 0, 1000),
    scaleMin: Math.min(a, b),
    scaleMax: Math.max(a, b),
    still: num(raw.still, 0, 0, 0.95),
    ...(solid ? { solid } : {}),
    shadow: oneOf(raw.shadow, PLANT_SHADOWS, 'none'),
  }
}

/** A recipe as read from data: every field there, in its range; plants without a picture are left out. */
export function cleanRecipe(raw: unknown): ScatterRecipe {
  const r = isRecord(raw) ? raw : {}
  const w = isRecord(r.wind) ? r.wind : {}
  const c = isRecord(r.contact) ? r.contact : {}
  const d = DEFAULT_RECIPE
  return {
    plants: (Array.isArray(r.plants) ? r.plants : []).slice(0, PLANTS_MAX).flatMap((p, i) => cleanPlant(p, i) ?? []),
    layout: oneOf(r.layout, SCATTER_LAYOUTS, d.layout),
    spacingX: num(r.spacingX, d.spacingX, SPACING_MIN, SPACING_MAX),
    spacingY: num(r.spacingY, d.spacingY, SPACING_MIN, SPACING_MAX),
    jitter: num(r.jitter, d.jitter, 0, 1),
    density: num(r.density, d.density, 0, 1),
    seed: int(r.seed, d.seed, 0, 999999),
    flip: flag(r.flip, d.flip),
    wind: {
      style: oneOf(w.style, WIND_STYLES, DEFAULT_WIND.style),
      strength: num(w.strength, DEFAULT_WIND.strength, 0, 1),
      speed: num(w.speed, DEFAULT_WIND.speed, 0, 5),
      delay: num(w.delay, DEFAULT_WIND.delay, 0, 1),
      pixels: flag(w.pixels, DEFAULT_WIND.pixels),
    },
    contact: {
      among: flag(c.among, DEFAULT_CONTACT.among),
      cover: num(c.cover, DEFAULT_CONTACT.cover, 0, 1),
      bend: num(c.bend, DEFAULT_CONTACT.bend, 0, 1),
      reach: num(c.reach, DEFAULT_CONTACT.reach, 4, 128),
      leaves: typeof c.leaves === 'string' && /^#[0-9a-f]{6}$/i.test(c.leaves) ? c.leaves : '',
    },
    ground: cleanTerrainName(r.ground),
  }
}

const cleaned = new WeakMap<object, ScatterRecipe>()
/** `cleanRecipe`, once per object (a node's recipe never changes in place). */
export function recipeOf(raw: unknown): ScatterRecipe {
  if (!isRecord(raw)) return DEFAULT_RECIPE
  let hit = cleaned.get(raw)
  if (!hit) cleaned.set(raw, (hit = cleanRecipe(raw)))
  return hit
}

/** The share of the plants each kind gets, 0..1 (all 0 while every weight is). */
export function plantShares(plants: readonly ScatterPlant[]): number[] {
  const sum = plants.reduce((n, p) => n + p.weight, 0)
  return plants.map((p) => (sum > 0 ? p.weight / sum : 0))
}

/** A saved recipe, to use again on another map (`project/tileset-settings.json`, beside the saved patterns). */
export interface ScatterPreset {
  id: string
  name: string
  recipe: ScatterRecipe
}

export function cleanPresets(raw: unknown): ScatterPreset[] {
  const seen = new Set<string>()
  return (Array.isArray(raw) ? raw : []).flatMap((p) => {
    if (!isRecord(p) || typeof p.id !== 'string' || p.id === '' || seen.has(p.id)) return []
    seen.add(p.id)
    const name = typeof p.name === 'string' ? p.name.trim() : ''
    return [{ id: p.id, name: name || 'Scatter', recipe: cleanRecipe(p.recipe) }]
  })
}

/** The recipe with every plant's picture passed through `fn` (the same recipe when nothing changed): what a rename rewrites. */
export function mapPlants<T extends { plants?: unknown }>(recipe: T, fn: (plant: Record<string, unknown>) => Record<string, unknown>): T {
  if (!Array.isArray(recipe.plants)) return recipe
  let changed = false
  const plants = recipe.plants.map((p: unknown) => {
    if (!isRecord(p)) return p
    const next = fn(p)
    if (next !== p) changed = true
    return next
  })
  return changed ? { ...recipe, plants } : recipe
}
