// The area of a Scatter node of the scene tree (docs/scatter.md "The area"): its painted cells and its closed shapes. Pure.

import { cellPos, cellSizeOf } from '../cellKeys.ts'
import { isUsableShape, type ShapePoint } from '../collisionShapes.ts'
import type { ScatterNode } from '../sceneTree.ts'
import { cellRuns, scatterArea, type ScatterArea } from './place.ts'

/** Its shapes something grows in: shown ones that are closed. */
export const scatterShapes = (node: Pick<ScatterNode, 'children'>): (readonly ShapePoint[])[] =>
  node.children.flatMap((c) => (c.type === 'collisionShape' && c.visible !== false && c.closed && isUsableShape(c) ? [c.points] : []))

/** Its painted cells by column and row, in its own cells (offset cells may lie anywhere). */
export const scatterCells = (node: Pick<ScatterNode, 'data' | 'cellAnchor' | 'cellSize'>, mapWidth: number): { col: number; row: number }[] => Object.keys(node.data ?? {}).flatMap((k) => cellPos(node, k, mapWidth) ?? [])

export const scatterAreaOf = (node: ScatterNode, mapWidth: number): ScatterArea => scatterArea(cellRuns(scatterCells(node, mapWidth)), scatterShapes(node), cellSizeOf(node))
