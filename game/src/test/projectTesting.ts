// The bodies of 'elementals/testing' (shared/script/testing.ts, docs/game-runtime.md "Testing scripts"): what the tests of the
// project's scripts (`project/scripts/**/*.test.ts`, `npm run scripts:test`, game/vitest.scripts.config.ts) run against. A
// `scriptTest` world is the script rig (the game's movement, routes, platforms, triggers and script host) with the project's
// scripts, autoloads and resource records read straight from project/ (not the synced copies), the player's input system,
// keys, interaction, texts and choices. Each world ends after its test.

import { afterEach as vitestAfterEach, beforeEach, describe, expect as vitestExpect, it, test } from "vitest";
import type * as Testing from "@shared/script/testing.ts";
import type { ScriptDef } from "@shared/script/index.ts";
import { isTileAnchor } from "@shared/engine/placement.ts";
import { tileToAnchor } from "@shared/engine/constants.ts";
import { normalizeRecords } from "@shared/plugins/registry.ts";
import type { Facing } from "@shared/engine/types.ts";
import type { Entity } from "@/ecs/Entity";
import { TransformComponent } from "@/ecs/components/TransformComponent";
import { GridMovementComponent } from "@/ecs/components/GridMovementComponent";
import { InputSystem } from "@/ecs/systems/InputSystem";
import { EventBus, Events } from "@/utils/EventBus";
import { actionsOf, heldKeys, keyName, keysOf } from "@/input/keys";
import { settingsStore } from "@/core/SettingsStore";
import { definitionsOf, scriptIdOfPath } from "@/scripting/registry";
import { isPackDef, packMetadata, type PackMeta } from "@shared/script/index.ts";
import { autoloadsWithPacks, cleanPacksFile, gamePacks, packIdOfScript } from "@shared/script/packs.ts";
import { hydrateMapEntities } from "@/ecs/spawner";
import { readSceneFile } from "@/world/sceneSpawner";
import { readAutoloads, readResourceRecords } from "@/scripting/data";
import { makeEntityDef } from "./rig";
import { makeScriptRig, type ScriptRig } from "./scriptRig";

// The project as it is on disk (tests are left out: they are not scripts).
const projectModules = import.meta.glob(["../../../project/scripts/**/*.ts", "!../../../project/scripts/**/*.test.ts"], { eager: true });
const autoloadFiles = import.meta.glob("../../../project/autoloads.json", { eager: true, import: "default" });
const packFiles = import.meta.glob("../../../project/packs.json", { eager: true, import: "default" });
const resourceFiles = import.meta.glob("../../../project/resources/*.json", { eager: true, import: "default" });
const settingsFiles = import.meta.glob("../../../project/game-settings.json", { eager: true, import: "default" });
// The scenes `game.spawn` and Spawn Scene reach: what the game spawns, data/scenes/<id>.json (written by `npm run assets:sync`).
const sceneFiles = import.meta.glob("../../public/data/scenes/**/*.json", { eager: true, import: "default" });

// The dialogues and speakers `game.dialogue` and Show Dialogue play: the synced copy as well.
const textFiles = import.meta.glob("../../public/data/texts.json", { eager: true, import: "default" });

const SCRIPTS_DIR = "/project/scripts/";

/** The project's script, resource and pack definitions (ids as the game gives them: the path below project/scripts). */
export function projectDefinitions(modules: Record<string, unknown> = projectModules) {
  const byGameId = Object.fromEntries(Object.entries(modules).map(([file, mod]) => [`project-scripts/${file.slice(file.indexOf(SCRIPTS_DIR) + SCRIPTS_DIR.length)}`, mod]));
  const packs: Array<{ id: string; meta: PackMeta }> = [];
  for (const [file, mod] of Object.entries(byGameId)) {
    const id = packIdOfScript(scriptIdOfPath(file));
    const def = (mod as { default?: unknown } | null)?.default;
    if (id !== null && isPackDef(def)) packs.push({ id, meta: packMetadata(def) });
  }
  return { ...definitionsOf(byGameId), packs };
}

const FRAME_MS = 16;
const DIRECTIONS = new Set(["up", "down", "left", "right"]);
const SIDES: Array<{ dc: number; dr: number; facing: Facing }> = [
  { dc: 0, dr: 1, facing: "up" },
  { dc: 0, dr: -1, facing: "down" },
  { dc: -1, dr: 0, facing: "right" },
  { dc: 1, dr: 0, facing: "left" },
];
const IDLE = { direction: null, vector: { x: 0, y: 0 }, isRunning: false, holdDuration: 0 };

const live = new Set<ScriptRig>();
vitestAfterEach(() => {
  for (const rig of [...live]) disposeRig(rig);
});

function disposeRig(rig: ScriptRig): void {
  if (!live.delete(rig)) return;
  rig.dispose();
  heldKeys.clear();
}

const varType = (v: unknown): "bool" | "number" | "text" => (typeof v === "boolean" ? "bool" : typeof v === "number" ? "number" : "text");

export async function scriptTest(options: Testing.ScriptTestOptions = {}): Promise<Testing.ScriptTestWorld> {
  const { scripts: projectScripts, resources: resourceDefs, packs: declaredPacks } = projectDefinitions();
  // The project's Input Map (Game Settings › Controls): `press('jump')` presses a key of its action.
  const settings = Object.values(settingsFiles)[0] as { controls?: unknown } | undefined;
  settingsStore.applyControls(settings?.controls);
  const scripts: Record<string, ScriptDef> = { ...Object.fromEntries(projectScripts), ...(options.scripts ?? {}) };
  const resources = new Map<string, ReturnType<typeof readResourceRecords>>();
  for (const [file, raw] of Object.entries(resourceFiles)) {
    const id = file.slice(file.lastIndexOf("/") + 1).replace(/\.json$/, "");
    const def = resourceDefs.get(id);
    resources.set(id, def ? (normalizeRecords(def as never, raw) as never) : readResourceRecords(raw));
  }
  const stored = cleanPacksFile(Object.values(packFiles)[0] ?? null);
  for (const [id, p] of Object.entries(options.packs ?? {})) {
    const was = stored.packs[id] ?? { enabled: true, settings: {} };
    stored.packs[id] = { enabled: p.enabled ?? was.enabled, settings: { ...was.settings, ...(p.settings ?? {}) } };
  }
  const packs = gamePacks(declaredPacks, stored);
  const autoloads = options.autoloads ?? autoloadsWithPacks(readAutoloads(Object.values(autoloadFiles)[0] ?? null), packs).autoloads;
  const walls = new Set((options.walls ?? []).map((t) => `${t.col},${t.row}`));
  const terrain = options.terrain ?? {};
  const rig = makeScriptRig({ scripts, autoloads, packs, resources, manual: true, wall: (c, r) => walls.has(`${c},${r}`), terrain: (c, r) => terrain[`${c},${r}`] ?? "" });
  live.add(rig);
  rig.texts.load(Object.values(textFiles)[0]);
  for (const raw of Object.values(sceneFiles)) {
    const scene = readSceneFile(raw);
    if (scene) rig.scenes[scene.id] = scene.entities;
  }
  // the action key and On Input reach the triggers (dispose detaches them)
  rig.triggers.attach();
  rig.ui.autoDismiss = true;
  rig.ui.autoCancel = true;
  const input = new InputSystem();
  input.setSnapshot(IDLE);
  rig.world.addSystem(input);

  const flags = rig.runtime.flags;
  for (const [id, v] of Object.entries(options.switches ?? {})) flags.setSwitch(id, v);
  for (const [name, v] of Object.entries(options.variables ?? {})) flags.setVar({ scope: "game", type: varType(v), name }, rig.runtime.mapId, "", v);

  const byId = new Map<string, Entity>();
  for (const n of options.nodes ?? []) {
    const script = typeof n.script === "string" ? { script: n.script } : n.script;
    const def = makeEntityDef({
      id: n.id,
      name: n.name ?? n.id,
      col: n.col ?? 0,
      row: n.row ?? 0,
      sprite: { asset: "characters/npc", ...(n.facing ? { facing: n.facing } : {}) },
      collider: n.solid ? {} : false,
      ...(n.area ? { area: {} } : {}),
      ...(n.moves ? { movement: { controller: "none" } } : {}),
      ...(script ? { script } : {}),
      ...(n.groups ? { groups: n.groups } : {}),
    });
    if (n.at) {
      const t = (def.components as unknown as { Transform: Record<string, unknown> }).Transform;
      Object.assign(t, { x: n.at.x, y: n.at.y, free: !isTileAnchor(n.at.x, n.at.y) });
    }
    if (n.vars) flags.declare(rig.runtime.mapId, n.id, Object.entries(n.vars).map(([name, initial]) => ({ name, type: varType(initial), initial })));
    const [entity] = hydrateMapEntities(rig.world, [def], rig.expandCtx).entities;
    rig.runtime.states.refresh(entity);
    byId.set(n.id, entity);
  }
  const player = options.player === false ? null : rig.addPlayer(options.player?.col ?? 0, options.player?.row ?? 0);
  rig.host.activate();
  const outside = rig.host.outside();

  const entityOf = (id: string): Entity => {
    const e = byId.get(id) ?? rig.runtime.ops.findByEditorId(id);
    if (e === undefined || !rig.world.isAlive(e)) throw new Error(`scriptTest: the world has no node "${id}"`);
    return e;
  };
  const frames = (n = 1) => rig.frames(n, FRAME_MS);
  /** Frames until the promise settles (routes and waits need frames to go on); rejects with what it rejected with. */
  const settle = async <T>(promise: Promise<T>, max = 600): Promise<T> => {
    type Outcome = { ok: true; value: T } | { ok: false; error: unknown };
    const box: { outcome: Outcome | null } = { outcome: null };
    promise.then(
      (value) => void (box.outcome = { ok: true, value }),
      (error: unknown) => void (box.outcome = { ok: false, error }),
    );
    await frames(1);
    for (let i = 0; i < max && box.outcome === null; i++) await frames(1);
    const outcome = box.outcome as Outcome | null;
    if (outcome === null) throw new Error(`scriptTest: still waiting after ${max} frames`);
    if (!outcome.ok) throw outcome.error;
    return outcome.value;
  };
  // An action of the Input Map is pressed by its first key; anything else is a key by name. What the InputManager sends follows.
  const keyFor = (key: string): string => keysOf(key)[0] ?? keyName(key);
  const pressOnce = (key: string) => {
    const k = key.toLowerCase();
    const name = keyFor(key);
    EventBus.emit(Events.INPUT_KEY, name);
    const actions = actionsOf(name);
    if (k === "action" || actions.includes("action")) EventBus.emit(Events.INPUT_ACTION);
    if (k === "cancel" || actions.includes("cancel")) EventBus.emit(Events.INPUT_CANCEL);
  };

  const world: Testing.ScriptTestWorld = {
    game: outside.game,
    node: (id) => outside.node(entityOf(id)) as NonNullable<ReturnType<typeof outside.node>>,
    get player() {
      return player === null || !rig.world.isAlive(player) ? null : outside.node(player);
    },
    stateOf: (id) => rig.host.stateOf(entityOf(id)),
    frames,
    wait: (ms) => frames(Math.max(1, Math.ceil(ms / FRAME_MS))),
    async until(done, max = 600) {
      for (let i = 0; i < max; i++) {
        if (done()) return true;
        await frames(1);
      }
      return done();
    },
    call(target, method, ...args) {
      const call = typeof target === "string" ? rig.host.bridge.call({ entity: entityOf(target) }, method, args) : rig.host.bridge.call({ autoload: target.autoload }, method, args);
      if (call === null) return Promise.reject(new Error(`scriptTest: ${typeof target === "string" ? `the script on "${target}"` : `the autoload "${target.autoload}"`} has no method "${method}"`));
      return settle(call);
    },
    async press(key) {
      const name = keyFor(key);
      heldKeys.press(name);
      pressOnce(key);
      await frames(1);
      heldKeys.release(name);
    },
    async hold(key, n) {
      const k = key.toLowerCase();
      const name = keyFor(key);
      heldKeys.press(name);
      pressOnce(key);
      for (let i = 0; i < n; i++) {
        if (DIRECTIONS.has(k)) input.setSnapshot({ ...IDLE, direction: k as Facing, holdDuration: (i + 1) * FRAME_MS + 200 });
        await frames(1);
      }
      input.setSnapshot(IDLE);
      heldKeys.release(name);
      await frames(1);
    },
    async interact(id) {
      if (player === null) throw new Error("scriptTest: interact needs a player");
      const target = rig.world.getComponent(entityOf(id), TransformComponent);
      const me = rig.world.getComponent(player, TransformComponent);
      if (!target || !me) throw new Error(`scriptTest: "${id}" has no place`);
      const col = Math.floor(target.x / 32);
      const row = Math.floor((target.y - 1) / 32);
      const side = SIDES.find((s) => !walls.has(`${col + s.dc},${row + s.dr}`)) ?? SIDES[0];
      const { x, y } = tileToAnchor(col + side.dc, row + side.dr);
      me.x = x;
      me.y = y;
      const grid = rig.world.getComponent(player, GridMovementComponent);
      if (grid) {
        grid.isMoving = false;
        grid.pendingDirection = null;
        grid.progress = 0;
      }
      const ref = outside.node(player);
      if (ref) ref.facing = side.facing;
      await frames(1);
      EventBus.emit(Events.INPUT_ACTION);
      await frames(2);
    },
    choose: (...answers) => void rig.ui.choiceAnswers.push(...answers),
    get texts() {
      return rig.ui.texts.map((t) => (t.speaker ? `${t.speaker}: ${t.text}` : t.text));
    },
    get errors() {
      return rig.errors.list().map((p) => `${p.script}: ${p.where}: ${p.message}`);
    },
    get warnings() {
      return [...rig.warnings];
    },
    get logs() {
      return rig.logs.list().map((l) => `${l.source}: ${l.text}`);
    },
    dispose: () => disposeRig(rig),
  };
  // One frame, so every script on the nodes has started (enterTree, ready) before the test looks.
  await frames(1);
  return world;
}

/** `expect` of vitest: every check `Assertion` names (and more). */
export const expect = vitestExpect as unknown as typeof Testing.expect;
export const afterEach = vitestAfterEach;
export { beforeEach, describe, it, test };

// The bodies are what the contract declares.
void ({ scriptTest, describe, it, test, beforeEach, afterEach, expect } satisfies {
  scriptTest: typeof Testing.scriptTest;
  describe: typeof Testing.describe;
  it: typeof Testing.it;
  test: typeof Testing.test;
  beforeEach: typeof Testing.beforeEach;
  afterEach: typeof Testing.afterEach;
  expect: typeof Testing.expect;
});
