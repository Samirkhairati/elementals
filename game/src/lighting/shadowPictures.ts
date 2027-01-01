// The pictures that throw a shadow of their own outline (docs/lighting.md "Outlines"): the sprites of nodes whose Shadow Body has
// the shape `outline`, and the characters when the light says so. The numbers only; the light renderer draws them.
import type Phaser from "phaser";
import { bridgeOf, decksOf, shadowCutOf } from "@/ecs/bridges";
import { ParentComponent } from "@/ecs/components/ParentComponent";
import { ShadowBodyComponent } from "@/ecs/components/ShadowBodyComponent";
import { SpriteComponent } from "@/ecs/components/SpriteComponent";
import { TransformComponent } from "@/ecs/components/TransformComponent";
import { entitiesById, entityShown } from "@/ecs/systems/ParentFollowSystem";
import type { Entity } from "@/ecs/Entity";
import type { World } from "@/ecs/World";
import type { ShadowCut, ShadowPicture } from "@shared/engine/shadowBody.ts";
import type { ShadowBodyProps } from "@shared/engine/types.ts";
import type { NodePlace } from "@shared/light/frame.ts";
import { placeOf } from "./lights";

/** What a drawn picture must tell (a Phaser image or sprite). */
export type DrawnPicture = Pick<Phaser.GameObjects.Image, "x" | "y" | "originX" | "originY" | "displayWidth" | "displayHeight" | "flipX" | "flipY" | "depth" | "visible" | "frame">;

export interface Outline<T = DrawnPicture> extends ShadowPicture {
  image: T;
  node: NodePlace;
  /** The share of the picture, from its top, that throws the shadow (absent = all of it). */
  shown?: number;
}

/** Plants never take more than this of a shadow away: a child in high grass still has one. */
const HIDDEN_MAX = 0.6;

/** An outline whose lowest `cover` pixels are hidden by plants: the rest throws its shadow from where it comes out of them, onto them. */
export function outOfPlants<T>(outline: Outline<T>, cover: number): Outline<T> {
  const { top, bottom, foot } = outline;
  const hidden = Math.min(cover, (foot - top) * HIDDEN_MAX);
  if (!(hidden > 0) || bottom <= top) return outline;
  const end = Math.min(bottom, foot - hidden);
  return { ...outline, bottom: end, foot: foot - hidden, shown: (end - top) / (bottom - top) };
}

const outlineOf = <T extends DrawnPicture>(image: T, foot: number, casts: boolean, node: NodePlace, cut: ShadowCut | undefined): Outline<T> => {
  const left = image.x - image.originX * image.displayWidth;
  const top = image.y - image.originY * image.displayHeight;
  return { image, left, right: left + image.displayWidth, top, bottom: top + image.displayHeight, foot, casts, node, ...(cut ? { cut } : {}) };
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
 * it or on the node it sits in) throws only that one, not the automatic shadow of its sprite. `coverAt`: how much of somebody at a
 * place the plants hide.
 */
export function outlinesOf<T extends DrawnPicture>(
  world: World,
  options: { pictures: readonly { image: T; parent?: string }[]; spriteOf: (entity: Entity) => T | undefined; characters: boolean; map?: string; coverAt?: (x: number, y: number) => number },
): Outline<T>[] {
  const out: Outline<T>[] = [];
  const byId = entitiesById(world);
  const decks = decksOf(world);
  // The pictures of one thing share its cut, so they are drawn at once.
  const cuts = new Map<Entity, ShadowCut | undefined>();
  const cutOf = (entity: Entity) => {
    const transform = world.getComponent(entity, TransformComponent);
    if (!cuts.has(entity)) cuts.set(entity, transform && shadowCutOf(world, decks, entity, transform));
    return cuts.get(entity);
  };
  // (on a bridge nothing that grows below it hides anybody)
  const hiddenAt = (entity: Entity, { x, y }: TransformComponent) => (decks.length > 0 && bridgeOf(world, entity) !== null ? 0 : (options.coverAt?.(x, y) ?? 0));
  const bodyOf = (entity: Entity) => world.getComponent(entity, ShadowBodyComponent)?.props;
  const footOf = (entity: Entity) => {
    const transform = world.getComponent(entity, TransformComponent);
    const body = bodyOf(entity);
    return transform && transform.y + (body && body.shape !== "oval" ? body.offsetY : 0);
  };
  // What stands on an oval throws nothing, but it is there: the oval is on the ground behind it.
  const upright = (body: ShadowBodyProps) => body.shape === "outline" || body.shape === "oval";
  const casts = (body: ShadowBodyProps) => body.shape === "outline" && body.casts;
  for (const { image, parent } of options.pictures) {
    const entity = parent === undefined ? undefined : byId.get(parent);
    const body = entity === undefined ? undefined : bodyOf(entity);
    if (entity === undefined || !image.visible || !body || !upright(body)) continue;
    const foot = footOf(entity);
    if (foot !== undefined) out.push(outlineOf(image, foot, casts(body), placeOf(world, entity, options.map), cutOf(entity)));
  }
  const own = options.characters ? familiesWithBody(world, byId) : new Set<Entity>();
  for (const [entity, transform] of world.view(TransformComponent, SpriteComponent)) {
    const body = bodyOf(entity);
    if (body ? !upright(body) : !options.characters || own.has(entity)) continue;
    const image = options.spriteOf(entity);
    const foot = footOf(entity);
    if (image && image.visible && foot !== undefined && entityShown(world, entity)) out.push(outOfPlants(outlineOf(image, foot, body ? casts(body) : true, placeOf(world, entity, options.map), cutOf(entity)), hiddenAt(entity, transform)));
  }
  return out.sort((a, b) => a.image.depth - b.image.depth);
}
