// The entities of a connected map while the player is still on this side of the edge (docs/game-runtime.md "Connected maps"): in a
// world of their own at the map's offset, they stand where they start, look as their event state says (an opened chest is open)
// and play their idle animation. Nothing of them runs: no events, scripts, walking about; that starts when the player crosses.
import type { Scene } from "phaser";
import type { Entity } from "@/ecs/Entity";
import { ColliderComponent } from "@/ecs/components/ColliderComponent";
import { TransformComponent } from "@/ecs/components/TransformComponent";
import type { YSortField } from "@/ecs/depth";
import { legacyInteractableEntities } from "@/ecs/legacyInteractables";
import { hydrateMapEntities } from "@/ecs/spawner";
import { AnimationSystem } from "@/ecs/systems/AnimationSystem";
import { ParentFollowSystem } from "@/ecs/systems/ParentFollowSystem";
import { RenderBridgeSystem } from "@/ecs/systems/RenderBridgeSystem";
import { World } from "@/ecs/World";
import { AttachedImagesSystem } from "./attachedImages";
import type { ImageLayerRenderer } from "./imageLayers";

/** Chooses the event states of a world's entities (EventRuntime.statesOf). */
export interface StateSource {
  refreshAll(): unknown;
}

/** A map's pictures as the light reads them. */
export const shadowPicturesOf = (layers: ImageLayerRenderer) => layers.items.map(({ image, def }) => ({ image: image as unknown as Phaser.GameObjects.Image, parent: def.parent }));

export class StillMap {
  readonly key: string;
  readonly world = new World();
  private readonly pictures: ImageLayerRenderer;
  private readonly bridge: RenderBridgeSystem;
  private readonly states: StateSource;

  constructor(scene: Scene, key: string, raw: unknown, options: { x: number; y: number; pictures: ImageLayerRenderer; ySort: YSortField; states: (world: World) => StateSource }) {
    this.key = key;
    this.pictures = options.pictures;
    const own = (raw as { entities?: unknown } | null)?.entities;
    hydrateMapEntities(this.world, [...(Array.isArray(own) ? own : []), ...legacyInteractableEntities(raw)]);
    for (const [, t] of this.world.view(TransformComponent)) {
      t.x += options.x;
      t.y += options.y;
    }
    this.bridge = new RenderBridgeSystem(scene, options.ySort);
    for (const system of [
      new ParentFollowSystem(),
      new AnimationSystem(),
      this.bridge,
      new AttachedImagesSystem({ items: () => this.pictures.items, spriteDepth: (e) => this.bridge.getSprite(e)?.depth, sortDepth: (d, y, box) => options.ySort.entityDepth(d, y, box) }),
    ]) {
      this.world.addSystem(system);
    }
    this.states = options.states(this.world);
    this.refresh();
    this.update(0);
  }

  /** A switch or a variable changed: they look as they do now. */
  refresh(): void {
    this.states.refreshAll();
  }

  update(delta: number): void {
    this.world.update(delta);
  }

  /** Whether something solid stands on a point (the anchor of whoever wants to step there). */
  blocks(x: number, y: number): boolean {
    return this.world.view(TransformComponent, ColliderComponent).some(([, t, c]) => {
      if (!c.isSolid) return false;
      const bottom = t.y + c.offsetY;
      return Math.abs(x - t.x - c.offsetX) < c.width / 2 && y - 1 > bottom - c.height && y - 1 < bottom;
    });
  }

  /** What its shadows are drawn from (lighting/MapLighting.ts). */
  readonly drawn = {
    spriteOf: (entity: Entity) => this.bridge.getSprite(entity),
    pictures: () => shadowPicturesOf(this.pictures),
  };

  destroy(): void {
    this.world.destroy();
  }
}
