import {
  isComponentType,
  normalizeProps,
  type ComponentType,
  type EngineEntity,
  type MovementProps,
  type SpriteProps,
  isRecord,
} from "@shared/engine/index.ts";
import { spriteRegistry, type SpriteRegistry } from "@/data/spriteRegistry";
import { buildSpriteComponents } from "@/sprites/spriteState";
import { TransformComponent } from "./components/TransformComponent";
import { ColliderComponent } from "./components/ColliderComponent";
import { AreaComponent } from "./components/AreaComponent";
import { ParentComponent } from "./components/ParentComponent";
import { GridMovementComponent } from "./components/GridMovementComponent";
import { FreeMovementComponent } from "./components/FreeMovementComponent";
import { PlayerControlComponent } from "./components/PlayerControlComponent";
import { AIWanderComponent } from "./components/AIWanderComponent";
import { AIPatrolComponent } from "./components/AIPatrolComponent";
import { AIFollowComponent } from "./components/AIFollowComponent";
import { SightComponent } from "./components/SightComponent";
import { PlatformComponent } from "./components/PlatformComponent";
import { GroupsComponent } from "./components/GroupsComponent";
import { EntityInfoComponent } from "./components/EntityInfoComponent";
import { EventComponent } from "./components/EventComponent";
import { ScriptComponent } from "./components/ScriptComponent";
import { CameraComponent } from "./components/CameraComponent";
import { LightComponent } from "./components/LightComponent";
import { BridgeComponent, ClimbWallComponent } from "./components/BridgeComponent";
import { SoundComponent, SoundZoneComponent } from "./components/SoundComponent";
import { ShadowBodyComponent } from "./components/ShadowBodyComponent";
import { isOffGrid } from "@shared/engine/placement.ts";
import { expanderOfPluginComponent, isPluginComponentKind } from "./pluginComponents";
import { expanderOfPluginController } from "./pluginControllers";
import { controllerValues } from "@shared/plugins/controllers.ts";

export interface ExpandContext {
  sprites: SpriteRegistry;
  warn: (message: string) => void;
}

export function defaultExpandContext(): ExpandContext {
  return { sprites: spriteRegistry, warn: (m) => console.warn(m) };
}


/**
 * Runtime components for the Movement component (by controller). `facing` is the Sprite's initial facing. A plugin's
 * controller (`weather.windblown`) gets the grid movement and what its plugin's `controllers` hook makes; while that plugin
 * is off (no hook) the entity stands still and `ctx.warn` says so.
 */
export function expandMovement(props: MovementProps, facing: SpriteProps["facing"], entity?: EngineEntity, ctx?: ExpandContext): unknown[] {
  const grid = new GridMovementComponent({ speed: props.speed, direction: facing, duringEvents: props.controller !== "player" && props.duringEvents === true });
  switch (props.controller) {
    case "player":
      return [
        grid,
        new FreeMovementComponent({ speed: props.speed, direction: facing }),
        new PlayerControlComponent({ canRun: props.canRun }),
      ];
    case "wander":
      return [
        grid,
        new AIWanderComponent({ radius: props.wanderRadius, interval: props.wanderInterval, speed: props.speed }),
      ];
    case "patrol":
      return [grid, new AIPatrolComponent({ path: props.path, mode: props.pathMode, wait: props.pathWait, speed: props.speed })];
    case "follow":
      return [grid, new AIFollowComponent({ target: props.followTarget, distance: props.followDistance, speed: props.speed })];
    case "platform":
      return [
        grid,
        new PlatformComponent(props.opensTiles !== false),
        ...(props.platformAuto !== false ? [new AIPatrolComponent({ path: props.path, mode: props.pathMode, wait: props.pathWait, speed: props.speed })] : []),
      ];
    case "none":
      return [grid];
    default: {
      const expander = expanderOfPluginController(props.controller);
      if (!expander) {
        ctx?.warn(`[Movement] no running plugin has the controller "${props.controller}"; the entity stands still`);
        return [grid];
      }
      const values = controllerValues(props.controller, props.controllerProps);
      const made = expander(values, props, entity ?? { id: "", name: "", x: 0, y: 0, components: {} });
      return [grid, ...(Array.isArray(made) ? made : [])];
    }
  }
}

/**
 * Expands one (already migrated) editor entity into the runtime components of the ECS:
 *
 *  - Transform -> TransformComponent
 *  - Sprite    -> SpriteComponent (+ AnimatorComponent); an empty asset means no
 *                 graphic, an unknown asset warns and means no graphic
 *  - Collider  -> ColliderComponent
 *  - Area      -> AreaComponent (where it detects others: its event nodes about places)
 *  - Movement  -> GridMovement (+ FreeMovement + PlayerControl for `player`, + AIWander / AIPatrol / AIFollow, + Platform)
 *  - Sight     -> SightComponent (the TriggerSystem sends spotted / lost)
 *  - Event     -> EventComponent (states; the state selector applies state overrides later)
 *  - Script    -> ScriptComponent (the ScriptSystem runs the project script on it)
 *  - Camera    -> CameraComponent (the Game scene's camera follows the current one)
 *  - Sound, SoundZone -> SoundComponent, SoundZoneComponent (audio/GameAudio plays them)
 *  - plugin components (`creatures.trainerTeam`...) -> what their plugin's `components` hook makes (ecs/pluginComponents.ts)
 *  - `groups`  -> GroupsComponent
 *  - `parent`  -> ParentComponent (it moves, turns and hides with the entity it sits in)
 *
 * An EntityInfo (editor id + name) is always added so event targets can find the entity.
 * Unknown component names are reported through `ctx.warn` and skipped. Never throws for bad props.
 */
export function expandEntity(entity: EngineEntity, ctx: ExpandContext = defaultExpandContext()): unknown[] {
  const out: unknown[] = [];
  const components: Record<string, unknown> = isRecord(entity.components) ? entity.components : {};

  for (const type of Object.keys(components)) {
    // A plugin's component (`creatures.trainerTeam`) is the plugin's business: nothing happens while its plugin is off.
    if (!isComponentType(type) && !isPluginComponentKind(type)) ctx.warn(`[ECS] Unknown component type: ${type}`);
  }

  const transform = normalizeProps("Transform", components.Transform);
  // An anchor off the tile grid keeps its pixel position (see Transform.free), whatever the flag says.
  const rawTransform = components.Transform;
  const positioned = isRecord(rawTransform) && typeof rawTransform.x === "number" && typeof rawTransform.y === "number";
  out.push(new TransformComponent({ ...transform, free: transform.free || (positioned && isOffGrid(transform.x, transform.y)) }));
  out.push(new EntityInfoComponent(typeof entity.id === "string" ? entity.id : "", typeof entity.name === "string" ? entity.name : ""));

  let spriteProps: SpriteProps | null = null;
  if (components.Sprite !== undefined) {
    spriteProps = normalizeProps("Sprite", components.Sprite);
    if (spriteProps.asset !== "") {
      const built = buildSpriteComponents(spriteProps, ctx.sprites);
      if (built.ok) {
        // The node's rotation turns its sprite around the anchor.
        if (typeof entity.rotation === "number" && Number.isFinite(entity.rotation)) built.value.sprite.angle = entity.rotation;
        if (entity.mapLook === false) built.value.sprite.mapLook = false;
        out.push(built.value.sprite);
        out.push(built.value.animator);
      } else {
        ctx.warn(`[Sprite] entity "${entity.name ?? entity.id ?? "?"}": ${built.reason}; it will have no graphic`);
      }
    }
  }

  let baseSolid: boolean | null = null;
  if (components.Collider !== undefined) {
    const c = normalizeProps("Collider", components.Collider);
    baseSolid = c.isSolid;
    out.push(new ColliderComponent(c));
  }

  if (components.Area !== undefined) {
    out.push(new AreaComponent(normalizeProps("Area", components.Area)));
  }

  if (components.Movement !== undefined) {
    out.push(...expandMovement(normalizeProps("Movement", components.Movement), spriteProps?.facing ?? "down", entity, ctx));
  }

  if (components.Sight !== undefined) {
    const sight = normalizeProps("Sight", components.Sight);
    out.push(new SightComponent(sight));
  }

  if (components.Event !== undefined) {
    const event = normalizeProps("Event", components.Event);
    out.push(new EventComponent(event.states, spriteProps, baseSolid));
  }

  if (components.Script !== undefined) {
    const script = normalizeProps("Script", components.Script);
    if (script.script !== "") out.push(new ScriptComponent(script.script, script.props));
  }

  if (components.Camera !== undefined) out.push(new CameraComponent(normalizeProps("Camera", components.Camera)));

  if (components.ShadowBody !== undefined) out.push(new ShadowBodyComponent(normalizeProps("ShadowBody", components.ShadowBody)));
  if (components.ClimbWall !== undefined) out.push(new ClimbWallComponent(normalizeProps("ClimbWall", components.ClimbWall)));
  if (components.Bridge !== undefined) out.push(new BridgeComponent(normalizeProps("Bridge", components.Bridge)));
  if (components.Light !== undefined) out.push(new LightComponent(normalizeProps("Light", components.Light)));
  if (components.Sound !== undefined) out.push(new SoundComponent(normalizeProps("Sound", components.Sound)));
  if (components.SoundZone !== undefined) out.push(new SoundZoneComponent(normalizeProps("SoundZone", components.SoundZone)));

  // Plugin components: the plugin that owns the kind (while it runs) makes their runtime components.
  for (const [type, props] of Object.entries(components)) {
    if (!isPluginComponentKind(type)) continue;
    const expander = expanderOfPluginComponent(type);
    if (!expander || !isRecord(props)) continue;
    try {
      const made = expander(props, entity);
      if (Array.isArray(made)) out.push(...made);
    } catch (err) {
      ctx.warn(`[ECS] entity "${entity.name ?? entity.id ?? "?"}": plugin component ${type} failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  const groups = Array.isArray(entity.groups) ? entity.groups.filter((g): g is string => typeof g === "string") : [];
  if (groups.length > 0) out.push(new GroupsComponent(groups));

  // An entity inside an entity travels with it (ParentFollowSystem).
  if (typeof entity.parent === "string" && entity.parent !== "") out.push(new ParentComponent(entity.parent));

  return out;
}

export type { ComponentType };
