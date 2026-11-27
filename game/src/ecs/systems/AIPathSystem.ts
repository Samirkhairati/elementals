import { System } from "../System";
import type { World } from "../World";
import type { Entity } from "../Entity";
import { TransformComponent } from "../components/TransformComponent";
import { GridMovementComponent } from "../components/GridMovementComponent";
import { PlayerControlComponent } from "../components/PlayerControlComponent";
import { MoveRouteComponent } from "../components/MoveRouteComponent";
import { EntityInfoComponent } from "../components/EntityInfoComponent";
import { AIPatrolComponent } from "../components/AIPatrolComponent";
import { AIFollowComponent } from "../components/AIFollowComponent";
import { PlatformComponent } from "../components/PlatformComponent";
import { MovementType } from "@/utils/Direction";
import { GAME_CONSTANTS } from "@/constants/game";
import { gameState } from "@/core/GameState";
import { setEntityFacing } from "@/sprites/spriteState";
import { facingTowards, findPath, gridDistance, type GridTile } from "@/ai/gridPath";
import type { Facing } from "@shared/engine/index.ts";

/** The collision queries the path AI needs (the SpatialSystem; tests inject a stub). */
export interface StepQuery {
  isWalkable(x: number, y: number, ignoreEntityId?: Entity, worldOverride?: World): boolean;
  stepBlocked?(fromX: number, fromY: number, toX: number, toY: number, ignoreEntityId?: Entity, worldOverride?: World): boolean;
  characterBlocks?(mover: Entity, toX: number, toY: number, worldOverride?: World, fromX?: number, fromY?: number): boolean;
}

/** How far a search looks (tiles) before it gives up: paths are short, a map is not searched whole every step. */
const SEARCH_TILES = 600;
/** ms before it looks for a way again when none was found. */
const RETRY_MS = 400;
/** Failed looks before a patrol gives up on a point it cannot reach and walks on to the next. */
const GIVE_UP_TRIES = 8;

export const tileOfAnchor = (x: number, y: number, size = GAME_CONSTANTS.TILE_SIZE): GridTile => ({ col: Math.floor(x / size), row: Math.floor((y - 1) / size) });
export const anchorOfTile = (t: GridTile, size = GAME_CONSTANTS.TILE_SIZE) => ({ x: t.col * size + size / 2, y: (t.row + 1) * size });

/** Whether `mover` may step from one tile to the next: the same tests MovementSystem makes when it starts a step. */
export function stepAllowed(query: StepQuery, world: World, mover: Entity, from: GridTile, to: GridTile): boolean {
  const a = anchorOfTile(from);
  const b = anchorOfTile(to);
  return (
    query.isWalkable(b.x, b.y, mover, world) &&
    !(query.stepBlocked?.(a.x, a.y, b.x, b.y, mover, world) ?? false) &&
    !(query.characterBlocks?.(mover, b.x, b.y, world, a.x, a.y) ?? false)
  );
}

/**
 * Drives the Patrol and Follow movement nodes (and a Platform's path, which goes through anything). Like the wander AI it writes the movement intent
 * (`GridMovement.pendingDirection` / `holdDuration`) and the MovementSystem takes the step, so collision, easing and
 * animation are the player's. The next step is chosen while the current one is still under way (from the tile it
 * steps to), so a walk does not stop at every tile.
 *
 *  - Patrol: walks to each point of [start, ...path] in turn (loop: back to the start and round again; there and
 *    back: the points backwards), waits `wait` ms at each, goes around what blocks it (a shortest walk on the tile
 *    grid) and waits while the way is taken; a point it cannot reach for a while is skipped.
 *  - Follow: walks after the player or a node until it is `distance` tiles from it (steps along the grid), then turns
 *    to face it.
 *
 * Both run in either movement mode (characters step tile by tile in free mode too), never while input is locked (a
 * dialogue, a cutscene) or a move route drives the entity. Priority 250, with the wander AI.
 */
export class AIPathSystem extends System {
  public priority = 250;
  private readonly query: StepQuery;
  private readonly fails = new Map<Entity, number>();

  constructor(query: StepQuery) {
    super();
    this.query = query;
  }

  public onEntityDestroyed(_world: World, entity: Entity): void {
    this.fails.delete(entity);
  }

  public update(world: World, delta: number): void {
    const locked = gameState.isInputLocked;
    for (const [entity, transform, grid] of world.view(TransformComponent, GridMovementComponent)) {
      const patrol = world.getComponent(entity, AIPatrolComponent);
      const follow = patrol ? undefined : world.getComponent(entity, AIFollowComponent);
      if (!patrol && !follow) continue;
      if (world.hasComponent(entity, PlayerControlComponent)) continue;
      if (world.getComponent(entity, MoveRouteComponent)?.active) continue;
      grid.pendingDirection = null;
      // Where it stands, or the tile it is stepping to.
      const at = grid.isMoving ? tileOfAnchor(grid.targetX, grid.targetY) : tileOfAnchor(transform.x, transform.y);
      if (patrol && !patrol.home) patrol.home = at;
      if (locked) continue;
      const dir = patrol ? this.patrolStep(world, entity, patrol, at, delta, grid.isMoving) : this.followStep(world, entity, follow!, at, delta, grid.isMoving);
      if (!dir) continue;
      grid.speed = patrol?.speed ?? follow!.speed;
      grid.movementType = MovementType.WALK;
      grid.pendingDirection = dir;
      grid.holdDuration = grid.moveThreshold + 1;
    }
  }

  private patrolStep(world: World, entity: Entity, patrol: AIPatrolComponent, at: GridTile, delta: number, moving: boolean, depth = 0): Facing | null {
    if (patrol.path.length === 0 || !patrol.home || depth > patrol.path.length + 1) return null;
    if (patrol.timer > 0) {
      if (!moving) patrol.timer -= delta;
      return null;
    }
    const home = patrol.home;
    const points = [{ x: 0, y: 0 }, ...patrol.path].map((p) => ({ col: home.col + p.x, row: home.row + p.y }));
    const index = Math.min(Math.max(patrol.index, 0), points.length - 1);
    const goal = points[index];
    if (at.col === goal.col && at.row === goal.row) {
      this.nextPoint(patrol, points.length);
      this.fails.delete(entity);
      if (patrol.wait > 0) {
        patrol.timer = patrol.wait;
        return null;
      }
      return this.patrolStep(world, entity, patrol, at, 0, moving, depth + 1);
    }
    if (moving) return this.firstStep(world, entity, at, (t) => t.col === goal.col && t.row === goal.row);
    const dir = this.firstStep(world, entity, at, (t) => t.col === goal.col && t.row === goal.row);
    if (dir) {
      this.fails.delete(entity);
      return dir;
    }
    const tries = (this.fails.get(entity) ?? 0) + 1;
    this.fails.set(entity, tries);
    patrol.timer = RETRY_MS;
    if (tries >= GIVE_UP_TRIES) {
      this.fails.delete(entity);
      this.nextPoint(patrol, points.length);
    }
    return null;
  }

  private nextPoint(patrol: AIPatrolComponent, count: number): void {
    if (count < 2) return;
    if (patrol.mode === "loop") {
      patrol.index = (patrol.index + 1) % count;
      return;
    }
    if (patrol.index + patrol.step < 0 || patrol.index + patrol.step >= count) patrol.step = -patrol.step;
    patrol.index += patrol.step;
  }

  private followStep(world: World, entity: Entity, follow: AIFollowComponent, at: GridTile, delta: number, moving: boolean): Facing | null {
    const target = this.followTarget(world, follow.target);
    const t = target !== undefined ? world.getComponent(target, TransformComponent) : undefined;
    if (target === undefined || target === entity || !t) return null;
    const goal = tileOfAnchor(t.x, t.y);
    const dist = gridDistance(at, goal);
    if (dist <= follow.distance) {
      if (!moving && dist > 0) {
        const face = facingTowards(at, goal);
        const grid = world.getComponent(entity, GridMovementComponent);
        if (grid && grid.direction !== face) setEntityFacing(world, entity, face);
      }
      return null;
    }
    if (follow.timer > 0) {
      follow.timer -= delta;
      return null;
    }
    const dir = this.firstStep(world, entity, at, (tile) => gridDistance(tile, goal) <= follow.distance && (tile.col !== goal.col || tile.row !== goal.row));
    if (!dir && !moving) follow.timer = RETRY_MS;
    return dir;
  }

  private followTarget(world: World, target: string): Entity | undefined {
    if (!target) return world.query(PlayerControlComponent)[0];
    let byName: Entity | undefined;
    for (const [entity, info] of world.view(EntityInfoComponent)) {
      if (info.editorId === target) return entity;
      if (byName === undefined && info.name === target) byName = entity;
    }
    return byName;
  }

  private firstStep(world: World, entity: Entity, from: GridTile, isGoal: (t: GridTile) => boolean): Facing | null {
    // A platform goes straight through anything (water, walls): only the shortest way counts.
    const through = world.hasComponent(entity, PlatformComponent);
    const steps = findPath(from, isGoal, (a, b) => through || stepAllowed(this.query, world, entity, a, b), SEARCH_TILES);
    return steps && steps.length > 0 ? steps[0] : null;
  }
}
