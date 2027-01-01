import { GAME_CONSTANTS } from "@/constants/game";
import { pointInShape, shapeBlocksMove, type CollisionShape } from "@shared/collisionShapes.ts";
import { ShapeIndex } from "./shapeIndex";

export class CollisionSystem {
  private map: Phaser.Tilemaps.Tilemap | null = null;
  private collisionLayerName = "collision";
  /** The walkable area: the map's real size (it can stop short of the last tile column / row). */
  private size: { width: number; height: number } | null = null;

  /** Polygon / polyline collision shapes of the map, in world pixels. */
  private shapes: CollisionShape[] = [];
  /** The same by place: a map has hundreds, and a blocked walker asks many times a frame. */
  private index = new ShapeIndex([]);

  /**
   * Updates the current map context for collision checks.
   * @param map The active Phaser Tilemap
   * @param size The map's size in pixels when it is not the whole tile grid
   */
  public setMap(map: Phaser.Tilemaps.Tilemap, size?: { width: number; height: number }) {
    // The same map again without a size (SpatialSystem.setMap) keeps what the loader set; a new map starts clean.
    const same = map === this.map;
    this.map = map;
    this.size = size ?? (same ? this.size : null);
    if (!same) this.setShapes([]);
  }

  /** The map's static collision shapes (closed areas and open walls). */
  public setShapes(shapes: CollisionShape[]) {
    this.shapes = shapes;
    this.index = new ShapeIndex(shapes);
  }

  /** The map's static collision shapes, in world pixels (what the debug collider view draws). */
  public get staticShapes(): readonly CollisionShape[] {
    return this.shapes;
  }

  /** The walkable area in pixels (its edges stop movers), or null without a map. */
  public get bounds(): { width: number; height: number } | null {
    if (!this.map) return null;
    return { width: this.size?.width ?? this.map.widthInPixels, height: this.size?.height ?? this.map.heightInPixels };
  }

  /** Whether the collision tile layer marks the tile (col, row) (what the debug collider view draws). */
  public collisionTileAt(col: number, row: number): boolean {
    const tile = this.map?.getTileAt(col, row, true, this.collisionLayerName);
    return !!tile && tile.index > 0;
  }

  /** The map's size in tiles, or null without a map or a collision layer. */
  public get collisionGrid(): { cols: number; rows: number } | null {
    if (!this.map || !this.map.getLayer(this.collisionLayerName)) return null;
    return { cols: this.map.width, rows: this.map.height };
  }

  /** Would a mover whose feet go from (fromX, fromY) to (toX, toY) be stopped by a static shape? */
  public shapesBlockMove(fromX: number, fromY: number, toX: number, toY: number, halfW: number, feetH: number): boolean {
    return this.index.some(
      Math.min(fromX, toX) - halfW, Math.min(fromY, toY) - feetH, Math.max(fromX, toX) + halfW, Math.max(fromY, toY),
      (shape) => shapeBlocksMove(shape, fromX, fromY, toX, toY, halfW, feetH)
    );
  }

  /** Whether a point (an anchor: bottom-centre) is past the map's edge, where `isWalkable` stops everything. */
  public isOutside(x: number, y: number): boolean {
    const b = this.bounds;
    return !!b && (x < 0 || x > b.width || y < GAME_CONSTANTS.TILE_SIZE || y > b.height);
  }

  /**
   * Checks if a world coordinate is walkable.
   * @param x World X coordinate (logical)
   * @param y World Y coordinate (logical, bottom center of entity)
   * @param ignoreTiles Leave the collision tiles out (an entity that may walk on a terrain kind); the map's edge and shapes still stop it
   * @returns True if walkable, false otherwise
   */
  public isWalkable(x: number, y: number, ignoreTiles = false): boolean {
    if (!this.map) return true;

    const tileSize = GAME_CONSTANTS.TILE_SIZE;
    const width = this.size?.width ?? this.map.widthInPixels;
    const height = this.size?.height ?? this.map.heightInPixels;

    // 1. Boundary check
    if (x < 0 || x > width || y < tileSize || y > height) {
      return false;
    }

    // 2. Closed polygons (a point on the bottom edge counts as the tile above, like the tile query)
    if (this.index.some(x, y - 1, x, y - 1, (shape) => pointInShape(shape, x, y - 1))) return false;

    if (ignoreTiles) return true;

    // 3. Tile-based collision check
    // If the map does not have a designated collision layer, the map is considered walkable.
    const collisionLayer = this.map.getLayer(this.collisionLayerName);
    if (!collisionLayer) {
      return true;
    }

    // Since player origin is (0.5, 1), y is the bottom edge.
    // Subtract a tiny amount to get the tile the player is actually "in" at their base.
    const tileX = this.map.worldToTileX(x, true, undefined, this.collisionLayerName);
    const tileY = this.map.worldToTileY(y - 1, true, undefined, this.collisionLayerName);

    if (tileX === null || tileY === null) return false;

    const tile = this.map.getTileAt(tileX, tileY, true, this.collisionLayerName);
    // A tile is considered a "collision" if it has an index (GID) > 0
    return !tile || tile.index <= 0;
  }
}
