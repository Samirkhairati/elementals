import { System } from "../System";
import type { World } from "../World";
import type { Entity } from "../Entity";
import { EmoteComponent } from "../components/EmoteComponent";

/** Draws the bubbles (the game's Phaser view; tests leave it out). `age` is 0 when it appears, 1 when it goes. */
export interface EmoteView {
  show(entity: Entity, text: string, age: number): void;
  hide(entity: Entity): void;
  destroy?(): void;
}

/**
 * Emote bubbles: counts down each one (game time, so a paused game keeps them), takes it away when its time is up and
 * keeps the view in step. Runs after the render bridge, so the bubble follows the sprite of this frame.
 */
export class EmoteSystem extends System {
  public priority = 1010;
  private readonly view: EmoteView | null;
  private readonly shown = new Set<Entity>();

  constructor(view: EmoteView | null = null) {
    super();
    this.view = view;
  }

  public update(world: World, delta: number): void {
    const seen = new Set<Entity>();
    for (const [entity, emote] of world.view(EmoteComponent)) {
      emote.remaining -= delta;
      if (emote.remaining <= 0) {
        world.removeComponent(entity, EmoteComponent);
        continue;
      }
      seen.add(entity);
      this.shown.add(entity);
      this.view?.show(entity, emote.text, 1 - emote.remaining / emote.duration);
    }
    for (const entity of [...this.shown]) {
      if (seen.has(entity)) continue;
      this.shown.delete(entity);
      this.view?.hide(entity);
    }
  }

  public onEntityDestroyed(_world: World, entity: Entity): void {
    if (this.shown.delete(entity)) this.view?.hide(entity);
  }

  public destroy(): void {
    this.view?.destroy?.();
  }
}
