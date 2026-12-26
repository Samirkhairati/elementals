// The Shadow Bodies of the running map, as boxes on the ground.
import { ShadowBodyComponent } from "@/ecs/components/ShadowBodyComponent";
import { TransformComponent } from "@/ecs/components/TransformComponent";
import { entityShown } from "@/ecs/systems/ParentFollowSystem";
import type { World } from "@/ecs/World";
import type { LightBox } from "@shared/light/frame.ts";
import { placeOf } from "./lights";
import { shadowBox, shadowOval, type ShadowOval } from "@shared/engine/shadowBody.ts";

/** The bodies of the world, where they stand now; one whose sprite (or parent) is hidden has no shadow. */
export function shadowBoxesOf(world: World, map = ""): LightBox[] {
  return world
    .view(TransformComponent, ShadowBodyComponent)
    .filter(([entity, , body]) => body.props.shape === "block" && entityShown(world, entity))
    .map(([entity, transform, body]) => ({ ...shadowBox(body.props, transform.x, transform.y), node: placeOf(world, entity, map) }));
}

/** The soft spots under things (`shape: "oval"`), where they are now. */
export function shadowOvalsOf(world: World): ShadowOval[] {
  return world
    .view(TransformComponent, ShadowBodyComponent)
    .filter(([entity, , body]) => body.props.shape === "oval" && entityShown(world, entity))
    .map(([, transform, body]) => shadowOval(body.props, transform.x, transform.y));
}
