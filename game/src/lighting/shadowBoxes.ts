// The Shadow Bodies of the running map, as boxes on the ground.
import { ShadowBodyComponent } from "@/ecs/components/ShadowBodyComponent";
import { TransformComponent } from "@/ecs/components/TransformComponent";
import { decksOf, decksOver, shadowCutOf } from "@/ecs/bridges";
import { entityShown } from "@/ecs/systems/ParentFollowSystem";
import type { Entity } from "@/ecs/Entity";
import type { World } from "@/ecs/World";
import type { LightBox } from "@shared/light/frame.ts";
import { placeOf } from "./lights";
import { shadowBox, shadowOval, type ShadowOval } from "@shared/engine/shadowBody.ts";

/** Whether something is there to throw a shadow: shown, and not under a bridge (its shadow would lie on the deck; outlines are cut instead, `shadowCutOf`). */
export function inTheLight(world: World): (entity: Entity, at: { x: number; y: number }) => boolean {
  const decks = decksOf(world);
  return (entity, at) => entityShown(world, entity) && decksOver(world, decks, entity, at).length === 0;
}

/** The bodies of the world, where they stand now; one whose sprite (or parent) is hidden has no shadow. */
export function shadowBoxesOf(world: World, map = ""): LightBox[] {
  const lit = inTheLight(world);
  const decks = decksOf(world);
  return world
    .view(TransformComponent, ShadowBodyComponent)
    .filter(([entity, transform, body]) => body.props.shape === "block" && lit(entity, transform))
    .map(([entity, transform, body]) => {
      const cut = shadowCutOf(world, decks, entity, transform);
      return { ...shadowBox(body.props, transform.x, transform.y), node: placeOf(world, entity, map), ...(cut ? { cut } : {}) };
    });
}

/** The soft spots under things (`shape: "oval"`), where they are now. */
export function shadowOvalsOf(world: World): ShadowOval[] {
  const lit = inTheLight(world);
  return world
    .view(TransformComponent, ShadowBodyComponent)
    .filter(([entity, transform, body]) => body.props.shape === "oval" && lit(entity, transform))
    .map(([, transform, body]) => shadowOval(body.props, transform.x, transform.y));
}
