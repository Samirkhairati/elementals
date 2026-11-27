import { System } from "../System";
import type { World } from "../World";
import type { Entity } from "../Entity";
import { TransformComponent } from "../components/TransformComponent";
import { GridMovementComponent } from "../components/GridMovementComponent";
import { FreeMovementComponent } from "../components/FreeMovementComponent";
import { PlayerControlComponent } from "../components/PlayerControlComponent";
import { AreaComponent } from "../components/AreaComponent";
import { CarriedComponent, PlatformComponent } from "../components/PlatformComponent";
import { GAME_CONSTANTS } from "@/constants/game";
import { gameState } from "@/core/GameState";
import { areaCovers, tileOfAnchor, type Tile } from "@/events/footprint";

/** Whether the platform covers the tile: its Areas (any of them), or its own tile without an Area. */
export function platformCovers(world: World, platform: Entity, tile: Tile): boolean {
  const t = world.getComponent(platform, TransformComponent);
  if (!t) return false;
  const area = world.getComponent(platform, AreaComponent);
  if (area) return areaCovers(area, t, "", tile);
  const own = tileOfAnchor(t.x, t.y);
  return own.col === tile.col && own.row === tile.row;
}

/** The bodies that walk (the player, NPCs), never a platform. */
function walkers(world: World): Entity[] {
  const out = new Set<Entity>();
  for (const e of world.query(GridMovementComponent)) out.add(e);
  for (const e of world.query(FreeMovementComponent)) out.add(e);
  return [...out].filter((e) => !world.hasComponent(e, PlatformComponent) && world.hasComponent(e, TransformComponent));
}

/**
 * Called by the MovementSystem when a platform is about to take a step. It waits (false) while someone is stepping
 * onto, off or across its tiles, so nobody is left halfway; else the bodies standing on it become its riders (when it
 * starts from rest) and it may go (true).
 */
export function startPlatformStep(world: World, platform: Entity, comp: PlatformComponent): boolean {
  const pt = world.getComponent(platform, TransformComponent);
  if (!pt) return false;
  const standing: Entity[] = [];
  for (const body of walkers(world)) {
    if (comp.riders.has(body)) continue;
    const t = world.getComponent(body, TransformComponent)!;
    const grid = world.getComponent(body, GridMovementComponent);
    if (grid?.isMoving) {
      if (platformCovers(world, platform, tileOfAnchor(grid.startX, grid.startY)) || platformCovers(world, platform, tileOfAnchor(grid.targetX, grid.targetY))) return false;
      continue;
    }
    if (platformCovers(world, platform, tileOfAnchor(t.x, t.y))) standing.push(body);
  }
  for (const body of standing) {
    const t = world.getComponent(body, TransformComponent)!;
    comp.riders.set(body, { dx: t.x - pt.x, dy: t.y - pt.y });
    world.addComponent(body, new CarriedComponent(platform));
    const free = world.getComponent(body, FreeMovementComponent);
    if (free) free.isMoving = false;
  }
  return true;
}

/**
 * Keeps the riders on their platform: after the movement of the frame each rider stands where it stood on it, and when
 * the platform has stopped they are let go (they can walk again; the player's position is told to the game state).
 * Priority 310: after the MovementSystem (300), before entities inside entities follow theirs (320).
 */
export class PlatformSystem extends System {
  public priority = 310;

  public update(world: World, _delta: number): void {
    for (const [platform, t, comp] of world.view(TransformComponent, PlatformComponent)) {
      if (comp.riders.size === 0) continue;
      const moving = world.getComponent(platform, GridMovementComponent)?.isMoving ?? false;
      for (const [rider, at] of comp.riders) {
        const rt = world.getComponent(rider, TransformComponent);
        if (!rt || !world.isAlive(rider)) {
          comp.riders.delete(rider);
          continue;
        }
        rt.x = t.x + at.dx;
        rt.y = t.y + at.dy;
        if (moving) continue;
        comp.riders.delete(rider);
        world.removeComponent(rider, CarriedComponent);
        const grid = world.getComponent(rider, GridMovementComponent);
        if (world.hasComponent(rider, PlayerControlComponent)) {
          const tile = GAME_CONSTANTS.TILE_SIZE;
          gameState.updatePlayerPosition(rt.x, rt.y, Math.floor(rt.x / tile), Math.floor((rt.y - 1) / tile), grid?.direction ?? gameState.playerPosition.direction);
        }
      }
    }
  }

  public onEntityDestroyed(world: World, entity: Entity): void {
    const comp = world.getComponent(entity, PlatformComponent);
    if (comp) for (const rider of comp.riders.keys()) world.removeComponent(rider, CarriedComponent);
  }
}
