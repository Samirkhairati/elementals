import { RUN_SPEED_MULTIPLIER } from "@shared/engine/index.ts";
import { System } from "../System";
import type { World } from "../World";
import type { Entity } from "../Entity";
import { TransformComponent } from "../components/TransformComponent";
import { GridMovementComponent } from "../components/GridMovementComponent";
import { FreeMovementComponent } from "../components/FreeMovementComponent";
import { PlayerControlComponent } from "../components/PlayerControlComponent";
import { MoveRouteComponent } from "../components/MoveRouteComponent";
import { SpatialSystem, moverBox } from "./SpatialSystem";
import { ColliderComponent } from "../components/ColliderComponent";
import { SpriteComponent } from "../components/SpriteComponent";
import { AnimatorComponent } from "../components/AnimatorComponent";
import { HopComponent } from "../components/HopComponent";
import { slopeAt, slopeY, type MovementAt } from "@shared/tileMovement.ts";
import { climbWays, pastSide, traversalBox, type Side } from "@shared/engine/traversal.ts";
import type { ClimbWallProps } from "@shared/engine/types.ts";
import { BridgeComponent, ClimbWallComponent } from "../components/BridgeComponent";
import { bridgeOf, decksOf } from "../bridges";
import { playClip, stopClip } from "@/sprites/animatorOps";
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

/** How far (px) off a lane a straight mover may be and still be slid into it when blocked (`assistIntoLane`). */
const LANE_ASSIST = 8;

/** How far (px) a walker on a slope may shift to get past a wall's corner, and how much of each step it drifts (`slopeDrift`). */
const SLOPE_REACH = 20;
const SLOPE_DRIFT = 0.75;
/** How much (px) the next tile has to go up or down for a walker on flat ground to line up with the stairs that begin there. */
const SLOPE_MEETS = 8;
/** How much room (px) the stairs need there, away from the wall: less is only the edge of a slope showing past a wall. */
const SLOPE_ROOM = 4;
/** A hop over a ledge: how long it takes (a base and a part per pixel) and how high its arc is. */
const HOP_MS = 140;
const HOP_MS_PER_PX = 2.6;
const HOP_HEIGHT = 12;
/** How far around a free walker (px) the tests of a frame mostly reach. */
const NEAR = 4 * GAME_CONSTANTS.TILE_SIZE;
/** The furthest a ledge may reach (px): longer than this is no ledge to hop over. */
const MAX_LEDGE = 8 * GAME_CONSTANTS.TILE_SIZE;
/** The movement modes the ground gives a character: its `jump.*` and `climb.*` animation bindings play. */
const HOP_MODE = "jump";
const CLIMB_MODE = "climb";
/** The tile holding an anchor point (the anchor sits on the bottom edge of its tile). */
const tileOf = (x: number, y: number) => ({ col: Math.floor(x / GAME_CONSTANTS.TILE_SIZE), row: Math.floor((y - 1) / GAME_CONSTANTS.TILE_SIZE) });

const SIDE_OF: Record<Direction, Side> = { [Direction.LEFT]: "left", [Direction.RIGHT]: "right", [Direction.UP]: "top", [Direction.DOWN]: "bottom" };

/** What the player's climbs ask the game. */
export interface ClimbRules {
  /** Whether the switch a wall needs is on. */
  allowed(props: Readonly<ClimbWallProps>): boolean;
  /** The player tried a wall whose switch is off. */
  refused(wall: Entity, player: Entity, props: Readonly<ClimbWallProps>): void;
}

export class MovementSystem extends System {
  public priority = 300;
  /** Without them everyone climbs every wall. */
  public climbRules: ClimbRules | null = null;
  /** The wall each walker is pushing against that refused it: it is told once per push. */
  private readonly refused = new Map<Entity, Entity>();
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
    this.updateHops(world, delta);
    this.forgetRefused(world);

    // Grid movement runs in tile mode for everyone. In free mode it still runs for entities that have
    // no free movement (NPCs) and for entities walking a move route (the route needs tile steps).
    for (const [entity, transform, grid] of world.view(TransformComponent, GridMovementComponent)) {
      // A body a platform carries does not walk until the platform stops (PlatformSystem moves it).
      if (world.hasComponent(entity, CarriedComponent) || world.hasComponent(entity, HopComponent)) continue;
      const routed = this.isRouted(world, entity);
      if (isTileBased || routed || !world.hasComponent(entity, FreeMovementComponent)) {
        this.updateGridMovement(entity, transform, grid, delta, world, routed);
      }
    }

    if (!isTileBased) {
      for (const [entity, transform, free] of world.view(TransformComponent, FreeMovementComponent)) {
        if (this.isRouted(world, entity) || world.hasComponent(entity, CarriedComponent) || world.hasComponent(entity, HopComponent)) continue;
        if (free.vx === 0 && free.vy === 0) {
          free.isMoving = false;
          continue;
        }
        // everything the walk of a frame tests is looked up once (stopped by a wall it tests many places)
        const { x, y } = transform;
        this.spatialSystem.near(world, { left: x - NEAR, right: x + NEAR, top: y - NEAR, bottom: y + NEAR }, () => this.updateFreeMovement(entity, transform, free, delta, world));
      }
    }
    this.updateGroundModes(world);
  }

  // ── the ground's own movement (docs/traversal-plan.md): slopes, ledges, climbs ──

  /** The speed the ground under a character gives it (a slope's or a climb's), times its own. */
  private groundSpeed(world: World, entity: Entity, transform: TransformComponent): number {
    const ground = this.spatialSystem.movesOf(world, entity)?.(transform.x, transform.y - 1);
    return ground && ground.kind !== "ledge" ? (ground.speed ?? 1) : 1;
  }

  /** Which animations the ground asks for: in the air over a ledge, on a ladder or a wall. */
  private updateGroundModes(world: World): void {
    for (const [entity, transform, animator] of world.view(TransformComponent, AnimatorComponent)) {
      if (!world.hasComponent(entity, GridMovementComponent) && !world.hasComponent(entity, FreeMovementComponent)) continue;
      const climbing = this.spatialSystem.movesOf(world, entity)?.(transform.x, transform.y - 1)?.kind === "climb";
      animator.groundMode = world.getComponent(entity, HopComponent)?.mode ?? (climbing ? CLIMB_MODE : null);
      animator.groundFacing = animator.groundMode === CLIMB_MODE ? "up" : null;
    }
  }

  /** Hops over a ledge, off an open edge of the bridge it is on, or climbs a wall, whichever is ahead. Whether it did. */
  private tryCross(entity: Entity, transform: TransformComponent, direction: Direction, aheadX: number, aheadY: number, world: World, byTile: boolean): boolean {
    return (
      this.tryHop(entity, transform, direction, aheadX, aheadY, world, byTile) ||
      this.tryDrop(entity, transform, direction, aheadX, aheadY, world, byTile) ||
      this.tryClimb(entity, transform, direction, aheadX, aheadY, world, byTile, false)
    );
  }

  /** Jumps off the bridge it is on over an edge that is a Drop, to the tile past it. */
  private tryDrop(entity: Entity, transform: TransformComponent, direction: Direction, aheadX: number, aheadY: number, world: World, byTile: boolean): boolean {
    const on = bridgeOf(world, entity);
    const deck = on === null ? undefined : decksOf(world).find((d) => d.entity === on);
    const side = SIDE_OF[direction];
    if (!deck || deck.edges[side] !== "drop") return false;
    const over = side === "left" ? aheadX < deck.left : side === "right" ? aheadX > deck.right : side === "top" ? aheadY < deck.top : aheadY > deck.bottom;
    if (!over) return false;
    const to = pastSide(deck, side, transform);
    return this.cross(entity, transform, direction, to, world, byTile, HOP_MS + HOP_MS_PER_PX * Math.hypot(to.x - transform.x, to.y - transform.y), HOP_HEIGHT, HOP_MODE) !== null;
  }

  /** Climbs the wall at (aheadX, aheadY), when it is climbed that way and the place past it is free. Whether the climb started. */
  private tryClimb(entity: Entity, transform: TransformComponent, direction: Direction, aheadX: number, aheadY: number, world: World, byTile: boolean, pressed: boolean): boolean {
    if (direction !== Direction.UP && direction !== Direction.DOWN) return false;
    const up = direction === Direction.UP;
    const player = world.hasComponent(entity, PlayerControlComponent);
    for (const [wall, t, { props }] of world.view(TransformComponent, ClimbWallComponent)) {
      const box = traversalBox(props, t);
      if (aheadX < box.left || aheadX > box.right || aheadY <= box.top || aheadY > box.bottom) continue;
      if (!climbWays(props).includes(up ? "up" : "down") || bridgeOf(world, wall) !== bridgeOf(world, entity)) continue;
      if (player && props.start === "action" && !pressed) continue;
      if (player && this.climbRules && !this.climbRules.allowed(props)) {
        if (pressed || this.refused.get(entity) !== wall) this.climbRules.refused(wall, entity, props);
        this.refused.set(entity, wall);
        return false;
      }
      const to = pastSide(box, up ? "top" : "bottom", transform);
      const hop = this.cross(entity, transform, direction, to, world, byTile, (Math.abs(to.y - transform.y) / props.speed) * 1000, 0, CLIMB_MODE);
      if (!hop) return false;
      const animator = world.getComponent(entity, AnimatorComponent);
      if (props.clip && animator && animator.explicitClip === null && playClip(animator, props.clip, { then: "loop" })) hop.clip = props.clip;
      return true;
    }
    return false;
  }

  /** The action key in front of a wall that is climbed by pressing it. Whether the player climbs now. */
  public climbByAction(world: World, player: Entity): boolean {
    const transform = world.getComponent(player, TransformComponent);
    const grid = world.getComponent(player, GridMovementComponent);
    const free = world.getComponent(player, FreeMovementComponent);
    if (!transform || world.hasComponent(player, HopComponent)) return false;
    const byTile = settingsStore.tileBasedMovement || !free;
    if (byTile && grid?.isMoving) return false;
    const direction = byTile ? grid?.direction : free?.direction;
    if (direction !== Direction.UP && direction !== Direction.DOWN) return false;
    const box = moverBox(world.getComponent(player, ColliderComponent));
    const reach = GAME_CONSTANTS.TILE_SIZE / 2;
    // Tile by tile it looks at the tile ahead; walking freely, just past its body.
    const top = byTile ? transform.y - GAME_CONSTANTS.TILE_SIZE : transform.y + box.offsetY - box.height;
    const y = direction === Direction.UP ? top - reach : transform.y + (byTile ? 0 : box.offsetY) + reach;
    return this.tryClimb(player, transform, direction, transform.x, y, world, byTile, true);
  }

  /** Forgets the refused pushes that ended: the walker let go or turned away (not while a text holds it). */
  private forgetRefused(world: World): void {
    if (this.refused.size === 0 || gameState.isInputLocked) return;
    for (const entity of [...this.refused.keys()]) {
      const free = world.getComponent(entity, FreeMovementComponent);
      const pushing = settingsStore.tileBasedMovement || !free ? !!world.getComponent(entity, GridMovementComponent)?.pendingDirection : free.vx !== 0 || free.vy !== 0;
      if (!pushing) this.refused.delete(entity);
    }
  }

  /**
   * Hops over the ledge at (aheadX, aheadY) when it is one to hop off going `direction` and the place past it is free. The
   * landing is one tile past the ledge, whatever its height. Whether the hop started.
   */
  private tryHop(entity: Entity, transform: TransformComponent, direction: Direction, aheadX: number, aheadY: number, world: World, byTile: boolean): boolean {
    const { dx, dy } = MOVE_OFFSETS[direction];
    const moves = this.spatialSystem.movesOf(world, entity);
    const isLedge = (x: number, y: number) => {
      const m = moves?.(x, y);
      return m?.kind === "ledge" && m.hop === direction;
    };
    if (!isLedge(aheadX, aheadY)) return false;
    // Its far edge: cells are whole parts of 8 px.
    const cell = 8;
    let past = cell;
    while (past <= MAX_LEDGE && isLedge(aheadX + dx * past, aheadY + dy * past)) past += cell;
    if (past > MAX_LEDGE) return false;
    const edge = (v: number, d: number) => (d > 0 ? Math.floor(v / cell) : Math.ceil(v / cell)) * cell;
    const tile = GAME_CONSTANTS.TILE_SIZE;
    const toX = dx === 0 ? transform.x : edge(aheadX + dx * past, dx) + dx * (tile / 2);
    const toY = dy === 0 ? transform.y : edge(aheadY + dy * past, dy) + (dy > 0 ? tile : 0);
    const ms = HOP_MS + HOP_MS_PER_PX * Math.hypot(toX - transform.x, toY - transform.y);
    return this.cross(entity, transform, direction, { x: toX, y: toY }, world, byTile, ms, HOP_HEIGHT, HOP_MODE) !== null;
  }

  /** Starts going to `to` in one go, when one can stand there. null = something is in the way. */
  private cross(entity: Entity, transform: TransformComponent, direction: Direction, to: { x: number; y: number }, world: World, byTile: boolean, ms: number, height: number, mode: string): HopComponent | null {
    const { x: toX, y: toY } = to;
    if (this.spatialSystem.characterBlocks(entity, toX, toY, world)) return null;
    const box = moverBox(world.getComponent(entity, ColliderComponent));
    const free = byTile
      ? this.spatialSystem.isWalkable(toX, toY, entity, world)
      : this.spatialSystem.canMoveTo(toX + box.offsetX, toY + box.offsetY, box.halfW, box.height, entity, world);
    if (!free) return null;

    const hop = world.addComponent(entity, new HopComponent(transform.x, transform.y, toX, toY, ms, height, mode));
    // It counts as a step to the landing: a Move Route waits for it, other characters keep off the landing.
    const grid = world.getComponent(entity, GridMovementComponent);
    if (grid) Object.assign(grid, { isMoving: true, startX: transform.x, startY: transform.y, targetX: toX, targetY: toY, progress: 0, direction });
    const walker = world.getComponent(entity, FreeMovementComponent);
    if (walker) walker.isMoving = true;
    return hop;
  }

  /** Moves everyone in the air (or on a wall) on; one that was moved away meanwhile (a warp) lands where it is. */
  private updateHops(world: World, delta: number): void {
    for (const [entity, transform, hop] of [...world.view(TransformComponent, HopComponent)]) {
      const sprite = world.getComponent(entity, SpriteComponent);
      const moved = transform.x !== hop.lastX || transform.y !== hop.lastY;
      hop.elapsed += delta;
      const t = moved ? 1 : Math.min(1, hop.elapsed / hop.ms);
      if (!moved) {
        transform.x = hop.lastX = hop.fromX + (hop.toX - hop.fromX) * t;
        transform.y = hop.lastY = hop.fromY + (hop.toY - hop.fromY) * t;
      }
      if (sprite) sprite.lift = 4 * hop.height * t * (1 - t);
      const grid = world.getComponent(entity, GridMovementComponent);
      if (grid && !moved) grid.progress = t;
      if (!moved && world.hasComponent(entity, PlayerControlComponent)) this.syncPlayerGameState(transform.x, transform.y, grid?.direction ?? gameState.playerPosition.direction);
      if (t < 1) continue;
      if (grid) grid.isMoving = false;
      const walker = world.getComponent(entity, FreeMovementComponent);
      if (walker) walker.isMoving = false;
      const animator = world.getComponent(entity, AnimatorComponent);
      if (hop.clip && animator?.explicitClip === hop.clip) stopClip(animator);
      world.removeComponent(entity, HopComponent);
    }
  }

  /** Whether the map has anything to hop off or climb. */
  private canCross(world: World): boolean {
    return this.spatialSystem.tileMoves !== null || world.query(BridgeComponent).length > 0 || world.query(ClimbWallComponent).length > 0;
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
      const stepDist = speed * this.groundSpeed(world, entity, transform) * (delta / 1000);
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
            this.placeOnStep(world, entity, transform, grid);
          }
        }
      } else {
        this.placeOnStep(world, entity, transform, grid);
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

  /** Where a step has got to: on the straight line, or along the slopes a sideways step goes over. */
  private placeOnStep(world: World, entity: Entity, transform: TransformComponent, grid: GridMovementComponent): void {
    transform.x = grid.startX + (grid.targetX - grid.startX) * grid.progress;
    const at = this.spatialSystem.movesOf(world, entity);
    const sloped = at !== null && grid.startX !== grid.targetX && grid.startY !== grid.targetY;
    transform.y = sloped ? slopeY(at, grid.startX, grid.startY, transform.x) : grid.startY + (grid.targetY - grid.startY) * grid.progress;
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
    // A sideways step goes up or down the slopes on its way.
    const moves = this.spatialSystem.movesOf(world, entity);
    const nextY = moves && dx !== 0 ? slopeY(moves, transform.x, transform.y, nextX) : transform.y + dy * TILE_SIZE;

    if (
      !this.spatialSystem.edgeStops(entity, transform.x, transform.y, nextX, nextY, world) &&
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
    } else if (!this.tryCross(entity, transform, direction, nextX, nextY - TILE_SIZE / 2, world, true)) {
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
    const dist = speed * this.groundSpeed(world, entity, transform) * (delta / 1000);

    const len = Math.hypot(free.vx, free.vy);
    const normX = free.vx / len;
    const normY = free.vy / len;

    // Walking sideways on a slope goes along it: as far as on flat ground, up or down as well as sideways.
    const moves = normX !== 0 ? this.spatialSystem.movesOf(world, entity) : null;
    const slope = moves && slopeAt(moves, transform.x + Math.sign(normX) * 0.5, transform.y);
    const targetX = transform.x + (normX * dist) / (slope ? Math.hypot(1, slope.rise / 32) : 1);
    const targetY = transform.y + normY * dist;

    let moved = false;
    const fromX = transform.x;
    const fromY = transform.y;

    // Sliding collision, one axis at a time: a blocked axis goes as far as it can (up to the wall or the other
    // character), so it stops right against what is in the way, not up to a frame's step short of it.
    const sign = Math.sign(normX);
    const onSlope = moves !== null && (slopeY(moves, transform.x, transform.y, targetX) !== transform.y || this.meetsSlope(entity, moves, transform, sign, world));
    if (onSlope) {
      moved = this.walkSlope(entity, transform, targetX, world);
    } else if (normX !== 0) {
      const x = this.furthest(transform.x, targetX, (to) => this.spatialSystem.canMoveBody(entity, transform.x, transform.y, to, transform.y, world));
      if (x !== transform.x) {
        transform.x = x;
        moved = true;
      }
    }
    if (normY !== 0) {
      // Along a slope, only as near to a wall beside it as the way on stays clear: pushed right against one that goes in steps,
      // it would be caught at the next of them. The same right before stairs: pushed off their line, it would only drift back.
      const along = onSlope || (moves !== null && sign !== 0 && this.slopeAhead(moves, transform, sign, 0, -Math.sign(normY)));
      const keepClear = along && moves !== null && this.slopeClear(entity, moves, transform.x, transform.y, sign, world);
      const towardWall = along && moves !== null && !keepClear && this.slopeDrift(entity, moves, transform.x, transform.y, sign, world) * normY < 0;
      const y = towardWall
        ? transform.y
        : this.furthest(
            transform.y,
            transform.y + (targetY - fromY),
            (to) =>
              this.spatialSystem.canMoveBody(entity, transform.x, transform.y, transform.x, to, world) &&
              (!keepClear || this.slopeClear(entity, moves!, transform.x, to, sign, world))
          );
      if (y !== transform.y) {
        transform.y = y;
        moved = true;
      }
    }

    // A ledge, an open edge of a bridge or a climbable wall it walks into the way it faces: over it.
    if (this.canCross(world)) {
      const { dx, dy } = MOVE_OFFSETS[free.direction];
      const stopped = dx !== 0 ? transform.x === fromX && normX * dx > 0 : transform.y === fromY && normY * dy > 0;
      const box = moverBox(world.getComponent(entity, ColliderComponent));
      const x = transform.x + box.offsetX + dx * (box.halfW + 2);
      const feet = transform.y + box.offsetY;
      // Down: past the anchor too, which is where a deck ends (a body may end a little above it).
      const y = dy > 0 ? Math.max(feet, transform.y) + 2 : dy < 0 ? feet - box.height - 2 : feet - 1;
      if (stopped && this.tryCross(entity, transform, free.direction, x, y, world, false)) return;
    }

    // Corner assist: walking straight into a body or wall while a few pixels off the lane beside it, slide into the lane
    // (the tile-aligned row or column) when the way on is free there: a gap just as wide as the body only lets a mover
    // through exactly on the grid line.
    if (!moved && (normX === 0) !== (normY === 0)) {
      moved = this.assistIntoLane(entity, transform, normX, normY, dist, world);
    }

    if (moved && isPlayer) {
      this.syncPlayerGameState(transform.x, transform.y, free.direction);
    }
    if (!moved) {
      // What it walks against: a character or a solid body in the way is bumped on its own tile; anything else (a wall)
      // just past its feet in the way it faces.
      const { dx, dy } = MOVE_OFFSETS[free.direction];
      const other = this.spatialSystem.characterBlocker(entity, transform.x + dx, transform.y + dy, world, transform.x, transform.y);
      const at = other !== undefined ? world.getComponent(other, TransformComponent) : undefined;
      free.bumped = at ? tileOf(at.x, at.y) : tileOf(transform.x + dx * 10, transform.y + (dy > 0 ? 2 : dy < 0 ? -6 : 0));
    }
  }

  /**
   * Walks along the slopes toward `targetX`, as far as nothing is in the way. The walls of a staircase run along it in steps:
   * when a corner of one comes up, a walker drifts off it on the way (`slopeDrift`), and one right against it slides past it, so
   * nobody is caught at the steps or zigzags along them. Whether it moved.
   */
  private walkSlope(entity: Entity, transform: TransformComponent, targetX: number, world: World): boolean {
    const moves = this.spatialSystem.movesOf(world, entity);
    if (!moves) return false;
    const { x: fromX, y: fromY } = transform;
    const dist = Math.abs(targetX - fromX);
    const off = this.slopeDrift(entity, moves, fromX, fromY, Math.sign(targetX - fromX), world);
    const drift = Math.sign(off) * Math.min(Math.abs(off), dist * SLOPE_DRIFT);
    const heightAt = (x: number) => slopeY(moves, fromX, fromY, x) + (drift * Math.abs(x - fromX)) / dist;
    const free = (to: number, toY: number) => this.spatialSystem.canMoveBody(entity, fromX, fromY, to, toY, world);
    if (off !== 0 && !free(targetX, heightAt(targetX))) {
      // right against a wall the slope leads into: along it, shifted just as much more as the whole step needs
      const most = Math.sign(off) * 2 * dist;
      const toY = heightAt(targetX);
      if (free(targetX, toY + most)) {
        transform.x = targetX;
        transform.y = this.furthest(toY + most, toY, (to) => free(targetX, to));
        return true;
      }
    }
    const x = this.furthest(fromX, targetX, (to) => free(to, heightAt(to)));
    if (x !== fromX) {
      transform.x = x;
      transform.y = heightAt(x);
      return true;
    }
    if (off === 0) return false;
    const y = this.furthest(fromY, fromY + Math.sign(off) * Math.min(Math.abs(off), dist), (to) => this.spatialSystem.canMoveBody(entity, fromX, fromY, fromX, to, world));
    if (y === fromY) return false;
    transform.y = y;
    return true;
  }

  /** Whether a staircase begins within the next tile, but a wall beside it is in the way from this height: the time to drift clear of it. */
  private meetsSlope(entity: Entity, moves: MovementAt, { x, y }: TransformComponent, sign: number, world: World): boolean {
    if (sign === 0) return false;
    if (![0, 8, -8, 16, -16].some((off) => this.slopeAhead(moves, { x, y }, sign, off))) return false;
    const off = this.slopeDrift(entity, moves, x, y, sign, world);
    return off !== 0 && this.slopeAhead(moves, { x, y }, sign, off, Math.sign(off));
  }

  /** Whether stairs lie within the next tile at `off` px up or down from the walker; with `away` (1 / -1) also a little further that way. */
  private slopeAhead(moves: MovementAt, { x, y }: { x: number; y: number }, sign: number, off: number, away = 0): boolean {
    const climbs = (from: number) => Math.abs(slopeY(moves, x, from, x + sign * GAME_CONSTANTS.TILE_SIZE) - from) >= SLOPE_MEETS;
    return climbs(y + off) && (away === 0 || climbs(y + off + away * SLOPE_ROOM));
  }

  /** Whether the way along the slope from (x, y) is clear of walls for a tile. Characters do not count: those are bumped, not walked around. */
  private slopeClear(entity: Entity, moves: MovementAt, x: number, y: number, sign: number, world: World): boolean {
    return this.slopeBlock(entity, moves, x, y, sign, world) === -1;
  }

  /**
   * Which point of the way along the slope from (x, y) a wall is in the way of (-1 = none within a tile). `likely` is looked at
   * first: ways close to each other are mostly stopped at the same point.
   */
  private slopeBlock(entity: Entity, moves: MovementAt, x: number, y: number, sign: number, world: World, likely = -1): number {
    const free = (toX: number, toY: number) =>
      this.spatialSystem.canMoveBody(entity, x, y, toX, toY, world) || this.spatialSystem.characterBlocks(entity, toX, toY, world, x, y);
    // points on a grid of the map, not counted from the walker: what is clear does not change from frame to frame on the way
    const first = sign > 0 ? Math.floor(x / 2) + 1 : Math.ceil(x / 2) - 1;
    const pointX = (i: number) => (i < 0 ? x : (first + sign * i) * 2);
    // across first and up or down first: a wall's corner between two points counts as well
    const clear = (i: number, wasY: number, toY: number) => free(pointX(i), wasY) && free(pointX(i - 1), toY);
    if (likely >= 0 && !clear(likely, slopeY(moves, x, y, pointX(likely - 1)), slopeY(moves, x, y, pointX(likely)))) return likely;
    let wasY = y;
    for (let i = 0; i < GAME_CONSTANTS.TILE_SIZE / 2; i++) {
      const toY = slopeY(moves, x, y, pointX(i));
      if (!clear(i, wasY, toY)) return i;
      wasY = toY;
    }
    return -1;
  }

  /**
   * How far (px, up or down) the way along the slope has to shift to be clear of the walls of the next tile; 0 = it is clear,
   * or no shift up to `SLOPE_REACH` helps.
   */
  private slopeDrift(entity: Entity, moves: MovementAt, x: number, y: number, sign: number, world: World): number {
    let blocked = -1;
    const clear = (off: number) => {
      const at = this.slopeBlock(entity, moves, x, y + off, sign, world, blocked);
      if (at !== -1) blocked = at;
      return at === -1;
    };
    if (clear(0)) return 0;
    for (let off = 1; off <= SLOPE_REACH; off++) {
      for (const side of [1, -1]) {
        if (!this.spatialSystem.canMoveBody(entity, x, y, x, y + off * side, world) || !clear(off * side)) continue;
        // no further than it has to: a whole pixel too far shows as a twitch when walking right along a wall
        let near = off - 1;
        let far = off;
        for (let i = 0; i < 5; i++) {
          const mid = (near + far) / 2;
          if (clear(mid * side)) far = mid;
          else near = mid;
        }
        return far * side;
      }
    }
    return 0;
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
    if (!this.spatialSystem.canMoveBody(entity, fromX, fromY, laneX, laneY, world)) return false;
    const step = Math.sign(off) * Math.min(Math.abs(off), dist);
    const toX = alongX ? transform.x : transform.x + step;
    const toY = alongX ? transform.y + step : transform.y;
    if (!this.spatialSystem.canMoveBody(entity, transform.x, transform.y, toX, toY, world)) return false;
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
    // Between two rows on a slope: the steps off it end on one.
    if (this.spatialSystem.tileMoves && slopeAt(this.spatialSystem.tileMoves, transform.x, transform.y)) return;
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
