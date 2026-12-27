// The Light components of the running map: its sun (the first shown one) and the lamps that shine now.
import type { Entity } from "@/ecs/Entity";
import { EntityInfoComponent } from "@/ecs/components/EntityInfoComponent";
import { LightComponent } from "@/ecs/components/LightComponent";
import { ParentComponent } from "@/ecs/components/ParentComponent";
import { TransformComponent } from "@/ecs/components/TransformComponent";
import { entityShown } from "@/ecs/systems/ParentFollowSystem";
import type { World } from "@/ecs/World";
import type { LightProps } from "@shared/engine/types.ts";
import { lightIn } from "@shared/engine/light.ts";
import { crossLamp, lampOf, type Lamp, type NodePlace } from "@shared/light/frame.ts";
import type { ProfileBlend } from "@shared/timeProfiles.ts";

/** Where an entity sits, for `sameNode`. `map`: the connected map it is in, whose ids may be used here too. */
export function placeOf(world: World, entity: Entity, map = ""): NodePlace {
  const parent = world.getComponent(entity, ParentComponent)?.parentId;
  return { id: map + (world.getComponent(entity, EntityInfoComponent)?.editorId || `#${entity}`), ...(parent === undefined ? {} : { parent: map + parent }) };
}

export function sunNodeOf(world: World): LightProps | null {
  return world.view(LightComponent).find(([entity, light]) => light.props.type === "sun" && entityShown(world, entity))?.[1].props ?? null;
}

/** The lamps as they are on the way from one time profile to the next. */
export function lampsOf(world: World, blend: ProfileBlend, time: number, map = ""): Lamp[] {
  return world.view(TransformComponent, LightComponent).flatMap(([entity, transform, light], i) => {
    if (light.props.type === "sun" || !entityShown(world, entity)) return [];
    const place = { time, seed: i, node: placeOf(world, entity, map) };
    const now = lightIn(light.props, blend.to);
    const before = blend.t < 1 ? lightIn(light.props, blend.from) : now;
    const lamp = now === before ? lampOf(now, transform.x, transform.y, place) : crossLamp(lampOf(before, transform.x, transform.y, place), lampOf(now, transform.x, transform.y, place), blend.t);
    return lamp ? [lamp] : [];
  });
}
