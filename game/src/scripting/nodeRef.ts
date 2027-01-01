import { isVarPosition, tileToAnchor, type Facing } from "@shared/engine/index.ts";
import type { Ease, TweenOptions, MoveOutcome, NodeRef, Point, SignalSender, TileRef, TweenProps, VarsApi, ScriptVarValue } from "@shared/script/index.ts";
import type { Entity } from "@/ecs/Entity";
import type { World } from "@/ecs/World";
import { TransformComponent } from "@/ecs/components/TransformComponent";
import { SpriteComponent } from "@/ecs/components/SpriteComponent";
import { EntityInfoComponent } from "@/ecs/components/EntityInfoComponent";
import { GroupsComponent } from "@/ecs/components/GroupsComponent";
import { ParentComponent } from "@/ecs/components/ParentComponent";
import { EventComponent } from "@/ecs/components/EventComponent";
import { GridMovementComponent } from "@/ecs/components/GridMovementComponent";
import { FreeMovementComponent } from "@/ecs/components/FreeMovementComponent";
import { WalkOnComponent } from "@/ecs/components/WalkOnComponent";
import { tileOfAnchor } from "@/ecs/systems/AIPathSystem";
import { getEntityFacing } from "@/sprites/spriteState";
import type { EventRuntime } from "@/events/EventRuntime";
import { inlineText, textRequest } from "@/text/say";

/** What a NodeRef needs from the script host: the one place the ECS, the runtime and the instance's lifetime meet. */
export interface NodeEnv {
  readonly world: World;
  readonly runtime: EventRuntime;
  /** Aborted when the instance that made the reference goes (routes, text boxes and waits of its references stop). */
  readonly signal: AbortSignal;
  /** The reference of an entity in this scope (the same object each time). */
  ref(entity: Entity | undefined): NodeRef | null;
  /** The nodes with no parent (the map's top level). */
  roots(): Entity[];
  /** Entities whose editor id or name is `name`. */
  byName(name: string): Entity | undefined;
  /** Hands over something to undo when the instance goes (a signal connection). */
  own(dispose: () => void): void;
  /** Locks the player's input while a script talks; returns the release. */
  lock(): () => void;
  /** Calls a method of the script on an entity; null when there is no such script or method. */
  call(entity: Entity, method: string, args: unknown[]): Promise<unknown> | null;
  tween(entity: Entity, props: TweenProps, ms: number, options: TweenOptions): Promise<void>;
  /** Runs the code of a script safely (errors are reported, not thrown). */
  safe(where: string, fn: () => void): void;
  /** The warning the host raises once (a method that does not exist ...). */
  warnOnce(key: string, message: string): void;
  /** Whether the entity's Sight sees the other one now (TriggerSystem.sees). */
  sees(entity: Entity, other: Entity): boolean;
  /** Takes the entity and what sits in it out of the world (the scene spawner; without one only the entity). */
  destroy(entity: Entity): void;
}

export const scriptVarType = (value: ScriptVarValue): "bool" | "number" | "text" | "position" | "list" =>
  Array.isArray(value) ? "list" : isVarPosition(value) ? "position" : typeof value === "boolean" ? "bool" : typeof value === "number" ? "number" : "text";

/** A record that reads and writes through `get` / `set` like fields (`node.vars.opened = true`). */
export function varsProxy(get: (name: string) => ScriptVarValue | undefined, set: (name: string, value: ScriptVarValue) => void): VarsApi {
  return new Proxy({} as VarsApi, {
    get: (_t, key) => (typeof key === "string" ? get(key) : undefined),
    set: (_t, key, value) => {
      if (typeof key !== "string") return false;
      if (typeof value === "boolean" || typeof value === "number" || typeof value === "string" || isVarPosition(value) || Array.isArray(value)) set(key, value as ScriptVarValue);
      return true;
    },
    has: (_t, key) => typeof key === "string" && get(key) !== undefined,
  });
}

/** The node variables of an entity by name; the type of a written value is its JS type. */
export function nodeVars(runtime: EventRuntime, editorId: () => string): VarsApi {
  return varsProxy(
    (name) => runtime.flags.peekVar("node", runtime.mapId, editorId(), name),
    (name, value) => void runtime.flags.setVar({ scope: "node", type: scriptVarType(value), name }, runtime.mapId, editorId(), value),
  );
}

const EASE: Record<Ease, (t: number) => number> = {
  linear: (t) => t,
  easeIn: (t) => t * t,
  easeOut: (t) => 1 - (1 - t) * (1 - t),
  easeInOut: (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
};
export const easing = (ease: Ease | undefined): ((t: number) => number) => EASE[ease ?? "linear"] ?? EASE.linear;

/** The NodeRef of the scripts: a view of one entity of the ECS (or, with no entity, the stand-in of an autoload). */
export class NodeRefImpl implements NodeRef {
  public readonly entity: Entity | null;
  private readonly env: NodeEnv;
  private readonly variables: VarsApi;

  constructor(env: NodeEnv, entity: Entity | null) {
    this.env = env;
    this.entity = entity;
    this.variables = nodeVars(env.runtime, () => this.id);
  }

  private get info(): EntityInfoComponent | undefined {
    return this.entity === null ? undefined : this.env.world.getComponent(this.entity, EntityInfoComponent);
  }

  private get transform(): TransformComponent | undefined {
    return this.entity === null ? undefined : this.env.world.getComponent(this.entity, TransformComponent);
  }

  public get id(): string {
    return this.entity === null ? "" : (this.info?.editorId ?? `entity#${this.entity}`);
  }

  public get name(): string {
    return this.info?.name || this.id;
  }

  public get alive(): boolean {
    return this.entity !== null && this.env.world.isAlive(this.entity);
  }

  public get position(): Point {
    const t = this.transform;
    return { x: t?.x ?? 0, y: t?.y ?? 0 };
  }

  public get tile(): TileRef {
    const t = this.transform;
    return t ? tileOfAnchor(t.x, t.y) : { col: 0, row: 0 };
  }

  public get facing(): Facing {
    return this.entity === null ? "down" : (getEntityFacing(this.env.world, this.entity) ?? "down");
  }

  public set facing(facing: Facing) {
    if (this.alive) this.env.runtime.ops.setFacing(this.entity as Entity, facing);
  }

  public get visible(): boolean {
    return this.entity === null ? false : (this.env.world.getComponent(this.entity, SpriteComponent)?.visible ?? true);
  }

  public set visible(visible: boolean) {
    if (this.alive) this.env.runtime.ops.setVisible(this.entity as Entity, visible);
  }

  public get groups(): readonly string[] {
    return this.entity === null ? [] : [...(this.env.world.getComponent(this.entity, GroupsComponent)?.groups ?? [])];
  }

  public isInGroup(group: string): boolean {
    return this.entity !== null && (this.env.world.getComponent(this.entity, GroupsComponent)?.has(group) ?? false);
  }

  public destroy(): void {
    if (this.alive) this.env.destroy(this.entity as Entity);
  }

  public get parent(): NodeRef | null {
    const parentId = this.entity === null ? undefined : this.env.world.getComponent(this.entity, ParentComponent)?.parentId;
    return parentId === undefined ? null : this.env.ref(this.env.runtime.ops.findByEditorId(parentId));
  }

  public get children(): NodeRef[] {
    if (!this.alive) return [];
    const id = this.id;
    const out: NodeRef[] = [];
    for (const [entity, parent] of this.env.world.view(ParentComponent)) {
      if (parent.parentId !== id) continue;
      const ref = this.env.ref(entity);
      if (ref) out.push(ref);
    }
    return out;
  }

  public getNode(path: string): NodeRef | null {
    if (!this.alive) return null;
    if (path === "" || path === ".") return this;
    if (!path.startsWith("/")) return this.descend(this, path.split("/"));
    // '/Name' is a node anywhere on the map
    const names = path.split("/").filter((s) => s !== "");
    const first = names.length > 0 ? this.env.ref(this.env.byName(names[0])) : null;
    return first ? this.descend(first, names.slice(1)) : null;
  }

  /** Follows `segments` from `from`: a name is a child, `..` the parent (above a node with none: the map's top level, where the nodes with no parent are the siblings). */
  private descend(from: NodeRef, segments: string[]): NodeRef | null {
    let at: NodeRef | null = from;
    let root = false;
    for (const segment of segments) {
      if (segment === "" || segment === ".") continue;
      if (segment === "..") {
        if (root || !at) return null;
        const up: NodeRef | null = at.parent;
        if (up) at = up;
        else {
          at = null;
          root = true;
        }
        continue;
      }
      if (root) {
        at = this.env.ref(this.env.roots().find((e) => this.matches(e, segment)));
        root = false;
        if (!at) return null;
      } else {
        const child: NodeRef | undefined = at?.children.find((c) => c.name === segment || c.id === segment);
        if (!child) return null;
        at = child;
      }
    }
    return root ? null : at;
  }

  private matches(entity: Entity, segment: string): boolean {
    const info = this.env.world.getComponent(entity, EntityInfoComponent);
    return info?.name === segment || info?.editorId === segment;
  }

  public get vars(): VarsApi {
    return this.variables;
  }

  public teleport(to: TileRef | Point): void {
    const t = this.transform;
    if (!t || this.entity === null) return;
    const at = "col" in to ? tileToAnchor(to.col, to.row) : to;
    t.x = at.x;
    t.y = at.y;
    const grid = this.env.world.getComponent(this.entity, GridMovementComponent);
    if (grid) {
      grid.isMoving = false;
      grid.progress = 0;
      grid.pendingDirection = null;
    }
    const free = this.env.world.getComponent(this.entity, FreeMovementComponent);
    if (free) free.isMoving = false;
  }

  public async play(clip: string): Promise<void> {
    if (!this.alive) return;
    const handle = this.env.runtime.ops.playAnimation(this.entity as Entity, clip);
    if (!handle) return this.env.warnOnce(`play:${this.id}:${clip}`, `[Script] ${this.name} has no animation "${clip}"`);
    if (handle.done) await handle.done;
  }

  public async move(direction: Facing, steps = 1): Promise<MoveOutcome> {
    const count = Math.max(0, Math.trunc(steps));
    if (!this.alive || count === 0) return { completed: false, blocked: 0 };
    return this.env.runtime.ops.moveRoute(this.entity as Entity, Array.from({ length: count }, () => ({ type: direction })), this.env.signal);
  }

  public async moveTo(tile: TileRef): Promise<MoveOutcome> {
    if (!this.alive) return { completed: false, blocked: 0 };
    const steps = this.env.runtime.ops.stepsToTile(this.entity as Entity, tile);
    if (steps === null) return { completed: false, blocked: 0 };
    if (steps.length === 0) return { completed: true, blocked: 0 };
    return this.env.runtime.ops.moveRoute(this.entity as Entity, steps.map((s) => ({ type: s })), this.env.signal);
  }

  public tween(props: TweenProps, ms: number, ease: Ease | TweenOptions = "linear"): Promise<void> {
    const options: TweenOptions = typeof ease === "string" ? { ease } : ease;
    return this.alive ? this.env.tween(this.entity as Entity, props, ms, options) : Promise.resolve();
  }

  private show(text: string): Promise<void> {
    const scope = this.env.runtime.textScope(this.id);
    return scope.ui.showText(textRequest(scope, this.name, scope.texts.inline(text)), this.env.signal);
  }

  public async say(text: string): Promise<void> {
    if (!this.alive) return;
    const release = this.env.lock();
    try {
      await this.show(text);
    } finally {
      release();
    }
  }

  public async ask(question: string, options: readonly string[]): Promise<number> {
    const release = this.env.lock();
    try {
      if (question) await this.show(question);
      const scope = this.env.runtime.textScope(this.id);
      return await this.env.runtime.ui.showChoices({ options: options.map((o) => inlineText(scope, o)), allowCancel: true }, this.env.signal);
    } finally {
      release();
    }
  }

  public emit(signal: string, data?: Readonly<Record<string, unknown>>): void {
    if (this.alive) this.env.runtime.sendSignal(this.entity as Entity, signal, undefined, undefined, data === undefined ? undefined : { ...data });
  }

  public connect(signal: string, fn: (sender: SignalSender) => void): () => void;
  public connect(signal: string, from: NodeRef | string | null, fn: (sender: SignalSender) => void): () => void;
  public connect(signal: string, a: NodeRef | string | null | ((sender: SignalSender) => void), b?: (sender: SignalSender) => void): () => void {
    const fn = typeof a === "function" ? a : b;
    if (!fn) return () => {};
    // Two arguments: this node's signals (an autoload has no node: anyone's); a node or id: that one's; null: anyone's.
    const fromId = typeof a === "function" ? (this.entity === null ? null : this.id) : a === null ? null : typeof a === "string" ? a : a.id;
    const stop = this.env.runtime.onSignal((s) => {
      if (s.name !== signal || (fromId !== null && s.senderId !== fromId)) return;
      const node = this.env.ref(s.sender);
      if (!node) return;
      this.env.safe(`signal ${signal}`, () => fn({ node, cause: s.cause === undefined ? null : this.env.ref(s.cause), data: s.data ?? {} }));
    });
    // Built-in signals (body_entered, bumped ...) are only made while someone listens: this connection counts.
    const release = this.env.runtime.listenSignal(signal);
    const off = () => {
      stop();
      release();
    };
    this.env.own(off);
    return off;
  }

  public signal(name: string, from?: NodeRef | string | null): Promise<SignalSender> {
    return new Promise<SignalSender>((resolve, reject) => {
      const envSignal = this.env.signal;
      if (envSignal.aborted) return reject(new Error("the script ended"));
      const off: () => void = from === undefined ? this.connect(name, (sender) => done(sender)) : this.connect(name, from, (sender) => done(sender));
      const onAbort = () => {
        off();
        reject(new Error("the script ended"));
      };
      const done = (sender: SignalSender) => {
        off();
        envSignal.removeEventListener("abort", onAbort);
        resolve(sender);
      };
      envSignal.addEventListener("abort", onAbort, { once: true });
    });
  }

  public async runEvent(stateName?: string): Promise<boolean> {
    if (!this.alive) return false;
    const ev = this.env.world.getComponent(this.entity as Entity, EventComponent);
    if (!ev) return false;
    const index = stateName === undefined ? ev.activeState : ev.states.findIndex((s) => s.name === stateName);
    if (index < 0) return false;
    const run = this.env.runtime.start(this.entity as Entity, index);
    if (!run) return false;
    return (await run.done) === "completed";
  }

  public call(method: string, ...args: unknown[]): Promise<unknown> {
    if (!this.alive) return Promise.resolve(undefined);
    const result = this.env.call(this.entity as Entity, method, args);
    if (result) return result;
    this.env.warnOnce(`call:${this.id}:${method}`, `[Script] ${this.name} has no script method "${method}"`);
    return Promise.resolve(undefined);
  }

  public walkOn(kinds: readonly string[] | null): void {
    if (!this.alive) return;
    const entity = this.entity as Entity;
    if (kinds === null || kinds.length === 0) this.env.world.removeComponent(entity, WalkOnComponent);
    else this.env.world.addComponent(entity, new WalkOnComponent(kinds));
  }

  public canSee(other: NodeRef): boolean {
    if (!this.alive || !(other instanceof NodeRefImpl) || !other.alive) return false;
    return this.env.sees(this.entity as Entity, other.entity as Entity);
  }

  public wait(ms: number): Promise<void> {
    return this.env.runtime.clock.wait(ms, this.env.signal);
  }
}
