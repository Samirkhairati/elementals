import { System } from "../System";
import type { World } from "../World";
import type { Entity } from "../Entity";
import { TransformComponent } from "../components/TransformComponent";
import { ColliderComponent } from "../components/ColliderComponent";
import { GridMovementComponent } from "../components/GridMovementComponent";
import { PlatformComponent } from "../components/PlatformComponent";
import { FreeMovementComponent } from "../components/FreeMovementComponent";
import { MoveRouteComponent } from "../components/MoveRouteComponent";
import { settingsStore } from "@/core/SettingsStore";
import { platformCovers } from "./PlatformSystem";
import { GAME_CONSTANTS } from "@/constants/game";
import { CollisionSystem } from "@/world/CollisionSystem";
import { WalkOnComponent } from "../components/WalkOnComponent";
import { isUsableShape, pointInShape, shapeBlocksMove, translatePoints } from "@shared/collisionShapes.ts";

/** The world-space polygon of a solid polygon collider, or null for a box / an unusable shape. */
export function worldShape(transform: TransformComponent, collider: ColliderComponent) {
  if (collider.shape !== "polygon") return null;
  const shape = { points: translatePoints(collider.points, transform.x, transform.y), closed: collider.closed };
  return isUsableShape(shape) ? shape : null;
}

/** A box in map pixels. */
export interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/**
 * A character is an entity that walks (it has grid movement: the player, NPCs, anything with a Movement node). A
 * character's body is a whole tile, as in the GBA games: it stops exactly a tile away from another character, and from
 * the box of any other solid body (an NPC that stands still, a sign, a chest), on every side, and never overlaps them.
 * Only the map's own walls (collision tiles and shapes) and polygon bodies stop it by its feet, so it can walk behind
 * what is drawn in perspective (the top of a tree, a roof).
 */
export function isCharacter(world: World, entity: Entity | undefined): boolean {
  return entity !== undefined && world.hasComponent(entity, GridMovementComponent);
}

/** A solid body's own Collider box, bottom-centred on its anchor (what blocks a mover that is not a character, and what any body is to a character when it is not one itself). */
export function colliderBox(transform: Pick<TransformComponent, "x" | "y">, collider: Pick<ColliderComponent, "width" | "height" | "offsetX" | "offsetY">): Box {
  const cx = transform.x + collider.offsetX;
  const by = transform.y + collider.offsetY;
  return { left: cx - collider.width / 2, right: cx + collider.width / 2, top: by - collider.height, bottom: by };
}

/** A character's body against other characters: its Collider box, at least a tile each way, bottom-centred on (x, y). */
export function characterBox(collider: Pick<ColliderComponent, "width" | "height" | "offsetX" | "offsetY"> | undefined, x: number, y: number): Box {
  const tile = GAME_CONSTANTS.TILE_SIZE;
  const w = Math.max(tile, collider?.width ?? 0);
  const h = Math.max(tile, collider?.height ?? 0);
  const cx = x + (collider && collider.width >= tile ? collider.offsetX : 0);
  const by = y + (collider && collider.height >= tile ? collider.offsetY : 0);
  return { left: cx - w / 2, right: cx + w / 2, top: by - h, bottom: by };
}

/** The feet box a mover is tested with against the map and solid bodies (`canMoveTo`'s corners): half width 8, 4 high. */
export const FEET_HALF_WIDTH = 8;
export const FEET_HEIGHT = 4;

const overlaps = (a: Box, b: Box) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
/** How far apart two boxes' middles are (to let a character that already overlaps another walk away from it). */
const gap = (a: Box, b: Box) => Math.hypot((a.left + a.right - b.left - b.right) / 2, (a.top + a.bottom - b.top - b.bottom) / 2);

export class SpatialSystem extends System {
  public priority = 100;
  private collisionSystem: CollisionSystem;
  private currentWorld: World | null = null;
  /** The kind of ground of a tile (the map's Terrain kinds): what `WalkOnComponent` is matched against. */
  private terrainAt: ((col: number, row: number) => string) | null = null;

  constructor(collisionSystem?: CollisionSystem) {
    super();
    this.collisionSystem = collisionSystem ?? new CollisionSystem();
  }

  public setMap(map: Phaser.Tilemaps.Tilemap | null): void {
    if (map) {
      this.collisionSystem.setMap(map);
    }
  }

  /** Tells the kind of ground of each tile, so an entity that may walk on a kind (`WalkOnComponent`) can step onto it. */
  public setTerrain(fn: ((col: number, row: number) => string) | null): void {
    this.terrainAt = fn;
  }

  /** The terrain kind of a tile ('' = none or no terrain); what On Terrain and plugins (`ctx.terrainAt`) read. */
  public terrainKindAt(col: number, row: number): string {
    return this.terrainAt?.(col, row) ?? "";
  }

  /** Whether the map's tile collision does not stop `entity` here: it may walk on this tile's terrain kind. */
  private mayWalkOn(world: World, entity: Entity | undefined, x: number, y: number): boolean {
    if (entity === undefined || !this.terrainAt) return false;
    const walkOn = world.getComponent(entity, WalkOnComponent);
    if (!walkOn || walkOn.kinds.size === 0) return false;
    const tile = GAME_CONSTANTS.TILE_SIZE;
    return walkOn.kinds.has(this.terrainAt(Math.floor(x / tile), Math.floor((y - 1) / tile)));
  }

  public update(world: World, _delta: number): void {
    this.currentWorld = world;
  }

  public isWalkable(x: number, y: number, ignoreEntityId?: Entity, worldOverride?: World): boolean {
    const world = worldOverride ?? this.currentWorld;

    // 1. Static tilemap collision (a platform standing still may open its tiles: a bridge over water)
    if (!this.collisionSystem.isWalkable(x, y) && !(world && (this.platformFloor(world, x, y) || (this.mayWalkOn(world, ignoreEntityId, x, y) && this.collisionSystem.isWalkable(x, y, true))))) {
      return false;
    }

    if (!world) return true;

    // 2. Dynamic entity collision (a character against another character: see `characterBlocks`)
    const moverIsCharacter = isCharacter(world, ignoreEntityId);
    const dynamicColliders = world.view(TransformComponent, ColliderComponent);
    for (const [entity, transform, collider] of dynamicColliders) {
      if (entity === ignoreEntityId || !collider.isSolid) continue;
      if (moverIsCharacter && isCharacter(world, entity)) continue;

      if (collider.shape === "polygon") {
        const shape = worldShape(transform, collider);
        if (shape && pointInShape(shape, x, y - 1)) return false;
        continue;
      }

      const { left, right, top, bottom } = colliderBox(transform, collider);

      // The top edge is exclusive: a one-tile (32px) box must not block the bottom-centre of the tile above it.
      if (x >= left && x <= right && y > top && y <= bottom) {
        return false;
      }
    }

    return true;
  }

  /**
   * Whether the map's own collision (tiles, closed shapes, the map's edge) is at the point (x, y) in map pixels:
   * no bodies. What Sight looks through. A point above the first tile row counts as that row.
   */
  public isWall(x: number, y: number, worldOverride?: World): boolean {
    const world = worldOverride ?? this.currentWorld;
    const tile = GAME_CONSTANTS.TILE_SIZE;
    if (this.collisionSystem.isWalkable(x, Math.max(y, tile))) return false;
    return !(world && this.platformFloor(world, x, y));
  }

  /** Whether a platform that opens its tiles and stands still covers the tile of the point (x, y). */
  private platformFloor(world: World, x: number, y: number): boolean {
    const tile = GAME_CONSTANTS.TILE_SIZE;
    const at = { col: Math.floor(x / tile), row: Math.floor((y - 1) / tile) };
    for (const [entity, platform] of world.view(PlatformComponent)) {
      if (!platform.opensTiles || world.getComponent(entity, GridMovementComponent)?.isMoving) continue;
      if (platformCovers(world, entity, at)) return true;
    }
    return false;
  }

  public canMoveTo(
    targetX: number,
    targetY: number,
    halfW: number = FEET_HALF_WIDTH,
    feetH: number = FEET_HEIGHT,
    ignoreEntityId?: Entity,
    worldOverride?: World
  ): boolean {
    return (
      this.isWalkable(targetX, targetY, ignoreEntityId, worldOverride) &&
      this.isWalkable(targetX - halfW, targetY, ignoreEntityId, worldOverride) &&
      this.isWalkable(targetX + halfW, targetY, ignoreEntityId, worldOverride) &&
      this.isWalkable(targetX - halfW, targetY - feetH, ignoreEntityId, worldOverride) &&
      this.isWalkable(targetX + halfW, targetY - feetH, ignoreEntityId, worldOverride)
    );
  }

  /** Do static shapes or solid polygon entities stop a feet box going from one anchor to another? */
  public stepBlocked(
    fromX: number,
    fromY: number,
    toX: number,
    toY: number,
    ignoreEntityId?: Entity,
    worldOverride?: World,
    halfW: number = FEET_HALF_WIDTH,
    feetH: number = FEET_HEIGHT
  ): boolean {
    if (this.collisionSystem.shapesBlockMove(fromX, fromY, toX, toY, halfW, feetH)) return true;
    const world = worldOverride ?? this.currentWorld;
    if (!world) return false;
    for (const [entity, transform, collider] of world.view(TransformComponent, ColliderComponent)) {
      if (entity === ignoreEntityId || !collider.isSolid) continue;
      const shape = worldShape(transform, collider);
      if (shape && shapeBlocksMove(shape, fromX, fromY, toX, toY, halfW, feetH)) return true;
    }
    return false;
  }

  /**
   * Where another character's body is: where it stands, and while it steps, the tile it steps to and (for a mover that
   * steps tile by tile itself) the tile it steps from. A mover walking freely is tested every frame, so the body as it
   * is now is enough behind it: it can walk right behind a character walking away, smoothly, instead of waiting for each
   * of its steps to end.
   */
  private characterBoxes(world: World, entity: Entity, transform: TransformComponent, behindToo: boolean): Box[] {
    const boxes = [characterBox(world.getComponent(entity, ColliderComponent), transform.x, transform.y)];
    const grid = world.getComponent(entity, GridMovementComponent);
    if (grid?.isMoving) {
      boxes.push(characterBox(world.getComponent(entity, ColliderComponent), grid.targetX, grid.targetY));
      if (behindToo) boxes.push(characterBox(world.getComponent(entity, ColliderComponent), grid.startX, grid.startY));
    }
    return boxes;
  }

  /** Whether `entity` walks freely this frame (continuous movement, not walking a move route): tested every frame. */
  private walksFreely(world: World, entity: Entity): boolean {
    return !settingsStore.tileBasedMovement && world.hasComponent(entity, FreeMovementComponent) && !world.getComponent(entity, MoveRouteComponent)?.active;
  }

  /**
   * Does another solid character stop the character `mover` going to (toX, toY)? Bodies are whole tiles (see
   * `isCharacter`), so it stops exactly a tile away on every side. A character already overlapping another (placed on
   * it) may still walk away from it. Not a character, or no world: never.
   */
  public characterBlocks(mover: Entity, toX: number, toY: number, worldOverride?: World, fromX?: number, fromY?: number, objects = true): boolean {
    return this.characterBlocker(mover, toX, toY, worldOverride, fromX, fromY, objects) !== undefined;
  }

  /**
   * The body that `characterBlocks` finds in the way, if any: another character, or (unless `objects` is false) the box
   * of a solid body that does not walk (an NPC standing still, a sign).
   */
  public characterBlocker(mover: Entity, toX: number, toY: number, worldOverride?: World, fromX?: number, fromY?: number, objects = true): Entity | undefined {
    const world = worldOverride ?? this.currentWorld;
    if (!world || !isCharacter(world, mover)) return undefined;
    const moverCollider = world.getComponent(mover, ColliderComponent);
    const to = characterBox(moverCollider, toX, toY);
    const from = fromX !== undefined && fromY !== undefined ? characterBox(moverCollider, fromX, fromY) : null;
    const behindToo = !this.walksFreely(world, mover);
    for (const [entity, transform, collider] of world.view(TransformComponent, ColliderComponent)) {
      if (entity === mover || !collider.isSolid) continue;
      let boxes: Box[];
      if (isCharacter(world, entity)) boxes = this.characterBoxes(world, entity, transform, behindToo);
      else if (objects && collider.shape !== "polygon" && !world.hasComponent(entity, PlatformComponent)) boxes = [colliderBox(transform, collider)];
      else continue;
      for (const box of boxes) {
        if (!overlaps(to, box)) continue;
        if (from && overlaps(from, box) && gap(to, box) > gap(from, box)) continue;
        return entity;
      }
    }
    return undefined;
  }

  /** `canMoveTo` plus polygon walls: the target must be free and the move must not cross a shape. */
  public canMove(
    fromX: number,
    fromY: number,
    toX: number,
    toY: number,
    halfW: number = FEET_HALF_WIDTH,
    feetH: number = FEET_HEIGHT,
    ignoreEntityId?: Entity,
    worldOverride?: World
  ): boolean {
    return (
      this.canMoveTo(toX, toY, halfW, feetH, ignoreEntityId, worldOverride) &&
      !this.stepBlocked(fromX, fromY, toX, toY, ignoreEntityId, worldOverride, halfW, feetH) &&
      !(ignoreEntityId !== undefined && this.characterBlocks(ignoreEntityId, toX, toY, worldOverride, fromX, fromY))
    );
  }
}
