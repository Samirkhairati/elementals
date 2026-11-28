import { System } from "@/ecs/System";
import type { World } from "@/ecs/World";
import type { Entity } from "@/ecs/Entity";

/** What the ScriptSystem hands its work to (the ScriptHost). */
export interface ScriptTicker {
  tick(dt: number): void;
  entityDestroyed(entity: Entity): void;
  destroy(): void;
}

/**
 * The scripts' place in the world's update: after movement, platforms and entities inside entities (300-320) and before the
 * TriggerSystem (350), so the scripts of entities that just appeared run before the events that start on the same frame
 * (On Activated, On Map Enter can call them). It starts those scripts, runs every `process`, and ends the script of an
 * entity that is destroyed (a map change destroys them all).
 */
export class ScriptSystem extends System {
  public priority = 340;

  private readonly host: ScriptTicker;

  constructor(host: ScriptTicker) {
    super();
    this.host = host;
  }

  public update(_world: World, delta: number): void {
    this.host.tick(delta);
  }

  public onEntityDestroyed(_world: World, entity: Entity): void {
    this.host.entityDestroyed(entity);
  }

  public destroy(): void {
    this.host.destroy();
  }
}
