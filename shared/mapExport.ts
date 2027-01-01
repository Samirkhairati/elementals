// Single implementation of the editor-map -> Tiled-JSON conversion.
// Used by the editor's Export button (renderer) and by scripts/export-maps.mjs (Node).
// Pure TypeScript: no DOM, electron or node imports. Keep syntax type-strippable (no enums etc).

import type { EditorMap, TilesetInfo, TiledLayer, TiledMap, TiledObject, TiledProperty, TiledTileset } from './mapTypes.ts'
import type { EngineEntity } from './engine/types.ts'
import { SCHEMA_VERSION } from './engine/types.ts'
import { migrateMap } from './engine/migrate.ts'
import { mapPixelSize } from './mapSize.ts'
import { isUsableShape } from './collisionShapes.ts'
import { cleanLookSet } from './look/schema.ts'
import { cleanMapSun } from './sun.ts'
import { cleanMapAudio } from './audio.ts'
import type { LookSet } from './look/types.ts'
import type { CollisionLayerNode, EntityNode, InstanceNode, LayerNode, ScatterNode, SceneNode } from './sceneTree.ts'
import { collisionShapeNodes, inheritedLook, mapLookOf, outsideMapLook, owningEntity, walk, effectiveLook, effectiveOpacity, effectiveYSort, effectiveZ, isCellLayer, isVisible, ownLook, walkPanel } from './sceneTree.ts'
import { nodesOfMap } from './sceneTreeMigrate.ts'
import { expandedNodes, type SceneResolver } from './sceneInstance.ts'
import { bakeCells } from './sceneCells.ts'
import { engineEntityOf } from './sceneEntity.ts'
import { isPluginComponent, pluginOfComponent } from './plugins/components.ts'
import { pluginNodeValues, pluginOfNodeKind, type ExportedPluginNode } from './plugins/pluginNodes.ts'
import { normalizeVarDecls } from './engine/variables.ts'
import { runDrawOrder, sceneLayers, type SpriteRun } from './sceneLayers.ts'
import { cleanTerrainKinds, terrainTileKey } from './terrain.ts'
import { exportCell, exportTileset, polygonObject, solidCellBoxes, type CellExport } from './tileExport.ts'
import { LayerMovesBuilder, MOVES_PROPERTY } from './tileMovement.ts'
import { SCATTER_KIND, scatterProperty } from './scatter/exported.ts'
import { scatterShapes } from './scatter/node.ts'
import { CELL_SIZES, CELL_SIZE_PROPERTY, cellSizeOf, cellsPerTile } from './cellKeys.ts'


/** A tile picture's z inside its layer (its `z` property). */
const zOf = (o: TiledObject): number => Number(o.properties?.find((p) => p.name === 'z')?.value ?? 0)

/** No scenes at all: every instance is a missing one (an empty Node). */
const NO_SCENES: SceneResolver = () => undefined

export const TILE_SIZE = 32
export const COLLISION_TILESET_ID = '__collision__'
export const COLLISION_DUMMY_IMAGE = 'collision_dummy.png'

/** What the map's Look leaves alone says so (`mapLook: false`). */
const mapLookProperty = (outside: ReadonlySet<string>, node: SceneNode, ancestors: readonly SceneNode[]): TiledProperty[] =>
  outside.has((ancestors[0] ?? node).id) ? [{ name: 'mapLook', type: 'bool', value: false }] : []

/** A look as a Tiled property (`look`, a JSON string), cleaned; nothing when there is none. */
export function lookProperty(look: LookSet | undefined): TiledProperty[] {
  const clean = cleanLookSet(look)
  return clean ? [{ name: 'look', type: 'string', value: JSON.stringify(clean) }] : []
}

/**
 * Tileset file names referenced by the layers that hold painted tiles (not collision or image layers), in first-use
 * order (the layer list, top first). Takes a map of any schema.
 */
export function collectUsedTilesetIds(map: Pick<EditorMap, 'layers' | 'nodes'>, scenes?: SceneResolver): string[] {
  const used = new Set<string>()
  const nodes = nodesOfMap(map)
  for (const { node } of walkPanel(scenes ? expandedNodes(nodes, scenes) : nodes)) {
    if (!isCellLayer(node)) continue
    for (const tile of Object.values(node.data || {})) {
      used.add(tile.tilesetId)
    }
  }
  return [...used]
}

function tiledLayerType(layer: LayerNode): TiledLayer['type'] {
  return layer.type === 'objects' ? 'objectgroup' : 'tilelayer'
}

/** A collision layer's usable shapes as Tiled objects: x / y = the first point, `polygon` (closed) or `polyline` (open) relative to it. */
function shapeObjects(layer: CollisionLayerNode, nextId: () => number): TiledObject[] {
  return collisionShapeNodes(layer).filter(isUsableShape).map((shape) => {
    const [first] = shape.points
    const rel = shape.points.map((p) => ({ x: p.x - first.x, y: p.y - first.y }))
    return {
      id: nextId(),
      name: '',
      type: '',
      x: first.x,
      y: first.y,
      width: 0,
      height: 0,
      rotation: 0,
      visible: true,
      ...(shape.closed ? { polygon: rel } : { polyline: rel }),
    }
  })
}

type Points = { x: number; y: number }[]

/** On a layer inside a Bridge node: the bridge's id (game/src/world/bridgeDecks.ts reads it). */
const BRIDGE_PROPERTY = 'bridge'
const isBridge = (node: SceneNode): node is EntityNode => node.type === 'entity' && node.components.Bridge !== undefined
/** The bridge a node is on: the nearest one it is inside. */
const bridgeAbove = (ancestors: readonly SceneNode[]): EntityNode | undefined => ancestors.findLast(isBridge)
/** What is above a node, no further than the bridge it is on: a y-sorted Node around a bridge does not sort the deck itself. */
const onItsBridge = <T extends SceneNode>(ancestors: readonly T[]): readonly T[] => ancestors.slice(Math.max(0, ancestors.findLastIndex(isBridge)))
const bridgeProperty = (ancestors: readonly SceneNode[]): TiledProperty[] => {
  const bridge = bridgeAbove(ancestors)
  return bridge ? [{ name: BRIDGE_PROPERTY, type: 'string', value: bridge.id }] : []
}
const withDeckSolids = (entity: EngineEntity, solids: Points[] | undefined): EngineEntity =>
  solids && entity.components.Bridge ? { ...entity, components: { ...entity.components, Bridge: { ...entity.components.Bridge, solids } } } : entity

/** Scatter: its recipe and area; the plants are worked out by the game (scatter/exported.ts). */
function scatterLayer(node: ScatterNode, map: Pick<EditorMap, 'width' | 'height'>, at: { id: number; visible: boolean; opacity: number; z: number; more: TiledProperty[] }): TiledLayer {
  const cols = map.width * cellsPerTile(node)
  const cells = Object.keys(node.data ?? {}).map(Number).filter((k) => k >= 0 && k < cols * map.height * cellsPerTile(node)).map((k) => ({ col: k % cols, row: Math.floor(k / cols) }))
  return {
    id: at.id,
    name: node.name,
    objects: [],
    opacity: Math.round(at.opacity * 1000) / 1000,
    type: 'objectgroup',
    visible: at.visible,
    width: map.width,
    height: map.height,
    x: 0,
    y: 0,
    properties: [{ name: 'kind', type: 'string', value: SCATTER_KIND }, { name: 'z', type: 'int', value: at.z }, { name: 'scatter', type: 'string', value: scatterProperty(node.recipe, cells, scatterShapes(node), cellSizeOf(node)) }, ...at.more],
  }
}

/**
 * A run of sprites as Tiled objects (x/y = the sprite anchor); `nextId` hands out map-unique object ids. Hidden sprites
 * are left out. What the tree passes down (opacity, y-sort) is resolved here, one value per sprite.
 */
function imageObjects(run: SpriteRun, nextId: () => number): TiledObject[] {
  // A hidden host hides the whole group (its `visible`); a sprite hidden itself, or by a Node below the host, is left out.
  const below = run.hostAncestors.length + (run.host ? 1 : 0)
  return runDrawOrder(run).filter(({ node, ancestors }) => isVisible(node, ancestors.slice(below))).map(({ node: item, ancestors }) => {
    const properties: TiledProperty[] = [item.graphicId ? { name: 'graphic', type: 'string', value: item.graphicId } : { name: 'sprite', type: 'string', value: item.assetId ?? '' }]
    if (item.graphicId && item.crop) {
      // One region of the picture's file; the game draws that sub-rectangle of the one texture.
      properties.push({ name: 'cropX', type: 'int', value: item.crop.x }, { name: 'cropY', type: 'int', value: item.crop.y })
      properties.push({ name: 'cropW', type: 'int', value: item.crop.w }, { name: 'cropH', type: 'int', value: item.crop.h })
    }
    if (item.z !== undefined) properties.push({ name: 'z', type: 'int', value: Math.round(item.z) })
    if (item.scale !== undefined && item.scale !== 1) properties.push({ name: 'scale', type: 'float', value: item.scale })
    if (item.flipX) properties.push({ name: 'flipX', type: 'bool', value: true })
    if (item.flipY) properties.push({ name: 'flipY', type: 'bool', value: true })
    // The origin: the point of the picture (fractions of its size) that sits on the anchor and that it turns around.
    if (item.originX !== undefined && item.originX !== 0.5) properties.push({ name: 'originX', type: 'float', value: item.originX })
    if (item.originY !== undefined && item.originY !== 1) properties.push({ name: 'originY', type: 'float', value: item.originY })
    const opacity = effectiveOpacity(item, ancestors)
    if (opacity !== 1) properties.push({ name: 'opacity', type: 'float', value: opacity })
    if (effectiveYSort(item, onItsBridge(ancestors))) properties.push({ name: 'ySort', type: 'bool', value: true })
    properties.push(...lookProperty(ownLook(item)))
    // A sprite inside an entity travels with it in the game (moves, turns and hides with it).
    const owner = owningEntity(ancestors)
    if (owner) properties.push({ name: 'parent', type: 'string', value: owner.id })
    return {
      id: nextId(),
      name: item.name || item.graphicId || item.assetId || '',
      type: 'image',
      x: item.x,
      y: item.y,
      width: 0,
      height: 0,
      // Degrees clockwise around the origin, like Tiled.
      rotation: item.rotation ?? 0,
      visible: true,
      properties,
    }
  })
}

/**
 * Converts an editor map (schema 6, or any older one: it is migrated first) to a Tiled-format map object.
 * The tree's layers (`sceneLayers`: layer nodes and runs of sprites, each run one image object group) are written top
 * first, each with what its ancestors pass down: a hidden node hides what is below it, the z of the Nodes above a layer adds up,
 * the look of a Node goes to what lies above its Look, y-sort and opacity are resolved per sprite. Entities are flattened into the game's
 * entities (their child nodes become their components, shared/sceneEntity.ts).
 * `tilesets` must contain size info for every tileset the map uses; tilesets that are unknown or
 * have a zero size are skipped (their tiles become empty), exactly like the historic export hook.
 * Run validateEditorMap first to turn those cases into explicit errors.
 */
export interface ExportOptions {
  /**
   * The plugins the project uses (`project/plugins.json`): a component of a plugin that is not in it is left out of the
   * export, and so is a map layer of such a plugin. Without it every plugin component and layer is exported.
   */
  enabledPlugins?: readonly string[]
}

export function convertEditorMapToTiled(map: EditorMap, tilesets: TilesetInfo[], scenes: SceneResolver = NO_SCENES, options: ExportOptions = {}): TiledMap {
  // Legacy entities (SpriteView, Interactable, ...) are converted so the game only ever sees the
  // canonical components; the exported map is always stamped with the schema version.
  const migratedMap = migrateMap(map).value
  // Instances are flattened first: the game never sees one (it gets the scene's nodes, overrides applied); the cells of
  // their TileMaps and StaticBodies (offsets from the instance's tile) become this map's cells.
  const nodes = bakeCells(expandedNodes(migratedMap.nodes ?? [], scenes), migratedMap.width, migratedMap.height)
  const migrated = nodes === migratedMap.nodes ? migratedMap : { ...migratedMap, nodes }
  // Nodes only organise the tree; the game gets the layers themselves, top first.
  const sceneTop = sceneLayers(nodes).reverse()
  const layers = sceneTop.filter((l): l is Extract<typeof l, { kind: 'layer' }> => l.kind === 'layer')
  // What is inside a Bridge node is on the bridge: its collision is the deck's, not the ground's.
  const deckSolids = new Map<string, Points[]>()
  const addDeckSolids = (bridge: EntityNode, polygons: readonly Points[]) => {
    if (polygons.length === 0) return
    const fromAnchor = polygons.map((p) => p.map(({ x, y }) => ({ x: x - bridge.x, y: y - bridge.y })))
    deckSolids.set(bridge.id, [...(deckSolids.get(bridge.id) ?? []), ...fromAnchor])
  }
  const collisionLayers = layers.filter((e): e is typeof e & { node: CollisionLayerNode } => {
    if (e.node.type !== 'collision') return false
    const bridge = bridgeAbove(e.ancestors)
    if (!bridge) return true
    const cells = Object.keys(e.node.data || {}).map((k) => `${Number(k) % map.width},${Math.floor(Number(k) / map.width)}`)
    addDeckSolids(bridge, [...solidCellBoxes(new Set(cells), TILE_SIZE), ...collisionShapeNodes(e.node).filter((s) => isUsableShape(s) && s.closed).map((s) => s.points)])
    return false
  })
  // The game reads one tile layer named `collision`: the cells of every collision layer, written where the first
  // collision layer with painted cells is (with none painted, where the first one holding no shapes either is, as an
  // empty layer; a map with only shapes gets no collision tile layer).
  const tileCollisionLayer =
    collisionLayers.find((e) => Object.keys(e.node.data || {}).length > 0)?.node ?? collisionLayers.find((e) => collisionShapeNodes(e.node).length === 0)?.node
  const hasCollisionLayer = tileCollisionLayer !== undefined
  const collisionCells = new Set<number>()
  for (const e of collisionLayers) for (const key of Object.keys(e.node.data || {})) collisionCells.add(Number(key))

  const exportTilesets: TiledTileset[] = []
  /** Each used tileset's first gid, by cell size and file name: a TileMap of 16 px cells uses its own copy of the entry. */
  const firstGids = new Map<string, { ts: TilesetInfo; firstgid: number; columns: number }>()
  const sourceOf = (layer: LayerNode, tilesetId: string) => firstGids.get(`${cellSizeOf(layer)}:${tilesetId}`)
  let currentGid = 1
  const usedAt = new Set<string>()
  for (const { node } of layers) if (isCellLayer(node)) for (const tile of Object.values(node.data || {})) usedAt.add(`${cellSizeOf(node)}:${tile.tilesetId}`)
  const usedIds = collectUsedTilesetIds(migrated)
  for (const cell of CELL_SIZES) {
    for (const tsId of usedIds) {
      if (!usedAt.has(`${cell}:${tsId}`)) continue
      const ts = tilesets.find((t) => t.fileName === tsId)
      if (!ts) continue
      if (!ts.width || !ts.height) continue
      // The atlas, animations and custom data (shared/tileExport.ts).
      const tiled = exportTileset(ts, currentGid, cell)
      exportTilesets.push(tiled)
      firstGids.set(`${cell}:${ts.fileName}`, { ts, firstgid: currentGid, columns: tiled.columns })
      currentGid += tiled.tilecount
    }
  }

  let objectId = 1
  const nextObjectId = () => objectId++

  // Every painted cell of the TileMaps (and the old Terrain node): its gid with flips, tint, collision, or the picture it
  // is drawn as (shared/tileExport.ts). Collision of the tiles joins the map's collision.
  const cellExports = new Map<LayerNode, Map<number, CellExport>>()
  const tilePolygons: { x: number; y: number }[][] = []
  /** Solid cells smaller than a tile, by cell size: boxes, as the collision tile layer holds whole tiles. */
  const fineSolids = new Map<number, Set<string>>()
  for (const { node: layer, ancestors } of layers) {
    if (layer.type !== 'tile' && layer.type !== 'terrain') continue
    const ySorted = layer.type === 'tile' && (layer.ySort === true || effectiveYSort(layer, onItsBridge(ancestors)))
    const bridge = bridgeAbove(ancestors)
    const deckCells = new Set<string>()
    const collision = !(layer.type === 'tile' && layer.collisionEnabled === false)
    const cells = new Map<number, CellExport>()
    const cellSize = cellSizeOf(layer)
    const cols = map.width * cellsPerTile(layer)
    const rows = map.height * cellsPerTile(layer)
    for (const [indexStr, tile] of Object.entries(layer.data || {})) {
      const idx = parseInt(indexStr)
      const source = sourceOf(layer, tile.tilesetId)
      if (!source || !(idx >= 0 && idx < cols * rows)) continue
      const col = idx % cols
      const row = Math.floor(idx / cols)
      const cell = exportCell(source.ts, source.firstgid, tile, col, row, { ySorted, collision, nextObjectId, cell: cellSize })
      cells.set(idx, cell)
      if (bridge) {
        if (cell.solid) deckCells.add(`${col},${row}`)
        cell.solid = false
        addDeckSolids(bridge, cell.polygons)
        continue
      }
      if (cell.solid && cellSize === TILE_SIZE) collisionCells.add(idx)
      else if (cell.solid) {
        const solids = fineSolids.get(cellSize) ?? new Set<string>()
        fineSolids.set(cellSize, solids.add(`${col},${row}`))
        cell.solid = false
      }
      tilePolygons.push(...cell.polygons)
    }
    if (bridge) addDeckSolids(bridge, solidCellBoxes(deckCells, cellSize))
    cellExports.set(layer, cells)
  }
  for (const [cell, solids] of fineSolids) tilePolygons.push(...solidCellBoxes(solids, cell))
  const tileSolids = [...cellExports.values()].some((cells) => [...cells.values()].some((c) => c.solid))

  let collisionGid = 0
  if (hasCollisionLayer || tileSolids) {
    collisionGid = currentGid
    exportTilesets.push({
      columns: 1,
      firstgid: collisionGid,
      image: COLLISION_DUMMY_IMAGE,
      imageheight: TILE_SIZE,
      imagewidth: TILE_SIZE,
      margin: 0,
      name: 'collision_dummy',
      spacing: 0,
      tilecount: 1,
      tileheight: TILE_SIZE,
      tilewidth: TILE_SIZE,
    })
    currentGid += 1
  }

  let layerId = 0
  const outside = outsideMapLook(nodes)
  // The game finds tile layers by name (Phaser's createLayer, the looks), so each needs its own: node names are only
  // unique among siblings, and "collision" is the collision data's. A taken name becomes "Layer 1 (2)", "Layer 1 (3)"...
  const tileLayerNames = new Set<string>(['collision'])
  const tileLayerName = (name: string): string => {
    let out = name
    for (let n = 2; tileLayerNames.has(out); n++) out = `${name} (${n})`
    tileLayerNames.add(out)
    return out
  }
  const exportLayers: TiledLayer[] = sceneTop.flatMap((entry): TiledLayer[] => {
    if (entry.kind === 'sprites') {
      const { host, hostAncestors } = entry
      const imageLayer: TiledLayer = {
        id: ++layerId,
        name: host?.name ?? 'sprites',
        objects: imageObjects(entry, nextObjectId),
        opacity: 1,
        type: 'objectgroup',
        visible: host ? isVisible(host, hostAncestors) : true,
        width: map.width,
        height: map.height,
        x: 0,
        y: 0,
        properties: [{ name: 'kind', type: 'string', value: 'image' }],
      }
      const z = effectiveZ(host, hostAncestors)
      if (z !== undefined) imageLayer.properties!.push({ name: 'z', type: 'int', value: Number(z) })
      const [first] = entry.sprites
      imageLayer.properties!.push(...lookProperty(inheritedLook(first.node, first.ancestors)), ...mapLookProperty(outside, first.node, first.ancestors), ...bridgeProperty(first.ancestors))
      return [imageLayer]
    }
    const { node: layer, ancestors } = entry
    // A plugin's map layer (Encounters of Creatures...) is the plugin's data: left out while its plugin is off.
    if (layer.type === 'pluginLayer' && options.enabledPlugins && !options.enabledPlugins.includes(pluginOfComponent(layer.kind) ?? '')) return []
    const visible = isVisible(layer, ancestors)
    if (layer.type === 'scatter') return [scatterLayer(layer, map, { id: ++layerId, visible, opacity: effectiveOpacity(layer, ancestors), z: effectiveZ(layer, ancestors) ?? 0, more: mapLookProperty(outside, layer, ancestors) })]
    if (layer.type === 'collision') {
      if (bridgeAbove(ancestors)) return []
      const out: TiledLayer[] = []
      if (layer === tileCollisionLayer) {
        const data: number[] = new Array(map.width * map.height).fill(0)
        for (const idx of collisionCells) if (idx >= 0 && idx < data.length) data[idx] = collisionGid
        out.push({
          data,
          height: map.height,
          id: ++layerId,
          name: 'collision',
          opacity: 1,
          type: 'tilelayer',
          visible,
          width: map.width,
          x: 0,
          y: 0,
          ...(layer.z !== undefined ? { properties: [{ name: 'z', type: 'int', value: Number(layer.z) }] } : {}),
        })
      }
      if (collisionShapeNodes(layer).length > 0) {
        // Collision data: the game blocks movement with these whether the layer is shown in the editor or not.
        out.push({
          id: ++layerId,
          name: layer.name,
          objects: shapeObjects(layer, nextObjectId),
          opacity: 1,
          type: 'objectgroup',
          visible,
          width: map.width,
          height: map.height,
          x: 0,
          y: 0,
          properties: [{ name: 'kind', type: 'string', value: 'collision' }],
        })
      }
      return out
    }
    // A TileMap of 16 or 8 px cells is a layer of that many more columns and rows.
    const cols = map.width * cellsPerTile(layer)
    const rows = map.height * cellsPerTile(layer)
    const data: number[] = new Array(cols * rows).fill(0)
    const cells = cellExports.get(layer)
    /** Tiles drawn as pictures (above the layer), their tints and the gids of the pictures (for their data). */
    const pictures: TiledObject[] = []
    const tints: Record<string, string> = {}
    const hiddenGids: Record<string, number> = {}

    if (cells) {
      for (const [idx, cell] of cells) {
        data[idx] = cell.gid
        if (cell.tint) tints[idx] = cell.tint
        if (cell.picture) {
          pictures.push(cell.picture)
          hiddenGids[idx] = cell.dataGid
        }
      }
    } else {
      for (const [indexStr, tile] of Object.entries(layer.data || {})) {
        const idx = parseInt(indexStr)
        const source = sourceOf(layer, tile.tilesetId)
        if (source) data[idx] = source.firstgid + tile.y * source.columns + tile.x
      }
    }

    const exportLayer: TiledLayer = {
      data,
      height: rows,
      id: ++layerId,
      name: tiledLayerType(layer) === 'tilelayer' ? tileLayerName(layer.name) : layer.name,
      // A TileMap's own opacity times the Nodes' above it (the game sets it as the layer's alpha).
      opacity: layer.type === 'tile' ? Math.round(effectiveOpacity(layer, ancestors) * 1000) / 1000 : 1,
      type: tiledLayerType(layer),
      // A plugin layer is data the plugin reads (by its `kind`), never drawn, like the collision layer.
      visible: layer.type === 'pluginLayer' ? false : visible,
      width: cols,
      x: 0,
      y: 0,
    }

    const props: TiledProperty[] = []
    // Its own z added to the Nodes' above it (schema 9).
    const z = effectiveZ(layer, ancestors)
    if (z !== undefined) props.push({ name: 'z', type: 'int', value: Number(z) })
    if (cellSizeOf(layer) !== TILE_SIZE) props.push({ name: CELL_SIZE_PROPERTY, type: 'int', value: cellSizeOf(layer) })
    if (layer.type === 'tile') props.push(...lookProperty(effectiveLook(layer, ancestors)))
    if (isCellLayer(layer) && layer.type !== 'pluginLayer') props.push(...mapLookProperty(outside, layer, ancestors))
    // Terrain kinds (terrain.ts): the game reads which gid is which kind of ground for On Terrain.
    if (layer.type === 'terrain') {
      const kinds = cleanTerrainKinds(layer.kinds)
      const byGid: Record<string, string> = {}
      for (const [indexStr, tile] of Object.entries(layer.data || {})) {
        const name = kinds[terrainTileKey(tile)]
        const gid = cells?.get(parseInt(indexStr))?.dataGid ?? data[parseInt(indexStr)]
        if (name && gid) byGid[String(gid)] = name
      }
      if (Object.keys(byGid).length > 0) props.push({ name: 'kind', type: 'string', value: 'terrain' }, { name: 'terrainKinds', type: 'string', value: JSON.stringify(byGid) })
    }
    if (layer.type === 'pluginLayer') props.push({ name: 'kind', type: 'string', value: layer.kind }, { name: 'plugin', type: 'string', value: pluginOfComponent(layer.kind) ?? '' })
    const moves = new LayerMovesBuilder()
    // Nobody slides down or hops off the ground that is painted on a bridge: its edges say how one gets off.
    if (cells && !bridgeAbove(ancestors)) for (const cell of cells.values()) for (const at of cell.movement?.cells ?? []) if (at.col >= 0 && at.row >= 0 && at.col < cols && at.row < rows) moves.set(at.row * cols + at.col, cell.movement!.value)
    const movesOf = moves.result()
    if (movesOf) props.push({ name: MOVES_PROPERTY, type: 'string', value: JSON.stringify(movesOf) })
    if (isCellLayer(layer) && layer.type !== 'pluginLayer') props.push(...bridgeProperty(ancestors))
    if (Object.keys(tints).length > 0) props.push({ name: 'tileTints', type: 'string', value: JSON.stringify(tints) })
    if (Object.keys(hiddenGids).length > 0) props.push({ name: 'hiddenGids', type: 'string', value: JSON.stringify(hiddenGids) })
    if (props.length > 0) {
      exportLayer.properties = props
    }
    if (pictures.length === 0) return [exportLayer]
    // Its big / offset / y-sorted tiles: a picture group just above it, with its z and look; in z order, then top to bottom.
    pictures.sort((a, b) => zOf(a) - zOf(b) || a.y - b.y || a.x - b.x)
    const pictureLayer: TiledLayer = {
      id: ++layerId,
      name: `${exportLayer.name} (tiles)`,
      objects: pictures,
      opacity: 1,
      type: 'objectgroup',
      visible,
      width: map.width,
      height: map.height,
      x: 0,
      y: 0,
      properties: [{ name: 'kind', type: 'string', value: 'image' }, ...props.filter((p) => p.name === 'z' || p.name === 'look' || p.name === 'mapLook' || p.name === BRIDGE_PROPERTY)],
    }
    const opacity = exportLayer.opacity
    if (opacity !== 1) for (const o of pictures) o.properties?.push({ name: 'opacity', type: 'float', value: opacity })
    return [pictureLayer, exportLayer]
  })

  // The tiles' own collision (TileData): solid tiles go into the collision tile layer (made here when the map has no
  // StaticBody with painted tiles), polygons into one collision object group.
  if (tileSolids && !tileCollisionLayer) {
    const data: number[] = new Array(map.width * map.height).fill(0)
    for (const idx of collisionCells) if (idx >= 0 && idx < data.length) data[idx] = collisionGid
    exportLayers.push({ data, height: map.height, id: ++layerId, name: 'collision', opacity: 1, type: 'tilelayer', visible: true, width: map.width, x: 0, y: 0 })
  }
  if (tilePolygons.length > 0) {
    exportLayers.push({
      id: ++layerId,
      name: 'tile collision',
      objects: tilePolygons.map((p) => polygonObject(p, nextObjectId())),
      opacity: 1,
      type: 'objectgroup',
      visible: true,
      width: map.width,
      height: map.height,
      x: 0,
      y: 0,
      properties: [{ name: 'kind', type: 'string', value: 'collision' }],
    })
  }

  // The map's name as the editor shows it (the game's map switcher lists it), the real size of a map that is not a whole
  // number of tiles, and the map settings the game reads.
  const mapProps: TiledProperty[] = []
  const title = typeof map.name === 'string' ? map.name.trim() : ''
  if (title) mapProps.push({ name: 'name', type: 'string', value: title })
  const px = mapPixelSize(map)
  if (px.width !== map.width * TILE_SIZE || px.height !== map.height * TILE_SIZE) {
    mapProps.push({ name: 'pixelWidth', type: 'int', value: px.width }, { name: 'pixelHeight', type: 'int', value: px.height })
  }
  const playerZ = map.settings?.playerZ
  if (typeof playerZ === 'number' && Number.isFinite(playerZ)) mapProps.push({ name: 'playerZ', type: 'int', value: Math.round(playerZ) })
  const sun = cleanMapSun(map.settings?.sun)
  if (sun) mapProps.push({ name: 'sun', type: 'string', value: JSON.stringify(sun) })
  const audio = cleanMapAudio(map.settings?.audio)
  if (audio) mapProps.push({ name: 'audio', type: 'string', value: JSON.stringify(audio) })
  mapProps.push(...lookProperty(mapLookOf(nodes)))

  return {
    ...(mapProps.length > 0 ? { properties: mapProps } : {}),
    compressionlevel: -1,
    height: map.height,
    infinite: false,
    layers: exportLayers,
    nextlayerid: exportLayers.length + 1,
    nextobjectid: objectId,
    orientation: 'orthogonal',
    renderorder: 'right-down',
    tiledversion: '1.10.2',
    tileheight: TILE_SIZE,
    tilesets: exportTilesets,
    tilewidth: TILE_SIZE,
    type: 'map',
    version: '1.10',
    width: map.width,
    schemaVersion: typeof migrated.schemaVersion === 'number' ? migrated.schemaVersion : SCHEMA_VERSION,
    entities: exportEntities(nodes, options.enabledPlugins).map((e) => withDeckSolids(e, deckSolids.get(e.id))),
    ...withPluginNodes(exportPluginNodes(nodes, options.enabledPlugins)),
    ...(map.vars && map.vars.length > 0 ? { vars: normalizeVarDecls(map.vars) } : {}),
  }
}

/**
 * The entities a scene spawns at runtime (`game.spawn`, the Spawn Scene command; `assets:sync` writes them to
 * `data/scenes/<id>.json`): the scene expanded as an instance at (0, 0), so every position is relative to the spot it is
 * spawned at, flattened like a map's entities (`parent` names the entity a child sits in). Its sprites, tile layers and
 * collision are not part of a spawn. Empty for an unknown scene.
 */
export function exportSceneEntities(sceneId: string, scenes: SceneResolver, options: ExportOptions = {}): EngineEntity[] {
  const file = scenes(sceneId)
  if (!file) return []
  const instance: InstanceNode = { id: 'scene', type: 'instance', name: file.root.name || sceneId, scene: sceneId, x: 0, y: 0 }
  return exportEntities(expandedNodes([instance], scenes), options.enabledPlugins)
}

/**
 * The game's entities: each entity node with its components, and the entity it sits in (`parent`) when it has one. The
 * eye of an entity row (or of a Node above it) hides it in the editor only, as it always did; whether it starts shown
 * in the game is its AnimatedSprite's eye (`Sprite.visible`). A Light goes out and a Sound falls silent with its eye.
 */
function exportEntities(nodes: readonly SceneNode[], enabledPlugins?: readonly string[]): EngineEntity[] {
  const outside = outsideMapLook(nodes)
  return walk(nodes).flatMap(({ node, ancestors }) => {
    if (node.type !== 'entity') return []
    const entity = withEnabledPlugins(engineEntityOf(node) as unknown as EngineEntity, enabledPlugins)
    // A light is what its node shows, and a sound belongs to it: hidden, they are off.
    const { Light, Sound, SoundZone, ...components } = entity.components
    if ((Light || Sound || SoundZone) && !isVisible(node, ancestors)) {
      entity.components = components
    }
    if (outside.has((ancestors[0] ?? node).id)) entity.mapLook = false
    const parent = owningEntity(ancestors)
    return [parent ? { ...entity, parent: parent.id } : entity]
  })
}

const withPluginNodes = (list: ExportedPluginNode[]): { pluginNodes?: ExportedPluginNode[] } => (list.length > 0 ? { pluginNodes: list } : {})

/**
 * The plugin nodes (`pluginNode`, a plugin's node type) as the game's plugins read them (`pluginNodes`, map pixels): their
 * type's defaults with the stored values over them, the entity they sit in (`parent`), whether they are shown. A node of a
 * plugin that is off is left out; a map without any writes no `pluginNodes`.
 */
export function exportPluginNodes(nodes: readonly SceneNode[], enabledPlugins?: readonly string[]): ExportedPluginNode[] {
  return walk(nodes).flatMap(({ node, ancestors }) => {
    if (node.type !== 'pluginNode') return []
    const plugin = pluginOfNodeKind(node.kind) ?? ''
    if (enabledPlugins && !enabledPlugins.includes(plugin)) return []
    const parent = owningEntity(ancestors)
    const out: ExportedPluginNode = {
      id: node.id,
      name: node.name,
      kind: node.kind,
      plugin,
      x: node.x,
      y: node.y,
      width: node.width,
      height: node.height,
      props: pluginNodeValues(node.kind, node.props),
      ...(parent ? { parent: parent.id } : {}),
      visible: isVisible(node, ancestors),
    }
    return [out]
  })
}

// The entity without the components of plugins that are off.
function withEnabledPlugins(entity: EngineEntity, enabled: readonly string[] | undefined): EngineEntity {
  if (!enabled) return entity
  const off = Object.keys(entity.components).filter((k) => isPluginComponent(k) && !enabled.includes(pluginOfComponent(k) ?? ''))
  if (off.length === 0) return entity
  const components = { ...entity.components } as Record<string, unknown>
  for (const k of off) delete components[k]
  return { ...entity, components } as EngineEntity
}

/** The one true serialization (2-space JSON, no trailing newline) used by the editor and the CLI. */
export function serializeTiledMap(tiled: TiledMap): string {
  return JSON.stringify(tiled, null, 2)
}
