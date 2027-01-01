// Hand-written validators for the editor map format and for the Tiled JSON the game consumes.
// Pure TypeScript, no dependencies. Both validators accept `unknown` and never throw.

import type { ValidationResult } from './mapTypes.ts'
import type { ValidationContext } from './engine/types.ts'
import { COMPONENT_TYPES } from './engine/components.ts'
import { LEGACY_COMPONENT_TYPES, listLegacyComponents, migrateEntity } from './engine/migrate.ts'
import type { EntityLike } from './engine/migrate.ts'
import { validateEntity } from './engine/validate.ts'
import { isRecord } from './engine/util.ts'
import { isPluginComponent, pluginComponentType } from './plugins/components.ts'
import { pluginLayerType } from './plugins/layers.ts'
import { pluginNodeType } from './plugins/pluginNodes.ts'
import { minPoints } from './collisionShapes.ts'
import { NODE_TYPES, canHold } from './sceneTree.ts'
import type { EntityNode, SceneNode, SceneNodeType } from './sceneTree.ts'
import { typedNodes } from './sceneTreeMigrate.ts'
import { engineEntityOf } from './sceneEntity.ts'
import { expandTree, type SceneResolver } from './sceneInstance.ts'
import { bakeCells } from './sceneCells.ts'
import { cleanRecipe } from './scatter/recipe.ts'
import { CELL_SIZES, CELL_SIZE_PROPERTY, cellsPerTile, isCellSize } from './cellKeys.ts'
import { DEFAULT_ATLAS, atlasGrid, type TileAtlas } from './tileset.ts'

/** Mirrors `LayerType` in editor/src/types/editor.ts (checked at compile time by the editor tests). */
export const LAYER_TYPES = ['tile', 'collision', 'terrain', 'objects', 'encounters', 'image', 'folder'] as const
/** Older layer types still accepted: `polygons` (shapes only) is loaded and exported as a collision layer (shared/collisionLayers.ts). */
export const LEGACY_LAYER_TYPES = ['polygons'] as const

/**
 * Canonical component names (mirrors `ComponentType` in editor/src/types/editor.ts, checked at compile
 * time by the editor tests). Maps saved before schemaVersion 2 may still use LEGACY_COMPONENT_TYPES;
 * they are accepted and converted by `migrateMap`.
 */
export { COMPONENT_TYPES, LEGACY_COMPONENT_TYPES }

const COLLISION_TILESET_ID = '__collision__'
const TILED_LAYER_TYPES = ['tilelayer', 'objectgroup']

type Rec = Record<string, unknown>

function isInt(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v)
}
function isPositiveInt(v: unknown): v is number {
  return isInt(v) && v > 0
}
function isNonNegInt(v: unknown): v is number {
  return isInt(v) && v >= 0
}
function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v)
}

function finish(errors: string[], warnings: string[]): ValidationResult {
  return { ok: errors.length === 0, errors, warnings }
}

/** Reports every non-finite number found anywhere inside `value`. */
/** `shapes` of a polygon collision layer: `[{ id, points: [{ x, y }], closed }]`. */
function validateShapes(shapes: unknown, label: string, errors: string[], warnings: string[]): void {
  if (!Array.isArray(shapes)) {
    errors.push(`${label}: shapes must be an array`)
    return
  }
  const ids = new Set<string>()
  shapes.forEach((shape, i) => {
    const at = `${label} shape ${i}`
    if (!isRecord(shape)) {
      errors.push(`${at}: must be an object`)
      return
    }
    if (typeof shape.id !== 'string' || shape.id === '') errors.push(`${at}: id must be a non-empty string`)
    else if (ids.has(shape.id)) errors.push(`${at}: duplicate id ${JSON.stringify(shape.id)}`)
    else ids.add(shape.id)
    if (typeof shape.closed !== 'boolean') errors.push(`${at}: closed must be a boolean`)
    if (!Array.isArray(shape.points)) {
      errors.push(`${at}: points must be an array`)
      return
    }
    shape.points.forEach((p, j) => {
      if (!isRecord(p) || !isFiniteNumber(p.x) || !isFiniteNumber(p.y)) errors.push(`${at} point ${j}: x and y must be finite numbers`)
    })
    if (shape.name !== undefined && typeof shape.name !== 'string') errors.push(`${at}: name must be a string`)
    if (shape.points.length < minPoints(shape.closed !== false)) warnings.push(`${at}: too few points to collide; it is dropped on export`)
  })
}

/** The tiles items of a collision layer: `{ id, name }` with unique ids. */
function validateTileGroups(groups: unknown, label: string, errors: string[]): void {
  if (!Array.isArray(groups)) {
    errors.push(`${label}: tileGroups must be an array`)
    return
  }
  const ids = new Set<string>()
  groups.forEach((g, i) => {
    const at = `${label} tileGroups[${i}]`
    if (!isRecord(g)) {
      errors.push(`${at}: must be an object`)
      return
    }
    if (typeof g.id !== 'string' || g.id === '') errors.push(`${at}: id must be a non-empty string`)
    else if (ids.has(g.id)) errors.push(`${at}: duplicate id ${JSON.stringify(g.id)}`)
    else ids.add(g.id)
    if (typeof g.name !== 'string') errors.push(`${at}: name must be a string`)
  })
}

function checkFinite(value: unknown, path: string, errors: string[], depth = 0): void {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) errors.push(`${path} is not a finite number`)
  } else if (depth < 8 && Array.isArray(value)) {
    value.forEach((v, i) => checkFinite(v, `${path}[${i}]`, errors, depth + 1))
  } else if (depth < 8 && isRecord(value)) {
    for (const [k, v] of Object.entries(value)) checkFinite(v, `${path}.${k}`, errors, depth + 1)
  }
}

export interface ValidateEditorMapOptions {
  /**
   * The scenes instances point at. When given, instances are expanded before the nodes are checked (the entities of a scene
   * are validated like the map's own) and an instance of a missing scene (warning) or of a scene that instances itself
   * (error) is reported. Without it instances are only checked for their own fields.
   */
  scenes?: SceneResolver
  /**
   * Tilesets that exist. When given, every tilesetId used by a tile must be one of their `fileName`s
   * (or `__collision__`), and tile coordinates are bounds-checked against the image size when known.
   */
  tilesets?: { fileName: string; name?: string; width?: number; height?: number; atlas?: TileAtlas }[]
  /**
   * Things entities may reference (switch/variable/map/sprite ids). A missing list disables that check.
   * Dangling references in event commands are reported as errors.
   */
  context?: ValidationContext
}

/** Entity-level problems already reported by the raw structural checks in validateEditorMap. */
const RAW_COVERED_CODES = new Set(['bad-entity', 'bad-id', 'bad-name', 'bad-position', 'bad-components', 'missing-transform', 'unknown-component', 'duplicate-id'])

/** The ids of a layer's `groups`, reporting what is malformed about them. */
function validateGroups(groups: unknown, label: string, errors: string[]): Set<string> {
  const ids = new Set<string>()
  if (groups === undefined) return ids
  if (!Array.isArray(groups)) {
    errors.push(`${label}: groups must be an array`)
    return ids
  }
  groups.forEach((group: unknown, i: number) => {
    const gp = `${label}: groups[${i}]`
    if (!isRecord(group)) {
      errors.push(`${gp} is not an object`)
      return
    }
    if (typeof group.id !== 'string' || group.id.length === 0) errors.push(`${gp}: id must be a non-empty string`)
    else if (ids.has(group.id)) errors.push(`${gp}: duplicate group id "${group.id}"`)
    else ids.add(group.id)
    if (typeof group.name !== 'string') errors.push(`${gp}: name must be a string`)
    if (group.locked !== undefined && typeof group.locked !== 'boolean') errors.push(`${gp}: locked must be true or false`)
    if (group.ySort !== undefined && typeof group.ySort !== 'boolean') errors.push(`${gp}: ySort must be true or false`)
  })
  return ids
}

/** What one picture (an `images` item or a picture node) must look like: its sprite or graphic, position, crop, flags and look. */
function validatePicture(item: Rec, ip: string, errors: string[], warnings: string[], groupIds?: ReadonlySet<string>): void {
  const hasAsset = item.assetId !== undefined && item.assetId !== ''
  const hasGraphic = item.graphicId !== undefined && item.graphicId !== ''
  if (hasAsset === hasGraphic) errors.push(`${ip}: needs exactly one of assetId (a sprite) and graphicId (a picture)`)
  else if ((hasAsset && typeof item.assetId !== 'string') || (hasGraphic && typeof item.graphicId !== 'string')) errors.push(`${ip}: assetId / graphicId must be a string`)
  if (!isFiniteNumber(item.x) || !isFiniteNumber(item.y)) errors.push(`${ip}: x/y must be finite numbers`)
  if (item.name !== undefined && typeof item.name !== 'string') errors.push(`${ip}: name must be a string`)
  if (item.crop !== undefined) {
    const c = item.crop
    if (!hasGraphic) errors.push(`${ip}: only a picture (graphicId) can be cropped`)
    else if (!isRecord(c) || !Number.isInteger(c.x) || !Number.isInteger(c.y) || !Number.isInteger(c.w) || !Number.isInteger(c.h) || (c.x as number) < 0 || (c.y as number) < 0 || (c.w as number) < 1 || (c.h as number) < 1) {
      errors.push(`${ip}: crop must be whole numbers x, y >= 0 and w, h >= 1`)
    }
  }
  if (item.ySort !== undefined && typeof item.ySort !== 'boolean') errors.push(`${ip}: ySort must be true or false`)
  if (item.look !== undefined && !isRecord(item.look)) errors.push(`${ip}: look must be an object`)
  if (item.groupId !== undefined && typeof item.groupId !== 'string') errors.push(`${ip}: groupId must be a string`)
  else if (typeof item.groupId === 'string' && groupIds && !groupIds.has(item.groupId)) warnings.push(`${ip}: groupId ${JSON.stringify(item.groupId)} is not one of the layer's groups; it is ignored`)
  if (item.z !== undefined && !isFiniteNumber(item.z)) errors.push(`${ip}: z must be a finite number`)
  if (item.scale !== undefined && (!isFiniteNumber(item.scale) || item.scale <= 0)) errors.push(`${ip}: scale must be a positive number`)
  if (item.opacity !== undefined && (!isFiniteNumber(item.opacity) || item.opacity < 0 || item.opacity > 1)) {
    warnings.push(`${ip}: opacity should be between 0 and 1`)
  }
}

function validateImages(images: unknown, label: string, errors: string[], warnings: string[], groupIds: ReadonlySet<string> = new Set()) {
  if (!Array.isArray(images)) {
    errors.push(`${label}: images must be an array`)
    return
  }
  const seen = new Set<string>()
  images.forEach((item: unknown, i: number) => {
    const ip = `${label}: images[${i}]`
    if (!isRecord(item)) {
      errors.push(`${ip} is not an object`)
      return
    }
    if (typeof item.id !== 'string' || item.id.length === 0) errors.push(`${ip}: id must be a non-empty string`)
    else if (seen.has(item.id)) errors.push(`${ip}: duplicate image id "${item.id}"`)
    else seen.add(item.id)
    validatePicture(item, ip, errors, warnings, groupIds)
  })
}

/** One entity of `entities` (or an entity node): id, name, position, components and, on the migrated entity, the engine's own checks. */
function validateEntityRecord(entity: Rec, label: string, seen: Set<string>, options: ValidateEditorMapOptions, errors: string[], warnings: string[]): void {
  if (typeof entity.id !== 'string' || entity.id.length === 0) {
    errors.push(`${label}: id must be a non-empty string`)
  } else if (seen.has(entity.id)) {
    errors.push(`${label}: duplicate entity id "${entity.id}"`)
  } else {
    seen.add(entity.id)
  }
  if (typeof entity.name !== 'string') errors.push(`${label}: name must be a string`)
  if (!isFiniteNumber(entity.x) || !isFiniteNumber(entity.y)) {
    errors.push(`${label}: x/y must be finite numbers`)
  }
  if (!isRecord(entity.components)) {
    errors.push(`${label}: components must be an object`)
    return
  }
  for (const [type, props] of Object.entries(entity.components)) {
    // A plugin's component (`creatures.trainerTeam`): its fields and plugin are checked by the engine's checks below.
    if (isPluginComponent(type) && !pluginComponentType(type)) {
      warnings.push(`${label}: no installed plugin defines the component "${type}" (the game ignores it)`)
      continue
    }
    if (!(COMPONENT_TYPES as readonly string[]).includes(type) && !(LEGACY_COMPONENT_TYPES as readonly string[]).includes(type) && !isPluginComponent(type)) {
      errors.push(`${label}: unknown component type "${type}"`)
      continue
    }
    if (!isRecord(props)) {
      errors.push(`${label}: component ${type} must be an object`)
      continue
    }
    checkFinite(props, `${label}: ${type}`, errors)
  }
  if (entity.x !== undefined || entity.y !== undefined) {
    const transform = entity.components.Transform
    if (!isRecord(transform)) {
      errors.push(`${label}: has x/y but no Transform component`)
    }
  }

  // Canonical-component checks run on the migrated entity, so legacy maps are judged by what
  // the exporter will actually write.
  const legacy = listLegacyComponents(entity)
  if (legacy.length > 0) {
    warnings.push(`${label}: uses legacy components (${legacy.join(', ')}); they are converted to Sprite/Movement/Event on load and export`)
  }
  try {
    const migrated = migrateEntity(entity as EntityLike).value
    const nonFinite = errors.some((e) => e.startsWith(`${label}: `) && e.endsWith('is not a finite number'))
    for (const issue of validateEntity(migrated, options.context)) {
      if (RAW_COVERED_CODES.has(issue.code)) continue
      if (nonFinite && issue.code === 'bad-prop' && issue.message.endsWith('must be a number')) continue
      const text = `${label}: ${issue.message} (${issue.path})`
      if (issue.severity === 'error') errors.push(text)
      else warnings.push(text)
    }
  } catch (e) {
    errors.push(`${label}: could not be checked (${e instanceof Error ? e.message : String(e)})`)
  }
}

interface CellContext {
  cellCount: number | null
  tilesets: ValidateEditorMapOptions['tilesets']
  tilesetByFile: Map<string, { name?: string; width?: number; height?: number; atlas?: TileAtlas }>
  /** tileset display name -> the first file name using it (two files sharing a name collapse into one on export). */
  usedTilesetNames: Map<string, string>
}

/** The painted cells (`data`) of a layer: keys, tiles and, with a tileset list, that every tile exists in its tileset. */
function validateCells(data: unknown, isCollision: boolean, label: string, ctx: CellContext, perTile: number, errors: string[], warnings: string[]): void {
  if (data === undefined) return
  if (!isRecord(data)) {
    errors.push(`${label}: data must be an object keyed by tile index`)
    return
  }
  for (const [key, tile] of Object.entries(data)) {
    const tp = `${label}: tile "${key}"`
    if (!/^(0|[1-9][0-9]*)$/.test(key)) {
      errors.push(`${tp}: key is not a non-negative integer`)
      continue
    }
    const idx = Number(key)
    const cellCount = ctx.cellCount === null ? null : ctx.cellCount * perTile * perTile
    if (cellCount !== null && idx >= cellCount) {
      errors.push(`${tp}: index out of range (map has ${cellCount} cells)`)
    }
    if (!isRecord(tile)) {
      errors.push(`${tp}: tile is not an object`)
      continue
    }
    if (typeof tile.tilesetId !== 'string' || tile.tilesetId.length === 0) {
      errors.push(`${tp}: tilesetId must be a non-empty string`)
      continue
    }
    if (!isNonNegInt(tile.x) || !isNonNegInt(tile.y)) {
      errors.push(`${tp}: x/y must be non-negative integers`)
      continue
    }
    if (isCollision) continue
    if (tile.tilesetId === COLLISION_TILESET_ID) {
      warnings.push(`${tp}: "${COLLISION_TILESET_ID}" tile on a non-collision layer is dropped on export`)
      continue
    }
    if (ctx.tilesets) {
      const ts = ctx.tilesetByFile.get(tile.tilesetId)
      if (!ts) {
        errors.push(`${tp}: unknown tileset "${tile.tilesetId}"`)
        continue
      }
      if (ts.width === 0 || ts.height === 0) {
        errors.push(`${tp}: tileset "${tile.tilesetId}" has no readable image`)
        continue
      }
      if (ts.width && ts.height) {
        const { cols, rows } = atlasGrid(ts.atlas ?? DEFAULT_ATLAS, ts.width, ts.height)
        if (tile.x >= cols || tile.y >= rows) {
          errors.push(`${tp}: (${tile.x},${tile.y}) is outside tileset "${tile.tilesetId}" (${cols}x${rows} tiles)`)
        }
      }
    }
  }
  if (ctx.tilesets) {
    // Two used tilesets sharing a display name collapse into one on export.
    const seenHere = new Set<string>()
    for (const tile of Object.values(data)) {
      if (!isRecord(tile) || typeof tile.tilesetId !== 'string' || seenHere.has(tile.tilesetId)) continue
      seenHere.add(tile.tilesetId)
      const ts = ctx.tilesetByFile.get(tile.tilesetId)
      if (isCollision || !ts || typeof ts.name !== 'string') continue
      const prev = ctx.usedTilesetNames.get(ts.name)
      if (prev === undefined) ctx.usedTilesetNames.set(ts.name, tile.tilesetId)
      else if (prev !== tile.tilesetId) {
        errors.push(`tilesets "${prev}" and "${tile.tilesetId}" share the name "${ts.name}"; their tiles would be mixed up on export`)
      }
    }
  }
}

/** A shape node: `closed` and finite `points` (too few to collide is a warning, the shape is dropped on export). */
function validateShapeNode(node: Rec, label: string, errors: string[], warnings: string[]): void {
  if (typeof node.closed !== 'boolean') errors.push(`${label}: closed must be a boolean`)
  if (!Array.isArray(node.points)) {
    errors.push(`${label}: points must be an array`)
    return
  }
  node.points.forEach((p, j) => {
    if (!isRecord(p) || !isFiniteNumber(p.x) || !isFiniteNumber(p.y)) errors.push(`${label} point ${j}: x and y must be finite numbers`)
  })
  if (node.points.length < minPoints(node.closed !== false)) warnings.push(`${label}: too few points to collide; it is dropped on export`)
}

/**
 * The scenes' problems of a tree's instances (missing scene, cycle), when a scene list is given; a malformed tree is left to the
 * node checks. The expanded tree comes back with the instances' offset cells (a scene's TileMap / StaticBody) baked into map cells
 * of a `size` map, as the export writes them.
 */
function instanceProblemsOf(nodes: SceneNode[], options: ValidateEditorMapOptions, size: { width: number; height: number } | null, errors: string[], warnings: string[]): SceneNode[] {
  // Offset cells (a scene's layers, and every layer the editor holds: shared/cellKeys.ts) are checked as the map cells they export as.
  if (!options.scenes) {
    try {
      return size ? bakeCells(nodes, size.width, size.height) : nodes
    } catch {
      return nodes // a malformed tree: the node checks report it
    }
  }
  try {
    const expanded = expandTree(nodes, options.scenes)
    for (const p of expanded.problems) {
      if (p.code === 'scene-cycle') errors.push(`scene-cycle: ${p.message} (instance ${p.nodeId})`)
      else warnings.push(`missing-scene: ${p.message} (instance ${p.nodeId}); it is exported as an empty Node`)
    }
    return size ? bakeCells(expanded.nodes, size.width, size.height) : expanded.nodes
  } catch {
    return nodes
  }
}

/**
 * The `nodes` of a schema 7 map: every node has a unique id, a name and a known type, sits where the placement rules allow
 * (`canHold` in shared/sceneTree.ts) and has the fields of its type in the right shape.
 */
function validateNodes(nodes: unknown[], cellCtx: CellContext, options: ValidateEditorMapOptions, errors: string[], warnings: string[]): void {
  const seenIds = new Set<string>()
  const exportedNames = new Map<string, number>()
  const counts: Record<string, number> = {}
  let anyCollision = false
  const pluginLayerCounts = new Map<string, number>()

  const visit = (list: unknown[], path: SceneNode[], at: string) => {
    list.forEach((node: unknown, i: number) => {
      const np = `${at}[${i}]`
      if (!isRecord(node)) {
        errors.push(`${np} is not an object`)
        return
      }
      const label = typeof node.name === 'string' ? `${np} ("${node.name}")` : np
      if (typeof node.id !== 'string' || node.id.length === 0) errors.push(`${label}: id must be a non-empty string`)
      else if (seenIds.has(node.id)) errors.push(`${label}: duplicate node id "${node.id}"`)
      else seenIds.add(node.id)
      if (typeof node.name !== 'string') errors.push(`${label}: name must be a string`)
      if (typeof node.type !== 'string' || !Object.hasOwn(NODE_TYPES, node.type)) {
        errors.push(`${label}: unknown node type ${JSON.stringify(node.type)} (expected one of ${Object.keys(NODE_TYPES).join(', ')})`)
        return
      }
      const type = node.type as SceneNodeType
      counts[type] = (counts[type] ?? 0) + 1
      if (node.visible !== undefined && typeof node.visible !== 'boolean') errors.push(`${label}: visible must be a boolean`)
      if (node.locked !== undefined && typeof node.locked !== 'boolean') errors.push(`${label}: locked must be a boolean`)
      if (node.collapsed !== undefined && typeof node.collapsed !== 'boolean') errors.push(`${label}: collapsed must be a boolean`)
      if (node.z !== undefined && !isFiniteNumber(node.z)) errors.push(`${label}: z must be a finite number`)
      // (an old boolean y-sort became the Node's `ySort: true` when the map was typed; anything else is left for this report)
      // A TileMapLayer has its own Y Sort (Godot's y_sort_enabled, true or false) and Collision switch.
      if (type === 'tile') {
        if (node.ySort !== undefined && typeof node.ySort !== 'boolean') errors.push(`${label}: ySort must be true or false`)
        if (node.collisionEnabled !== undefined && typeof node.collisionEnabled !== 'boolean') errors.push(`${label}: collisionEnabled must be true or false`)
        if (node.cellSize !== undefined && !isCellSize(node.cellSize)) errors.push(`${label}: cellSize must be one of ${CELL_SIZES.join(', ')}`)
      } else if (node.ySort !== undefined && (node.ySort !== true || (type !== 'group' && type !== 'entity'))) errors.push(`${label}: ySort must be true, on a Node`)
      if (type === 'pluginLayer') {
        if (typeof node.kind !== 'string' || !isPluginComponent(node.kind)) errors.push(`${label}: kind must be a plugin map layer ("<plugin>.<name>")`)
        else {
          const n = (pluginLayerCounts.get(node.kind) ?? 0) + 1
          pluginLayerCounts.set(node.kind, n)
          if (n === 2) warnings.push(`more than one "${node.kind}" layer; a map has one`)
          if (!pluginLayerType(node.kind)) warnings.push(`${label}: no installed plugin defines the map layer "${node.kind}"; it is exported as a plain tile layer the plugin never reads`)
        }
      }
      if (type === 'pluginNode') {
        if (typeof node.kind !== 'string' || !isPluginComponent(node.kind)) errors.push(`${label}: kind must be a plugin node type ("<plugin>.<name>")`)
        else if (!pluginNodeType(node.kind)) warnings.push(`${label}: no installed plugin defines the node type "${node.kind}"; it is left out of the export`)
        for (const k of ['x', 'y', 'width', 'height'] as const) if (!isFiniteNumber(node[k])) errors.push(`${label}: ${k} must be a finite number`)
        if (node.props !== undefined && !isRecord(node.props)) errors.push(`${label}: props must be an object`)
      }
      if (!canHold(path, type, undefined, node.id as string)) {
        const parent = path[path.length - 1]
        errors.push(`${label}: a ${type} node cannot sit ${parent ? `in a ${parent.type} node` : 'at the top of the map'}`)
      }

      if (type === 'instance') {
        if (typeof node.scene !== 'string' || node.scene.length === 0) errors.push(`${label}: scene must be a scene id`)
        if (node.overrides !== undefined && !isRecord(node.overrides)) errors.push(`${label}: overrides must be an object`)
        if (node.added !== undefined && !isRecord(node.added)) errors.push(`${label}: added must be an object`)
      }
      if (type === 'look' && !isRecord(node.look)) errors.push(`${label}: look must be an object`)
      if (type !== 'look' && node.look !== undefined) warnings.push(`${label}: only a TileMap, Sprite, Node takes a look (a Look node inside it); it is dropped on export`)
      if (type === 'animatedSprite' && !isRecord(node.props)) errors.push(`${label}: props must be an object`)
      if (type === 'tile' || type === 'terrain' || type === 'pluginLayer' || type === 'objects') {
        const name = typeof node.name === 'string' ? node.name : ''
        exportedNames.set(name, (exportedNames.get(name) ?? 0) + 1)
      }
      if (type === 'tile' || type === 'terrain' || type === 'pluginLayer' || type === 'objects') validateCells(node.data, false, label, cellCtx, type === 'tile' ? cellsPerTile(node) : 1, errors, warnings)
      if (type === 'collision') {
        anyCollision = true
        validateCells(node.data, true, label, cellCtx, 1, errors, warnings)
      }
      if (type === 'scatter') {
        if (node.cellSize !== undefined && !isCellSize(node.cellSize)) errors.push(`${label}: cellSize must be one of ${CELL_SIZES.join(', ')}`)
        validateCells(node.data, true, label, cellCtx, cellsPerTile(node), errors, warnings)
        if (!isRecord(node.recipe)) errors.push(`${label}: recipe must be an object`)
        else if (cleanRecipe(node.recipe).plants.length === 0) warnings.push(`${label}: no plant has a picture; nothing grows there`)
      }
      if (type === 'picture') validatePicture(node, label, errors, warnings)
      if (type === 'collisionShape' && !isRecord(node.box)) validateShapeNode(node, label, errors, warnings)
      // An entity is checked as the game gets it: its own fields and its whole bag of components (its child nodes').
      if (type === 'entity') validateEntityRecord(Array.isArray(node.children) ? engineEntityOf(node as unknown as EntityNode) : node, label, new Set(), options, errors, warnings)

      if (NODE_TYPES[type].container) {
        if (!Array.isArray(node.children)) errors.push(`${label}: children must be an array`)
        else visit(node.children, [...path, node as unknown as SceneNode], `${np}.children`)
      } else if (Array.isArray(node.children) && node.children.length > 0) {
        warnings.push(`${label}: a ${type} node holds no children; they are ignored`)
      }
    })
  }
  visit(nodes, [], 'nodes')

  if ((counts.terrain ?? 0) > 1) warnings.push(`${counts.terrain} terrain layers; a map has one`)
  // Every collision layer's tiles go into the one exported `collision` layer (shapes keep the layer's name).
  if (anyCollision) exportedNames.set('collision', (exportedNames.get('collision') ?? 0) + 1)
  for (const [name, count] of exportedNames) {
    if (count > 1) warnings.push(`${count} layers will be exported with the same name "${name}"`)
  }
}

export function validateEditorMap(data: unknown, options: ValidateEditorMapOptions = {}): ValidationResult {
  const errors: string[] = []
  const warnings: string[] = []

  if (!isRecord(data)) return finish(['map is not an object'], warnings)

  if (typeof data.name !== 'string' || data.name.length === 0) errors.push('map.name must be a non-empty string')
  if (!isPositiveInt(data.width)) errors.push(`map.width must be a positive integer (got ${JSON.stringify(data.width)})`)
  if (!isPositiveInt(data.height)) errors.push(`map.height must be a positive integer (got ${JSON.stringify(data.height)})`)
  const cellCount = isPositiveInt(data.width) && isPositiveInt(data.height) ? data.width * data.height : null
  for (const [key, tiles] of [['pixelWidth', data.width], ['pixelHeight', data.height]] as const) {
    const v = data[key]
    if (v === undefined) continue
    if (!isPositiveInt(v)) errors.push(`map.${key} must be a positive integer (got ${JSON.stringify(v)})`)
    else if (isPositiveInt(tiles) && (v > tiles * 32 || v <= (tiles - 1) * 32)) warnings.push(`map.${key} ${v} does not fit the ${tiles}-tile grid; the grid's size is used`)
  }
  if (data.settings !== undefined) {
    if (!isRecord(data.settings)) errors.push('map.settings must be an object')
    else if (data.settings.playerZ !== undefined && (typeof data.settings.playerZ !== 'number' || !Number.isFinite(data.settings.playerZ))) errors.push('map.settings.playerZ must be a number')
    if (isRecord(data.settings) && data.settings.sun !== undefined && !isRecord(data.settings.sun)) errors.push('map.settings.sun must be an object')
    if (isRecord(data.settings) && data.settings.audio !== undefined && !isRecord(data.settings.audio)) errors.push('map.settings.audio must be an object')
  }
  if (data.look !== undefined && !isRecord(data.look)) {
    errors.push('map.look must be an object')
  }

  const tilesets = options.tilesets
  const tilesetByFile = new Map<string, { name?: string; width?: number; height?: number; atlas?: TileAtlas }>()
  if (tilesets) {
    for (const ts of tilesets) tilesetByFile.set(ts.fileName, ts)
  }

  const usedTilesetNames = new Map<string, string>() // tileset name -> first fileName using it
  const cellCtx: CellContext = { cellCount, tilesets, tilesetByFile, usedTilesetNames }

  // ── layers ──
  if (Array.isArray(data.nodes)) {
    // A schema 6 tree is checked as the schema 7 tree it loads as (the editor and the exporter both type it first).
    const typed = typedNodes(data.nodes, typeof data.schemaVersion === 'number' ? data.schemaVersion : undefined)
    const size = isPositiveInt(data.width) && isPositiveInt(data.height) ? { width: data.width, height: data.height } : null
    validateNodes(instanceProblemsOf(typed, options, size, errors, warnings), cellCtx, options, errors, warnings)
  } else if (!Array.isArray(data.layers)) {
    errors.push('map.layers must be an array')
  } else {
    const seenIds = new Set<string>()
    const exportedNames = new Map<string, number>()
    data.layers.forEach((layer: unknown, li: number) => {
      const lp = `layers[${li}]`
      if (!isRecord(layer)) {
        errors.push(`${lp} is not an object`)
        return
      }
      const label = typeof layer.name === 'string' ? `${lp} ("${layer.name}")` : lp

      if (typeof layer.id !== 'string' || layer.id.length === 0) {
        errors.push(`${label}: id must be a non-empty string`)
      } else if (seenIds.has(layer.id)) {
        errors.push(`${label}: duplicate layer id "${layer.id}"`)
      } else {
        seenIds.add(layer.id)
      }
      if (typeof layer.name !== 'string') errors.push(`${label}: name must be a string`)
      if (!(LAYER_TYPES as readonly unknown[]).includes(layer.type) && !(LEGACY_LAYER_TYPES as readonly unknown[]).includes(layer.type)) {
        errors.push(`${label}: unknown layer type ${JSON.stringify(layer.type)} (expected one of ${LAYER_TYPES.join(', ')})`)
      }
      if (typeof layer.visible !== 'boolean') errors.push(`${label}: visible must be a boolean`)
      if (layer.locked !== undefined && typeof layer.locked !== 'boolean') errors.push(`${label}: locked must be a boolean`)
      if (layer.ySort !== undefined && typeof layer.ySort !== 'boolean') errors.push(`${label}: ySort must be a boolean`)
      if (layer.z !== undefined && !isFiniteNumber(layer.z)) errors.push(`${label}: z must be a finite number`)
      if (layer.look !== undefined) {
        if (!isRecord(layer.look)) errors.push(`${label}: look must be an object`)
        else if (layer.type !== 'tile' && layer.type !== 'image') warnings.push(`${label}: only tile and image layers have a look; it is dropped on export`)
      }

      // Every collision layer's tiles go into the one exported `collision` layer (shapes keep the layer's name).
      if (typeof layer.name === 'string' && layer.type !== 'folder' && layer.type !== 'collision' && layer.type !== 'polygons') {
        exportedNames.set(layer.name, (exportedNames.get(layer.name) ?? 0) + 1)
      }

      if (layer.folderId !== undefined) {
        const holder = (data.layers as unknown[]).find((l) => isRecord(l) && l.id === layer.folderId)
        if (layer.type !== 'tile' && layer.type !== 'image' && layer.type !== 'collision') warnings.push(`${label}: only tile, image and collision layers can sit in a folder`)
        else if (!isRecord(holder) || holder.type !== 'folder') warnings.push(`${label}: folderId ${JSON.stringify(layer.folderId)} is not a folder layer; it is ignored`)
      }

      if (layer.images !== undefined) {
        if (layer.type !== 'image') warnings.push(`${label}: only image layers keep "images"; they are dropped on export`)
        validateImages(layer.images, label, errors, warnings, validateGroups(layer.groups, label, errors))
      } else if (layer.groups !== undefined) {
        validateGroups(layer.groups, label, errors)
      }

      if (layer.shapes !== undefined) {
        if (layer.type !== 'collision' && layer.type !== 'polygons') warnings.push(`${label}: only collision layers keep "shapes"; they are dropped on export`)
        validateShapes(layer.shapes, label, errors, warnings)
      }
      if (layer.tileGroups !== undefined) {
        if (layer.type !== 'collision') warnings.push(`${label}: only collision layers keep "tileGroups"; they are ignored`)
        validateTileGroups(layer.tileGroups, label, errors)
      }

      validateCells(layer.data, layer.type === 'collision', label, cellCtx, 1, errors, warnings)
    })

    if (data.layers.some((l) => isRecord(l) && (l.type === 'collision' || l.type === 'polygons'))) {
      exportedNames.set('collision', (exportedNames.get('collision') ?? 0) + 1)
    }
    for (const [name, count] of exportedNames) {
      if (count > 1) warnings.push(`${count} layers will be exported with the same name "${name}"`)
    }
  }

  // ── entities ──
  if (data.entities !== undefined) {
    if (!Array.isArray(data.entities)) {
      errors.push('map.entities must be an array')
    } else {
      const seen = new Set<string>()
      data.entities.forEach((entity: unknown, ei: number) => {
        const ep = `entities[${ei}]`
        if (!isRecord(entity)) {
          errors.push(`${ep} is not an object`)
          return
        }
        const label = typeof entity.name === 'string' ? `${ep} ("${entity.name}")` : ep
        validateEntityRecord(entity, label, seen, options, errors, warnings)
      })
    }
  }

  return finish(errors, warnings)
}

/**
 * Checks a Tiled-format map against what the game needs (see game/src/world/tilemap/MapParser.ts
 * plus the invariants the renderer relies on).
 */
export function validateTiledMap(data: unknown): ValidationResult {
  const errors: string[] = []
  const warnings: string[] = []

  if (!isRecord(data)) return finish(['map is not an object'], warnings)

  if (!isPositiveInt(data.width)) errors.push(`width must be a positive integer (got ${JSON.stringify(data.width)})`)
  if (!isPositiveInt(data.height)) errors.push(`height must be a positive integer (got ${JSON.stringify(data.height)})`)
  if (!isPositiveInt(data.tilewidth)) errors.push('tilewidth must be a positive integer')
  if (!isPositiveInt(data.tileheight)) errors.push('tileheight must be a positive integer')
  if (!Array.isArray(data.layers)) errors.push('layers must be an array (MapParser requires it)')
  if (!Array.isArray(data.tilesets)) errors.push('tilesets must be an array (MapParser requires it)')

  // ── tilesets ──
  const ranges: { first: number; last: number; name: string }[] = []
  if (Array.isArray(data.tilesets)) {
    let prevEnd = 1
    data.tilesets.forEach((ts: unknown, i: number) => {
      const tp = `tilesets[${i}]`
      if (!isRecord(ts)) {
        errors.push(`${tp} is not an object`)
        return
      }
      const label = typeof ts.name === 'string' ? `${tp} ("${ts.name}")` : tp
      if (typeof ts.name !== 'string' || ts.name.length === 0) errors.push(`${label}: name must be a non-empty string`)
      if (typeof ts.image !== 'string' || ts.image.length === 0) errors.push(`${label}: image must be a non-empty string`)
      for (const key of ['imagewidth', 'imageheight', 'columns'] as const) {
        if (!isPositiveInt(ts[key])) errors.push(`${label}: ${key} must be a positive integer`)
      }
      if (!isNonNegInt(ts.tilecount)) errors.push(`${label}: tilecount must be a non-negative integer`)
      for (const key of ['tilewidth', 'tileheight'] as const) {
        if (ts[key] !== undefined && !isPositiveInt(ts[key])) errors.push(`${label}: ${key} must be a positive integer`)
      }
      if (!isPositiveInt(ts.firstgid)) {
        errors.push(`${label}: firstgid must be a positive integer`)
        return
      }
      if (ts.firstgid < prevEnd) {
        errors.push(`${label}: firstgid ${ts.firstgid} overlaps the previous tileset (must be >= ${prevEnd})`)
      }
      const count = isNonNegInt(ts.tilecount) ? ts.tilecount : 0
      prevEnd = ts.firstgid + count
      ranges.push({ first: ts.firstgid, last: ts.firstgid + count - 1, name: String(ts.name) })
    })
  }

  // ── layers ──
  if (Array.isArray(data.layers)) {
    const seenIds = new Set<unknown>()
    data.layers.forEach((layer: unknown, i: number) => {
      const lp = `layers[${i}]`
      if (!isRecord(layer)) {
        errors.push(`${lp} is not an object`)
        return
      }
      const label = typeof layer.name === 'string' ? `${lp} ("${layer.name}")` : lp
      if (typeof layer.name !== 'string') errors.push(`${label}: name must be a string`)
      if (!TILED_LAYER_TYPES.includes(layer.type as string)) {
        errors.push(`${label}: unsupported layer type ${JSON.stringify(layer.type)}`)
        return
      }
      if (layer.id !== undefined) {
        if (seenIds.has(layer.id)) errors.push(`${label}: duplicate layer id ${JSON.stringify(layer.id)}`)
        seenIds.add(layer.id)
      }
      if (layer.type === 'objectgroup') {
        if (layer.objects === undefined) warnings.push(`${label}: objectgroup has no "objects" array`)
        return
      }
      // tilelayer
      if (!isPositiveInt(layer.width) || !isPositiveInt(layer.height)) {
        errors.push(`${label}: width/height must be positive integers`)
        return
      }
      // A TileMap of smaller cells (property `cellSize`) has that many more columns and rows.
      const cellSize = Array.isArray(layer.properties) ? layer.properties.find((p) => isRecord(p) && p.name === CELL_SIZE_PROPERTY)?.value : undefined
      const per = cellsPerTile({ cellSize })
      if (isPositiveInt(data.width) && isPositiveInt(data.height) && (layer.width !== data.width * per || layer.height !== data.height * per)) {
        errors.push(`${label}: size ${layer.width}x${layer.height} differs from map size ${data.width * per}x${data.height * per}`)
      }
      if (!Array.isArray(layer.data)) {
        errors.push(`${label}: tile layer needs a data array`)
        return
      }
      if (layer.data.length !== layer.width * layer.height) {
        errors.push(`${label}: data length ${layer.data.length} != width*height ${layer.width * layer.height}`)
      }
      let bad = 0
      let dangling = 0
      for (const raw of layer.data) {
        // Tiled's flip bits (an alternative tile, shared/tileExport.ts) sit in the top three bits of a gid.
        const gid = isNonNegInt(raw) ? raw % 0x20000000 : raw
        if (!isNonNegInt(raw) || raw > 0xffffffff) {
          bad++
        } else if (gid !== 0 && Array.isArray(data.tilesets) && !ranges.some((r) => gid >= r.first && gid <= r.last)) {
          dangling++
        }
      }
      if (bad > 0) errors.push(`${label}: ${bad} data entries are not non-negative integers`)
      if (dangling > 0) errors.push(`${label}: ${dangling} tile gids do not belong to any tileset`)
    })
  }

  return finish(errors, warnings)
}
