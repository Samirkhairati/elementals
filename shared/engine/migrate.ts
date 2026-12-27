// Converts schemaVersion 1 entities/maps (SpriteView, GridMovement, Interactable ...) to the six
// canonical components. Pure and idempotent; inputs are never mutated; when nothing changes the very
// same object is returned. Generated ids are deterministic so repeated migrations agree.
//
// Rules (also documented in docs/engine-design.md):
//   SpriteView + CharacterAnimation -> Sprite
//     asset  : CharacterAnimation.characterKey -> `characters/<key>`; else SpriteView.texture
//              `<key>-walk` / `<key>-run` -> `characters/<key>`; any other texture -> `objects/<texture>`
//     facing : CharacterAnimation.direction (else Grid/FreeMovement.direction, else down)
//     frame, flipX, visible kept; alpha -> opacity; numeric tint -> '#rrggbb' (white = none);
//     originX/originY and movementType are dropped (the asset defines the pivot, movement drives walk/run)
//   GridMovement / FreeMovement / PlayerControl / AIWander -> Movement
//     controller: PlayerControl -> player; else AIWander -> wander; else none
//     speed: AIWander.speed for wander, else Grid/FreeMovement.speed; wanderRadius/Interval from AIWander
//   Interactable -> Event with ONE state
//     type on_step -> trigger playerEnter, anything else -> interact
//     commands (in this order, only the ones that are set): message -> showText,
//     targetMap -> warp (targetX/targetY are TILE coordinates; a trailing ".json" is removed from the map),
//     eventKey -> emit
//   Transform is kept (created from entity.x/y when missing); Transform x/y win over entity.x/y.
//   Collider, Tag and unknown components are kept untouched. Maps get schemaVersion 3.
//   schemaVersion 3: the Event component's `pages` list is called `states` (renamed on load).
//   schemaVersion 5: the trigger names action / playerTouch / eventTouch / autorun / parallel become a start kind
//   plus `blocks` (autorun and parallel also `repeat`); see triggers.ts.
//   schemaVersion 6: a map is one tree of nodes (`nodes`) instead of `layers` + `entities` + `entityFolders` + `entitiesIndex`;
//   see sceneTreeMigrate.ts. `migrateMap` produces it; `migrateFlatMap` is its first step (the entity and layer migrations
//   of a map that is not a tree yet), which stops at the schema 5 shape.
//   schemaVersion 9: z is relative, a node's z adds to the z of the Nodes above it (sceneTreeMigrate.ts `relativeZ`).
//   schemaVersion 10 (per entity, eventNodes.ts): a state's `trigger` and its settings become an event node of its graph
//   (`playerEnter` on a solid entity also an On Bump node); an entity whose converted events are about places (interact,
//   enter, leave, near) and has no Area gets one the shape of its body, or of its tile, so it detects where it did before;
//   a non-solid Collider (an Area alone) becomes the Area; the Tag component becomes the entity's `groups`.
//   schemaVersion 11 (variables.ts): switch / variable / stage / self switch conditions become Variable conditions and
//   Set Switch / Variable / Stage / Self Switch nodes become Set Variable nodes (same ids); common events too.
//   schemaVersion 12: Movement / Sight / Event entity child nodes become the entity's own components and YSort a `ySort` field
//   (sceneTreeMigrate.ts `componentNodesToFields`, run by `typedNodes`).

import { migrateCollisionLayers } from '../collisionLayers.ts';
import { FLAT_SCHEMA_VERSION, RELATIVE_Z_SCHEMA_VERSION, hasNodeTree, migrateToNodeTree, relativeZ, typedNodes } from '../sceneTreeMigrate.ts';
import { mapTree, withMapLook } from '../sceneTree.ts';
import type { EntityNode, SceneNode } from '../sceneTree.ts';
import type { LookSet } from '../look/types.ts';
import { engineEntityOf, entityWithComponents } from '../sceneEntity.ts';
import type { Command, EngineEntity, EventTrigger, LegacyComponentType, LegacyTriggerState } from './types.ts';
import { SCHEMA_VERSION } from './types.ts';
import { createCommand } from './commands.ts';
import { commandsToGraph } from './graph.ts';
import { normalizeProps } from './components.ts';
import { isFacing } from './constants.ts';
import { deterministicId } from './ids.ts';
import { upgradeLegacyTrigger } from './triggers.ts';
import { isLegacyTriggerState, triggerToEventNode } from './eventNodes.ts';
import { deepEqual, isRecord } from './util.ts';
import { migrateEventVariables } from './variables.ts';

export const LEGACY_COMPONENT_TYPES = [
  'SpriteView',
  'CharacterAnimation',
  'GridMovement',
  'FreeMovement',
  'PlayerControl',
  'AIWander',
  'Interactable',
  'Tag',
] as const satisfies readonly LegacyComponentType[];

export interface MigrateResult<T> {
  value: T;
  changed: boolean;
}

/** Anything shaped like an entity (legacy or canonical). */
export interface EntityLike {
  id?: string;
  name?: string;
  x?: number;
  y?: number;
  visible?: boolean;
  folder?: string | null;
  components?: object;
}

const CANONICAL_ORDER = ['Transform', 'Sprite', 'Collider', 'Area', 'Movement', 'Sight', 'Event', 'Script', 'Tag'];

export function isLegacyComponentType(type: string): type is LegacyComponentType {
  return (LEGACY_COMPONENT_TYPES as readonly string[]).includes(type);
}

/** Names of legacy components on an entity (empty for canonical or malformed entities). */
export function listLegacyComponents(entity: unknown): LegacyComponentType[] {
  if (!isRecord(entity) || !isRecord(entity.components)) return [];
  return Object.keys(entity.components).filter(isLegacyComponentType);
}

function finite(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function rec(v: unknown): Record<string, unknown> | undefined {
  return isRecord(v) ? v : undefined;
}

function nonEmptyString(v: unknown): v is string {
  return typeof v === 'string' && v !== '';
}

function toTint(v: unknown): string {
  if (typeof v === 'string') return /^#[0-9a-fA-F]{6}$/.test(v) && v.toLowerCase() !== '#ffffff' ? v.toLowerCase() : '';
  if (!finite(v)) return '';
  const rgb = Math.trunc(v) & 0xffffff;
  return rgb === 0xffffff ? '' : `#${rgb.toString(16).padStart(6, '0')}`;
}

function migrateSprite(sv: Record<string, unknown> | undefined, ca: Record<string, unknown> | undefined, movementDirection: unknown) {
  let asset = '';
  if (ca && nonEmptyString(ca.characterKey)) {
    asset = `characters/${ca.characterKey}`;
  } else if (sv && nonEmptyString(sv.texture)) {
    const m = /^(.+)-(walk|run)$/.exec(sv.texture);
    asset = m ? `characters/${m[1]}` : `objects/${sv.texture}`;
  }
  const facing = isFacing(ca?.direction) ? ca.direction : isFacing(movementDirection) ? movementDirection : 'down';

  let frame = 0;
  if (sv) {
    const raw = typeof sv.frame === 'string' && sv.frame.trim() !== '' ? Number(sv.frame) : sv.frame;
    if (finite(raw)) frame = Math.max(0, Math.round(raw));
  }

  return normalizeProps('Sprite', {
    asset,
    facing,
    animation: '',
    frame,
    flipX: sv?.flipX === true,
    tint: toTint(sv?.tint),
    opacity: finite(sv?.alpha) ? sv.alpha : 1,
    visible: sv?.visible !== false,
  });
}

function migrateMovement(
  grid: Record<string, unknown> | undefined,
  free: Record<string, unknown> | undefined,
  player: Record<string, unknown> | undefined,
  wander: Record<string, unknown> | undefined,
) {
  const controller = player ? 'player' : wander ? 'wander' : 'none';
  const baseSpeed = finite(grid?.speed) ? grid.speed : finite(free?.speed) ? free.speed : undefined;
  const speed = controller === 'wander' && finite(wander?.speed) ? wander.speed : baseSpeed;
  return normalizeProps('Movement', {
    controller,
    ...(speed !== undefined ? { speed } : {}),
    ...(finite(wander?.radius) ? { wanderRadius: wander.radius } : {}),
    ...(finite(wander?.interval) ? { wanderInterval: wander.interval } : {}),
  });
}

function migrateInteractable(entityId: string, inter: Record<string, unknown>) {
  const seed = (name: string) => () => deterministicId(`${entityId}/Event/${name}`);
  const commands: Command[] = [];

  if (nonEmptyString(inter.message)) {
    commands.push(createCommand('showText', { speaker: '', text: inter.message }, seed('showText')));
  }
  if (nonEmptyString(inter.targetMap)) {
    commands.push(
      createCommand(
        'warp',
        {
          map: inter.targetMap.replace(/\.json$/i, ''),
          x: finite(inter.targetX) ? inter.targetX : 0,
          y: finite(inter.targetY) ? inter.targetY : 0,
          facing: '',
          fade: true,
        },
        seed('warp'),
      ),
    );
  }
  if (nonEmptyString(inter.eventKey)) {
    commands.push(createCommand('emit', { event: inter.eventKey, payload: '' }, seed('emit')));
  }

  const state: LegacyTriggerState = {
    id: deterministicId(`${entityId}/Event/page-1`),
    name: 'State 1',
    conditions: [],
    trigger: inter.type === 'on_step' ? 'playerEnter' : 'interact',
    blocks: true,
    graph: commandsToGraph(commands, seed('start')),
    faceOnInteract: true,
    solid: null,
    appearance: {},
  };
  return { states: [state] };
}

/**
 * schemaVersion 2 -> 3: the Event component's `pages` list is called `states` (an event state is one
 * version of the entity plus the rule for when it is active). Idempotent; non-objects and already
 * migrated props are returned as they are.
 */
function migrateEventProps(event: unknown): unknown {
  if (!isRecord(event)) return event;
  let out: Record<string, unknown> = event;
  if (Object.hasOwn(out, 'pages')) {
    const { pages, ...rest } = out;
    out = Object.hasOwn(rest, 'states') ? rest : { ...rest, states: pages };
  }
  if (Array.isArray(out.states) && out.states.some(needsGraph)) {
    out = { ...out, states: out.states.map((s: unknown) => (needsGraph(s) ? withGraph(s) : s)) };
  }
  if (Array.isArray(out.states) && out.states.some((s: unknown) => upgradeLegacyTrigger(s) !== s)) {
    out = { ...out, states: out.states.map((s: unknown) => upgradeLegacyTrigger(s)) };
  }
  return out;
}

/** A state still stored as a command tree (schemaVersion 3 and earlier). */
function needsGraph(state: unknown): state is Record<string, unknown> {
  return isRecord(state) && !isRecord(state.graph) && Array.isArray(state.commands);
}

/**
 * schemaVersion 3 -> 4: a state's `commands` tree becomes a `graph`. Node ids are the old command ids
 * (so usage references stay valid); the start node's id is derived from the state id, so migrating the
 * same data twice gives the same graph.
 */
function withGraph(state: Record<string, unknown>): Record<string, unknown> {
  const { commands, ...rest } = state;
  const stateId = typeof state.id === 'string' && state.id ? state.id : 'state';
  const tree = (commands as unknown[]).filter((c): c is Command => isRecord(c) && typeof c.type === 'string' && typeof c.id === 'string');
  return { ...rest, graph: commandsToGraph(tree, () => deterministicId(`${stateId}/start`)) };
}

/** Converts one entity to the canonical components. Returns the same object when nothing changed. */
export function migrateEntity(entity: EntityLike): MigrateResult<EngineEntity> {
  const unchanged = { value: entity as EngineEntity, changed: false };
  if (!isRecord(entity) || !isRecord(entity.components)) return unchanged;

  const src = entity.components;
  const entityId = typeof entity.id === 'string' ? entity.id : '';
  const out: Record<string, unknown> = {};

  // Transform: always present afterwards; its position wins over entity.x/y.
  const oldTransform = rec(src.Transform);
  const x = finite(oldTransform?.x) ? oldTransform.x : finite(entity.x) ? entity.x : 0;
  const y = finite(oldTransform?.y) ? oldTransform.y : finite(entity.y) ? entity.y : 0;
  out.Transform = oldTransform ? { ...oldTransform, x, y } : { x, y, depth: 10 };

  const grid = rec(src.GridMovement);
  const free = rec(src.FreeMovement);

  if (src.Sprite !== undefined) out.Sprite = src.Sprite;
  else if (src.SpriteView !== undefined || src.CharacterAnimation !== undefined) {
    out.Sprite = migrateSprite(rec(src.SpriteView), rec(src.CharacterAnimation), grid?.direction ?? free?.direction);
  }

  if (src.Collider !== undefined) out.Collider = src.Collider;
  if (src.Area !== undefined) out.Area = src.Area;

  if (src.Movement !== undefined) out.Movement = src.Movement;
  else if (grid || free || src.PlayerControl !== undefined || src.AIWander !== undefined) {
    out.Movement = migrateMovement(grid, free, rec(src.PlayerControl) ?? (src.PlayerControl !== undefined ? {} : undefined), rec(src.AIWander) ?? (src.AIWander !== undefined ? {} : undefined));
  }

  if (src.Sight !== undefined) out.Sight = src.Sight;
  if (src.Script !== undefined) out.Script = src.Script;

  if (src.Event !== undefined) out.Event = migrateEventProps(src.Event);
  else if (src.Interactable !== undefined) out.Event = migrateInteractable(entityId, rec(src.Interactable) ?? {});

  for (const [key, value] of Object.entries(src)) {
    if (CANONICAL_ORDER.includes(key) || isLegacyComponentType(key)) continue;
    out[key] = value;
  }

  // Schema 10: Areas detect, bodies collide. A Collider that is not solid was an Area alone.
  const collider = rec(out.Collider);
  if (collider && collider.isSolid === false) {
    const { isSolid: _solid, ...geometry } = collider;
    if (out.Area === undefined) out.Area = geometry;
    delete out.Collider;
  }
  if (out.Event !== undefined) {
    const solid = !!collider && collider.isSolid !== false;
    const converted = eventNodesOf(out.Event, solid);
    out.Event = converted.value;
    if (converted.needsArea && out.Area === undefined) out.Area = solid ? areaOfBody(collider) : { width: 32, height: 32, offsetX: 0, offsetY: 0 };
    // Schema 11: switches, variables, stages and self switches become typed variables (variables.ts).
    out.Event = migrateEventVariables(out.Event);
  }
  const groups = groupsWithTag(entity, rec(src.Tag));

  const result = { ...entity, x, y, ...(groups ? { groups } : {}), components: inOrder(out) } as unknown as EngineEntity;
  return deepEqual(entity, result) ? unchanged : { value: result, changed: true };
}

/** The start kinds that were about the entity's place (its Area, else its body, else its tile). */
const PLACE_TRIGGERS: readonly EventTrigger[] = ['interact', 'playerEnter', 'playerLeave', 'playerNear', 'eventEnter', 'eventLeave'];

/**
 * Schema 9 -> 10 for an Event: every state still carrying a `trigger` gets an event node in its place. `needsArea` tells
 * whether one of them was about the entity's place, so it needs an Area to keep working.
 */
function eventNodesOf(event: unknown, solid: boolean): { value: unknown; needsArea: boolean } {
  if (!isRecord(event) || !Array.isArray(event.states) || !event.states.some(isLegacyTriggerState)) return { value: event, needsArea: false };
  let needsArea = false;
  const states = event.states.map((s: unknown) => {
    if (!isLegacyTriggerState(s)) return s;
    if ((PLACE_TRIGGERS as readonly unknown[]).includes(s.trigger ?? 'interact')) needsArea = true;
    return triggerToEventNode(s, { solid });
  });
  return { value: { ...event, states }, needsArea };
}

/** An Area the shape of a body (Collider): its box, or its polygon with the box around it. */
function areaOfBody(collider: Record<string, unknown> | undefined): Record<string, unknown> {
  if (!collider) return { width: 32, height: 32, offsetX: 0, offsetY: 0 };
  const { isSolid: _s, areas: _a, ...geometry } = collider;
  return { width: 32, height: 32, offsetX: 0, offsetY: 0, ...geometry };
}

/** The entity's groups with a schema 9 Tag's `tag` added (undefined when there is nothing to add). */
function groupsWithTag(entity: EntityLike, tag: Record<string, unknown> | undefined): string[] | undefined {
  const name = typeof tag?.tag === 'string' ? tag.tag.trim() : '';
  if (!name) return undefined;
  const current = Array.isArray((entity as { groups?: unknown }).groups) ? ((entity as { groups: unknown[] }).groups.filter((g) => typeof g === 'string') as string[]) : [];
  return current.includes(name) ? current : [...current, name];
}

const COMPONENT_ORDER = ['Transform', 'Sprite', 'Collider', 'Area', 'Movement', 'Sight', 'Event', 'Script'];

/** The bag with the engine's components first in their usual order (then any others as they came). */
function inOrder(bag: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of COMPONENT_ORDER) if (bag[key] !== undefined) out[key] = bag[key];
  for (const [key, value] of Object.entries(bag)) if (!COMPONENT_ORDER.includes(key) && value !== undefined) out[key] = value;
  return out;
}

/**
 * The first step of `migrateMap` for a map made of `layers` and `entities` (schema 5 and older): migrates every entity and
 * old `polygons` layer and stamps schemaVersion 5 (maps at a newer version keep theirs); `migrateMap` then builds the node
 * tree from it. Returns the same object when nothing changed.
 */
export function migrateFlatMap<T extends object>(map: T): MigrateResult<T> {
  if (!isRecord(map)) return { value: map, changed: false };
  const out: Record<string, unknown> = { ...map };
  let changed = false;

  if (Array.isArray(map.entities)) {
    let entitiesChanged = false;
    const entities = map.entities.map((e: unknown) => {
      if (!isRecord(e)) return e;
      const r = migrateEntity(e as EntityLike);
      if (r.changed) entitiesChanged = true;
      return r.value;
    });
    if (entitiesChanged) {
      out.entities = entities;
      changed = true;
    }
  }

  // Old `polygons` layers become collision layers (shared/collisionLayers.ts).
  if (Array.isArray(map.layers)) {
    const layers = migrateCollisionLayers(map.layers)
    if (layers.changed) {
      out.layers = layers.value
      changed = true
    }
  }

  if (typeof map.schemaVersion !== 'number' || map.schemaVersion < FLAT_SCHEMA_VERSION) {
    out.schemaVersion = FLAT_SCHEMA_VERSION;
    changed = true;
  }

  return changed ? { value: out as T, changed: true } : { value: map, changed: false };
}

/**
 * Migrates a map to the current schema (13; 9: typed nodes, YSort a modifier, see sceneTreeMigrate.ts `typedNodes`; z relative to
 * the Nodes above, `relativeZ`): every entity becomes canonical, old `polygons` layers become collision layers,
 * and `layers`, `entities`, `entityFolders` and `entitiesIndex` become the node tree `nodes` (`migrateToNodeTree`).
 * A map that already is a tree only has the entities in it migrated and its `schemaVersion` stamped (maps at a newer
 * version keep theirs). Idempotent; returns the same object when nothing changed.
 */
export function migrateMap<T extends object>(map: T): MigrateResult<T> {
  if (!isRecord(map)) return { value: map, changed: false };
  // Schema 8 -> 9 (relative z) runs once: only for maps saved before it (decided before anything is stamped).
  const absoluteZ = typeof map.schemaVersion !== 'number' || map.schemaVersion < RELATIVE_Z_SCHEMA_VERSION;
  if (!hasNodeTree(map)) {
    const tree = migrateToNodeTree(migrateFlatMap(map).value);
    return withLookNode(absoluteZ ? withRelativeZ(tree) : tree);
  }

  const out: Record<string, unknown> = { ...map };
  let changed = false;
  // Schema 6 -> 7 (typed nodes), then every entity migrated as the game sees it (its whole bag of components).
  const nodes = migrateEntityNodes(typedNodes(map.nodes as unknown[], typeof map.schemaVersion === 'number' ? map.schemaVersion : undefined));
  const zNodes = absoluteZ ? relativeZ(nodes) : nodes;
  if (zNodes !== map.nodes) {
    out.nodes = zNodes;
    changed = true;
  }
  if (typeof map.schemaVersion !== 'number' || map.schemaVersion < SCHEMA_VERSION) {
    out.schemaVersion = SCHEMA_VERSION;
    changed = true;
  }
  return withLookNode(changed ? { value: out as T, changed: true } : { value: map, changed: false });
}

/** Schema 12 -> 13: the map's own `look` becomes the Look at the top of its tree. */
function withLookNode<T>(r: MigrateResult<T>): MigrateResult<T> {
  const map = r.value as Record<string, unknown>;
  if (!('look' in map) || !Array.isArray(map.nodes)) return r;
  const { look, ...rest } = map;
  return { value: { ...rest, nodes: withMapLook(map.nodes as SceneNode[], isRecord(look) ? (look as LookSet) : undefined) } as T, changed: true };
}

/**
 * Every entity of a node tree migrated as the game sees it (its whole bag of components, `migrateEntity`), written back
 * into its nodes. The same array comes back when nothing changed. Maps and saved prefabs both go through it.
 */
export function migrateEntityNodes(nodes: SceneNode[]): SceneNode[] {
  return mapTree(nodes, (node) => {
    if (node.type !== 'entity') return node;
    const r = migrateEntity(engineEntityOf(node) as unknown as EntityLike);
    if (!r.changed) return node;
    const { components, ...fields } = r.value as unknown as { components: Record<string, Record<string, unknown> | undefined> } & Record<string, unknown>;
    return entityWithComponents({ ...node, ...fields, type: 'entity', children: node.children } as EntityNode, components);
  });
}

function withRelativeZ<T>(r: MigrateResult<T>): MigrateResult<T> {
  const map = r.value as unknown as { nodes?: unknown };
  if (!Array.isArray(map.nodes)) return r;
  const nodes = relativeZ(map.nodes as SceneNode[]);
  return nodes === map.nodes ? r : { value: { ...map, nodes } as unknown as T, changed: true };
}
