import {
  DEFAULT_INTERACT_RANGE,
  DEFAULT_NEAR_RANGE,
  MAX_TRIGGER_RANGE,
  areaCoversTile,
  triggerAreasBox,
  entryArea,
  entryBlocks,
  entryGroup,
  entryInput,
  entryInterval,
  entryPriority,
  entryRange,
  entryWho,
  nodeHearsSignal,
  signalOfNode,
  type Condition,
  type EventState,
  type Facing,
  type GraphNode,
  type TriggerAreaDef,
} from "@shared/engine/index.ts";
import { System } from "@/ecs/System";
import { actionsOf } from "@/input/keys";
import type { World } from "@/ecs/World";
import type { Entity } from "@/ecs/Entity";
import { TransformComponent } from "@/ecs/components/TransformComponent";
import { ColliderComponent } from "@/ecs/components/ColliderComponent";
import { EventComponent } from "@/ecs/components/EventComponent";
import { GridMovementComponent } from "@/ecs/components/GridMovementComponent";
import { FreeMovementComponent } from "@/ecs/components/FreeMovementComponent";
import { PlayerControlComponent } from "@/ecs/components/PlayerControlComponent";
import { AreaComponent } from "@/ecs/components/AreaComponent";
import { HopComponent } from "@/ecs/components/HopComponent";
import { MoveRouteComponent } from "@/ecs/components/MoveRouteComponent";
import { GroupsComponent } from "@/ecs/components/GroupsComponent";
import { AnimatorComponent } from "@/ecs/components/AnimatorComponent";
import { SightComponent } from "@/ecs/components/SightComponent";
import { CarriedComponent, PlatformComponent } from "@/ecs/components/PlatformComponent";
import { settingsStore } from "@/core/SettingsStore";
import { gameState } from "@/core/GameState";
import { EventBus, Events } from "@/utils/EventBus";
import { GAME_CONSTANTS } from "@/constants/game";
import type { EventRuntime } from "./EventRuntime";
import { evaluateConditions } from "./conditions";
import { isUsableShape, pointInShape, translatePoints, type ShapePoint } from "@shared/collisionShapes.ts";
import { sightBounds, sightCovers, sightEye, sightPolygons } from "@shared/engine/sight.ts";
import { bridgeOf, canMeet } from "@/ecs/bridges";
import { areaCovers, coversTile, footprint, tileOfAnchor, type Tile, type TileRange } from "./footprint";
import { eventSides, exitSideAllows, sideAllows, stepDirection } from "@shared/engine/eventNodes.ts";

/** A tile and the bridge one is on there (null = the ground). */
type Footed = Tile & { on: Entity | null };

const OFFSETS: Record<Facing, { dc: number; dr: number }> = {
  left: { dc: -1, dr: 0 },
  right: { dc: 1, dr: 0 },
  up: { dc: 0, dr: -1 },
  down: { dc: 0, dr: 1 },
};
const FACINGS: Facing[] = ["down", "left", "right", "up"];

/** Consecutive instant restarts of one blocking, repeating event node before we warn that it never switches itself off. */
const REPEAT_WARN_AFTER = 300;

/** Background runs of these event nodes stop when their state is no longer the active one. */
const STOPS_WITH_STATE = new Set(["onActivated", "onTimer", "whileInside"]);


/** How far apart (px) the points are that a Sight checks along the line to a target. */
const SIGHT_SAMPLE_PX = 4;

/** Someone a Sight may see: the middle of their tile, in map pixels. */
interface SightTarget {
  entity: Entity;
  x: number;
  y: number;
  isPlayer: boolean;
}

/** A solid body that hides things from a Sight: a box, or a polygon wall (`shape`). */
interface SightSolid {
  entity: Entity;
  box?: { left: number; right: number; top: number; bottom: number };
  shape?: { points: ShapePoint[]; closed: boolean };
}

/** An event node of an active state that could start. */
interface Match {
  entity: Entity;
  index: number;
  state: EventState;
  node: GraphNode;
  /** Tiles between the player and the event (On Interact); the nearer one wins a tie in priority. */
  dist: number;
  /** Who caused it: the command target Other. */
  other?: Entity;
  /** What the signal that started it carries (On Signal). */
  data?: Readonly<Record<string, unknown>>;
}

/** What a plugin passes to `fire`. */
export interface FireOptions {
  /** Only this entity's event nodes (default: every entity's). */
  entity?: Entity;
  /** Who caused it (the command target Other). */
  other?: Entity;
  /** Data the runs read (params with `{ $signal: key }`), like a signal's. */
  data?: Readonly<Record<string, unknown>>;
  /** Only the event nodes this takes (read their params). */
  accept?: (node: GraphNode) => boolean;
}

const nodeKey = (entity: Entity, node: GraphNode): string => `${entity}:${node.id}`;
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const num = (v: unknown, fallback: number): number => (typeof v === "number" && Number.isFinite(v) ? v : fallback);

/**
 * Decides when event nodes start (docs/scenes-and-scripting-plan.md, docs/event-graph-spec.md). Runs after the
 * MovementSystem (priority 350) so it sees arrivals of the same frame. Every run honours its event node's `blocks`
 * (input locked, one at a time, or in the background); when several could start from the same thing (one key press,
 * one step) the highest `priority` wins, then the nearest, then entity order. One run per event node at a time.
 *
 * Areas detect, bodies collide: the event nodes about places look at the entity's Areas only (all of them, or the one
 * the node names), never at its StaticBody. A "body" is anything that walks (grid or free movement): the player and
 * the characters.
 *
 *  - On Interact: the queued action key / tap looks at the tile the player stands on, the tiles in front (up to the
 *    node's reach), then, unless it says "only when facing it" or "from side", the other three neighbours;
 *  - On Enter / On Exit: a body's step ENDS on / has left a tile of the Areas (also when it chains straight into the
 *    next step), filtered by `who`; arriving on a map does not count for the spawn tile;
 *  - While Inside: when a body is in the Areas, and again every `interval` seconds while it stays;
 *  - On Near: the player comes within `range` tiles of the Areas' box (optionally in sight); once per approach;
 *  - On Bump: a body tried to step into the entity's solid body (StaticBody) and was stopped; a character that walks
 *    into another character (an NPC into the player) starts its own On Bump too, with Other = the one it walked into;
 *  - On Timer: after `interval` seconds of the state being active (again and again with `repeat`);
 *  - On Input: the action / cancel key, pressed while the player can move;
 *  - On Animation: its sprite finished a clip or showed a frame (marks left by the RenderBridgeSystem);
 *  - On Game State: its conditions became true (checked every frame; a blocked one waits while they still hold);
 *  - On Activated: once when the state becomes active (again whenever it ends with `repeat`);
 *  - On Map Enter: once, when the map has been loaded; On Map Leave runs from EventRuntime.runMapLeave;
 *  - On Signal: a signal of that name was sent (by `from`, or by anyone); Areas send `body_entered` / `body_exited`
 *    when a body steps into / out of them, `area_entered` / `area_exited` when another Area touches them,
 *    `interacted` when the player presses the action key at them (On Interact's default reach, per Area) and
 *    `near_entered` / `near_exited` as the player comes within On Near's default distance; a Sight `spotted` / `lost`
 *    when the player comes into / goes out of view; a solid body or a walker `bumped` (both sides of a bump); a sprite
 *    `animation_finished` when a clip that does not loop ends; an Emit Signal command its own. Built-in ones are only
 *    looked for while an On Signal node listens to them. A blocking listener waits for the running
 *    cutscene; one already running misses it.
 * Plugins start their own event nodes with `fire`.
 */
export class TriggerSystem extends System {
  public priority = 350;

  private readonly runtime: EventRuntime;
  private readonly tileSize: number;
  private actionQueued = false;
  /** Actions of the Input Map pressed since the last update (On Input). */
  private inputs: string[] = [];
  /** The tile each body stands on, as far as enter / exit have been handled. */
  private readonly bodyTiles = new Map<Entity, Footed>();
  /** The platform carrying each body, kept until the tile change of its ride has been looked at: a rider never steps into
   * or out of the Areas of the platform it stands on (an elevator's On Enter does not fire again at the top). */
  private readonly carriers = new Map<Entity, Entity>();
  /** Steps whose enter half waits for a blocking exit run to end. */
  private pendingEnters: Array<{ body: Entity; from: Footed; to: Footed; carrier?: Entity }> = [];
  /** The tile each body last bumped into (a bump fires once per push). */
  private readonly bumps = new Map<Entity, string>();
  /** The same for the `bumped` signal (kept apart: it does not wait for On Bump nodes to start). */
  private readonly bumpSignals = new Map<Entity, string>();
  /** Whether the player was near each entity at the last look (the `near_entered` / `near_exited` signals). */
  private readonly nearSignals = new Map<Entity, boolean>();
  /** The entity a run of an event node started on since it was last cleared (tryAction asks who got the key press). */
  private lastStarted: Entity | undefined;
  private readonly activated = new Map<string, EventState>();
  private readonly repeatRestarts = new Map<string, number>();
  private readonly timers = new Map<string, { state: EventState; elapsed: number; done: boolean }>();
  private readonly inside = new Map<string, { state: EventState; elapsed: number }>();
  private readonly near = new Map<string, { state: EventState; inside: boolean }>();
  private readonly gameStates = new Map<string, { state: EventState; holds: boolean; pending: boolean }>();
  private mapEnterPending: Match[] = [];
  /** Listeners of a signal that were blocked by a running cutscene: they start once it ends (if still active). */
  private signalPending: Match[] = [];
  /** The active states' event nodes by type, built once per update. */
  private index: Map<string, Match[]> | null = null;
  /** Areas touching other entities' Areas at the last look: `${entity}:${areaId}:${other}` ('' = its one plain Area). */
  private readonly areaTouches = new Set<string>();
  private terrainAt: ((col: number, row: number) => string) | null = null;
  /** Tells whether a tile hides things from sight (a solid thing stands on it). Without it nothing does. */
  private sightBlocked: ((col: number, row: number, ignore: Entity) => boolean) | null = null;
  /** Tells whether the map's own collision is at a point in map pixels (a Sight does not see through it). */
  private sightWalls: ((x: number, y: number) => boolean) | null = null;
  /**
   * Key presses. Presses made while input is locked are dropped on purpose: the press that dismisses the last
   * dialogue must not start the same NPC's event again.
   */
  private readonly onAction = () => {
    this.requestAction();
    this.queueInput("action");
  };
  private readonly onCancel = () => this.queueInput("cancel");
  /** A key: the other actions of the Input Map it presses (action and cancel come as their own events, taps send them too). */
  private readonly onKey = (key: unknown) => {
    for (const action of actionsOf(String(key))) if (action !== "action" && action !== "cancel") this.queueInput(action);
  };
  private attached = false;

  constructor(runtime: EventRuntime, tileSize: number = GAME_CONSTANTS.TILE_SIZE) {
    super();
    this.runtime = runtime;
    this.tileSize = tileSize;
  }

  /** Listens for the action and cancel keys and the other actions of the Input Map. Taps call `tryActionAt` / `requestAction` themselves. */
  public attach(): void {
    if (this.attached) return;
    this.attached = true;
    EventBus.on(Events.INPUT_ACTION, this.onAction);
    EventBus.on(Events.INPUT_CANCEL, this.onCancel);
    EventBus.on(Events.INPUT_KEY, this.onKey);
  }

  public detach(): void {
    if (!this.attached) return;
    this.attached = false;
    EventBus.off(Events.INPUT_ACTION, this.onAction);
    EventBus.off(Events.INPUT_CANCEL, this.onCancel);
    EventBus.off(Events.INPUT_KEY, this.onKey);
  }

  public destroy(): void {
    this.detach();
  }

  /** The kind of ground of a tile (the map's terrain kinds, '' = none): On Terrain reads it. */
  public setTerrain(fn: ((col: number, row: number) => string) | null): void {
    this.terrainAt = fn;
  }

  /** Whether the map's own collision is at a point (map pixels): what a Sight cannot see through. Without it nothing is. */
  public setSightWalls(fn: ((x: number, y: number) => boolean) | null): void {
    this.sightWalls = fn;
  }

  /** The line of sight of On Near stops at tiles this says are blocked (never the two end tiles). */
  public setSightBlocker(fn: ((col: number, row: number, ignore: Entity) => boolean) | null): void {
    this.sightBlocked = fn;
  }

  /** An action press nothing answered: what else the player may do with it (climb a wall). */
  public onUnusedAction: ((world: World, player: Entity) => void) | null = null;

  /** Queues an action press for On Interact; it is handled at the next update (never inside the key event). */
  public requestAction(): void {
    if (gameState.isInputLocked || this.runtime.isBlocking) return;
    this.actionQueued = true;
  }

  /** Queues a key press for On Input (handled at the next update). */
  public queueInput(input: string): void {
    if (gameState.isInputLocked || this.runtime.isBlocking) return;
    if (!this.inputs.includes(input)) this.inputs.push(input);
  }

  /** Forget where the bodies stand (call after a map load or a same-map warp so the spawn tile does not fire). */
  public resetTouchState(world: World): void {
    this.bodyTiles.clear();
    this.carriers.clear();
    this.pendingEnters = [];
    this.bumps.clear();
    this.bumpSignals.clear();
    this.actionQueued = false;
    this.inputs = [];
    for (const body of this.bodies(world)) this.bodyTiles.set(body, this.footed(world, body));
  }

  /**
   * A map was loaded (call after `EventRuntime.onMapLoaded`): everything started per map begins afresh, and the On Map
   * Enter nodes of the states that are active now will run.
   */
  public onMapEntered(world: World): void {
    this.activated.clear();
    this.repeatRestarts.clear();
    this.timers.clear();
    this.inside.clear();
    this.near.clear();
    this.nearSignals.clear();
    this.gameStates.clear();
    this.signalPending = [];
    this.areaTouches.clear();
    this.index = null;
    this.runtime.takeSignals(); // signals of the old map are not heard here
    this.mapEnterPending = this.collect(world, "onMapEnter");
  }

  public onEntityDestroyed(_world: World, entity: Entity): void {
    this.runtime.cancel(entity);
    this.bodyTiles.delete(entity);
    this.carriers.delete(entity);
    for (const [body, by] of [...this.carriers]) if (by === entity) this.carriers.delete(body);
    this.bumps.delete(entity);
    this.bumpSignals.delete(entity);
    this.nearSignals.delete(entity);
    const mine = `${entity}:`;
    for (const map of [this.activated, this.repeatRestarts, this.timers, this.near, this.gameStates]) {
      for (const k of [...map.keys()]) if (k.startsWith(mine)) map.delete(k);
    }
    for (const k of [...this.inside.keys()]) if (k.startsWith(mine) || k.endsWith(`:${entity}`)) this.inside.delete(k);
    for (const k of [...this.areaTouches]) if (k.startsWith(mine) || k.endsWith(`:${entity}`)) this.areaTouches.delete(k);
    this.signalPending = this.signalPending.filter((p) => p.entity !== entity && p.other !== entity);
    this.mapEnterPending = this.mapEnterPending.filter((p) => p.entity !== entity);
    this.pendingEnters = this.pendingEnters.filter((p) => p.body !== entity);
  }

  public update(world: World, delta: number): void {
    this.runtime.update(delta);
    this.index = null;

    const player = this.findPlayer(world);
    if (player === undefined) return;

    this.cancelStaleBackground(world);
    this.startMapEnter(world);
    this.startActivated(world);
    this.startTimers(world, delta);
    this.checkGameState(world);
    this.checkBodies(world);
    this.checkWhileInside(world, delta);
    this.checkNear(world, player);
    this.checkNearSignals(world, player);
    this.checkBumps(world);
    this.checkSight(world, player);
    this.checkAreaTouches(world);
    this.checkAnimations(world);
    this.startSignals(world);

    if (this.actionQueued) {
      this.actionQueued = false;
      if (!gameState.isInputLocked && !this.runtime.isBlocking && !this.tryAction(world, player)) this.onUnusedAction?.(world, player);
    }
    this.startInputs(world, player);
  }

  /**
   * Starts the event nodes of `type` in the active states (a plugin's own event node, `myPlugin.onSomething`): of one
   * entity or of all, the ones `accept` takes, by priority. Returns how many started. A plugin's game part decides when.
   */
  public fire(world: World, type: string, options: FireOptions = {}): number {
    let n = 0;
    const found = this.collect(world, type).filter((m) => (options.entity === undefined || m.entity === options.entity) && (!options.accept || options.accept(m.node)));
    for (const m of this.byPriority(found)) if (this.start({ ...m, ...(options.other !== undefined ? { other: options.other } : {}), ...(options.data !== undefined ? { data: options.data } : {}) })) n++;
    return n;
  }

  // ── the active event nodes ────────────────────────────────────────────────────────────────────

  /** The active states' event nodes of `type` (fresh: not the per-update index). */
  private collect(world: World, type: string): Match[] {
    const out: Match[] = [];
    for (const [entity, ev] of world.view(EventComponent)) {
      if (ev.activeState < 0) continue;
      for (const node of ev.entriesOf(ev.activeState, type)) out.push({ entity, index: ev.activeState, state: ev.states[ev.activeState], node, dist: 0 });
    }
    return out;
  }

  /** The active states' event nodes of `type`, from the index built once per update (states change only in `runtime.update`). */
  private entries(world: World, type: string): readonly Match[] {
    if (!this.index) {
      const index = new Map<string, Match[]>();
      for (const [entity, ev] of world.view(EventComponent)) {
        if (ev.activeState < 0) continue;
        const state = ev.states[ev.activeState];
        for (const node of ev.entriesOf(ev.activeState)) {
          let list = index.get(node.type);
          if (!list) index.set(node.type, (list = []));
          list.push({ entity, index: ev.activeState, state, node, dist: 0 });
        }
      }
      this.index = index;
    }
    return this.index.get(type) ?? [];
  }

  private start(m: Match, faceTarget?: Entity): boolean {
    const started =
      this.runtime.start(m.entity, m.index, m.node, {
        ...(m.other !== undefined ? { other: m.other } : {}),
        ...(m.data !== undefined ? { data: m.data } : {}),
        ...(faceTarget !== undefined ? { faceTarget } : {}),
      }) !== null;
    if (started) this.lastStarted = m.entity;
    return started;
  }

  /** Starts the best of `matches` (highest priority, then nearest, then the order given); one press starts one event node. */
  private startFirst(matches: Match[], faceTarget?: Entity): boolean {
    for (const m of this.byPriority(matches)) if (this.start(m, faceTarget)) return true;
    return false;
  }

  /** Starts every one of `matches` that can (a blocking one keeps the other blocking ones out, a background one does not). */
  private startAll(matches: Match[]): boolean {
    let any = false;
    for (const m of this.byPriority(matches)) if (this.start(m)) any = true;
    return any;
  }

  private byPriority(matches: readonly Match[]): Match[] {
    return [...matches].sort((a, b) => entryPriority(b.node) - entryPriority(a.node) || a.dist - b.dist);
  }

  private running(m: Match): boolean {
    return this.runtime.isRunning(m.entity, m.node.id);
  }

  /** Whether the node's Areas (the one it names, or all of them) cover the tile. Without an Area nothing does. */
  private covers(world: World, m: Match, tile: Tile): boolean {
    const area = world.getComponent(m.entity, AreaComponent);
    const t = world.getComponent(m.entity, TransformComponent);
    return !!area && !!t && areaCovers(area, t, entryArea(m.node), tile, this.tileSize);
  }

  /** The same for a body standing there: on the level the entity is on. */
  private coversFooted(world: World, m: Match, tile: Footed): boolean {
    return bridgeOf(world, m.entity) === tile.on && this.covers(world, m, tile);
  }

  /** Whether `body` is someone the node's `who` counts (never the node's own entity). */
  private counts(world: World, node: GraphNode, body: Entity, self: Entity): boolean {
    if (body === self) return false;
    const isPlayer = world.hasComponent(body, PlayerControlComponent);
    switch (entryWho(node)) {
      case "player":
        return isPlayer;
      case "character":
        return !isPlayer;
      case "any":
        return true;
      case "group": {
        const group = entryGroup(node);
        return group !== "" && (world.getComponent(body, GroupsComponent)?.has(group) ?? false);
      }
    }
  }

  // ── interact ──────────────────────────────────────────────────────────────────────────────────

  /** Runs the action press now. Returns true when an event node started. */
  public tryAction(world: World, player: Entity): boolean {
    const nodes = this.entries(world, "onInteract");
    const here = this.aheadTile(world, player);
    const facing = this.facingOf(world, player);
    this.lastStarted = undefined;
    const started = nodes.length > 0 && this.runInteract(world, player, nodes, here, facing);
    this.sendInteracted(world, player, this.interactTiles(here, facing), this.lastStarted);
    return started;
  }

  /** The On Interact nodes' search: the tiles under and ahead of the player, then the other neighbours. */
  private runInteract(world: World, player: Entity, nodes: readonly Match[], here: Tile, facing: Facing): boolean {
    const matches: Match[] = [];
    const seen = new Set<string>();
    const look = (tile: Tile, dist: number, inFront: boolean) => {
      for (const m of nodes) {
        const k = nodeKey(m.entity, m.node);
        if (seen.has(k) || m.entity === player || dist > entryRange(m.node)) continue;
        if (!inFront && m.node.params.mustFace === true) continue;
        if (eventSides(m.node.params).length > 0 && (!inFront || dist === 0 || !sideAllows(m.node.params, facing))) continue;
        if (this.running(m) || !this.covers(world, m, tile) || !canMeet(world, player, m.entity)) continue;
        seen.add(k);
        matches.push({ ...m, dist, other: player });
      }
    };
    look(here, 0, true);
    for (let k = 1; k <= MAX_TRIGGER_RANGE; k++) look({ col: here.col + OFFSETS[facing].dc * k, row: here.row + OFFSETS[facing].dr * k }, k, true);
    for (const f of FACINGS) look({ col: here.col + OFFSETS[f].dc, row: here.row + OFFSETS[f].dr }, 1, false);
    return this.startFirst(matches, player);
  }

  /** The tiles an On Interact with default settings looks at for a press: the player's, ahead up to the reach, the neighbours. */
  private interactTiles(here: Tile, facing: Facing): Tile[] {
    const tiles: Tile[] = [here];
    for (let k = 1; k <= DEFAULT_INTERACT_RANGE; k++) tiles.push({ col: here.col + OFFSETS[facing].dc * k, row: here.row + OFFSETS[facing].dr * k });
    for (const f of FACINGS) tiles.push({ col: here.col + OFFSETS[f].dc, row: here.row + OFFSETS[f].dr });
    return tiles;
  }

  /**
   * The `interacted` signal of an action press (or tap): the first of `tiles` an Area of another entity covers names the
   * entity (the one that got the press when `preferred` ran an On Interact), and each of its Areas that covers it sends
   * the signal (`via` = the Area's id when they are listed), Other = the player. Only looked at while something listens;
   * it does not depend on the entity having an On Interact of its own.
   */
  private sendInteracted(world: World, player: Entity, tiles: readonly Tile[], preferred?: Entity): void {
    if (!this.listenedSignals(world).has("interacted")) return;
    const covering = (entity: Entity, tile: Tile): TriggerAreaDef[] | "plain" | null => {
      const area = world.getComponent(entity, AreaComponent);
      const t = world.getComponent(entity, TransformComponent);
      if (!area || !t) return null;
      if (area.areas.length === 0) return coversTile(footprint(t, area, this.tileSize), tile) ? "plain" : null;
      const hit = area.areas.filter((a) => areaCoversTile(a, t.x, t.y, tile.col, tile.row, this.tileSize));
      return hit.length > 0 ? hit : null;
    };
    const send = (entity: Entity, tile: Tile): boolean => {
      const hit = covering(entity, tile);
      if (hit === null) return false;
      if (hit === "plain") this.runtime.sendSignal(entity, "interacted", undefined, player);
      else for (const a of hit) this.runtime.sendSignal(entity, "interacted", a.id, player);
      return true;
    };
    if (preferred !== undefined && preferred !== player && tiles.some((t) => send(preferred, t))) return;
    const entities = [...world.view(AreaComponent)].map(([e]) => e).filter((e) => e !== player && e !== preferred && canMeet(world, player, e));
    for (const tile of tiles) for (const entity of entities) if (send(entity, tile)) return;
  }

  /**
   * Tap / click on a tile: turns the player towards it and starts an On Interact whose Areas cover it (or a tile next
   * to it) when the player is within 3 tiles; returns true when an event node started.
   */
  public tryActionAt(world: World, player: Entity, tile: Tile): boolean {
    if (gameState.isInputLocked || this.runtime.isBlocking) return false;
    this.index = null;
    const here = this.aheadTile(world, player);
    const dist = Math.abs(here.col - tile.col) + Math.abs(here.row - tile.row);
    if (dist > 3) return false;

    const at = (t: Tile) => this.entries(world, "onInteract").filter((m) => m.entity !== player && !this.running(m) && this.covers(world, m, t) && canMeet(world, player, m.entity));
    const tapped = [tile, ...FACINGS.map((f) => ({ col: tile.col + OFFSETS[f].dc, row: tile.row + OFFSETS[f].dr }))];
    let target: Tile | null = null;
    for (const t of tapped) {
      if (at(t).length > 0) {
        target = t;
        break;
      }
    }
    this.lastStarted = undefined;
    if (!target) {
      this.sendInteracted(world, player, tapped);
      return false;
    }

    const dc = target.col - here.col;
    const dr = target.row - here.row;
    if (dc !== 0 || dr !== 0) {
      const facing: Facing = Math.abs(dc) >= Math.abs(dr) ? (dc > 0 ? "right" : "left") : dr > 0 ? "down" : "up";
      this.runtime.ops.setFacing(player, facing);
    }
    const started = this.startFirst(at(target).map((m) => ({ ...m, other: player })), player);
    this.sendInteracted(world, player, [target, ...tapped], this.lastStarted);
    return started;
  }

  // ── state-bound: activated / timer / map enter / game state ───────────────────────────────────

  /** Background runs of On Activated, On Timer and While Inside stop when their state is no longer the active one. */
  private cancelStaleBackground(world: World): void {
    if (this.runtime.runningCount === 0) return;
    for (const run of this.runtime.allRuns()) {
      if (run.blocking || !STOPS_WITH_STATE.has(run.entry.type)) continue;
      const ev = world.getComponent(run.entity, EventComponent);
      if (!ev || ev.activeState < 0 || ev.states[ev.activeState] !== run.state) this.runtime.cancel(run.entity, run.entry.id);
    }
  }

  private startMapEnter(world: World): void {
    if (this.mapEnterPending.length === 0) return;
    const waiting: Match[] = [];
    for (const p of this.mapEnterPending) {
      const ev = world.getComponent(p.entity, EventComponent);
      if (!ev || ev.activeState < 0 || ev.states[ev.activeState] !== p.state) continue; // gone or changed state: skip
      if (this.running(p) || (entryBlocks(p.node) && this.runtime.isBlocking) || !this.start(p)) waiting.push(p);
    }
    this.mapEnterPending = waiting;
  }

  private startActivated(world: World): void {
    const seen = new Set<string>();
    for (const m of this.entries(world, "onActivated")) {
      const k = nodeKey(m.entity, m.node);
      seen.add(k);
      const repeat = m.node.params.repeat === true;
      if (this.activated.get(k) === m.state && !repeat) continue;
      if (this.running(m)) continue;
      const blocks = entryBlocks(m.node);
      if (blocks && this.runtime.isBlocking) continue;
      if (blocks && repeat) {
        const n = (this.repeatRestarts.get(k) ?? 0) + 1;
        this.repeatRestarts.set(k, n);
        if (n === REPEAT_WARN_AFTER) {
          this.runtime.warn(`[Event] a repeating event node keeps restarting (${n} times); it should switch itself off (switch / self switch)`);
        }
      }
      if (this.start(m)) this.activated.set(k, m.state);
    }
    forgetUnseen(this.activated, seen);
    forgetUnseen(this.repeatRestarts, seen);
  }

  private startTimers(world: World, delta: number): void {
    const seen = new Set<string>();
    for (const m of this.entries(world, "onTimer")) {
      const k = nodeKey(m.entity, m.node);
      seen.add(k);
      let rec = this.timers.get(k);
      if (!rec || rec.state !== m.state) {
        rec = { state: m.state, elapsed: 0, done: false };
        this.timers.set(k, rec);
      }
      if (rec.done) continue;
      const interval = entryInterval(m.node);
      rec.elapsed = Math.min(interval, rec.elapsed + delta / 1000); // no burst of runs after a long wait
      if (rec.elapsed < interval || this.running(m)) continue;
      if (entryBlocks(m.node) && this.runtime.isBlocking) continue;
      if (this.start(m)) {
        rec.elapsed = 0;
        if (m.node.params.repeat === false) rec.done = true;
      }
    }
    forgetUnseen(this.timers, seen);
  }

  /** On Game State: the node's conditions hold now and did not before (seen first while they hold: no run). */
  private checkGameState(world: World): void {
    const seen = new Set<string>();
    for (const m of this.entries(world, "onGameState")) {
      const k = nodeKey(m.entity, m.node);
      seen.add(k);
      const conditions = Array.isArray(m.node.params.conditions) ? (m.node.params.conditions as Condition[]) : [];
      const holds = conditions.length > 0 && evaluateConditions(conditions, this.runtime.states.conditionContext(m.entity));
      const rec = this.gameStates.get(k);
      if (!rec || rec.state !== m.state) {
        this.gameStates.set(k, { state: m.state, holds, pending: false });
        continue;
      }
      if (holds && !rec.holds) rec.pending = true;
      rec.holds = holds;
      if (!holds) rec.pending = false;
      if (!rec.pending || this.running(m) || (entryBlocks(m.node) && this.runtime.isBlocking)) continue;
      if (this.start(m)) rec.pending = false;
    }
    forgetUnseen(this.gameStates, seen);
  }

  // ── bodies: enter / exit / while inside / bump ────────────────────────────────────────────────

  /** Everything that walks: the player and the characters (a platform is not one). */
  private bodies(world: World): Entity[] {
    const out = new Set<Entity>();
    for (const e of world.query(GridMovementComponent)) if (world.hasComponent(e, TransformComponent) && !world.hasComponent(e, PlatformComponent)) out.add(e);
    for (const e of world.query(FreeMovementComponent)) if (world.hasComponent(e, TransformComponent)) out.add(e);
    return [...out];
  }

  /** Bodies that changed tile since the last look: Areas they left and entered send signals and start their nodes. */
  private checkBodies(world: World): void {
    if (this.pendingEnters.length > 0 && !this.runtime.isBlocking) {
      const pending = this.pendingEnters;
      this.pendingEnters = [];
      for (const p of pending) this.startAll(this.crossing(world, "onEnter", p.body, p.from, p.to, p.carrier));
    }
    for (const body of this.bodies(world)) {
      const carried = world.getComponent(body, CarriedComponent);
      if (carried) this.carriers.set(body, carried.by);
      const tile = this.footed(world, body);
      const prev = this.bodyTiles.get(body);
      if (prev && prev.col === tile.col && prev.row === tile.row) {
        if (!carried) this.carriers.delete(body);
        continue;
      }
      if (!prev) {
        this.bodyTiles.set(body, tile); // first seen: where it stands does not count as stepping in
        continue;
      }
      if (this.runtime.isBlocking) continue; // handled once the running cutscene has ended
      this.bodyTiles.set(body, tile);
      const carrier = this.carriers.get(body);
      if (!carried) this.carriers.delete(body);
      this.sendBodySignals(world, body, prev, tile, carrier);
      this.startAll(this.crossing(world, "onExit", body, prev, tile, carrier));
      if (this.runtime.isBlocking) this.pendingEnters.push({ body, from: prev, to: tile, carrier }); // an exit runs: enter after it
      else this.startAll(this.crossing(world, "onEnter", body, prev, tile, carrier));
      this.startAll(this.terrainSteps(world, body, prev, tile));
    }
  }

  /**
   * On Terrain nodes a body's step sets off: `step` every step onto a tile of the kind, `enter` a step onto it from other
   * ground, `exit` a step off it. Any entity's state may hold them (a map controller node); its own steps never count.
   */
  private terrainSteps(world: World, body: Entity, from: Footed, to: Footed): Match[] {
    const nodes = this.entries(world, "onTerrain");
    if (nodes.length === 0 || !this.terrainAt) return [];
    const was = from.on === null ? this.terrainAt(from.col, from.row) : ""; // a bridge has no ground
    const is = to.on === null ? this.terrainAt(to.col, to.row) : "";
    if (was === "" && is === "") return [];
    return nodes
      .filter((m) => {
        const kind = str(m.node.params.terrain).trim();
        if (!kind || !this.counts(world, m.node, body, m.entity) || this.running(m)) return false;
        switch (m.node.params.when) {
          case "enter":
            return is === kind && was !== kind;
          case "exit":
            return was === kind && is !== kind;
          default:
            return is === kind;
        }
      })
      .map((m) => ({ ...m, other: body }));
  }

  /** On Enter (`to` inside, `from` not) or On Exit (the other way round) nodes that `body` sets off by its step. */
  private crossing(world: World, type: "onEnter" | "onExit", body: Entity, from: Footed, to: Footed, carrier?: Entity): Match[] {
    const [inside, outside] = type === "onEnter" ? [to, from] : [from, to];
    // "Coming from" / "Leaving by": the way the step went (walking up enters from below and leaves by the top)
    const way = stepDirection(from, to);
    const sideOk = (m: Match) => (type === "onEnter" ? way !== null && sideAllows(m.node.params, way) : exitSideAllows(m.node.params, way));
    return this.entries(world, type)
      .filter((m) => m.entity !== carrier && this.counts(world, m.node, body, m.entity) && !this.running(m) && this.coversFooted(world, m, inside) && !this.coversFooted(world, m, outside) && sideOk(m))
      .map((m) => ({ ...m, other: body }));
  }

  private checkWhileInside(world: World, delta: number): void {
    const nodes = this.entries(world, "whileInside");
    if (nodes.length === 0 && this.inside.size === 0) return;
    const seen = new Set<string>();
    const bodies = nodes.length > 0 ? this.bodies(world) : [];
    for (const m of nodes) {
      const interval = entryInterval(m.node);
      for (const body of bodies) {
        const tile = this.bodyTiles.get(body);
        if (!tile || !this.counts(world, m.node, body, m.entity) || !this.coversFooted(world, m, { ...tile, on: bridgeOf(world, body) })) continue;
        const k = `${nodeKey(m.entity, m.node)}:${body}`;
        seen.add(k);
        let rec = this.inside.get(k);
        if (!rec || rec.state !== m.state) {
          rec = { state: m.state, elapsed: interval }; // it runs as soon as someone is inside
          this.inside.set(k, rec);
        } else {
          rec.elapsed = Math.min(interval, rec.elapsed + delta / 1000);
        }
        if (rec.elapsed < interval || this.running(m)) continue;
        if (entryBlocks(m.node) && this.runtime.isBlocking) continue;
        if (this.start({ ...m, other: body })) rec.elapsed = 0;
      }
    }
    forgetUnseen(this.inside, seen);
  }

  /** On Bump: a body tried to step into a tile of an entity's solid body (once per push; again after it let go). */
  private checkBumps(world: World): void {
    const nodes = this.entries(world, "onBump");
    for (const body of this.bodies(world)) {
      const bumped = world.getComponent(body, GridMovementComponent)?.bumped ?? world.getComponent(body, FreeMovementComponent)?.bumped ?? null;
      if (!bumped) {
        this.bumps.delete(body);
        this.bumpSignals.delete(body);
        continue;
      }
      this.sendBumped(world, body, bumped);
      // A freely moving body is stopped a few pixels short of a body's edge, so the spot just past its feet can still be
      // in its own tile: the tile beside its own in the way it faces counts too (what tile-based bumps always used).
      const own = this.settledTile(world, body);
      const o = OFFSETS[this.facingOf(world, body)];
      const beside = { col: own.col + o.dc, row: own.row + o.dr };
      const hit = (tile: Tile) => (m: Match) => this.bodyCovers(world, m.entity, tile) && canMeet(world, body, m.entity);
      const tile = !nodes.some(hit(bumped)) && nodes.some(hit(beside)) ? beside : bumped;
      const k = `${tile.col},${tile.row}`;
      if (this.bumps.get(body) === k) continue;
      // "From sides": the way the walker faces as it pushes (walking up into it = from below)
      const facing = this.facingOf(world, body);
      const found = nodes.filter((m) => this.counts(world, m.node, body, m.entity) && !this.running(m) && hit(tile)(m) && sideAllows(m.node.params, facing));
      // Both ways: a character that walked into another character starts its own On Bump, with Other = that one.
      const into = found.length === 0 ? this.characterOn(world, bumped, body) : undefined;
      const mine = into === undefined ? [] : nodes.filter((m) => m.entity === body && this.counts(world, m.node, into, body) && !this.running(m));
      const runs = found.length > 0 ? found.map((m) => ({ ...m, other: body })) : mine.map((m) => ({ ...m, other: into }));
      // Nothing to start, or it started: this push is done. Refused (a cutscene runs): tried again next frame.
      if (runs.length === 0 || this.startFirst(runs)) this.bumps.set(body, k);
    }
  }

  /**
   * The `bumped` signal of a body that tried to step into `bumped` and was stopped (once per push, like On Bump): every
   * other entity whose solid body covers the tile (or the character standing there) sends it with Other = the walker,
   * and the walker sends it with Other = each of those. Only looked at while something listens.
   */
  private sendBumped(world: World, body: Entity, bumped: Tile): void {
    if (!this.listenedSignals(world).has("bumped")) {
      this.bumpSignals.delete(body);
      return;
    }
    const hitAt = (tile: Tile): Entity[] => {
      const out = world.query(ColliderComponent).filter((e) => e !== body && this.bodyCovers(world, e, tile) && canMeet(world, body, e));
      const walker = this.characterOn(world, tile, body);
      if (walker !== undefined && !out.includes(walker)) out.push(walker);
      return out;
    };
    // The same tile choice as On Bump: a free body stops short, so the tile beside its own in its way counts too.
    const own = this.settledTile(world, body);
    const o = OFFSETS[this.facingOf(world, body)];
    const beside = { col: own.col + o.dc, row: own.row + o.dr };
    let tile = bumped;
    let hits = hitAt(bumped);
    if (hits.length === 0) {
      const near = hitAt(beside);
      if (near.length > 0) {
        tile = beside;
        hits = near;
      }
    }
    const k = `${tile.col},${tile.row}`;
    if (this.bumpSignals.get(body) === k) return;
    this.bumpSignals.set(body, k);
    for (const hit of hits) {
      this.runtime.sendSignal(hit, "bumped", undefined, body);
      this.runtime.sendSignal(body, "bumped", undefined, hit);
    }
  }

  /** A character (a solid body that walks) other than `except` standing on the tile. */
  private characterOn(world: World, tile: Tile, except: Entity): Entity | undefined {
    for (const body of this.bodies(world)) {
      if (body === except) continue;
      const collider = world.getComponent(body, ColliderComponent);
      if (!collider?.isSolid || !canMeet(world, except, body)) continue;
      const at = this.aheadTile(world, body);
      const from = this.settledTile(world, body);
      if ((at.col === tile.col && at.row === tile.row) || (from.col === tile.col && from.row === tile.row)) return body;
    }
    return undefined;
  }

  /**
   * Sight (`shared/engine/sight.ts`): who each Sight sees. A target is seen when the middle of its tile is inside one of
   * the Sight's polygons (map pixels, so free movement works like tile movement) and the straight line from the eye to
   * it meets no wall and no solid body (as `blockedBy` says; never the tiles at the two ends, nor the two bodies). It
   * sends `spotted` when someone comes into view and `lost` when they go, each per target, and starts the On Spotted
   * nodes (`when` spotted / lost) with Other = that target. Not looked at while a cutscene runs or input is locked (it
   * keeps what it saw). Sights far from every target are skipped with a box test first.
   */
  private checkSight(world: World, player: Entity): void {
    if (this.runtime.isBlocking || gameState.isInputLocked) return;
    const sights = [...world.view(SightComponent)].filter(([entity]) => entity !== player && world.hasComponent(entity, TransformComponent));
    if (sights.length === 0) return;
    const targets = new Map<Entity, SightTarget>();
    const wantsCharacters = sights.some(([, sight]) => sight.props.who === "character");
    const candidates = wantsCharacters ? this.bodies(world) : [player];
    for (const body of candidates) {
      const t = world.getComponent(body, TransformComponent);
      if (t) targets.set(body, { entity: body, x: t.x, y: t.y - this.tileSize / 2, isPlayer: body === player });
    }
    let solids: SightSolid[] | null = null;
    const nodes = this.entries(world, "onSpotted");
    for (const [entity, sight] of sights) {
      const props = sight.props;
      const t = world.getComponent(entity, TransformComponent)!;
      const polygons = sightPolygons(props, t.x, t.y, this.facingOf(world, entity));
      const box = sightBounds(polygons);
      const now = new Set<Entity>();
      if (box) {
        const eye = sightEye(props, t.x, t.y);
        for (const target of targets.values()) {
          if (target.entity === entity || (props.who === "player") !== target.isPlayer) continue;
          if (target.x < box.left || target.x > box.right || target.y < box.top || target.y > box.bottom) continue;
          if (props.group !== "" && !(world.getComponent(target.entity, GroupsComponent)?.has(props.group) ?? false)) continue;
          if (!sightCovers(polygons, target.x, target.y) || !canMeet(world, entity, target.entity)) continue;
          if (props.blockedBy !== "nothing") {
            const bodies = props.blockedBy === "walls and bodies";
            if (bodies && solids === null) solids = this.sightSolids(world);
            if (this.sightHidden(world, eye, target, entity, bodies ? solids : null)) continue;
          }
          now.add(target.entity);
        }
      }
      for (const who of [...now, ...sight.seen]) {
        const sees = now.has(who);
        if (sees === sight.seen.has(who)) continue;
        if (sees) sight.seen.add(who);
        else sight.seen.delete(who);
        const when = sees ? "spotted" : "lost";
        this.runtime.sendSignal(entity, when, undefined, who);
        const mine = nodes.filter((m) => m.entity === entity && (m.node.params.when === "lost" ? "lost" : "spotted") === when && !this.running(m));
        this.startAll(mine.map((m) => ({ ...m, other: who })));
      }
    }
  }

  /**
   * Whether the entity's Sight sees `target` now (a script's `node.canSee`): the middle of its tile is inside the Sight's
   * shape and nothing its `blockedBy` names stands in between; whoever it is (the Sight's `who` and group are for
   * spotted / lost). false without a Sight.
   */
  public sees(world: World, entity: Entity, target: Entity): boolean {
    const sight = world.getComponent(entity, SightComponent);
    const t = world.getComponent(entity, TransformComponent);
    const tt = world.getComponent(target, TransformComponent);
    if (!sight || !t || !tt || entity === target) return false;
    const props = sight.props;
    const point: SightTarget = { entity: target, x: tt.x, y: tt.y - this.tileSize / 2, isPlayer: false };
    if (!sightCovers(sightPolygons(props, t.x, t.y, this.facingOf(world, entity)), point.x, point.y) || !canMeet(world, entity, target)) return false;
    if (props.blockedBy === "nothing") return true;
    const bodies = props.blockedBy === "walls and bodies";
    return !this.sightHidden(world, sightEye(props, t.x, t.y), point, entity, bodies ? this.sightSolids(world) : null);
  }

  /** The solid bodies that hide things from sight: boxes and polygons of solid colliders (a platform is no wall). */
  private sightSolids(world: World): SightSolid[] {
    const out: SightSolid[] = [];
    for (const [entity, t, collider] of world.view(TransformComponent, ColliderComponent)) {
      if (!collider.isSolid || world.hasComponent(entity, PlatformComponent)) continue;
      if (collider.shape === "polygon") {
        const shape = { points: translatePoints(collider.points, t.x, t.y), closed: collider.closed };
        if (isUsableShape(shape)) out.push({ entity, shape });
        continue;
      }
      // The top edge is exclusive, as in SpatialSystem: a tile-high box does not hide the tile above it.
      out.push({ entity, box: { left: t.x + collider.offsetX - collider.width / 2, right: t.x + collider.offsetX + collider.width / 2, top: t.y + collider.offsetY - collider.height, bottom: t.y + collider.offsetY } });
    }
    return out;
  }

  /** Whether a wall or a solid body (`solids`, null = walls only) is on the straight line from the eye to the target. */
  private sightHidden(world: World, eye: { x: number; y: number }, target: SightTarget, owner: Entity, solids: SightSolid[] | null): boolean {
    const dx = target.x - eye.x;
    const dy = target.y - eye.y;
    const steps = Math.floor(Math.hypot(dx, dy) / SIGHT_SAMPLE_PX);
    const size = this.tileSize;
    const eyeCol = Math.floor(eye.x / size);
    const eyeRow = Math.floor(eye.y / size);
    const targetCol = Math.floor(target.x / size);
    const targetRow = Math.floor(target.y / size);
    // On a bridge: the walls below it hide nothing, only what stands on it does.
    const on = bridgeOf(world, owner);
    for (let i = 1; i < steps; i++) {
      const x = eye.x + (dx * i) / steps;
      const y = eye.y + (dy * i) / steps;
      if (solids) {
        for (const s of solids) {
          if (s.entity === owner || s.entity === target.entity || bridgeOf(world, s.entity) !== on) continue;
          if (s.shape ? pointInShape(s.shape, x, y) : s.box !== undefined && x >= s.box.left && x <= s.box.right && y > s.box.top && y <= s.box.bottom) return true;
        }
      }
      const col = Math.floor(x / size);
      const row = Math.floor(y / size);
      if ((col === eyeCol && row === eyeRow) || (col === targetCol && row === targetRow)) continue;
      if (on === null && this.sightWalls?.(x, y)) return true;
    }
    return false;
  }

  /**
   * Area against Area: which Areas touch another entity's Areas now (their boxes overlap by more than a pixel; a shape
   * counts by the box around it). A touch that began starts the On Area Entered nodes of both sides and sends
   * `area_entered` (from that Area, Other = the other entity); one that ended starts On Area Exited and sends
   * `area_exited`. Only looked at while someone listens. A touch that begins or ends during a cutscene starts no
   * blocking node.
   */
  private checkAreaTouches(world: World): void {
    const entered = this.entries(world, "onAreaEntered");
    const exited = this.entries(world, "onAreaExited");
    const listened = this.listenedSignals(world);
    if (entered.length === 0 && exited.length === 0 && !listened.has("area_entered") && !listened.has("area_exited") && this.areaTouches.size === 0) return;
    const rects: Array<{ entity: Entity; id: string; left: number; right: number; top: number; bottom: number }> = [];
    for (const [entity, area, t] of world.view(AreaComponent, TransformComponent)) {
      const boxes = area.areas.length > 0 ? area.areas.map((a) => ({ id: a.id, box: triggerAreasBox([a], t.x, t.y, this.tileSize) })) : [{ id: "", box: area }];
      for (const { id, box } of boxes) {
        if (!box || box.width <= 0 || box.height <= 0) continue;
        const cx = t.x + box.offsetX;
        const by = t.y + box.offsetY;
        rects.push({ entity, id, left: cx - box.width / 2, right: cx + box.width / 2, top: by - box.height, bottom: by });
      }
    }
    const now = new Set<string>();
    for (let i = 0; i < rects.length; i++) {
      for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i];
        const b = rects[j];
        if (a.entity === b.entity || bridgeOf(world, a.entity) !== bridgeOf(world, b.entity)) continue;
        if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) {
          now.add(`${a.entity}:${a.id}:${b.entity}`);
          now.add(`${b.entity}:${b.id}:${a.entity}`);
        }
      }
    }
    const prev = this.areaTouches;
    const touches = (set: ReadonlySet<string>, m: Match, other: Entity) => {
      const area = entryArea(m.node);
      if (area !== "") return set.has(`${m.entity}:${area}:${other}`);
      for (const k of set) if (k.startsWith(`${m.entity}:`) && k.endsWith(`:${other}`)) return true;
      return false;
    };
    const others = [...new Set(rects.map((r) => r.entity))];
    const begin: Match[] = [];
    const end: Match[] = [];
    for (const m of entered) for (const o of others) if (o !== m.entity && touches(now, m, o) && !touches(prev, m, o) && this.counts(world, m.node, o, m.entity) && !this.running(m)) begin.push({ ...m, other: o });
    for (const m of exited) for (const o of others) if (o !== m.entity && !touches(now, m, o) && touches(prev, m, o) && this.counts(world, m.node, o, m.entity) && !this.running(m)) end.push({ ...m, other: o });
    for (const k of now) {
      if (prev.has(k)) continue;
      const [e, id, o] = k.split(":");
      this.runtime.sendSignal(Number(e) as Entity, "area_entered", id || undefined, Number(o) as Entity);
    }
    for (const k of prev) {
      if (now.has(k)) continue;
      const [e, id, o] = k.split(":");
      if (world.isAlive(Number(e) as Entity)) this.runtime.sendSignal(Number(e) as Entity, "area_exited", id || undefined, Number(o) as Entity);
    }
    this.areaTouches.clear();
    for (const k of now) this.areaTouches.add(k);
    this.startAll(end);
    this.startAll(begin);
  }

  /** Whether the entity's solid body (its Collider) covers the tile. */
  private bodyCovers(world: World, entity: Entity, tile: Tile): boolean {
    const collider = world.getComponent(entity, ColliderComponent);
    const t = world.getComponent(entity, TransformComponent);
    return !!collider && collider.isSolid && !!t && coversTile(footprint(t, collider, this.tileSize), tile);
  }

  // ── player near ───────────────────────────────────────────────────────────────────────────────

  private checkNear(world: World, player: Entity): void {
    const nodes = this.entries(world, "onNear");
    if (nodes.length === 0 && this.near.size === 0) return;
    const tile = this.settledTile(world, player);
    const seen = new Set<string>();
    for (const m of nodes) {
      const k = nodeKey(m.entity, m.node);
      seen.add(k);
      let rec = this.near.get(k);
      if (!rec || rec.state !== m.state) {
        rec = { state: m.state, inside: false };
        this.near.set(k, rec);
      }
      const area = world.getComponent(m.entity, AreaComponent);
      const transform = world.getComponent(m.entity, TransformComponent);
      if (!area || !transform || m.entity === player) {
        rec.inside = false;
        continue;
      }
      const box = footprint(transform, area, this.tileSize);
      const dist = Math.max(box.minCol - tile.col, 0, tile.col - box.maxCol, box.minRow - tile.row, 0, tile.row - box.maxRow);
      const inside = dist <= entryRange(m.node) && canMeet(world, player, m.entity) && (m.node.params.lineOfSight !== true || this.canSee(m.entity, box, tile));
      if (!inside) {
        rec.inside = false;
        continue;
      }
      if (rec.inside) continue;
      if (this.running(m)) {
        rec.inside = true; // already reacting: do not start it again for the same approach
        continue;
      }
      if (entryBlocks(m.node) && this.runtime.isBlocking) continue; // tried again next frame
      if (this.start({ ...m, other: player })) rec.inside = true;
    }
    forgetUnseen(this.near, seen);
  }

  /**
   * `near_entered` / `near_exited`: the player comes within On Near's default distance of an entity's Areas (no line of
   * sight), Other = the player. Only looked at while something listens (what was seen is forgotten while nothing does).
   */
  private checkNearSignals(world: World, player: Entity): void {
    const listened = this.listenedSignals(world);
    if (!listened.has("near_entered") && !listened.has("near_exited")) {
      this.nearSignals.clear();
      return;
    }
    const tile = this.settledTile(world, player);
    for (const [entity, area, transform] of world.view(AreaComponent, TransformComponent)) {
      if (entity === player) continue;
      const box = footprint(transform, area, this.tileSize);
      const dist = Math.max(box.minCol - tile.col, 0, tile.col - box.maxCol, box.minRow - tile.row, 0, tile.row - box.maxRow);
      const near = dist <= DEFAULT_NEAR_RANGE && canMeet(world, player, entity);
      if (near === (this.nearSignals.get(entity) ?? false)) continue;
      this.nearSignals.set(entity, near);
      this.runtime.sendSignal(entity, near ? "near_entered" : "near_exited", undefined, player);
    }
  }

  /** A straight line of tiles from the player to the nearest tile of the box meets nothing that blocks sight. */
  private canSee(entity: Entity, area: TileRange, from: Tile): boolean {
    const blocked = this.sightBlocked;
    if (!blocked) return true;
    const to = { col: Math.min(Math.max(from.col, area.minCol), area.maxCol), row: Math.min(Math.max(from.row, area.minRow), area.maxRow) };
    const steps = Math.max(Math.abs(to.col - from.col), Math.abs(to.row - from.row));
    for (let i = 1; i < steps; i++) {
      const col = Math.round(from.col + ((to.col - from.col) * i) / steps);
      const row = Math.round(from.row + ((to.row - from.row) * i) / steps);
      if (blocked(col, row, entity)) return false;
    }
    return true;
  }

  // ── input / animation ─────────────────────────────────────────────────────────────────────────

  private startInputs(world: World, player: Entity): void {
    if (this.inputs.length === 0) return;
    const inputs = this.inputs;
    this.inputs = [];
    for (const input of inputs) {
      const found = this.entries(world, "onInput").filter((m) => entryInput(m.node) === input && !this.running(m));
      this.startAll(found.map((m) => ({ ...m, other: player })));
    }
  }

  /** On Animation: the marks each sprite left since the last update (frames shown, clips finished). */
  private checkAnimations(world: World): void {
    let listened: Set<string> | undefined;
    for (const [entity, animator] of world.view(AnimatorComponent)) {
      if (animator.marks.length === 0) continue;
      const marks = animator.marks;
      animator.marks = [];
      listened ??= this.listenedSignals(world);
      if (listened.has("animation_finished")) {
        for (const mark of marks) if (mark.kind === "finished") this.runtime.sendSignal(entity, "animation_finished", undefined, entity);
      }
      const ev = world.getComponent(entity, EventComponent);
      if (!ev || ev.activeState < 0) continue;
      const nodes = ev.entriesOf(ev.activeState, "onAnimation");
      if (nodes.length === 0) continue;
      const state = ev.states[ev.activeState];
      for (const mark of marks) {
        for (const node of nodes) {
          const clip = str(node.params.clip);
          if (clip && clip !== mark.clip) continue;
          const when = node.params.when === "frame" ? "frame" : "finished";
          if (when !== mark.kind || (when === "frame" && mark.frame !== num(node.params.frame, 0))) continue;
          this.start({ entity, index: ev.activeState, state, node, dist: 0 });
        }
      }
    }
  }

  // ── signals ───────────────────────────────────────────────────────────────────────────────────

  /** Names that active On Signal nodes listen to right now (empty: nothing listens, nothing to look for). */
  private listenedSignals(world: World): Set<string> {
    // Scripts listen too (`connect`): their names count like an On Signal node's.
    const out = new Set<string>(this.runtime.scriptListenedSignals);
    for (const m of this.entries(world, "onSignal")) {
      const name = signalOfNode(m.node);
      if (name) out.add(name);
    }
    return out;
  }

  /**
   * A body moved from tile `from` to `to`: every other entity with an Area that covers one of them and not the other
   * sends `body_entered` / `body_exited`, once per Area entered or left when its Areas are listed (saying which one).
   * Only looked at while something listens.
   */
  private sendBodySignals(world: World, body: Entity, from: Footed, to: Footed, carrier?: Entity): void {
    const listened = this.listenedSignals(world);
    if (!listened.has("body_entered") && !listened.has("body_exited")) return;
    for (const [entity, area, transform] of world.view(AreaComponent, TransformComponent)) {
      if (entity === body || entity === carrier) continue;
      const on = bridgeOf(world, entity);
      if (area.areas.length > 0) {
        for (const a of area.areas) {
          const was = from.on === on && areaCoversTile(a, transform.x, transform.y, from.col, from.row, this.tileSize);
          const is = to.on === on && areaCoversTile(a, transform.x, transform.y, to.col, to.row, this.tileSize);
          if (is && !was) this.runtime.sendSignal(entity, "body_entered", a.id, body);
          else if (was && !is) this.runtime.sendSignal(entity, "body_exited", a.id, body);
        }
        continue;
      }
      const box = footprint(transform, area, this.tileSize);
      const was = from.on === on && coversTile(box, from);
      const is = to.on === on && coversTile(box, to);
      if (is && !was) this.runtime.sendSignal(entity, "body_entered", undefined, body);
      else if (was && !is) this.runtime.sendSignal(entity, "body_exited", undefined, body);
    }
  }

  /** Starts the On Signal nodes that hear the signals sent since the last update, then the ones that were waiting. */
  private startSignals(world: World): void {
    const sent = this.runtime.takeSignals();
    if (sent.length === 0 && this.signalPending.length === 0) return;
    const waiting: Match[] = [];
    const tryStart = (m: Match) => {
      if (this.running(m)) return; // already busy: it misses this one
      if (entryBlocks(m.node) && this.runtime.isBlocking) {
        if (!waiting.some((w) => w.entity === m.entity && w.node === m.node)) waiting.push(m);
        return;
      }
      this.start(m);
    };
    for (const p of this.signalPending) {
      const ev = world.getComponent(p.entity, EventComponent);
      if (ev && ev.activeState >= 0 && ev.states[ev.activeState] === p.state) tryStart(p);
    }
    for (const signal of sent) {
      const hearers = this.entries(world, "onSignal")
        .filter((m) => nodeHearsSignal(m.node, signal.name, signal.senderId, this.runtime.editorIdOf(m.entity), signal.via))
        .map((m) => ({ ...m, other: signal.cause ?? signal.sender, ...(signal.data !== undefined ? { data: signal.data } : {}) }));
      for (const m of this.byPriority(hearers)) tryStart(m);
    }
    this.signalPending = waiting;
  }

  // ── position helpers ──────────────────────────────────────────────────────────────────────────

  private findPlayer(world: World): Entity | undefined {
    return world.query(PlayerControlComponent)[0];
  }

  private usesGrid(world: World, entity: Entity): boolean {
    const routed = world.getComponent(entity, MoveRouteComponent)?.active ?? false;
    return (settingsStore.tileBasedMovement || routed || !world.hasComponent(entity, FreeMovementComponent)) && world.hasComponent(entity, GridMovementComponent);
  }

  /** The tile a body stands on; during a step it is still the tile being left. */
  private settledTile(world: World, entity: Entity): Tile {
    const t = world.getComponent(entity, TransformComponent);
    if (!t) return { col: 0, row: 0 };
    // In the air over a ledge it has not stepped anywhere yet.
    const hop = world.getComponent(entity, HopComponent);
    if (hop) return tileOfAnchor(hop.fromX, hop.fromY, this.tileSize);
    const grid = world.getComponent(entity, GridMovementComponent);
    if (grid && grid.isMoving && this.usesGrid(world, entity)) return tileOfAnchor(grid.startX, grid.startY, this.tileSize);
    return tileOfAnchor(t.x, t.y, this.tileSize);
  }

  /** The tile a body stands on and the bridge it is on there. */
  private footed(world: World, entity: Entity): Footed {
    return { ...this.settledTile(world, entity), on: bridgeOf(world, entity) };
  }

  /** The tile a body stands on or is about to stand on (the destination while stepping). */
  private aheadTile(world: World, entity: Entity): Tile {
    const t = world.getComponent(entity, TransformComponent);
    if (!t) return { col: 0, row: 0 };
    const grid = world.getComponent(entity, GridMovementComponent);
    if (grid && grid.isMoving && this.usesGrid(world, entity)) return tileOfAnchor(grid.targetX, grid.targetY, this.tileSize);
    return tileOfAnchor(t.x, t.y, this.tileSize);
  }

  private facingOf(world: World, entity: Entity): Facing {
    const grid = world.getComponent(entity, GridMovementComponent);
    const free = world.getComponent(entity, FreeMovementComponent);
    if (this.usesGrid(world, entity) && grid) return grid.direction;
    // One that does not walk faces the way its sprite does.
    return free?.direction ?? grid?.direction ?? world.getComponent(entity, AnimatorComponent)?.facing ?? "down";
  }
}

/** Drops the records of event nodes (or bodies) that were not looked at this update: their state is no longer active. */
function forgetUnseen(map: Map<string, unknown>, seen: ReadonlySet<string>): void {
  if (map.size === 0) return;
  for (const k of [...map.keys()]) if (!seen.has(k)) map.delete(k);
}
