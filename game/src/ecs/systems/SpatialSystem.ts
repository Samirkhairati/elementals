import { System } from "../System";
import type { World } from "../World";
import type { Entity } from "../Entity";
import { TransformComponent } from "../components/TransformComponent";
import { ColliderComponent } from "../components/ColliderComponent";
import { GridMovementComponent } from "../components/GridMovementComponent";
import { PlatformComponent } from "../components/PlatformComponent";
import { FreeMovementComponent } from "../components/FreeMovementComponent";
import { MoveRouteComponent } from "../components/MoveRouteComponent";
import { settingsStore } from "@/core/SettingsStore";
import { platformCovers } from "./PlatformSystem";
import { GAME_CONSTANTS } from "@/constants/game";
import { CollisionSystem } from "@/world/CollisionSystem";
import { WalkOnComponent } from "../components/WalkOnComponent";
import type { MovementAt, TileMovement } from "@shared/tileMovement.ts";
import { ClimbWallComponent, LevelComponent } from "../components/BridgeComponent";
import { GROUND, bridgeAround, deckBlocks, deckUnder, decksOf, edgeBlocks, footingAt, groundPart, meetsAt, type Body, type Deck, type Footing } from "../bridges";
import { traversalBox } from "@shared/engine/traversal.ts";
import { isUsableShape, pointInShape, pointsBounds, shapeBlocksMove, translatePoints } from "@shared/collisionShapes.ts";

/** The world-space polygon of a solid polygon collider, or null for a box / an unusable shape. */
export function worldShape(transform: TransformComponent, collider: ColliderComponent) {
  if (collider.shape !== "polygon") return null;
  const shape = { points: translatePoints(collider.points, transform.x, transform.y), closed: collider.closed };
  return isUsableShape(shape) ? shape : null;
}

/** A box in map pixels. */
export interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/**
 * A character is an entity that walks (it has grid movement: the player, NPCs, anything with a Movement node). It collides
 * by its own body, as in Godot: the box of its StaticBody's CollisionShape (its Collider), against the map's walls, other
 * characters and the box of any other solid body (an NPC that stands still, a sign, a chest). A character without a box
 * (none, or a polygon) is a whole tile against bodies and a small feet box against walls.
 */
export function isCharacter(world: World, entity: Entity | undefined): boolean {
  return entity !== undefined && world.hasComponent(entity, GridMovementComponent);
}

/** A solid body's own Collider box, bottom-centred on its anchor (what blocks a mover that is not a character, and what any body is to a character when it is not one itself). */
export function colliderBox(transform: Pick<TransformComponent, "x" | "y">, collider: Pick<ColliderComponent, "width" | "height" | "offsetX" | "offsetY">): Box {
  const cx = transform.x + collider.offsetX;
  const by = transform.y + collider.offsetY;
  return { left: cx - collider.width / 2, right: cx + collider.width / 2, top: by - collider.height, bottom: by };
}

/** Whether a Collider is a box with a size (what a character's body is; a polygon or an empty box is not). */
export const hasBodyBox = (collider: Pick<ColliderComponent, "shape" | "width" | "height"> | undefined): boolean =>
  !!collider && collider.shape !== "polygon" && collider.width > 0 && collider.height > 0;

/** A character's body against other bodies, bottom-centred on (x, y): its Collider box; without one, a whole tile. */
export function characterBox(collider: Pick<ColliderComponent, "shape" | "width" | "height" | "offsetX" | "offsetY"> | undefined, x: number, y: number): Box {
  if (collider && hasBodyBox(collider)) return colliderBox({ x, y }, collider);
  const tile = GAME_CONSTANTS.TILE_SIZE;
  return { left: x - tile / 2, right: x + tile / 2, top: y - tile, bottom: y };
}

/** The feet box a mover without a body box is tested with against walls (`canMoveTo`'s corners): half width 8, 4 high. */
export const FEET_HALF_WIDTH = 8;
export const FEET_HEIGHT = 4;

/** The box a mover is tested with against walls: half its width, its height and where it sits from the anchor. */
export interface MoverBox {
  halfW: number;
  height: number;
  offsetX: number;
  offsetY: number;
}

/** A mover that steps tile by tile: only its anchor counts at the edges of a bridge. */
const ANCHOR_ONLY: MoverBox = { halfW: 0, height: 0, offsetX: 0, offsetY: 0 };

/** A mover's box against walls: its Collider box, else the feet box. */
export function moverBox(collider: Pick<ColliderComponent, "shape" | "width" | "height" | "offsetX" | "offsetY"> | undefined): MoverBox {
  if (collider && hasBodyBox(collider)) return { halfW: collider.width / 2, height: collider.height, offsetX: collider.offsetX, offsetY: collider.offsetY };
  return { halfW: FEET_HALF_WIDTH, height: FEET_HEIGHT, offsetX: 0, offsetY: 0 };
}

/** Points along 0..length at most `step` apart, both ends included (a box wider than a tile is tested along its edges). */
function spread(from: number, length: number, step = 16): number[] {
  const n = Math.max(1, Math.ceil(length / step));
  return Array.from({ length: n + 1 }, (_, i) => from + (length * i) / n);
}

/** A solid body as the tests of a move need it, worked out once. */
interface SolidBody {
  entity: Entity;
  transform: TransformComponent;
  collider: ColliderComponent;
  character: boolean;
  /** Its Collider box (meaningless for a polygon). */
  box: Box;
  /** Its polygon on the map; null for a box. */
  shape: ReturnType<typeof worldShape>;
}

/** What can be in the way inside an area of the map: the solid bodies, the climbable walls, and the map's bridges. */
interface Surroundings {
  world: World;
  area: Box;
  decks: readonly Deck[];
  bodies: SolidBody[];
  walls: { entity: Entity; box: Box }[];
}

const touches = (a: Box, b: Box) => a.left <= b.right && b.left <= a.right && a.top <= b.bottom && b.top <= a.bottom;
const contains = (a: Box, b: Box) => a.left <= b.left && a.right >= b.right && a.top <= b.top && a.bottom >= b.bottom;
const overlaps = (a: Box, b: Box) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
/** How far apart two boxes' middles are (to let a character that already overlaps another walk away from it). */
const gap = (a: Box, b: Box) => Math.hypot((a.left + a.right - b.left - b.right) / 2, (a.top + a.bottom - b.top - b.bottom) / 2);

export class SpatialSystem extends System {
  public priority = 100;
  private collisionSystem: CollisionSystem;
  private currentWorld: World | null = null;
  /** The kind of ground of a tile (the map's Terrain kinds): what `WalkOnComponent` is matched against. */
  private terrainAt: ((col: number, row: number) => string) | null = null;

  constructor(collisionSystem?: CollisionSystem) {
    super();
    this.collisionSystem = collisionSystem ?? new CollisionSystem();
  }

  public setMap(map: Phaser.Tilemaps.Tilemap | null): void {
    if (map) {
      this.collisionSystem.setMap(map);
    }
  }

  /**
   * Past a connected edge of the map (docs/map-connections-plan.md): `who` (the player) may step onto a point outside the
   * map where `walkable` says the neighbour's own collision lets it stand. Null = the map's edge stops everyone.
   */
  public setBeyond(beyond: { who: Entity; walkable(x: number, y: number): boolean } | null): void {
    this.beyond = beyond;
  }

  private beyond: { who: Entity; walkable(x: number, y: number): boolean } | null = null;

  /** How the ground moves who walks on it (slopes, ledges, climbs; world/tileMoves.ts); null = no tile of the map does. */
  public tileMoves: MovementAt | null = null;

  /** The movement of the ground at a point in map pixels (undefined = plain ground). */
  public movementAt(x: number, y: number): TileMovement | undefined {
    return this.tileMoves?.(x, y);
  }

  /** Tells the kind of ground of each tile, so an entity that may walk on a kind (`WalkOnComponent`) can step onto it. */
  public setTerrain(fn: ((col: number, row: number) => string) | null): void {
    this.terrainAt = fn;
  }

  /** The terrain kind of a tile ('' = none or no terrain); what On Terrain and plugins (`ctx.terrainAt`) read. */
  public terrainKindAt(col: number, row: number): string {
    return this.terrainAt?.(col, row) ?? "";
  }

  /** Whether the map's tile collision does not stop `entity` here: it may walk on this tile's terrain kind. */
  private mayWalkOn(world: World, entity: Entity | undefined, x: number, y: number): boolean {
    if (entity === undefined || !this.terrainAt) return false;
    const walkOn = world.getComponent(entity, WalkOnComponent);
    if (!walkOn || walkOn.kinds.size === 0) return false;
    const tile = GAME_CONSTANTS.TILE_SIZE;
    return walkOn.kinds.has(this.terrainAt(Math.floor(x / tile), Math.floor((y - 1) / tile)));
  }

  public update(world: World, _delta: number): void {
    this.currentWorld = world;
    this.bridgesOfBodies.clear();
  }

  // ── what is around a move ──

  /** The surroundings kept while `near` runs. */
  private held: Surroundings | null = null;

  /**
   * Runs `fn`, which tests many moves in `area` while nothing but the mover moves: what is there is looked up once. A test that
   * reaches out of the area still sees everything.
   */
  public near<T>(world: World, area: Box, fn: () => T): T {
    const was = this.held;
    this.held = this.lookAround(world, area);
    try {
      return fn();
    } finally {
      this.held = was;
    }
  }

  private around(world: World, area: Box): Surroundings {
    return this.held?.world === world && contains(this.held.area, area) ? this.held : this.lookAround(world, area);
  }

  /** The map's bridges, the highest first. */
  private decks(world: World): readonly Deck[] {
    return this.held?.world === world ? this.held.decks : decksOf(world);
  }

  private lookAround(world: World, area: Box): Surroundings {
    const bodies: SolidBody[] = [];
    for (const [entity, transform, collider] of world.view(TransformComponent, ColliderComponent)) {
      if (!collider.isSolid) continue;
      const character = isCharacter(world, entity);
      const shape = worldShape(transform, collider);
      const box = colliderBox(transform, collider);
      const reach = shape ? [pointsBounds(shape.points)] : [box];
      if (character) reach.push(...this.characterBoxes(world, entity, transform, true));
      if (reach.some((b) => touches(b, area))) bodies.push({ entity, transform, collider, character, box, shape });
    }
    const walls = world.view(TransformComponent, ClimbWallComponent).map(([entity, t, wall]) => ({ entity, box: traversalBox(wall.props, t) }));
    return { world, area, decks: this.decks(world), bodies, walls: walls.filter((w) => touches(w.box, area)) };
  }

  // ── bridges (ecs/bridges.ts) ──

  /** The bridge of each body that does not walk, looked up once a frame (null = the ground). */
  private readonly bridgesOfBodies = new Map<Entity, Entity | null>();

  /** The bridge a body is on; null on the ground. */
  private bridgeOfBody(world: World, entity: Entity): Entity | null {
    const level = world.getComponent(entity, LevelComponent);
    if (level) return level.bridge;
    let on = this.bridgesOfBodies.get(entity);
    if (on === undefined) this.bridgesOfBodies.set(entity, (on = bridgeAround(world, entity)));
    return on;
  }

  /** The bridge `mover` was on when that was last looked at, and where it stood then. */
  private standing(world: World, mover: Entity): { on: Entity | null; at: { x: number; y: number } } | null {
    const level = world.getComponent(mover, LevelComponent);
    if (level) return { on: level.bridge, at: { x: level.lastX, y: level.lastY } };
    const t = world.getComponent(mover, TransformComponent);
    return t ? { on: this.bridgeOfBody(world, mover), at: t } : null;
  }

  /** What `mover` would stand on with its anchor at (x, y): the ground, or a bridge it walks onto or is on. */
  private footing(world: World, decks: readonly Deck[], mover: Entity | undefined, x: number, y: number, body: Body = ANCHOR_ONLY): Footing {
    const was = decks.length > 0 && mover !== undefined ? this.standing(world, mover) : null;
    return was ? footingAt(decks, was.on, was.at, { x, y }, body) : GROUND;
  }

  /** Whether an edge of a bridge (a rail, or an End seen from under it) stops `mover` on its way between two anchors. */
  public edgeStops(mover: Entity, fromX: number, fromY: number, toX: number, toY: number, worldOverride?: World, body: Body = ANCHOR_ONLY): boolean {
    const world = worldOverride ?? this.currentWorld;
    const decks = world ? this.decks(world) : [];
    const was = world && decks.length > 0 ? this.standing(world, mover) : null;
    return was !== null && edgeBlocks(decks, was.on, { x: fromX, y: fromY }, { x: toX, y: toY }, body);
  }

  /** How the ground moves `entity`: nothing does on a bridge. */
  public movesOf(world: World, entity: Entity): MovementAt | null {
    if (!this.tileMoves || this.decks(world).length === 0) return this.tileMoves;
    return this.bridgeOfBody(world, entity) === null ? this.tileMoves : null;
  }

  /**
   * Whether something may stand at the point (x, y). `ignoreEntityId` = who asks, with its anchor there (or, for a point of its
   * body, at `footing`'s place).
   */
  public isWalkable(x: number, y: number, ignoreEntityId?: Entity, worldOverride?: World, footing?: Footing): boolean {
    const world = worldOverride ?? this.currentWorld;
    const decks = world ? (footing?.decks ?? this.decks(world)) : [];
    const at = footing ?? (world ? this.footing(world, decks, ignoreEntityId, x, y) : GROUND);
    const deck = at.decks.length > 0 ? deckUnder(at, x, y) : undefined;
    if (deck && deckBlocks(deck, x, y)) return false;

    // 0. Past a connected edge: the neighbour's collision decides (only for the player; nothing else of this map is there)
    if (!deck && this.beyond && ignoreEntityId === this.beyond.who && this.collisionSystem.isOutside(x, y)) return this.beyond.walkable(x, y);

    // 1. Static tilemap collision (a platform standing still may open its tiles: a bridge over water)
    if (!deck && !this.collisionSystem.isWalkable(x, y) && !(world && (this.platformFloor(world, x, y) || (this.mayWalkOn(world, ignoreEntityId, x, y) && this.collisionSystem.isWalkable(x, y, true))))) {
      return false;
    }

    if (!world) return true;

    // 2. Dynamic entity collision (a character against another character: see `characterBlocks`)
    const moverIsCharacter = isCharacter(world, ignoreEntityId);
    const { bodies, walls, decks: all } = this.around(world, { left: x, right: x, top: y - 1, bottom: y });
    const bridges = all.length > 0;
    for (const { entity, collider, character, box, shape } of bodies) {
      if (entity === ignoreEntityId || (moverIsCharacter && character)) continue;
      if (bridges && this.bridgeOfBody(world, entity) !== (deck?.entity ?? null)) continue;

      if (collider.shape === "polygon") {
        if (shape && pointInShape(shape, x, y - 1)) return false;
        continue;
      }

      // The top edge is exclusive: a one-tile (32px) box must not block the bottom-centre of the tile above it.
      if (x >= box.left && x <= box.right && y > box.top && y <= box.bottom) {
        return false;
      }
    }

    // 3. A climbable wall is a wall (one climbs over it, see the MovementSystem)
    for (const { entity, box } of walls) {
      if (x >= box.left && x <= box.right && y > box.top && y <= box.bottom && (!bridges || this.bridgeOfBody(world, entity) === (deck?.entity ?? null))) return false;
    }

    return true;
  }

  /**
   * Whether the map's own collision (tiles, closed shapes, the map's edge) is at the point (x, y) in map pixels:
   * no bodies. What Sight looks through. A point above the first tile row counts as that row.
   */
  public isWall(x: number, y: number, worldOverride?: World): boolean {
    const world = worldOverride ?? this.currentWorld;
    const tile = GAME_CONSTANTS.TILE_SIZE;
    if (this.collisionSystem.isWalkable(x, Math.max(y, tile))) return false;
    return !(world && this.platformFloor(world, x, y));
  }

  /** Whether a platform that opens its tiles and stands still covers the tile of the point (x, y). */
  private platformFloor(world: World, x: number, y: number): boolean {
    const tile = GAME_CONSTANTS.TILE_SIZE;
    const at = { col: Math.floor(x / tile), row: Math.floor((y - 1) / tile) };
    for (const [entity, platform] of world.view(PlatformComponent)) {
      if (!platform.opensTiles || world.getComponent(entity, GridMovementComponent)?.isMoving) continue;
      if (platformCovers(world, entity, at)) return true;
    }
    return false;
  }

  public canMoveTo(
    targetX: number,
    targetY: number,
    halfW: number = FEET_HALF_WIDTH,
    feetH: number = FEET_HEIGHT,
    ignoreEntityId?: Entity,
    worldOverride?: World,
    footing?: Footing
  ): boolean {
    const world = worldOverride ?? this.currentWorld;
    const at = footing ?? (world ? this.footing(world, this.decks(world), ignoreEntityId, targetX, targetY, { halfW, height: feetH, offsetX: 0, offsetY: 0 }) : GROUND);
    // The box's corners and the middle of its bottom, and points along its edges when it is bigger than half a tile.
    if (!this.isWalkable(targetX, targetY, ignoreEntityId, worldOverride, at)) return false;
    for (const y of spread(targetY - feetH, feetH)) {
      const edge = y === targetY || y === targetY - feetH;
      for (const x of edge ? spread(targetX - halfW, halfW * 2) : [targetX - halfW, targetX + halfW]) {
        if (!this.isWalkable(x, y, ignoreEntityId, worldOverride, at)) return false;
      }
    }
    return true;
  }

  /**
   * `canMove` for `mover` by its own box (moverBox: its StaticBody's box, else the feet box): walls and bodies are tested
   * where its box is, other characters with its body.
   */
  public canMoveBody(mover: Entity, fromX: number, fromY: number, toX: number, toY: number, worldOverride?: World): boolean {
    const world = worldOverride ?? this.currentWorld;
    const box = moverBox(world?.getComponent(mover, ColliderComponent));
    const ox = box.offsetX;
    const oy = box.offsetY;
    const footing = world ? this.footing(world, this.decks(world), mover, toX, toY, box) : GROUND;
    return (
      !this.edgeStops(mover, fromX, fromY, toX, toY, worldOverride, box) &&
      this.canMoveTo(toX + ox, toY + oy, box.halfW, box.height, mover, worldOverride, footing) &&
      !this.stepBlocked(fromX + ox, fromY + oy, toX + ox, toY + oy, mover, worldOverride, box.halfW, box.height, footing) &&
      !this.characterBlocks(mover, toX, toY, worldOverride, fromX, fromY)
    );
  }

  /** Do static shapes or solid polygon entities stop a feet box going from one anchor to another? */
  public stepBlocked(
    fromX: number,
    fromY: number,
    toX: number,
    toY: number,
    ignoreEntityId?: Entity,
    worldOverride?: World,
    halfW: number = FEET_HALF_WIDTH,
    feetH: number = FEET_HEIGHT,
    footing?: Footing
  ): boolean {
    const world = worldOverride ?? this.currentWorld;
    const at = footing ?? (world ? this.footing(world, this.decks(world), ignoreEntityId, toX, toY, { halfW, height: feetH, offsetX: 0, offsetY: 0 }) : GROUND);
    // The map's shapes are on the ground: only what of the box is there meets them.
    const ground = groundPart(at, { left: toX - halfW, right: toX + halfW, top: toY - feetH, bottom: toY });
    if (ground) {
      const [x, y] = [(ground.left + ground.right) / 2, ground.bottom];
      if (this.collisionSystem.shapesBlockMove(x - (toX - fromX), y - (toY - fromY), x, y, (ground.right - ground.left) / 2, ground.bottom - ground.top)) return true;
    }
    if (!world) return false;
    const { bodies, decks } = this.around(world, { left: Math.min(fromX, toX) - halfW, right: Math.max(fromX, toX) + halfW, top: Math.min(fromY, toY) - feetH, bottom: Math.max(fromY, toY) });
    for (const { entity, shape } of bodies) {
      if (!shape || entity === ignoreEntityId) continue;
      if (decks.length > 0 && !meetsAt(at, this.bridgeOfBody(world, entity))) continue;
      if (shapeBlocksMove(shape, fromX, fromY, toX, toY, halfW, feetH)) return true;
    }
    return false;
  }

  /**
   * Where another character's body is: where it stands, and while it steps, the tile it steps to and (for a mover that
   * steps tile by tile itself) the tile it steps from. A mover walking freely is tested every frame, so the body as it
   * is now is enough behind it: it can walk right behind a character walking away, smoothly, instead of waiting for each
   * of its steps to end.
   */
  private characterBoxes(world: World, entity: Entity, transform: TransformComponent, behindToo: boolean): Box[] {
    const boxes = [characterBox(world.getComponent(entity, ColliderComponent), transform.x, transform.y)];
    const grid = world.getComponent(entity, GridMovementComponent);
    if (grid?.isMoving) {
      boxes.push(characterBox(world.getComponent(entity, ColliderComponent), grid.targetX, grid.targetY));
      if (behindToo) boxes.push(characterBox(world.getComponent(entity, ColliderComponent), grid.startX, grid.startY));
    }
    return boxes;
  }

  /** Whether `entity` walks freely this frame (continuous movement, not walking a move route): tested every frame. */
  private walksFreely(world: World, entity: Entity): boolean {
    return !settingsStore.tileBasedMovement && world.hasComponent(entity, FreeMovementComponent) && !world.getComponent(entity, MoveRouteComponent)?.active;
  }

  /**
   * Does another solid character stop the character `mover` going to (toX, toY)? Bodies are their Collider boxes (see
   * `isCharacter`), so it stops right against the other's box. A character already overlapping another (placed on
   * it) may still walk away from it. Not a character, or no world: never.
   */
  public characterBlocks(mover: Entity, toX: number, toY: number, worldOverride?: World, fromX?: number, fromY?: number, objects = true): boolean {
    return this.characterBlocker(mover, toX, toY, worldOverride, fromX, fromY, objects) !== undefined;
  }

  /**
   * The body that `characterBlocks` finds in the way, if any: another character, or (unless `objects` is false) the box
   * of a solid body that does not walk (an NPC standing still, a sign).
   */
  public characterBlocker(mover: Entity, toX: number, toY: number, worldOverride?: World, fromX?: number, fromY?: number, objects = true): Entity | undefined {
    const world = worldOverride ?? this.currentWorld;
    if (!world || !isCharacter(world, mover)) return undefined;
    const moverCollider = world.getComponent(mover, ColliderComponent);
    const to = characterBox(moverCollider, toX, toY);
    const from = fromX !== undefined && fromY !== undefined ? characterBox(moverCollider, fromX, fromY) : null;
    const behindToo = !this.walksFreely(world, mover);
    const { bodies, decks } = this.around(world, to);
    const footing = this.footing(world, decks, mover, toX, toY, moverBox(moverCollider));
    for (const { entity, transform, collider, character, box: body } of bodies) {
      if (entity === mover) continue;
      if (decks.length > 0 && !meetsAt(footing, this.bridgeOfBody(world, entity))) continue;
      let boxes: Box[];
      if (character) boxes = this.characterBoxes(world, entity, transform, behindToo);
      else if (objects && collider.shape !== "polygon" && !world.hasComponent(entity, PlatformComponent)) boxes = [body];
      else continue;
      for (const box of boxes) {
        if (!overlaps(to, box)) continue;
        if (from && overlaps(from, box) && gap(to, box) > gap(from, box)) continue;
        return entity;
      }
    }
    return undefined;
  }

  /** `canMoveTo` plus polygon walls: the target must be free and the move must not cross a shape. */
  public canMove(
    fromX: number,
    fromY: number,
    toX: number,
    toY: number,
    halfW: number = FEET_HALF_WIDTH,
    feetH: number = FEET_HEIGHT,
    ignoreEntityId?: Entity,
    worldOverride?: World
  ): boolean {
    return (
      !(ignoreEntityId !== undefined && this.edgeStops(ignoreEntityId, fromX, fromY, toX, toY, worldOverride)) &&
      this.canMoveTo(toX, toY, halfW, feetH, ignoreEntityId, worldOverride) &&
      !this.stepBlocked(fromX, fromY, toX, toY, ignoreEntityId, worldOverride, halfW, feetH) &&
      !(ignoreEntityId !== undefined && this.characterBlocks(ignoreEntityId, toX, toY, worldOverride, fromX, fromY))
    );
  }
}
