// What the game's camera looks at (docs/engine-design.md "Camera"): the first current Camera of the map, else the player,
// until a command or a script (`game.camera`) makes it follow another node, pan to a point or zoom. Pure: the Game scene
// asks it once per frame (`update`) and puts the answer on the Phaser camera (follow point, lag, zoom, bounds).

import type { Entity } from "@/ecs";
import type { World } from "@/ecs/World";
import { CameraComponent } from "@/ecs/components/CameraComponent";
import { TransformComponent } from "@/ecs/components/TransformComponent";
import { DEFAULT_CAMERA, cameraLook, clampZoom, easeInOut, type CameraPoint } from "@shared/engine/camera.ts";
import type { CameraProps } from "@shared/engine/types.ts";
import type { CameraService } from "@/events/types";

/** What the controller reads from the world. */
export interface CameraWorld {
  /** Where the entity's anchor is now; null when it is gone. */
  anchorOf(entity: Entity): CameraPoint | null;
  /** The node followed by default: the first entity with a current Camera, else the player (null = no player yet). */
  defaultTarget(): Entity | null;
  /** The entity's Camera (null: it has none, so the player's default camera is used for it). */
  cameraOf(entity: Entity): CameraProps | null;
  /**
   * Makes the entity's Camera the current one (every other Camera stops being current); null = none is, so the player is
   * followed. False (nothing changed) when the entity has no Camera.
   */
  setCurrent(entity: Entity | null): boolean;
}

/** The world as the camera reads it: anchors from Transforms, the first current Camera, else `player()`. */
export function cameraWorldOf(world: World, player: () => Entity | null | undefined): CameraWorld {
  return {
    anchorOf: (e) => {
      const t = world.isAlive(e) ? world.getComponent(e, TransformComponent) : undefined;
      return t ? { x: t.x, y: t.y } : null;
    },
    defaultTarget: () => {
      for (const [entity, camera] of world.view(CameraComponent) as [Entity, CameraComponent][]) if (camera.current) return entity;
      return player() ?? null;
    },
    cameraOf: (e) => world.getComponent(e, CameraComponent)?.props ?? null,
    setCurrent: (entity) => {
      if (entity !== null && !(world.isAlive(entity) && world.getComponent(entity, CameraComponent))) return false;
      for (const [e, camera] of world.view(CameraComponent) as [Entity, CameraComponent][]) camera.current = e === entity;
      return true;
    },
  };
}

export interface CameraFrame {
  /** The world point in the middle of the view (null = nothing to look at yet). */
  look: CameraPoint | null;
  /** Times the game's zoom. */
  zoom: number;
  /** Seconds the camera takes to catch up with `look`: 0 while a pan places it, null = the game setting. */
  lag: number | null;
  /** The Camera whose limits apply (null = the whole map). */
  limits: CameraProps | null;
  /** The node followed (null while it holds a point). */
  following: Entity | null;
  /**
   * While a follow / pan / reset glides: how far along it is (0..1, eased) and where it ends (the look of the new target,
   * not limited). The view glides from where it was to that point kept inside the new limits. Null otherwise.
   */
  pan: { t: number; destination: CameraPoint } | null;
}

type Target = { kind: "default" } | { kind: "node"; entity: Entity } | { kind: "point"; point: CameraPoint };

interface Tween {
  from: number;
  to: number;
  elapsed: number;
  ms: number;
  done: () => void;
}

interface Pan {
  from: CameraPoint;
  /** The zoom when it started: the zoom glides to the new target's with the look. */
  fromZoom: number;
  elapsed: number;
  ms: number;
  done: () => void;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export class CameraController implements CameraService {
  private readonly world: CameraWorld;
  private target: Target = { kind: "default" };
  private pan: Pan | null = null;
  private zoomTween: Tween | null = null;
  /** The zoom set by a command or script (null = the followed camera's). */
  private zoomOverride: number | null = null;
  /** The look offset set by a script (null = the followed camera's). */
  private offsetOverride: CameraPoint | null = null;
  private last: CameraFrame = { look: null, zoom: 1, lag: null, limits: null, following: null, pan: null };

  constructor(world: CameraWorld) {
    this.world = world;
  }

  /** Follows a node (null = back to the map's camera / the player); with `ms` it glides there first. Resolves when it arrived. */
  public follow(entity: Entity | null, ms = 0): Promise<void> {
    this.target = entity === null ? { kind: "default" } : { kind: "node", entity };
    return this.startPan(ms);
  }

  /** Looks at a world point and stays there (until `follow` / `reset`), gliding over `ms`. */
  public panTo(point: CameraPoint, ms = 0): Promise<void> {
    this.target = { kind: "point", point: { x: point.x, y: point.y } };
    return this.startPan(ms);
  }

  /** Zooms to `zoom` (times the game's) over `ms`; resolves when it got there. */
  public zoomTo(zoom: number, ms = 0): Promise<void> {
    this.zoomTween?.done();
    const to = clampZoom(zoom);
    if (ms <= 0) {
      this.zoomTween = null;
      this.zoomOverride = to;
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      this.zoomTween = { from: this.last.zoom, to, elapsed: 0, ms, done: resolve };
    });
  }

  /** Where it looks, in pixels from the followed node's anchor (null = its Camera's own offset). */
  public setOffset(offset: CameraPoint | null): void {
    this.offsetOverride = offset ? { x: offset.x, y: offset.y } : null;
  }

  /** Back to the map's camera (or the player) with its own zoom and offset; with `ms` it glides and zooms back. */
  public reset(ms = 0): Promise<void> {
    this.offsetOverride = null;
    const moved = this.follow(null, ms);
    if (ms <= 0) {
      this.zoomTween?.done();
      this.zoomTween = null;
      this.zoomOverride = null;
      return moved;
    }
    if (this.zoomOverride === null && !this.zoomTween) return moved;
    const to = this.cameraOfTarget({ kind: "default" }).zoom;
    const zoomed = this.zoomTo(to, ms).then(() => {
      // the map camera's own zoom again (unless something zoomed since)
      if (!this.zoomTween && this.zoomOverride === to) this.zoomOverride = null;
    });
    return Promise.all([moved, zoomed]).then(() => undefined);
  }

  /**
   * Makes the node's Camera the current one (Godot's `make_current`) and goes to it like `reset`: its zoom, offset and
   * limits, gliding over `ms`. null = no Camera is current: back to the player. False when the node has no Camera.
   */
  public makeCurrent(entity: Entity | null, ms = 0): { ok: boolean; done: Promise<void> } {
    if (!this.world.setCurrent(entity)) return { ok: false, done: Promise.resolve() };
    return { ok: true, done: this.reset(ms) };
  }

  /** A new map: the map's own camera, nothing running (pending pans and zooms resolve now). */
  public clear(): void {
    this.pan?.done();
    this.zoomTween?.done();
    this.pan = null;
    this.zoomTween = null;
    this.zoomOverride = null;
    this.offsetOverride = null;
    this.target = { kind: "default" };
    this.last = { look: null, zoom: 1, lag: null, limits: null, following: null, pan: null };
  }

  /** The frame `update` gave last. */
  public get frame(): Readonly<CameraFrame> {
    return this.last;
  }

  /** Where the camera looks and how, `dt` ms after the last frame. */
  public update(dt: number): CameraFrame {
    // A followed node that is gone hands the camera back to the map's.
    if (this.target.kind === "node" && !this.world.anchorOf(this.target.entity)) this.target = { kind: "default" };
    const cameraProps = this.cameraOfTarget(this.target);
    let look = this.lookOf(this.target, cameraProps);
    let lag: number | null = cameraProps.ownLag ? cameraProps.lag : null;
    let zoom = this.zoomOverride ?? cameraProps.zoom;
    let panFrame: CameraFrame["pan"] = null;
    const pan = this.pan;
    if (pan && look) {
      pan.elapsed += dt;
      const t = easeInOut(pan.elapsed / pan.ms);
      panFrame = { t, destination: look };
      look = { x: lerp(pan.from.x, look.x, t), y: lerp(pan.from.y, look.y, t) };
      zoom = lerp(pan.fromZoom, zoom, t);
      lag = 0;
      if (pan.elapsed >= pan.ms) {
        this.pan = null;
        panFrame = null;
        pan.done();
      }
    }
    const tween = this.zoomTween;
    if (tween) {
      tween.elapsed += dt;
      zoom = lerp(tween.from, tween.to, easeInOut(tween.elapsed / tween.ms));
      if (tween.elapsed >= tween.ms) {
        this.zoomTween = null;
        this.zoomOverride = tween.to;
        zoom = tween.to;
        tween.done();
      }
    }
    const following = this.target.kind === "node" ? this.target.entity : this.target.kind === "default" ? this.world.defaultTarget() : null;
    const limitsOf = this.target.kind === "point" ? this.cameraOfTarget({ kind: "default" }) : cameraProps;
    this.last = { look, zoom: clampZoom(zoom), lag, limits: limitsOf.limit === "box" ? limitsOf : null, following, pan: panFrame };
    return this.last;
  }

  private startPan(ms: number): Promise<void> {
    this.pan?.done();
    this.pan = null;
    const from = this.last.look;
    if (ms <= 0 || !from) return Promise.resolve();
    return new Promise((resolve) => {
      this.pan = { from: { ...from }, fromZoom: this.last.zoom, elapsed: 0, ms, done: resolve };
    });
  }

  /** The Camera that shapes the view of a target: the followed node's, else the player's default one. */
  private cameraOfTarget(target: Target): CameraProps {
    const entity = target.kind === "node" ? target.entity : target.kind === "default" ? this.world.defaultTarget() : null;
    if (entity === null) return target.kind === "point" ? this.cameraOfTarget({ kind: "default" }) : DEFAULT_CAMERA;
    return this.world.cameraOf(entity) ?? DEFAULT_CAMERA;
  }

  private lookOf(target: Target, props: CameraProps): CameraPoint | null {
    if (target.kind === "point") return target.point;
    const entity = target.kind === "node" ? target.entity : this.world.defaultTarget();
    const anchor = entity === null ? null : this.world.anchorOf(entity);
    return anchor ? cameraLook(anchor, this.offsetOverride ? { offsetX: this.offsetOverride.x, offsetY: this.offsetOverride.y } : props) : null;
  }
}
