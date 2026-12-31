import { System } from "../System";
import type { World } from "../World";
import type { Entity } from "../Entity";
import { LevelComponent } from "../components/BridgeComponent";
import { FreeMovementComponent } from "../components/FreeMovementComponent";
import { GridMovementComponent } from "../components/GridMovementComponent";
import { PlayerControlComponent } from "../components/PlayerControlComponent";
import { TransformComponent } from "../components/TransformComponent";
import { bridgeAfter, bridgeAround, bridgeAt, decksOf } from "../bridges";

/** Moved further than this (px) in one frame: it did not walk there. */
const JUMP = 64;

/**
 * Keeps which bridge every character is on (docs/engine-design.md "Bridges"), after it moved and before the triggers look. One
 * seen for the first time is on the bridge whose node it is in; the player, and whoever is put down somewhere (a warp), is on the
 * bridge that is there.
 */
export class BridgeSystem extends System {
  public priority = 325;

  public update(world: World, _delta: number): void {
    const decks = decksOf(world);
    if (decks.length === 0) return;
    const walkers = new Set<Entity>([...world.query(GridMovementComponent), ...world.query(FreeMovementComponent)]);
    for (const entity of walkers) {
      const t = world.getComponent(entity, TransformComponent);
      if (!t) continue;
      const level = world.getComponent(entity, LevelComponent);
      if (!level) {
        const on = bridgeAround(world, entity) ?? (world.hasComponent(entity, PlayerControlComponent) ? bridgeAt(decks, t) : null);
        world.addComponent(entity, new LevelComponent(on, t.x, t.y));
        continue;
      }
      if (t.x === level.lastX && t.y === level.lastY) continue;
      const from = { x: level.lastX, y: level.lastY };
      level.bridge = Math.hypot(t.x - from.x, t.y - from.y) > JUMP ? bridgeAt(decks, t) : bridgeAfter(decks, level.bridge, from, t);
      level.lastX = t.x;
      level.lastY = t.y;
    }
  }
}
