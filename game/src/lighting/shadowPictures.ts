// The pictures that throw a shadow of their own outline (docs/lighting.md "Outlines"): the sprites of nodes whose Shadow Body has
// the shape `outline`, and the characters when the light says so. `castMap` works out the ground their shadows are drawn on. The
// numbers only; SunShadows draws them.
import type Phaser from "phaser";
import { ParentComponent } from "@/ecs/components/ParentComponent";
import { ShadowBodyComponent } from "@/ecs/components/ShadowBodyComponent";
import { SpriteComponent } from "@/ecs/components/SpriteComponent";
import { TransformComponent } from "@/ecs/components/TransformComponent";
import { entitiesById, entityShown } from "@/ecs/systems/ParentFollowSystem";
import type { Entity } from "@/ecs/Entity";
import type { World } from "@/ecs/World";
import { pictureShadow, type ShadowPicture } from "@shared/engine/shadowBody.ts";
import type { SunLight } from "@shared/sun.ts";
import type { Rect } from "./shadowMesh";

/** What a drawn picture must tell (a Phaser image or sprite). */
export type DrawnPicture = Pick<Phaser.GameObjects.Image, "x" | "y" | "originX" | "originY" | "displayWidth" | "displayHeight" | "flipX" | "flipY" | "depth" | "visible" | "frame">;

export interface Outline<T = DrawnPicture> extends ShadowPicture {
  image: T;
}

const outlineOf = <T extends DrawnPicture>(image: T, foot: number, casts: boolean): Outline<T> => {
  const left = image.x - image.originX * image.displayWidth;
  const top = image.y - image.originY * image.displayHeight;
  return { image, left, right: left + image.displayWidth, top, bottom: top + image.displayHeight, foot, casts };
};

/** The entities that have a Shadow Body, with every entity above and below them (nodes inside nodes). */
function familiesWithBody(world: World, byId: ReadonlyMap<string, Entity>): Set<Entity> {
  const parentOf = (entity: Entity) => {
    const id = world.getComponent(entity, ParentComponent)?.parentId;
    return id === undefined ? undefined : byId.get(id);
  };
  const bodies = new Set(world.view(ShadowBodyComponent).map(([entity]) => entity));
  const out = new Set(bodies);
  if (bodies.size === 0) return out;
  for (const entity of bodies) for (let up = parentOf(entity), n = 0; up !== undefined && n < 32; up = parentOf(up), n++) out.add(up);
  for (const [entity] of world.view(ParentComponent)) {
    for (let up = parentOf(entity), n = 0; up !== undefined && n < 32; up = parentOf(up), n++) if (bodies.has(up)) out.add(entity);
  }
  return out;
}

/**
 * The outlines of the world, in the order they are drawn (the front ones last). `pictures`: the map's pictures with the entity
 * they sit in; `spriteOf`: an entity's own drawn sprite. A character with a Shadow Body anywhere in it (on itself, on a node inside
 * it or on the node it sits in) throws only that one, not the automatic shadow of its sprite.
 */
export function outlinesOf<T extends DrawnPicture>(
  world: World,
  options: { pictures: readonly { image: T; parent?: string }[]; spriteOf: (entity: Entity) => T | undefined; characters: boolean },
): Outline<T>[] {
  const out: Outline<T>[] = [];
  const byId = entitiesById(world);
  const footOf = (entity: Entity) => {
    const transform = world.getComponent(entity, TransformComponent);
    return transform && transform.y + (world.getComponent(entity, ShadowBodyComponent)?.props.offsetY ?? 0);
  };
  const upright = (entity: Entity) => world.getComponent(entity, ShadowBodyComponent)?.props.shape === "outline";
  for (const { image, parent } of options.pictures) {
    const entity = parent === undefined ? undefined : byId.get(parent);
    if (entity === undefined || !image.visible || !upright(entity)) continue;
    const foot = footOf(entity);
    if (foot !== undefined) out.push(outlineOf(image, foot, world.getComponent(entity, ShadowBodyComponent)!.props.casts));
  }
  const own = options.characters ? familiesWithBody(world, byId) : new Set<Entity>();
  for (const [entity] of world.view(TransformComponent, SpriteComponent)) {
    const body = world.getComponent(entity, ShadowBodyComponent);
    if (body ? body.props.shape !== "outline" : !options.characters || own.has(entity)) continue;
    const image = options.spriteOf(entity);
    const foot = footOf(entity);
    if (image && image.visible && foot !== undefined && entityShown(world, entity)) out.push(outlineOf(image, foot, body?.props.casts ?? true));
  }
  return out.sort((a, b) => a.image.depth - b.image.depth);
}

export interface CastMap<T = DrawnPicture> {
  /** The ground the shadows are drawn on: all that a pixel of the shaded part may look up. */
  region: Rect;
  /** The pictures whose shadow falls on it. */
  casters: Outline<T>[];
  /** The pictures seen in the shaded part (shadows climb them). */
  faces: Outline<T>[];
  /** The highest point of any of them. */
  top: number;
}

/** Room around the lookups for the soft edge, in map pixels. */
export const SOFT_MARGIN = 24;

/** What to draw so that the shaded part `shade` can be looked up; null when no outline throws a shadow into it. */
export function castMap<T>(outlines: readonly Outline<T>[], sun: Pick<SunLight, "x" | "y">, shade: Rect): CastMap<T> | null {
  const right = shade.x + shade.width;
  const bottom = shade.y + shade.height;
  const faces = outlines.filter((o) => o.left < right && o.right > shade.x && o.top < bottom && Math.min(o.bottom, o.foot) > shade.y);
  // A pixel of a picture stands on the picture's foot and looks further along the sun's way by its height.
  let x0 = shade.x;
  let x1 = right;
  let y0 = shade.y;
  let y1 = bottom;
  for (const o of faces) {
    for (const p of pictureShadow({ ...o, left: Math.max(o.left, shade.x), right: Math.min(o.right, right), top: Math.max(o.top, shade.y) }, sun)) {
      x0 = Math.min(x0, p.x);
      x1 = Math.max(x1, p.x);
      y0 = Math.min(y0, p.y);
      y1 = Math.max(y1, p.y);
    }
  }
  x0 -= SOFT_MARGIN;
  y0 -= SOFT_MARGIN;
  x1 += SOFT_MARGIN;
  y1 += SOFT_MARGIN;
  const casters = outlines.filter((o) => {
    if (!o.casts) return false;
    const corners = pictureShadow(o, sun);
    const xs = corners.map((p) => p.x);
    const ys = corners.map((p) => p.y);
    return Math.min(...xs) < x1 && Math.max(...xs) > x0 && Math.min(...ys) < y1 && Math.max(...ys) > y0;
  });
  if (casters.length === 0) return null;
  const x = Math.floor(x0);
  const y = Math.floor(y0);
  return {
    region: { x, y, width: Math.ceil(x1) - x, height: Math.ceil(y1) - y },
    casters,
    faces,
    top: Math.max(...[...casters, ...faces].map((o) => o.foot - o.top)),
  };
}
