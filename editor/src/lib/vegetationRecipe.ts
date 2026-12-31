// Small edits of a Vegetation recipe (docs/vegetation.md): a new plant from a picture or a tileset, names. Pure.

import { DEFAULT_PLANT, type ScatterPlant, type ScatterPreset } from '../../../shared/scatter/recipe'
import { CELL, DEFAULT_ATLAS } from '../../../shared/tileset'
import type { TilesetData } from '@/types/editor'

export const newPlantOf = (graphicId: string, id: string): ScatterPlant => ({ ...DEFAULT_PLANT, id, graphicId })

/** The first tile of a tileset, as big as it is painted on the map (16 px art is drawn twice as big). */
export function tilePlantOf(tileset: Pick<TilesetData, 'fileName' | 'atlas'>, id: string): ScatterPlant {
  const tile = tileset.atlas?.tileSize ?? DEFAULT_ATLAS.tileSize
  const margin = tileset.atlas?.margin ?? DEFAULT_ATLAS.margin
  const scale = CELL / tile.w
  return { ...DEFAULT_PLANT, id, tilesetId: tileset.fileName, crop: { x: margin.x, y: margin.y, w: tile.w, h: tile.h }, scaleMin: scale, scaleMax: scale }
}

/** What a plant is called in the editor: its picture's file without the folder and ending, or its tileset. */
export function plantName(plant: Pick<ScatterPlant, 'graphicId' | 'tilesetId'>, tilesetName?: string): string {
  if (plant.graphicId) return plant.graphicId.slice(plant.graphicId.lastIndexOf('/') + 1).replace(/\.[a-z]+$/i, '')
  return tilesetName ?? plant.tilesetId ?? 'Plant'
}

/** `name`, or `name 2`, `name 3`... when it is taken. */
export function presetNamed(presets: readonly ScatterPreset[], name: string): string {
  const taken = new Set(presets.map((p) => p.name))
  if (!taken.has(name)) return name
  let n = 2
  while (taken.has(`${name} ${n}`)) n++
  return `${name} ${n}`
}
