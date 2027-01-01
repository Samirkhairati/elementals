import {
  commandsToGraph,
  createCommand,
  createDefaultComponent,
  migrateEntity,
  tileToAnchor,
  type Command,
  type CommonEvent,
  type EngineEntity,
  type EventState,
  type Facing,
  type GraphNode,
  type LegacyTriggerState,
} from "@shared/engine/index.ts";
import { World } from "@/ecs/World";
import type { Entity } from "@/ecs/Entity";
import type { ExpandContext } from "@/ecs/expand";
import { hydrateMapEntities } from "@/ecs/spawner";
import { gameState } from "@/core/GameState";
import { EventRuntime } from "@/events/EventRuntime";
import { GameTexts } from "@/text/GameTexts";
import type { ChoicesRequest, EventUI, MapService, MenuControl, MenuRequest, ScreenService, TextRequest, WarpRequest } from "@/events/types";
import type { SpriteRegistry } from "@/data/spriteRegistry";
import { testSprites } from "./helpers";
import { CameraController, cameraWorldOf } from "@/world/CameraController";
import { SceneSpawner } from "@/world/sceneSpawner";
import { normalizeVarDecls } from "@shared/engine/variables.ts";

export const flush = () => new Promise<void>((resolve) => setImmediate(resolve));

/** Scripted UI: text waits for `dismiss()` unless `autoDismiss`; choices wait for `answer(i)` or use `choiceAnswers`. */
export class FakeUI implements EventUI {
  texts: TextRequest[] = [];
  choices: ChoicesRequest[] = [];
  fades: { mode: string; ms: number }[] = [];
  shakes: { power: number; ms: number }[] = [];
  autoDismiss = false;
  /** A choice menu with no answer left in `choiceAnswers` is cancelled at once (-1) instead of waiting for `answer(i)`. */
  autoCancel = false;
  choiceAnswers: number[] = [];
  private textWaiters: Array<() => void> = [];
  private choiceWaiters: Array<(i: number) => void> = [];

  showText(request: TextRequest, signal: AbortSignal): Promise<void> {
    this.texts.push(request);
    if (this.autoDismiss) return Promise.resolve();
    return new Promise((resolve) => {
      this.textWaiters.push(resolve);
      signal.addEventListener("abort", () => resolve(), { once: true });
    });
  }

  showChoices(request: ChoicesRequest, signal: AbortSignal): Promise<number> {
    this.choices.push(request);
    if (this.choiceAnswers.length > 0) return Promise.resolve(this.choiceAnswers.shift() as number);
    if (this.autoCancel) return Promise.resolve(-1);
    return new Promise((resolve) => {
      this.choiceWaiters.push(resolve);
      signal.addEventListener("abort", () => resolve(-1), { once: true });
    });
  }

  fadeScreen(mode: "in" | "out", ms: number): Promise<void> {
    this.fades.push({ mode, ms });
    return Promise.resolve();
  }

  shakeScreen(power: number, ms: number): Promise<void> {
    this.shakes.push({ power, ms });
    return Promise.resolve();
  }

  /** What `game.screen` and the commands with a style asked for, in order. */
  effectsSeen: unknown[][] = [];
  readonly effects: ScreenService = (() => {
    let covered = false;
    const note = (...what: unknown[]) => {
      this.effectsSeen.push(what);
      return Promise.resolve();
    };
    return {
      get covered() {
        return covered;
      },
      wipe: (mode, kind, ms, color) => {
        covered = mode === "out";
        return note(mode, kind, ms, color);
      },
      flash: (color, ms) => note("flash", color, ms),
      shake: (power, ms) => note("shake", power, ms),
      burst: (burst) => void note("burst", burst),
    };
  })();

  /** The menus that were opened; `choiceAnswers` and `autoCancel` answer them as they do choices. */
  menus: (MenuRequest & { closed: boolean })[] = [];

  openMenu(request: MenuRequest): MenuControl {
    const menu = { ...request, closed: false };
    this.menus.push(menu);
    let selected = request.options.selected ?? 0;
    const close = (index: number | null) => {
      if (menu.closed) return;
      menu.closed = true;
      request.onClose(index);
    };
    const pick = () => {
      if (menu.closed || menu.items[selected]?.off) return;
      request.options.onPick?.(selected);
      if (!request.options.stay) close(selected);
    };
    const control: MenuControl = {
      get selected() {
        return selected;
      },
      set: (items, at = 0) => {
        menu.items = items.map((i) => (typeof i === "string" ? { label: i } : i));
        selected = at;
      },
      select: (index) => {
        selected = index;
        request.options.onMove?.(index);
      },
      pick,
      close: () => close(null),
    };
    queueMicrotask(() => {
      const answer = this.choiceAnswers.shift();
      if (answer === undefined) return this.autoCancel && request.options.keys !== false ? close(null) : undefined;
      if (answer < 0) return close(null);
      control.select(answer);
      pick();
    });
    return control;
  }

  get waitingText(): boolean {
    return this.textWaiters.length > 0;
  }

  get waitingChoice(): boolean {
    return this.choiceWaiters.length > 0;
  }

  dismiss(): void {
    this.textWaiters.shift()?.();
  }

  answer(index: number): void {
    this.choiceWaiters.shift()?.(index);
  }
}

export class FakeMaps implements MapService {
  known = new Set(["city", "market", "home"]);
  warps: WarpRequest[] = [];
  onWarp?: (request: WarpRequest) => void;
  hasMap(id: string): boolean {
    return this.known.has(id);
  }
  warp(request: WarpRequest): Promise<void> {
    this.warps.push(request);
    this.onWarp?.(request);
    return Promise.resolve();
  }
}

export const TEST_DB = {
  switches: [
    { id: "s1", name: "S1" },
    { id: "s2", name: "S2" },
    { id: "intro_done", name: "Intro" },
  ],
  variables: [
    { id: "v1", name: "V1", initial: 0 },
    { id: "v2", name: "V2", initial: 5 },
    { id: "v3", name: "V3", initial: 0 },
  ],
  stages: [
    {
      id: "cat",
      name: "Lost cat",
      values: [
        { id: "none", name: "Not started" },
        { id: "accepted", name: "Accepted" },
        { id: "found", name: "Found" },
        { id: "done", name: "Done" },
      ],
      initial: "none",
    },
  ],
};

let idCounter = 0;
export const cmd = (type: string, params: Record<string, unknown> = {}, branches?: Record<string, Command[]>): Command => {
  const c = createCommand(type, params, () => `c${++idCounter}`);
  if (branches) c.branches = branches;
  return c;
};

/**
 * A state the way schema 9 wrote it (a start kind and its settings): entities made by `makeEntityDef` go through the
 * schema 10 migration, so these tests also check that play does not change for migrated data.
 */
export const state = (commands: Command[], extra: Partial<LegacyTriggerState> = {}): LegacyTriggerState => ({
  id: `p${++idCounter}`,
  name: "state",
  conditions: [],
  trigger: "interact",
  blocks: true,
  graph: commandsToGraph(commands, () => "start", { layout: false }),
  faceOnInteract: true,
  solid: null,
  appearance: {},
  ...extra,
});

export interface EntityOptions {
  id?: string;
  col?: number;
  row?: number;
  sprite?: Record<string, unknown> | false;
  collider?: Record<string, unknown> | false;
  /** An Area (where its events trigger and its body_entered / body_exited signals come from). */
  area?: Record<string, unknown>;
  movement?: Record<string, unknown>;
  /** A Sight (sends spotted / lost). */
  sight?: Record<string, unknown>;
  /** Schema 9 states (`state(...)`, migrated) or current ones. */
  states?: Array<EventState | LegacyTriggerState>;
  /** A project script runs on it (the Script component: its id and the values of its exported properties). */
  script?: { script: string; props?: Record<string, unknown> };
  /** A Camera (the game's camera follows the current one). */
  camera?: Record<string, unknown>;
  /** Groups the node is in. */
  groups?: string[];
  /** More components as they are stored (a plugin's, `{ "creatures.trainerTeam": {...} }`); put in last. */
  components?: Record<string, unknown>;
  /** Display name (default: the id). */
  name?: string;
  /** Editor id of the entity it sits in. */
  parent?: string;
  tag?: string;
}

export function makeEntityDef(o: EntityOptions = {}): EngineEntity {
  const id = o.id ?? `e${++idCounter}`;
  const { x, y } = tileToAnchor(o.col ?? 0, o.row ?? 0);
  const components: Record<string, unknown> = {
    Transform: createDefaultComponent("Transform", { x, y, depth: 20 }),
  };
  if (o.sprite !== false) components.Sprite = createDefaultComponent("Sprite", { asset: "characters/npc", ...(o.sprite ?? {}) });
  if (o.collider !== false) components.Collider = createDefaultComponent("Collider", o.collider ?? {});
  if (o.area) components.Area = createDefaultComponent("Area", o.area);
  if (o.movement) components.Movement = createDefaultComponent("Movement", o.movement);
  if (o.sight) components.Sight = createDefaultComponent("Sight", o.sight);
  if (o.states) components.Event = { states: o.states };
  if (o.script) components.Script = { script: o.script.script, props: o.script.props ?? {} };
  if (o.camera) components.Camera = createDefaultComponent("Camera", o.camera);
  Object.assign(components, o.components ?? {});
  const groups = [...(o.tag ? [o.tag] : []), ...(o.groups ?? [])];
  return migrateEntity({ id, name: o.name ?? id, x, y, ...(groups.length > 0 ? { groups } : {}), ...(o.parent ? { parent: o.parent } : {}), components }).value;
}

/** A World + EventRuntime with fake UI / maps and the test sprite registry. */
export function makeRig(options: { random?: () => number; sprites?: SpriteRegistry; ensureCharacter?: (id: string) => void; scenes?: Record<string, EngineEntity[]> } = {}) {
  const world = new World();
  const sprites = options.sprites ?? testSprites();
  const ui = new FakeUI();
  const maps = new FakeMaps();
  const warnings: string[] = [];
  const emitted: Array<{ event: string; payload: unknown }> = [];
  const expandCtx: ExpandContext = { sprites, warn: (m) => warnings.push(m) };
  const common = new Map<string, CommonEvent>();
  const texts = new GameTexts();
  const runtime = new EventRuntime({
    world,
    sprites,
    ui,
    texts,
    maps,
    database: TEST_DB,
    commonEvent: (id) => common.get(id),
    warn: (m) => warnings.push(m),
    emit: (event, payload) => emitted.push({ event, payload }),
    random: options.random ?? (() => 0),
    ensureCharacter: options.ensureCharacter,
  });
  runtime.mapId = "test";
  // The game's camera, as the Game scene makes it (no Phaser: what it looks at is read from `camera.frame` after `advance`).
  let player: Entity | null = null;
  const camera = new CameraController(cameraWorldOf(world, () => player));
  runtime.camera = camera;
  // Scenes the rig can spawn (Spawn Scene, game.spawn), by id, as data/scenes/<id>.json holds them.
  const scenes: Record<string, EngineEntity[]> = { ...(options.scenes ?? {}) };
  runtime.scenes = new SceneSpawner({
    world,
    scene: (id) => scenes[id],
    hydrate: (defs) => hydrateMapEntities(world, defs, expandCtx).entities,
    placed: (defs, made) => {
      for (const def of defs) runtime.flags.declare(runtime.mapId, def.id, normalizeVarDecls((def as { vars?: unknown }).vars));
      for (const e of made) runtime.states.refresh(e);
    },
    editorIdOf: (entity) => runtime.editorIdOf(entity),
    warn: (m) => warnings.push(m),
  });

  gameState.setInputLocked(false);

  const rig = {
    world,
    sprites,
    ui,
    /** The dialogues, speakers and translations of the rig (`texts.load({ dialogues, speakers })`). */
    texts,
    maps,
    runtime,
    camera,
    /** Common events `callCommonEvent` can reach, by id. */
    common,
    warnings,
    emitted,
    expandCtx,
    /** The scenes Spawn Scene and game.spawn reach (add more by id). */
    scenes,
    /** Creates an entity from options and selects its state. */
    add(o: EntityOptions = {}): Entity {
      const def = makeEntityDef(o);
      const { entities } = hydrateMapEntities(world, [def], expandCtx);
      runtime.states.refresh(entities[0]);
      return entities[0];
    },
    addPlayer(col = 5, row = 5, facing: Facing = "down", camera?: Record<string, unknown>): Entity {
      const def = makeEntityDef({
        ...(camera ? { camera } : {}),
        id: "player",
        col,
        row,
        sprite: { asset: "characters/player", facing },
        collider: { width: 16, height: 8 },
        movement: { controller: "player", speed: 200 },
        tag: "player",
      });
      const { entities } = hydrateMapEntities(world, [def], expandCtx);
      player = entities[0];
      return entities[0];
    },
    /**
     * Starts an ad-hoc event whose graph is `nodes` (one of them the `start` node) on a fresh invisible entity (made with
     * `options`): data wires, flow nodes and functions are tested with it.
     */
    runGraph(nodes: GraphNode[], options: EntityOptions = {}) {
      const graph = { nodes, frames: [] };
      const entity = rig.add({ id: `adhoc${++idCounter}`, sprite: false, collider: false, ...options, states: [{ id: `g${idCounter}`, name: "graph", conditions: [], graph, solid: null, appearance: {} }] });
      return runtime.start(entity, 0, undefined, { blocking: true });
    },
    /** Starts an ad-hoc event made of `commands` on a fresh invisible entity (or `on`). */
    runCommands(commands: Command[], on?: Entity) {
      const entity = on ?? rig.add({ id: `adhoc${++idCounter}`, sprite: false, collider: false, states: [state(commands)] });
      return runtime.start(entity, 0, undefined, { blocking: true });
    },
    /** Lets promises settle and advances game time by `ms` in 16 ms frames. */
    async advance(ms = 0) {
      await flush();
      let left = ms;
      while (left > 0) {
        const step = Math.min(16, left);
        runtime.update(step);
        camera.update(step);
        left -= step;
        await flush();
      }
      await flush();
    },
  };
  return rig;
}

export type Rig = ReturnType<typeof makeRig>;
