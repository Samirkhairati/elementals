import { expect, it } from 'vitest'
import { cleanPlant, DEFAULT_RECIPE } from '../../../shared/scatter/recipe'
import { newPlantOf, plantName, presetNamed, tilePlantOf } from './vegetationRecipe'

it('a tileset plant is its first tile, as big as it is painted', () => {
  const small = tilePlantOf({ fileName: 'garden16.png', atlas: { tileSize: { w: 16, h: 16 }, margin: { x: 1, y: 2 }, separation: { x: 0, y: 0 } } }, 'a')
  expect(small).toMatchObject({ tilesetId: 'garden16.png', crop: { x: 1, y: 2, w: 16, h: 16 }, scaleMin: 2, scaleMax: 2 })
  expect(tilePlantOf({ fileName: 'grass.png' }, 'b')).toMatchObject({ crop: { x: 0, y: 0, w: 32, h: 32 }, scaleMin: 1 })
  expect(cleanPlant(small)).toEqual(small)
  expect(cleanPlant(newPlantOf('plants/a.png', 'c'))).toEqual(newPlantOf('plants/a.png', 'c'))
})

it('names plants by their picture and presets by a free name', () => {
  expect(plantName({ graphicId: 'plants/grass-tall.png' })).toBe('grass-tall')
  expect(plantName({ tilesetId: 'garden16.png' }, 'Garden')).toBe('Garden')
  const p = (name: string) => ({ id: name, name, recipe: DEFAULT_RECIPE })
  expect(presetNamed([], 'Meadow')).toBe('Meadow')
  expect(presetNamed([p('Meadow'), p('Meadow 2')], 'Meadow')).toBe('Meadow 3')
})
