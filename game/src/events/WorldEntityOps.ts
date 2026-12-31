import {
  isFacing,
  type CommandTarget,
  type Facing,
  type RouteStep,
  type SpriteProps,
  createDefaultComponent,
} from "@shared/engine/index.ts";
import type { World } from "@/ecs/World";
import type { Entity } from "@/ecs/Entity";
import { TransformComponent } from "@/ecs/components/TransformComponent";
import { SpriteComponent } from "@/ecs/components/SpriteComponent";
import { AnimatorComponent } from "@/ecs/components/AnimatorComponent";
import { FreeMovementComponent } from "@/ecs/components/FreeMovementComponent";
import { AIWanderComponent } from "@/ecs/components/AIWanderComponent";
import { GridMovementComponent } from "@/ecs/components/GridMovementComponent";
import { PlayerControlComponent } from "@/ecs/components/PlayerControlComponent";
import { EntityInfoComponent } from "@/ecs/components/EntityInfoComponent";
import { GroupsComponent } from "@/ecs/components/GroupsComponent";
import { MoveRouteComponent, type RouteRequest } from "@/ecs/components/MoveRouteComponent";
import type { SpriteRegistry } from "@/data/spriteRegistry";
import { applySpriteProps, getEntityFacing, setEntityFacing } from "@/sprites/spriteState";
import { playClip, setClipSpeed, stopClip, type PlayHandle, type SpeedChange } from "@/sprites/animatorOps";
import type { AppearanceOverrides, AppearancePersist } from "./AppearanceOverrides";
import type { EntityOps, PlayAnimationOptions, RouteOutcome } from "./types";
import { stepAllowed, tileOfAnchor, type StepQuery } from "@/ecs/systems/AIPathSystem";
import { findPath, gridDistance } from "@/ai/gridPath";
import { EmoteComponent } from "@/ecs/components/EmoteComponent";
import { PlatformComponent } from "@/ecs/components/PlatformComponent";

function tintToHex(tint: number | undefined): string {
  return tint === undefined ? "" : `#${(tint & 0xffffff).toString(16).padStart(6, "0")}`;
}

/** Entity-facing services of the event commands, implemented on the ECS world. */
export class WorldEntityOps implements EntityOps {
  private readonly world: World;
  private readonly sprites: SpriteRegistry;
  private readonly warn: (message: string) => void;
  private readonly appearance?: AppearanceOverrides;
  private readonly getMapId: () => string;
  private readonly ensureCharacter?: (id: string) => void;
  /** Collision queries for planned walks (Approach); without them a walk goes straight. */
  private stepQuery: StepQuery | null = null;

  constructor(
    world: World,
    sprites: SpriteRegistry,
    warn: (message: string) => void = (m) => console.warn(m),
    appearance?: AppearanceOverrides,
    getMapId: () => string = () => "",
    ensureCharacter?: (id: string) => void,
  ) {
    this.world = world;
    this.sprites = sprites;
    this.warn = warn;
    this.appearance = appearance;
    this.getMapId = getMapId;
    this.ensureCharacter = ensureCharacter;
  }

  public findPlayer(): Entity | undefined {
    return this.world.query(PlayerControlComponent)[0];
  }

  public findByEditorId(editorId: string): Entity | undefined {
    for (const [entity, info] of this.world.view(EntityInfoComponent)) {
      if (info.editorId === editorId) return entity;
    }
    return undefined;
  }

  public anchorOf(entity: Entity): { x: number; y: number } | undefined {
    const t = this.world.isAlive(entity) ? this.world.getComponent(entity, TransformComponent) : undefined;
    return t ? { x: t.x, y: t.y } : undefined;
  }

  public editorIdOf(entity: Entity): string {
    return this.world.getComponent(entity, EntityInfoComponent)?.editorId ?? "";
  }

  public inGroup(group: string): Entity[] {
    const out: Entity[] = [];
    for (const [entity, g] of this.world.view(GroupsComponent)) if (g.has(group) && this.world.isAlive(entity)) out.push(entity);
    return out;
  }

  public resolve(target: CommandTarget, self: Entity, other?: Entity): Entity | undefined {
    if (target === "self") return this.world.isAlive(self) ? self : undefined;
    if (target === "player") return this.findPlayer();
    if (target === "other") return other !== undefined && this.world.isAlive(other) ? other : this.findPlayer();
    return this.findByEditorId(target.entity);
  }

  public setFacing(entity: Entity, facing: Facing): void {
    setEntityFacing(this.world, entity, facing);
  }

  public emote(entity: Entity, text: string, ms: number): boolean {
    if (!this.world.isAlive(entity)) return false;
    this.world.addComponent(entity, new EmoteComponent(text, ms));
    return true;
  }

  public faceTowards(entity: Entity, other: Entity): boolean {
    const a = this.world.getComponent(entity, TransformComponent);
    const b = this.world.getComponent(other, TransformComponent);
    if (!a || !b) return false;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    if (dx === 0 && dy === 0) return false;
    const facing: Facing = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : dy > 0 ? "down" : "up";
    setEntityFacing(this.world, entity, facing);
    return true;
  }

  /** Gives planned walks (Approach) the map's collision (the SpatialSystem). */
  public setStepQuery(query: StepQuery | null): void {
    this.stepQuery = query;
  }

  /** Whether the entity's feet would be stopped going from one anchor to another: map tiles, static shapes, solid bodies, characters. */
  public moveBlocked(entity: Entity, fromX: number, fromY: number, toX: number, toY: number): boolean {
    const query = this.stepQuery;
    if (!query) return false;
    if (query.edgeStops?.(entity, fromX, fromY, toX, toY) || !query.isWalkable(toX, toY, entity)) return true;
    if (query.stepBlocked?.(fromX, fromY, toX, toY, entity)) return true;
    return query.characterBlocks?.(entity, toX, toY, undefined, fromX, fromY) ?? false;
  }

  public stepsToward(entity: Entity, other: Entity): Facing[] | null {
    const a = this.world.getComponent(entity, TransformComponent);
    const b = this.world.getComponent(other, TransformComponent);
    if (!a || !b) return null;
    const from = tileOfAnchor(a.x, a.y);
    const goal = tileOfAnchor(b.x, b.y);
    const beside = (t: { col: number; row: number }) => gridDistance(t, goal) === 1;
    const query = this.stepQuery;
    const world = this.world;
    // Without collision: straight there (columns first), a blocked step is skipped by the route.
    const canStep = query
      ? (s: { col: number; row: number }, t: { col: number; row: number }) => stepAllowed(query, world, entity, s, t)
      : (s: { col: number; row: number }, t: { col: number; row: number }) => gridDistance(t, goal) < gridDistance(s, goal);
    return findPath(from, beside, canStep, 600);
  }

  /**
   * The steps that walk `entity` to `tile`, around what is in the way: [] when it stands there, null when there is no way (or no
   * collision queries). A platform goes straight (columns first) through anything, as its own path does.
   */
  public stepsToTile(entity: Entity, tile: { col: number; row: number }): Facing[] | null {
    const t = this.world.getComponent(entity, TransformComponent);
    if (!t) return null;
    const from = tileOfAnchor(t.x, t.y);
    const straight = (): Facing[] => {
      const out: Facing[] = [];
      for (let c = from.col; c !== tile.col; c += Math.sign(tile.col - c)) out.push(tile.col > c ? "right" : "left");
      for (let r = from.row; r !== tile.row; r += Math.sign(tile.row - r)) out.push(tile.row > r ? "down" : "up");
      return out;
    };
    if (this.world.hasComponent(entity, PlatformComponent) || !this.stepQuery) return straight();
    const query = this.stepQuery;
    const world = this.world;
    const goal = (s: { col: number; row: number }) => s.col === tile.col && s.row === tile.row;
    return findPath(from, goal, (s, to) => stepAllowed(query, world, entity, s, to), 800);
  }

  public moveRoute(entity: Entity, steps: RouteStep[], signal?: AbortSignal): Promise<RouteOutcome> {
    return new Promise<RouteOutcome>((resolve) => {
      if (!this.world.isAlive(entity) || steps.length === 0 || signal?.aborted) {
        resolve({ completed: false, blocked: 0 });
        return;
      }
      // Entities without Movement can still be moved by a route (e.g. a statue sliding aside).
      if (!this.world.hasComponent(entity, GridMovementComponent)) {
        this.world.addComponent(entity, new GridMovementComponent({ speed: 100, direction: getEntityFacing(this.world, entity) ?? "down" }));
      }
      let route = this.world.getComponent(entity, MoveRouteComponent);
      if (!route) route = this.world.addComponent(entity, new MoveRouteComponent());
      const queue = route;

      const onAbort = () => {
        const i = queue.queue.indexOf(request);
        if (i >= 0) queue.queue.splice(i, 1);
        if (i === 0) {
          const grid = this.world.getComponent(entity, GridMovementComponent);
          if (grid) {
            grid.pendingDirection = null;
            grid.holdDuration = 0;
          }
        }
        request.resolve({ completed: false, blocked: request.blocked });
      };
      const request: RouteRequest = {
        steps,
        index: 0,
        phase: "idle",
        timer: 0,
        blocked: 0,
        resolve: (result) => {
          signal?.removeEventListener("abort", onAbort);
          resolve(result);
        },
      };
      signal?.addEventListener("abort", onAbort, { once: true });
      queue.queue.push(request);
    });
  }

  public setVisible(entity: Entity, visible: boolean): boolean {
    const sprite = this.world.getComponent(entity, SpriteComponent);
    if (!sprite) return false;
    sprite.visible = visible;
    return true;
  }

  /** The sprite props an entity currently shows (for edits that keep everything but the asset). */
  public readSpriteProps(entity: Entity): SpriteProps {
    const sprite = this.world.getComponent(entity, SpriteComponent);
    const animator = this.world.getComponent(entity, AnimatorComponent);
    const base = createDefaultComponent("Sprite");
    if (!sprite) return { ...base, facing: getEntityFacing(this.world, entity) ?? base.facing };
    return {
      asset: sprite.assetId,
      facing: getEntityFacing(this.world, entity) ?? "down",
      animation: animator?.explicitClip ?? "",
      animSpeed: animator?.animSpeed ?? 1,
      frame: typeof sprite.frame === "number" ? sprite.frame : 0,
      offsetX: sprite.offsetX,
      offsetY: sprite.offsetY,
      scale: sprite.scale,
      flipX: sprite.flipX,
      tint: tintToHex(sprite.tint),
      opacity: sprite.alpha,
      visible: sprite.visible,
    };
  }

  public changeSprite(entity: Entity, asset: string, animation: string, persist: AppearancePersist = "state"): boolean {
    const ok = this.swapCharacter(entity, asset, animation);
    if (ok && persist !== "state" && this.appearance) {
      const editorId = this.world.getComponent(entity, EntityInfoComponent)?.editorId;
      if (editorId) {
        const isPlayer = this.world.hasComponent(entity, PlayerControlComponent);
        this.appearance.set(this.getMapId(), editorId, { asset, animation, persist }, persist === "forever" && isPlayer);
      }
    }
    return ok;
  }

  /** Re-applies the stored override (map / forever) of an entity, e.g. after its event state changed or it spawned. */
  public applyStoredAppearance(entity: Entity): boolean {
    const editorId = this.world.getComponent(entity, EntityInfoComponent)?.editorId;
    const stored = editorId ? this.appearance?.get(this.getMapId(), editorId) : undefined;
    if (!stored) return false;
    return this.swapCharacter(entity, stored.asset, stored.animation);
  }

  /** A character swap keeps facing, activity and mode; an explicit clip is dropped unless `animation` names one. */
  private swapCharacter(entity: Entity, asset: string, animation: string): boolean {
    const current = this.readSpriteProps(entity);
    const facing = current.facing;
    // A character nobody asked for yet is loaded now; its graphic shows as soon as the texture arrives.
    if (asset) this.ensureCharacter?.(asset);
    const before = this.world.getComponent(entity, AnimatorComponent)?.def?.profile;
    const after = this.sprites.character(asset)?.profile;
    if (before && after && before !== after) this.warn(`[Event] changeSprite: "${asset}" is a "${after}" character but this one is "${before}"; animations may not match`);
    const ok = applySpriteProps(this.world, entity, { ...current, asset, animation, frame: 0 }, this.sprites, this.warn);
    if (ok && isFacing(facing)) setEntityFacing(this.world, entity, facing);
    return ok;
  }

  public playAnimation(entity: Entity, animation: string, options: PlayAnimationOptions = {}): PlayHandle | null {
    const animator = this.world.getComponent(entity, AnimatorComponent);
    return animator ? playClip(animator, animation, options) : null;
  }

  public stopAnimation(entity: Entity): boolean {
    const animator = this.world.getComponent(entity, AnimatorComponent);
    if (!animator) return false;
    stopClip(animator);
    return true;
  }

  public setAnimationSpeed(entity: Entity, change: SpeedChange): boolean {
    const animator = this.world.getComponent(entity, AnimatorComponent);
    if (!animator) return false;
    setClipSpeed(animator, change);
    return true;
  }

  public setMovementMode(entity: Entity, mode: string): boolean {
    const animator = this.world.getComponent(entity, AnimatorComponent);
    if (!animator || !/^[A-Za-z0-9_-]+$/.test(mode)) return false;
    animator.mode = mode;
    return true;
  }

  public setMoveSpeed(entity: Entity, speed: number): boolean {
    if (!Number.isFinite(speed) || speed <= 0) return false;
    const grid = this.world.getComponent(entity, GridMovementComponent);
    const free = this.world.getComponent(entity, FreeMovementComponent);
    if (!grid && !free) return false;
    if (grid) grid.speed = speed;
    if (free) free.speed = speed;
    // A wandering NPC applies its own speed to the grid on every step.
    const wander = this.world.getComponent(entity, AIWanderComponent);
    if (wander) wander.speed = speed;
    return true;
  }
}
