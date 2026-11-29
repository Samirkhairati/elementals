// The Skittish controller of the Ambience plugin (Movement › Controller › Skittish): an animal that runs a few tiles away
// when the player comes near, then rests. It drives the entity's grid movement the way the wander AI does (an intent the
// MovementSystem carries out), so collision, easing and animation are the engine's.
import { System } from "@/ecs/System";
import type { World } from "@/ecs/World";
import type { Entity } from "@/ecs/Entity";
import { TransformComponent } from "@/ecs/components/TransformComponent";
import { GridMovementComponent } from "@/ecs/components/GridMovementComponent";
import { PlayerControlComponent } from "@/ecs/components/PlayerControlComponent";
import { MoveRouteComponent } from "@/ecs/components/MoveRouteComponent";
import { Direction, MovementType } from "@/utils/Direction";
import { gameState } from "@/core/GameState";

const TILE = 32;

export class SkittishComponent {
  /** It runs when the player is this many tiles away or nearer (Chebyshev). */
  public range: number;
  /** Tiles it runs each time. */
  public distance: number;
  /** Milliseconds it rests before it can run again. */
  public rest: number;
  public stepsLeft = 0;
  public dir: Direction | null = null;
  public cooldown = 0;

  constructor(init: { range?: unknown; distance?: unknown; rest?: unknown }) {
    const n = (v: unknown, fallback: number, min: number, max: number) => (typeof v === "number" && Number.isFinite(v) ? Math.max(min, Math.min(max, Math.round(v))) : fallback);
    this.range = n(init.range, 2, 1, 12);
    this.distance = n(init.distance, 3, 1, 12);
    this.rest = n(init.rest, 600, 0, 60000);
  }
}

const OFFSETS: Record<Direction, { dx: number; dy: number }> = {
  [Direction.UP]: { dx: 0, dy: -1 },
  [Direction.DOWN]: { dx: 0, dy: 1 },
  [Direction.LEFT]: { dx: -1, dy: 0 },
  [Direction.RIGHT]: { dx: 1, dy: 0 },
};

/**
 * The directions to run from (`px`, `py`) when standing on (`x`, `y`), best first: straight away along the longer axis, away
 * along the other, then the two sideways ones (it never runs towards the player first). Pure.
 */
export function fleeDirections(x: number, y: number, px: number, py: number): Direction[] {
  const dx = x - px;
  const dy = y - py;
  const h = dx > 0 ? Direction.RIGHT : dx < 0 ? Direction.LEFT : null;
  const v = dy > 0 ? Direction.DOWN : dy < 0 ? Direction.UP : null;
  const first = Math.abs(dx) >= Math.abs(dy) ? [h, v] : [v, h];
  const out = first.filter((d): d is Direction => d !== null);
  for (const d of Math.abs(dx) >= Math.abs(dy) ? [Direction.UP, Direction.DOWN, Direction.LEFT, Direction.RIGHT] : [Direction.LEFT, Direction.RIGHT, Direction.UP, Direction.DOWN]) {
    // the way towards the player comes last
    const towards = (OFFSETS[d].dx !== 0 && Math.sign(OFFSETS[d].dx) === -Math.sign(dx)) || (OFFSETS[d].dy !== 0 && Math.sign(OFFSETS[d].dy) === -Math.sign(dy));
    if (!out.includes(d) && !towards) out.push(d);
  }
  return out;
}

const tileOf = (t: TransformComponent) => ({ col: Math.floor(t.x / TILE), row: Math.floor((t.y - 1) / TILE) });

/** Runs the Skittish entities (priority 250, beside the wander AI: after input, before movement). */
export class SkittishSystem extends System {
  public priority = 250;

  private readonly walkable: (col: number, row: number, mover: Entity) => boolean;

  constructor(walkable: (col: number, row: number, mover: Entity) => boolean) {
    super();
    this.walkable = walkable;
  }

  public update(world: World, delta: number): void {
    let player: TransformComponent | undefined;
    for (const [entity] of world.view(PlayerControlComponent)) player = world.getComponent(entity, TransformComponent);
    for (const [entity, transform, grid, sk] of world.view(TransformComponent, GridMovementComponent, SkittishComponent)) {
      if (world.hasComponent(entity, PlayerControlComponent) || world.getComponent(entity, MoveRouteComponent)?.active) continue;
      grid.pendingDirection = null;
      sk.cooldown = Math.max(0, sk.cooldown - delta);
      if (gameState.isInputLocked || grid.isMoving) continue;
      const here = tileOf(transform);
      if (sk.stepsLeft <= 0) {
        if (!player || sk.cooldown > 0) continue;
        const p = tileOf(player);
        if (Math.max(Math.abs(here.col - p.col), Math.abs(here.row - p.row)) > sk.range) continue;
        const dir = fleeDirections(here.col, here.row, p.col, p.row).find((d) => this.walkable(here.col + OFFSETS[d].dx, here.row + OFFSETS[d].dy, entity));
        if (dir === undefined) continue;
        sk.dir = dir;
        sk.stepsLeft = sk.distance;
        sk.cooldown = sk.rest;
      }
      const dir = sk.dir;
      if (dir === null || !this.walkable(here.col + OFFSETS[dir].dx, here.row + OFFSETS[dir].dy, entity)) {
        sk.stepsLeft = 0;
        continue;
      }
      sk.stepsLeft--;
      grid.movementType = MovementType.WALK;
      grid.pendingDirection = dir;
      grid.holdDuration = grid.moveThreshold + 1;
    }
  }
}
