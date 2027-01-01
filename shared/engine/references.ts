// Where is a character / graphic / tileset used? A pure reference index over maps, characters and prefabs, plus the
// pure rewrites behind safe rename (docs/database-and-characters-spec.md §11). No React, no IPC: tests and Node
// scripts can use it. The flag (switch / variable / stage) usage scanner stays in the editor and is composed with this
// index there (editor/src/lib/referenceIndex.ts), so there is one index, not two.

import type { CharacterDef } from './characters.ts';
import { isRecord } from './util.ts';
import type { EntityNode, InstanceNode, SceneNode } from '../sceneTree.ts';
import { allEntities, layerNodesInListOrder, mapTree, walk } from '../sceneTree.ts';
import { typedNodes } from '../sceneTreeMigrate.ts';
import { themePictures, type UiTheme } from '../uiTheme.ts';
import { mapPlants, recipeOf } from '../scatter/recipe.ts';
import { engineEntityOf, entityWithComponents, type ComponentBag } from '../sceneEntity.ts';

export type RefTarget =
  | { table: 'character'; id: string; clip?: string }
  | { table: 'graphic'; id: string }
  | { table: 'tileset'; id: string }
  | { table: 'sound'; id: string };

export type RefSource =
  | { table: 'map'; mapFile: string; mapName: string; entityId: string; entityName: string; stateIndex?: number; stateName?: string; nodeId?: string; nodeType?: string; layer?: string }
  | { table: 'character'; id: string; sheet?: string; binding?: string }
  | { table: 'speaker'; id: string }
  | { table: 'uiTheme'; id: string }
  | { table: 'prefab'; id: string }
  /** Something of the whole project: a common event, the footsteps, the game settings. */
  | { table: 'project'; id: string };

export type RefWhere = 'sprite' | 'state-appearance' | 'node' | 'condition' | 'sheet' | 'binding' | 'tileset-layer' | 'image-layer' | 'portrait' | 'theme' | 'sound';

export interface Reference {
  target: RefTarget;
  source: RefSource;
  where: RefWhere;
  /** "Town › Old man › State 2 › Change Sprite node" */
  label: string;
}

type RefLayer = { name: string; type?: string; data?: Record<number, { tilesetId: string }>; images?: { id: string; assetId?: string; graphicId?: string }[] };
type RefEntity = { id: string; name: string; components?: Record<string, unknown> };

/**
 * The slice of a map the index reads (an editor `MapData` fits). A schema 6 map has `nodes` (the tree, shared/sceneTree.ts)
 * and is read through them; an older one has `layers` and `entities`.
 */
export interface RefMap {
  fileName: string;
  name: string;
  layers?: RefLayer[];
  entities?: RefEntity[];
  nodes?: SceneNode[];
  schemaVersion?: number;
}

/**
 * A map's tree, then every tree put under one of its scene instances (`added`, instances inside those too): the tree walk does
 * not look into an instance.
 */
export function treesOf(map: RefMap): SceneNode[][] {
  const out: SceneNode[][] = [];
  const visit = (nodes: SceneNode[]) => {
    out.push(nodes);
    for (const e of walk(nodes)) if (e.node.type === 'instance') for (const list of Object.values(e.node.added ?? {})) visit(list);
  };
  if (map.nodes) visit(typedNodes(map.nodes, map.schemaVersion));
  return out;
}

/** The properties an instance's overrides name a tileset, a picture or a character with. */
const OVERRIDE_KEYS = { tileset: ['tilesetId'], graphic: ['graphicId'], character: ['assetId', 'asset'] } as const;

/** Every id an instance's overrides name with one of `keys`. */
function idsInOverrides(value: unknown, keys: readonly string[], out = new Set<string>()): Set<string> {
  if (Array.isArray(value)) for (const v of value) idsInOverrides(v, keys, out);
  else if (isRecord(value)) {
    for (const [k, v] of Object.entries(value)) {
      if (typeof v === 'string') {
        if (v && keys.includes(k)) out.add(v);
      } else idsInOverrides(v, keys, out);
    }
  }
  return out;
}

/** `value` with every record in it passed through `fn` (inner ones first); the same value when nothing changed. */
export function mapRecords<T>(value: T, fn: (record: Record<string, unknown>) => Record<string, unknown>): T {
  if (Array.isArray(value)) {
    const next = value.map((v) => mapRecords(v, fn));
    return next.some((v, i) => v !== value[i]) ? (next as T) : value;
  }
  if (!isRecord(value)) return value;
  let current: Record<string, unknown> = value;
  for (const [k, v] of Object.entries(value)) {
    const next = mapRecords(v, fn);
    if (next !== v) current = { ...current, [k]: next };
  }
  return fn(current) as T;
}

/** The id `from` as `to` wherever one of `keys` names it. */
const renameKeys = (keys: readonly string[], from: string, to: string) => (record: Record<string, unknown>): Record<string, unknown> => {
  const hit = keys.filter((k) => record[k] === from);
  return hit.length ? { ...record, ...Object.fromEntries(hit.map((k) => [k, to])) } : record;
};

/** `mapTree` that also goes into what a map keeps on its scene instances: the nodes added under them and their overrides (`patch`). */
function mapAllNodes(nodes: SceneNode[], fn: (node: SceneNode) => SceneNode, patch: (record: Record<string, unknown>) => Record<string, unknown>): SceneNode[] {
  return mapTree(nodes, (node) => {
    if (node.type !== 'instance') return fn(node);
    let next: InstanceNode = node;
    const overrides = mapRecords(node.overrides, patch);
    if (overrides !== node.overrides) next = { ...next, overrides };
    for (const [id, list] of Object.entries(node.added ?? {})) {
      const mapped = mapAllNodes(list, fn, patch);
      if (mapped !== list) next = { ...next, added: { ...next.added, [id]: mapped } };
    }
    return next;
  });
}

/** The layers of a map as the layer list shows them (top first), whichever schema it is. */
function refLayers(map: RefMap): RefLayer[] {
  return map.nodes ? treesOf(map).flatMap(treeLayers) : (map.layers ?? []);
}

function treeLayers(nodes: SceneNode[]): RefLayer[] {
  const layers: RefLayer[] = layerNodesInListOrder(nodes).map((n) => ({
    name: n.name,
    type: n.type,
    ...('data' in n && n.data ? { data: n.data as RefLayer['data'] } : {}),
  }));
  // Sprites sit in any Node: one entry per node that holds some, named after it ("" = the map root).
  const holders = new Map<string, RefLayer>();
  for (const e of walk(nodes)) {
    if (e.node.type !== 'picture') continue;
    const parent = e.ancestors[e.ancestors.length - 1];
    const key = parent?.id ?? '';
    let holder = holders.get(key);
    if (!holder) {
      holder = { name: parent?.name ?? '', type: 'sprites', images: [] };
      holders.set(key, holder);
      layers.push(holder);
    }
    holder.images!.push(e.node);
  }
  return layers;
}

/** Every entity of a map, whichever schema it is. */
function refEntities(map: RefMap): RefEntity[] {
  return map.nodes ? treesOf(map).flatMap((nodes) => allEntities(nodes).map(engineEntityOf)) : (map.entities ?? []);
}

export interface RefPrefab {
  id: string;
  /** Anything shaped like an entity (a prefab's `components` fit). */
  entity: { components?: object };
}

export interface ReferenceInput {
  maps: readonly RefMap[];
  characters: readonly { id: string; def: CharacterDef }[];
  prefabs?: readonly RefPrefab[];
  /** The speakers of the dialogues (their portraits are graphics). */
  speakers?: readonly { id: string; name: string; portrait?: string }[];
  /** The project's UI themes (the pictures of their frames and arrows). */
  uiThemes?: readonly UiTheme[];
}

export interface ReferenceIndex {
  all: readonly Reference[];
  /** References to `target`; a character target without `clip` includes its clip-level references. */
  of(target: RefTarget): Reference[];
  /** Number of references per id of a table (clip-level ones count for the character too). */
  counts(table: RefTarget['table']): Record<string, number>;
  /** Number of references per clip of a character. */
  clipCounts(characterId: string): Record<string, number>;
}

const COMMAND_LABELS: Record<string, string> = { changeSprite: 'Change Sprite', playAnimation: 'Play Animation' };

const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const states = (entity: { components?: object }): Record<string, unknown>[] => {
  const event = (entity.components as Record<string, unknown> | undefined)?.Event;
  return isRecord(event) && Array.isArray(event.states) ? (event.states as unknown[]).filter(isRecord) : [];
};
const nodesOf = (state: Record<string, unknown>): Record<string, unknown>[] => (isRecord(state.graph) && Array.isArray(state.graph.nodes) ? (state.graph.nodes as unknown[]).filter(isRecord) : []);
const spriteOf = (entity: { components?: object }): Record<string, unknown> | null => {
  const sprite = (entity.components as Record<string, unknown> | undefined)?.Sprite;
  return isRecord(sprite) ? sprite : null;
};

/** Character a node's `target` refers to on this map (self = the entity itself, {entity} = another one; the player is unknown). */
function targetCharacter(target: unknown, self: { components?: object }, byId: Map<string, { components?: object }>): string {
  if (target === undefined || target === 'self') return str(spriteOf(self)?.asset);
  if (isRecord(target) && typeof target.entity === 'string') {
    const e = byId.get(target.entity);
    return e ? str(spriteOf(e)?.asset) : '';
  }
  return '';
}

export function buildReferenceIndex(input: ReferenceInput): ReferenceIndex {
  const all: Reference[] = [];
  const addCharacter = (id: string, clip: string, source: RefSource, where: RefWhere, label: string) => {
    if (!id) return;
    all.push({ target: { table: 'character', id }, source, where, label });
    if (clip) all.push({ target: { table: 'character', id, clip }, source, where, label });
  };

  for (const map of input.maps) {
    const mapName = map.name || map.fileName;
    const entities = refEntities(map);
    const layers = refLayers(map);
    const byId = new Map(entities.map((e) => [e.id, e]));
    for (const layer of layers) {
      const used = new Set(Object.values(layer.data ?? {}).map((t) => t.tilesetId));
      for (const id of used) {
        all.push({ target: { table: 'tileset', id }, source: { table: 'map', mapFile: map.fileName, mapName, entityId: '', entityName: '', layer: layer.name }, where: 'tileset-layer', label: `${mapName} › layer ${layer.name}` });
      }
    }
    for (const layer of layers) {
      for (const item of layer.images ?? []) {
        const source = { table: 'map' as const, mapFile: map.fileName, mapName, entityId: item.id, entityName: `image in ${layer.name}`, layer: layer.name };
        const label = `${mapName} › layer ${layer.name} › image`;
        if (item.graphicId) all.push({ target: { table: 'graphic', id: item.graphicId }, source, where: 'image-layer', label });
        else if (item.assetId) addCharacter(item.assetId, '', source, 'image-layer', label);
      }
    }
    // What grows in its Scatter nodes.
    for (const { node } of treesOf(map).flatMap((nodes) => walk(nodes))) {
      if (node.type !== 'scatter') continue;
      const source = { table: 'map' as const, mapFile: map.fileName, mapName, entityId: node.id, entityName: node.name };
      for (const plant of recipeOf(node.recipe).plants) {
        const label = `${mapName} › ${node.name} › plant`;
        if (plant.graphicId) all.push({ target: { table: 'graphic', id: plant.graphicId }, source, where: 'image-layer', label });
        else if (plant.tilesetId) all.push({ target: { table: 'tileset', id: plant.tilesetId }, source, where: 'tileset-layer', label });
      }
    }
    // What the map changed on its scene instances.
    for (const { node } of treesOf(map).flatMap((nodes) => walk(nodes))) {
      if (node.type !== 'instance' || !node.overrides) continue;
      const source = { table: 'map' as const, mapFile: map.fileName, mapName, entityId: node.id, entityName: node.name };
      const label = `${mapName} › ${node.name} › changed on the instance`;
      for (const id of idsInOverrides(node.overrides, OVERRIDE_KEYS.tileset)) all.push({ target: { table: 'tileset', id }, source, where: 'tileset-layer', label });
      for (const id of idsInOverrides(node.overrides, OVERRIDE_KEYS.graphic)) all.push({ target: { table: 'graphic', id }, source, where: 'image-layer', label });
      for (const id of idsInOverrides(node.overrides, OVERRIDE_KEYS.character)) addCharacter(id, '', source, 'sprite', label);
    }
    for (const entity of entities) {
      const entityName = entity.name || entity.id;
      const base = { table: 'map' as const, mapFile: map.fileName, mapName, entityId: entity.id, entityName };
      const sprite = spriteOf(entity);
      if (sprite) addCharacter(str(sprite.asset), str(sprite.animation), base, 'sprite', `${mapName} › ${entityName} › Sprite`);
      states(entity).forEach((state, stateIndex) => {
        const stateName = str(state.name) || `State ${stateIndex + 1}`;
        const where = { ...base, stateIndex, stateName };
        const appearance = isRecord(state.appearance) ? state.appearance : {};
        const appAsset = str(appearance.asset);
        if (appAsset || str(appearance.animation)) {
          addCharacter(appAsset || str(sprite?.asset), str(appearance.animation), where, 'state-appearance', `${mapName} › ${entityName} › ${stateName} › appearance`);
        }
        for (const node of nodesOf(state)) {
          const type = str(node.type);
          if (type !== 'changeSprite' && type !== 'playAnimation') continue;
          const params = isRecord(node.params) ? node.params : {};
          const label = `${mapName} › ${entityName} › ${stateName} › ${COMMAND_LABELS[type]} node`;
          const source = { ...where, nodeId: str(node.id), nodeType: type };
          const character = type === 'changeSprite' ? str(params.asset) : targetCharacter(params.target, entity, byId);
          addCharacter(character, str(params.animation), source, 'node', label);
        }
      });
    }
  }

  for (const c of input.characters) {
    for (const [sheet, s] of Object.entries(c.def.sheets ?? {})) {
      all.push({ target: { table: 'graphic', id: s.image }, source: { table: 'character', id: c.id, sheet }, where: 'sheet', label: `${c.def.name || c.id} › sheet ${sheet}` });
    }
    for (const [binding, clip] of Object.entries(c.def.bindings ?? {})) {
      all.push({ target: { table: 'character', id: c.id, clip }, source: { table: 'character', id: c.id, binding }, where: 'binding', label: `${c.def.name || c.id} › binding ${binding}` });
    }
  }

  for (const s of input.speakers ?? []) {
    if (s.portrait) all.push({ target: { table: 'graphic', id: s.portrait }, source: { table: 'speaker', id: s.id }, where: 'portrait', label: `Speaker ${s.name} › portrait` });
  }

  for (const t of input.uiThemes ?? []) {
    for (const id of themePictures(t)) all.push({ target: { table: 'graphic', id }, source: { table: 'uiTheme', id: t.id }, where: 'theme', label: `Game Settings › Windows › ${t.name}` });
  }

  for (const p of input.prefabs ?? []) {
    const sprite = spriteOf(p.entity);
    if (sprite) addCharacter(str(sprite.asset), str(sprite.animation), { table: 'prefab', id: p.id }, 'sprite', `Prefab ${p.id} › Sprite`);
    for (const state of states(p.entity)) {
      const appearance = isRecord(state.appearance) ? state.appearance : {};
      addCharacter(str(appearance.asset), str(appearance.animation), { table: 'prefab', id: p.id }, 'state-appearance', `Prefab ${p.id} › appearance`);
      for (const node of nodesOf(state)) {
        if (str(node.type) !== 'changeSprite') continue;
        const params = isRecord(node.params) ? node.params : {};
        addCharacter(str(params.asset), str(params.animation), { table: 'prefab', id: p.id }, 'node', `Prefab ${p.id} › Change Sprite node`);
      }
    }
  }

  const matches = (r: Reference, t: RefTarget): boolean => {
    if (r.target.table !== t.table || r.target.id !== t.id) return false;
    if (t.table !== 'character') return true;
    const clip = (r.target as { clip?: string }).clip;
    return t.clip === undefined ? clip === undefined : clip === t.clip;
  };
  return {
    all,
    of: (target) => all.filter((r) => matches(r, target)),
    counts(table) {
      const out: Record<string, number> = {};
      for (const r of all) if (r.target.table === table && !(r.target.table === 'character' && r.target.clip !== undefined)) out[r.target.id] = (out[r.target.id] ?? 0) + 1;
      return out;
    },
    clipCounts(characterId) {
      const out: Record<string, number> = {};
      for (const r of all) if (r.target.table === 'character' && r.target.id === characterId && r.target.clip !== undefined) out[r.target.clip] = (out[r.target.clip] ?? 0) + 1;
      return out;
    },
  };
}

// ── rewrites (safe rename) ──────────────────────────────────────────────────────────────────────

/** Deep-maps the entities of a map through `fn`; returns the same map object when nothing changed. */
function rewriteEntities<M extends RefMap>(map: M, fn: (entity: RefEntity, self: Map<string, RefEntity>) => RefEntity, patch: (record: Record<string, unknown>) => Record<string, unknown>): { map: M; changed: boolean } {
  if (map.nodes) {
    // Each entity is rewritten as its bag of components; what changed goes back into its child nodes.
    const typed = typedNodes(map.nodes, map.schemaVersion);
    const views = new Map(refEntities(map).map((e) => [e.id, e]));
    const nodes = mapAllNodes(typed, (node) => {
      if (node.type !== 'entity') return node;
      const view = views.get(node.id)!;
      const next = fn(view, views);
      if (next === view) return node;
      const { components, ...fields } = next as RefEntity & Record<string, unknown>;
      return entityWithComponents({ ...node, ...fields, type: 'entity', children: node.children } as EntityNode, (components ?? {}) as ComponentBag);
    }, patch);
    return nodes === typed ? { map, changed: false } : { map: { ...map, nodes }, changed: true };
  }
  if (!map.entities) return { map, changed: false };
  const byId = new Map(map.entities.map((e) => [e.id, e]));
  let changed = false;
  const entities = map.entities.map((e) => {
    const next = fn(e, byId);
    if (next !== e) changed = true;
    return next;
  });
  return changed ? { map: { ...map, entities }, changed } : { map, changed };
}

function mapStates(entity: { components?: Record<string, unknown> }, fn: (state: Record<string, unknown>) => Record<string, unknown>): { components?: Record<string, unknown> } {
  const event = (entity.components as Record<string, unknown> | undefined)?.Event;
  if (!isRecord(event) || !Array.isArray(event.states)) return entity;
  let changed = false;
  const next = (event.states as unknown[]).map((s) => {
    if (!isRecord(s)) return s;
    const out = fn(s);
    if (out !== s) changed = true;
    return out;
  });
  return changed ? { ...entity, components: { ...entity.components, Event: { ...event, states: next } } } : entity;
}

function mapNodes(state: Record<string, unknown>, fn: (node: Record<string, unknown>) => Record<string, unknown>): Record<string, unknown> {
  if (!isRecord(state.graph) || !Array.isArray(state.graph.nodes)) return state;
  let changed = false;
  const nodes = (state.graph.nodes as unknown[]).map((n) => {
    if (!isRecord(n)) return n;
    const out = fn(n);
    if (out !== n) changed = true;
    return out;
  });
  return changed ? { ...state, graph: { ...state.graph, nodes } } : state;
}

/** Maps the items of every image layer through `fn` (same item back = unchanged); the map object is kept when nothing changed. */
function rewriteImageItems<M extends RefMap>(map: M, fn: (item: { id: string; assetId?: string; graphicId?: string }) => { id: string; assetId?: string; graphicId?: string }, patch: (record: Record<string, unknown>) => Record<string, unknown> = (r) => r): { map: M; changed: boolean } {
  if (map.nodes) {
    const typed = typedNodes(map.nodes, map.schemaVersion);
    const nodes = mapAllNodes(typed, (node) => (node.type === 'picture' ? (fn(node) as unknown as SceneNode) : node), patch);
    return nodes === typed ? { map, changed: false } : { map: { ...map, nodes }, changed: true };
  }
  if (!map.layers) return { map, changed: false };
  let changed = false;
  const layers = map.layers.map((layer) => {
    if (!layer.images) return layer;
    let layerChanged = false;
    const images = layer.images.map((item) => {
      const next = fn(item);
      if (next !== item) layerChanged = true;
      return next;
    });
    if (!layerChanged) return layer;
    changed = true;
    return { ...layer, images };
  });
  return changed ? { map: { ...map, layers }, changed } : { map, changed };
}

/** Points every use of the picture `from` on a map's image layers at `to`. */
export function rewriteMapGraphicId<M extends RefMap>(map: M, from: string, to: string): { map: M; changed: boolean } {
  const plants = rewritePlants(map, 'graphicId', from, to);
  const images = rewriteImageItems(plants.map, (item) => (item.graphicId === from ? { ...item, graphicId: to } : item), renameKeys(OVERRIDE_KEYS.graphic, from, to));
  return { map: images.map, changed: plants.changed || images.changed };
}

/** Points the plants of every Scatter node that use the picture or tileset `from` at `to`. */
function rewritePlants<M extends RefMap>(map: M, key: 'graphicId' | 'tilesetId', from: string, to: string): { map: M; changed: boolean } {
  if (!map.nodes) return { map, changed: false };
  const typed = typedNodes(map.nodes, map.schemaVersion);
  const nodes = mapAllNodes(typed, (node) => {
    if (node.type !== 'scatter' || !isRecord(node.recipe)) return node;
    const recipe = mapPlants(node.recipe, (p) => (p[key] === from ? { ...p, [key]: to } : p));
    return recipe === node.recipe ? node : { ...node, recipe };
  }, (r) => r);
  return nodes === typed ? { map, changed: false } : { map: { ...map, nodes }, changed: true };
}

/** Points every tile painted from the tileset `from` (its file name) at `to`. */
export function rewriteTilesetId<M extends RefMap>(source: M, from: string, to: string): { map: M; changed: boolean } {
  const { map, changed: plantsChanged } = rewritePlants(source, 'tilesetId', from, to);
  const retile = <L extends { data?: Record<number, { tilesetId: string }> }>(layer: L): L => {
    if (!layer.data || !Object.values(layer.data).some((t) => t.tilesetId === from)) return layer;
    return { ...layer, data: Object.fromEntries(Object.entries(layer.data).map(([k, t]) => [k, t.tilesetId === from ? { ...t, tilesetId: to } : t])) };
  };
  if (map.nodes) {
    const typed = typedNodes(map.nodes, map.schemaVersion);
    const nodes = mapAllNodes(typed, (node) => (node.type === 'tile' || node.type === 'terrain' || node.type === 'pluginLayer' || node.type === 'objects' || node.type === 'collision' ? retile(node as never) : node), renameKeys(OVERRIDE_KEYS.tileset, from, to));
    return nodes === typed ? { map, changed: plantsChanged } : { map: { ...map, nodes }, changed: true };
  }
  if (!map.layers) return { map, changed: false };
  let changed = false;
  const layers = map.layers.map((layer) => {
    const next = retile(layer);
    if (next !== layer) changed = true;
    return next;
  });
  return changed ? { map: { ...map, layers }, changed } : { map, changed };
}

/** Renames a character id everywhere a map stores it (Sprite.asset, state appearance, Change Sprite nodes, image-layer sprites). */
export function rewriteCharacterId<M extends RefMap>(map: M, from: string, to: string): { map: M; changed: boolean } {
  const entities = rewriteCharacterInEntities(map, from, to);
  const images = rewriteImageItems(entities.map, (item) => (item.assetId === from ? { ...item, assetId: to } : item));
  return { map: images.map, changed: entities.changed || images.changed };
}

function rewriteCharacterInEntities<M extends RefMap>(map: M, from: string, to: string): { map: M; changed: boolean } {
  return rewriteEntities(map, (entity) => {
    let e: typeof entity = entity;
    const sprite = spriteOf(entity);
    if (sprite && sprite.asset === from) e = { ...e, components: { ...e.components, Sprite: { ...sprite, asset: to } } };
    return mapStates(e, (state) => {
      let s = state;
      const appearance = isRecord(s.appearance) ? s.appearance : null;
      if (appearance && appearance.asset === from) s = { ...s, appearance: { ...appearance, asset: to } };
      return mapNodes(s, (node) => {
        const params = isRecord(node.params) ? node.params : {};
        return node.type === 'changeSprite' && params.asset === from ? { ...node, params: { ...params, asset: to } } : node;
      });
    }) as typeof entity;
  }, renameKeys(OVERRIDE_KEYS.character, from, to));
}

/** Renames an animation of `characterId` everywhere a map names it. */
export function rewriteClipName<M extends RefMap>(map: M, characterId: string, from: string, to: string): { map: M; changed: boolean } {
  return rewriteEntities(map, (entity, byId) => {
    let e: typeof entity = entity;
    const sprite = spriteOf(entity);
    if (sprite && sprite.asset === characterId && sprite.animation === from) e = { ...e, components: { ...e.components, Sprite: { ...sprite, animation: to } } };
    return mapStates(e, (state) => {
      let s = state;
      const appearance = isRecord(s.appearance) ? s.appearance : null;
      if (appearance && appearance.animation === from && (str(appearance.asset) || str(sprite?.asset)) === characterId) s = { ...s, appearance: { ...appearance, animation: to } };
      return mapNodes(s, (node) => {
        const params = isRecord(node.params) ? node.params : {};
        if (params.animation !== from) return node;
        const character = node.type === 'changeSprite' ? str(params.asset) : node.type === 'playAnimation' ? targetCharacter(params.target, entity, byId) : '';
        return character === characterId ? { ...node, params: { ...params, animation: to } } : node;
      });
    }) as typeof entity;
  }, (record) => (record.asset === characterId && record.animation === from ? { ...record, animation: to } : record));
}

/** Points a character's sheets at another graphic id. */
export function rewriteGraphicId(def: CharacterDef, from: string, to: string): { def: CharacterDef; changed: boolean } {
  let changed = false;
  const sheets = Object.fromEntries(Object.entries(def.sheets).map(([k, s]) => {
    if (s.image !== from) return [k, s];
    changed = true;
    return [k, { ...s, image: to }];
  }));
  return changed ? { def: { ...def, sheets }, changed } : { def, changed };
}

// ── preload sets ────────────────────────────────────────────────────────────────────────────────

/**
 * Characters a map needs on screen or can swap to: entity sprites, event-state appearances and Change Sprite nodes
 * (the same scan as where-used), sorted and without duplicates. The game loads these before the map is shown and
 * loads any other character lazily the first time something swaps to it.
 */
export function characterIdsOfMap(map: RefMap): string[] {
  const ids = new Set<string>();
  for (const r of buildReferenceIndex({ maps: [map], characters: [] }).all) {
    if (r.target.table === 'character' && r.target.clip === undefined) ids.add(r.target.id);
  }
  return [...ids].sort();
}
