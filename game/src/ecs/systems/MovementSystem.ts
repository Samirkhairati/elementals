import { RUN_SPEED_MULTIPLIER } from "@shared/engine/index.ts";
import { System } from "../System";
import type { World } from "../World";
import type { Entity } from "../Entity";
import { TransformComponent } from "../components/TransformComponent";
import { GridMovementComponent } from "../components/GridMovementComponent";
import { FreeMovementComponent } from "../components/FreeMovementComponent";
import { PlayerControlComponent } from "../components/PlayerControlComponent";
import { MoveRouteComponent } from "../components/MoveRouteComponent";
import { SpatialSystem } from "./SpatialSystem";
import { CarriedComponent, PlatformComponent } from "../components/PlatformComponent";
import { startPlatformStep } from "./PlatformSystem";
import { Direction, MovementType } from "@/utils/Direction";
import { GAME_CONSTANTS } from "@/constants/game";
import { settingsStore } from "@/core/SettingsStore";
import { gameState } from "@/core/GameState";
import { EventBus, Events } from "@/utils/EventBus";

const MOVE_OFFSETS = {
  [Direction.LEFT]: { dx: -1, dy: 0 },
  [Direction.RIGHT]: { dx: 1, dy: 0 },
  [Direction.UP]: { dx: 0, dy: -1 },
  [Direction.DOWN]: { dx: 0, dy: 1 },
} as const;

/** The tile holding an anchor point (the anchor sits on the bottom edge of its tile). */
/** How far (px) off a lane a straight mover may be and still be slid into it when blocked (`assistIntoLane`). */
const LANE_ASSIST = 8;
const tileOf = (x: number, y: number) => ({ col: Math.floor(x / GAME_CONSTANTS.TILE_SIZE), row: Math.floor((y - 1) / GAME_CONSTANTS.TILE_SIZE) });

export class MovementSystem extends System {
  public priority = 300;
  private spatialSystem: SpatialSystem;
  private lastPlayerGridX: number = -1;
  private lastPlayerGridY: number = -1;

  constructor(spatialSystem: SpatialSystem) {
    super();
    this.spatialSystem = spatialSystem;

    this.onMovementModeChanged = this.onMovementModeChanged.bind(this);
    EventBus.on(Events.MOVEMENT_MODE_CHANGED, this.onMovementModeChanged);
  }

  public destroy(_world: World): void {
    EventBus.off(Events.MOVEMENT_MODE_CHANGED, this.onMovementModeChanged);
  }

  private onMovementModeChanged(isTileBased: boolean): void {
    if (!isTileBased) return;
    // When switching to tile-based, snap player position if needed
    const pos = gameState.playerPosition;
    const tileSize = GAME_CONSTANTS.TILE_SIZE;
    const gridX = Math.round((pos.worldX - tileSize / 2) / tileSize);
    const targetX = gridX * tileSize + tileSize / 2;
    const targetY = Math.round(pos.worldY / tileSize) * tileSize;
    gameState.updatePlayerPosition(targetX, targetY, gridX, Math.floor((targetY - 1) / tileSize), pos.direction);
  }

  public update(world: World, delta: number): void {
    const isTileBased = settingsStore.tileBasedMovement;
    // A bump lasts one frame: it is set again for as long as the walker keeps pushing.
    for (const [, grid] of world.view(GridMovementComponent)) grid.bumped = null;
    for (const [, free] of world.view(FreeMovementComponent)) free.bumped = null;

    // Grid movement runs in tile mode for everyone. In free mode it still runs for entities that have
    // no free movement (NPCs) and for entities walking a move route (the route needs tile steps).
    for (const [entity, transform, grid] of world.view(TransformComponent, GridMovementComponent)) {
      // A body a platform carries does not walk until the platform stops (PlatformSystem moves it).
      if (world.hasComponent(entity, CarriedComponent)) continue;
      const routed = this.isRouted(world, entity);
      if (isTileBased || routed || !world.hasComponent(entity, FreeMovementComponent)) {
        this.updateGridMovement(entity, transform, grid, delta, world, routed);
      }
    }

    if (!isTileBased) {
      for (const [entity, transform, free] of world.view(TransformComponent, FreeMovementComponent)) {
        if (this.isRouted(world, entity) || world.hasComponent(entity, CarriedComponent)) continue;
        this.updateFreeMovement(entity, transform, free, delta, world);
      }
    }
  }

  private isRouted(world: World, entity: Entity): boolean {
    return world.getComponent(entity, MoveRouteComponent)?.active ?? false;
  }

  private updateGridMovement(
    entity: Entity,
    transform: TransformComponent,
    grid: GridMovementComponent,
    delta: number,
    world: World,
    routed: boolean = false
  ): void {
    const isPlayer = world.hasComponent(entity, PlayerControlComponent);
    // A running event locks player input, but must still be able to walk its own move routes (and an NPC that moves
    // during events keeps walking).
    const isLocked = gameState.isInputLocked && !routed && !grid.duringEvents;

    if (grid.isMoving) {
      const speed = grid.movementType === MovementType.RUN ? grid.speed * RUN_SPEED_MULTIPLIER : grid.speed;
      const stepDist = speed * (delta / 1000);
      grid.progress += stepDist / GAME_CONSTANTS.TILE_SIZE;

      if (grid.progress >= 1) {
        // How far this frame went past the tile edge (in tiles). A chained step starts with it, so a held key walks at
        // an even pace instead of losing a little at every tile.
        const carry = Math.min(grid.progress - 1, 0.99);
        grid.progress = 1;
        transform.x = grid.targetX;
        transform.y = grid.targetY;
        grid.isMoving = false;

        if (isPlayer) {
          this.syncPlayerGameState(transform.x, transform.y, grid.direction);
        }

        // Check if we should seamlessly chain into the next step
        if (grid.pendingDirection && !isLocked) {
          grid.direction = grid.pendingDirection;
          this.tryStartGridStep(entity, transform, grid, grid.direction, world);
          if (grid.isMoving && carry > 0) {
            grid.progress = carry;
            transform.x = grid.startX + (grid.targetX - grid.startX) * carry;
            transform.y = grid.startY + (grid.targetY - grid.startY) * carry;
          }
        }
      } else {
        transform.x = grid.startX + (grid.targetX - grid.startX) * grid.progress;
        transform.y = grid.startY + (grid.targetY - grid.startY) * grid.progress;
      }
    } else {
      if (grid.pendingDirection && !isLocked) {
        if (grid.direction !== grid.pendingDirection) {
          grid.direction = grid.pendingDirection;
          if (isPlayer) {
            this.syncPlayerGameState(transform.x, transform.y, grid.direction);
          }
        }

        if (grid.holdDuration > grid.moveThreshold) {
          this.tryStartGridStep(entity, transform, grid, grid.direction, world);
        }
      }
    }
  }

  private tryStartGridStep(
    entity: Entity,
    transform: TransformComponent,
    grid: GridMovementComponent,
    direction: Direction,
    world: World
  ): void {
    const { TILE_SIZE } = GAME_CONSTANTS;
    const { dx, dy } = MOVE_OFFSETS[direction];

    // A platform goes through anything, but waits while someone steps on or off it (it carries who stands on it).
    const platform = world.getComponent(entity, PlatformComponent);
    if (platform) {
      grid.held = !startPlatformStep(world, entity, platform);
      if (grid.held) {
        grid.isMoving = false;
        return;
      }
      grid.isMoving = true;
      grid.startX = transform.x;
      grid.startY = transform.y;
      grid.targetX = transform.x + dx * TILE_SIZE;
      grid.targetY = transform.y + dy * TILE_SIZE;
      grid.progress = 0;
      return;
    }

    // Ensure alignment to tile grid before stepping
    this.snapTransformToGrid(transform, entity, world);

    const nextX = transform.x + dx * TILE_SIZE;
    const nextY = transform.y + dy * TILE_SIZE;

    if (
      this.spatialSystem.isWalkable(nextX, nextY, entity, world) &&
      !this.spatialSystem.stepBlocked(transform.x, transform.y, nextX, nextY, entity, world) &&
      !this.spatialSystem.characterBlocks(entity, nextX, nextY, world, transform.x, transform.y)
    ) {
      grid.isMoving = true;
      grid.startX = transform.x;
      grid.startY = transform.y;
      grid.targetX = nextX;
      grid.targetY = nextY;
      grid.progress = 0;
    } else {
      grid.isMoving = false;
      grid.bumped = tileOf(nextX, nextY);
    }
  }

  private updateFreeMovement(
    entity: Entity,
    transform: TransformComponent,
    free: FreeMovementComponent,
    delta: number,
    world: World
  ): void {
    const isPlayer = world.hasComponent(entity, PlayerControlComponent);
    const isLocked = gameState.isInputLocked;

    if (isLocked || (free.vx === 0 && free.vy === 0)) {
      free.isMoving = false;
      return;
    }

    free.isMoving = true;
    const speed = free.isRunning ? free.speed * RUN_SPEED_MULTIPLIER : free.speed;
    const dist = speed * (delta / 1000);

    const len = Math.hypot(free.vx, free.vy);
    const normX = free.vx / len;
    const normY = free.vy / len;

    const targetX = transform.x + normX * dist;
    const targetY = transform.y + normY * dist;

    let moved = false;

    // Sliding collision, one axis at a time: a blocked axis goes as far as it can (up to the wall or the other
    // character), so it stops right against what is in the way, not up to a frame's step short of it.
    if (normX !== 0) {
      const x = this.furthest(transform.x, targetX, (to) => this.spatialSystem.canMove(transform.x, transform.y, to, transform.y, 8, 4, entity, world));
      if (x !== transform.x) {
        transform.x = x;
        moved = true;
      }
    }
    if (normY !== 0) {
      const y = this.furthest(transform.y, targetY, (to) => this.spatialSystem.canMove(transform.x, transform.y, transform.x, to, 8, 4, entity, world));
      if (y !== transform.y) {
        transform.y = y;
        moved = true;
      }
    }

    // Corner assist: walking straight into a body or wall while a few pixels off the lane beside it, slide into the lane
    // (the tile-aligned row or column) when the way on is free there. Characters are whole tiles against bodies, so a
    // one-tile gap between two of them only lets a mover through exactly on the grid line.
    if (!moved && (normX === 0) !== (normY === 0)) {
      moved = this.assistIntoLane(entity, transform, normX, normY, dist, world);
    }

    if (moved && isPlayer) {
      this.syncPlayerGameState(transform.x, transform.y, free.direction);
    }
    if (!moved) {
      // What it walks against: a character in the way (bodies are whole tiles: it is a tile ahead) is bumped on its own
      // tile; anything else just past its feet (8 px wide, 4 px tall) in the way it faces.
      const { dx, dy } = MOVE_OFFSETS[free.direction];
      const other = this.spatialSystem.characterBlocker(entity, transform.x + dx, transform.y + dy, world, transform.x, transform.y);
      const at = other !== undefined ? world.getComponent(other, TransformComponent) : undefined;
      free.bumped = at ? tileOf(at.x, at.y) : tileOf(transform.x + dx * 10, transform.y + (dy > 0 ? 2 : dy < 0 ? -6 : 0));
    }
  }

  /**
   * Moves a blocked straight mover (one of `normX` / `normY` is 0) up to `dist` towards the tile-aligned lane across its way
   * when it is at most `LANE_ASSIST` pixels off it and the way on is free in the lane. Whether it moved.
   */
  private assistIntoLane(entity: Entity, transform: TransformComponent, normX: number, normY: number, dist: number, world: World): boolean {
    const tile = GAME_CONSTANTS.TILE_SIZE;
    const alongX = normX !== 0;
    // The lane: the anchor's tile-aligned value across the way it walks (x = col*32+16, y = (row+1)*32).
    const across = alongX ? transform.y : transform.x;
    const lane = alongX ? Math.round(across / tile) * tile : Math.round((across - tile / 2) / tile) * tile + tile / 2;
    const off = lane - across;
    if (off === 0 || Math.abs(off) > LANE_ASSIST) return false;
    const ahead = 1;
    const laneX = alongX ? transform.x + Math.sign(normX) * ahead : lane;
    const laneY = alongX ? lane : transform.y + Math.sign(normY) * ahead;
    const fromX = alongX ? transform.x : lane;
    const fromY = alongX ? lane : transform.y;
    // The way on must be free in the lane, and the slide into it too.
    if (!this.spatialSystem.canMove(fromX, fromY, laneX, laneY, 8, 4, entity, world)) return false;
    const step = Math.sign(off) * Math.min(Math.abs(off), dist);
    const toX = alongX ? transform.x : transform.x + step;
    const toY = alongX ? transform.y + step : transform.y;
    if (!this.spatialSystem.canMove(transform.x, transform.y, toX, toY, 8, 4, entity, world)) return false;
    transform.x = toX;
    transform.y = toY;
    return true;
  }

  /**
   * How far along from `from` towards `to` (one axis) a move may go: `to` when it is free, else the furthest free point
   * found by halving (to a few hundredths of a pixel); `from` when not even a sliver is free.
   */
  private furthest(from: number, to: number, free: (at: number) => boolean): number {
    if (free(to)) return to;
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 10; i++) {
      const mid = (lo + hi) / 2;
      if (free(from + (to - from) * mid)) lo = mid;
      else hi = mid;
    }
    return Math.abs(to - from) * lo < 0.05 ? from : from + (to - from) * lo;
  }

  public snapTransformToGrid(transform: TransformComponent, entity: Entity, world: World): void {
    // A free entity keeps its pixel position; it steps a whole tile from wherever it stands.
    if (transform.free) return;
    const tileSize = GAME_CONSTANTS.TILE_SIZE;
    const gridX = Math.round((transform.x - tileSize / 2) / tileSize);
    const targetX = gridX * tileSize + tileSize / 2;
    const targetY = Math.round(transform.y / tileSize) * tileSize;

    if (this.spatialSystem.isWalkable(targetX, targetY, entity, world) && !this.spatialSystem.characterBlocks(entity, targetX, targetY, world, transform.x, transform.y)) {
      transform.x = targetX;
      transform.y = targetY;
    } else {
      const currentGridX = Math.floor(transform.x / tileSize);
      const currentGridY = Math.floor((transform.y - 1) / tileSize);
      const fallbackX = currentGridX * tileSize + tileSize / 2;
      const fallbackY = (currentGridY + 1) * tileSize;
      if (this.spatialSystem.isWalkable(fallbackX, fallbackY, entity, world) && !this.spatialSystem.characterBlocks(entity, fallbackX, fallbackY, world, transform.x, transform.y)) {
        transform.x = fallbackX;
        transform.y = fallbackY;
      }
    }
  }

  private syncPlayerGameState(x: number, y: number, direction: Direction): void {
    const gridX = Math.floor(x / GAME_CONSTANTS.TILE_SIZE);
    const gridY = Math.floor((y - 1) / GAME_CONSTANTS.TILE_SIZE);

    if (gridX !== this.lastPlayerGridX || gridY !== this.lastPlayerGridY) {
      this.lastPlayerGridX = gridX;
      this.lastPlayerGridY = gridY;
      EventBus.emit(Events.PLAYER_MOVED, { x, y });
    }

    gameState.updatePlayerPosition(x, y, gridX, gridY, direction);
  }
}
