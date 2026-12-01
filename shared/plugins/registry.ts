// Pure functions over a list of plugin manifests: checking them, the order they are set up in, the project's plugin
// file (`project/plugins.json`), cleaning collection records and building the game's `data/plugins.json`.
// The editor, the game and the asset sync all use these, so a hand-edited or old file can never break either side.

import type { FieldDef } from '../engine/types.ts';
import { isRecord } from '../engine/util.ts';
import { cleanSettingsBag } from '../gameSettings.ts';
import type {
  CollectionDef,
  ConditionDef,
  PluginBundle,
  PluginBundleEntry,
  PluginHookDef,
  PluginManifest,
  PluginProject,
  PluginRecord,
  PluginSettingValue,
} from './types.ts';

/** Plugin and collection ids: lower-case letters, digits and dashes, starting with a letter. */
export const PLUGIN_ID_RE = /^[a-z][a-z0-9-]*$/;

/** Field kinds a collection record may use. */
export const COLLECTION_FIELD_KINDS: readonly FieldDef['kind'][] = ['text', 'textarea', 'number', 'boolean', 'select', 'color', 'character', 'sprite', 'record', 'list'];

/** `<pluginId>.<collectionId>`: how a `record` field names its collection. */
export function collectionKey(pluginId: string, collectionId: string): string {
  return `${pluginId}.${collectionId}`;
}

/** The plugin a namespaced name (`creatures.giveCreature`, a condition kind, a collection key) belongs to, or undefined. */
export function pluginOfName(name: string): string | undefined {
  const dot = name.indexOf('.');
  return dot > 0 ? name.slice(0, dot) : undefined;
}

export function findManifest(manifests: readonly PluginManifest[], id: string): PluginManifest | undefined {
  return manifests.find((m) => m.id === id);
}

/** The hook `<pluginId>.<name>` some installed plugin declares. */
export function findHook(manifests: readonly PluginManifest[], id: string): PluginHookDef | undefined {
  return findManifest(manifests, pluginOfName(id) ?? '')?.hooks?.find((h) => h.id === id);
}

/** The collection a `<pluginId>.<collectionId>` key names. */
export function findCollection(manifests: readonly PluginManifest[], key: string): { plugin: PluginManifest; collection: CollectionDef } | undefined {
  const pluginId = pluginOfName(key);
  const plugin = pluginId ? findManifest(manifests, pluginId) : undefined;
  const collection = plugin?.collections?.find((c) => collectionKey(plugin.id, c.id) === key);
  return plugin && collection ? { plugin, collection } : undefined;
}

export function findConditionDef(manifests: readonly PluginManifest[], kind: string): (ConditionDef & { plugin: string }) | undefined {
  const pluginId = pluginOfName(kind);
  const plugin = pluginId ? findManifest(manifests, pluginId) : undefined;
  const def = plugin?.conditions?.find((c) => c.kind === kind);
  return plugin && def ? { ...def, plugin: plugin.id } : undefined;
}

// ── checking the installed manifests ────────────────────────────────────────────────────────────

function checkFields(fields: readonly FieldDef[], where: string, manifests: readonly PluginManifest[], problems: string[], collection: boolean): void {
  const keys = new Set<string>();
  for (const f of fields) {
    if (!f.key || (collection && ['id', 'name', 'folder'].includes(f.key))) problems.push(`${where}: field key "${f.key}" is reserved`);
    if (keys.has(f.key)) problems.push(`${where}: field "${f.key}" is defined twice`);
    keys.add(f.key);
    if (collection && !COLLECTION_FIELD_KINDS.includes(f.kind)) problems.push(`${where}: field "${f.key}" has kind "${f.kind}", which records cannot use`);
    if (f.kind === 'record' && !(f.collection && findCollection(manifests, f.collection))) problems.push(`${where}: field "${f.key}" points at unknown collection "${String(f.collection)}"`);
    if (f.kind === 'list') {
      if (!f.fields || f.fields.length === 0) problems.push(`${where}: list field "${f.key}" has no fields`);
      else checkFields(f.fields, `${where}.${f.key}`, manifests, problems, true);
    }
  }
}

/** Problems with a set of installed plugins (empty = fine). The test suite keeps the installed list clean. */
export function checkPlugins(manifests: readonly PluginManifest[]): string[] {
  const problems: string[] = [];
  const ids = new Set<string>();
  for (const m of manifests) {
    if (!PLUGIN_ID_RE.test(m.id)) problems.push(`plugin "${m.id}": the id must be lower-case letters, digits and dashes`);
    if (ids.has(m.id)) problems.push(`plugin "${m.id}" is installed twice`);
    ids.add(m.id);
    const prefix = `${m.id}.`;
    const own = (name: string) => name.startsWith(prefix) && name.length > prefix.length;
    for (const c of m.commands ?? []) {
      if (!own(c.type)) problems.push(`plugin "${m.id}": command "${c.type}" must be named "${prefix}<name>"`);
      checkFields(c.params, `command "${c.type}"`, manifests, problems, false);
    }
    for (const c of m.conditions ?? []) {
      if (!own(c.kind)) problems.push(`plugin "${m.id}": condition "${c.kind}" must be named "${prefix}<name>"`);
      if (c.params.some((f) => f.key === 'kind')) problems.push(`condition "${c.kind}": "kind" cannot be a param`);
      checkFields(c.params, `condition "${c.kind}"`, manifests, problems, false);
    }
    const collections = new Set<string>();
    for (const c of m.collections ?? []) {
      if (!PLUGIN_ID_RE.test(c.id)) problems.push(`plugin "${m.id}": collection id "${c.id}" must be lower-case letters, digits and dashes`);
      if (collections.has(c.id)) problems.push(`plugin "${m.id}": collection "${c.id}" is defined twice`);
      collections.add(c.id);
      checkFields(c.fields, `collection "${collectionKey(m.id, c.id)}"`, manifests, problems, true);
    }
    const componentKinds = new Set<string>();
    for (const t of m.components ?? []) {
      if (!own(t.kind)) problems.push(`plugin "${m.id}": component "${t.kind}" must be named "${prefix}<name>"`);
      if (componentKinds.has(t.kind)) problems.push(`plugin "${m.id}": component "${t.kind}" is defined twice`);
      componentKinds.add(t.kind);
      checkFields(t.props, `component "${t.kind}"`, manifests, problems, true);
    }
    const layerKinds = new Set<string>();
    for (const l of m.layers ?? []) {
      if (!own(l.kind)) problems.push(`plugin "${m.id}": map layer "${l.kind}" must be named "${prefix}<name>"`);
      if (layerKinds.has(l.kind)) problems.push(`plugin "${m.id}": map layer "${l.kind}" is defined twice`);
      layerKinds.add(l.kind);
    }
    const hookIds = new Set<string>();
    for (const h of m.hooks ?? []) {
      if (!own(h.id)) problems.push(`plugin "${m.id}": hook "${h.id}" must be named "${prefix}<name>"`);
      if (hookIds.has(h.id)) problems.push(`plugin "${m.id}": hook "${h.id}" is defined twice`);
      hookIds.add(h.id);
    }
    const controllerIds = new Set<string>();
    for (const c of m.controllers ?? []) {
      if (!own(c.id)) problems.push(`plugin "${m.id}": controller "${c.id}" must be named "${prefix}<name>"`);
      if (controllerIds.has(c.id)) problems.push(`plugin "${m.id}": controller "${c.id}" is defined twice`);
      controllerIds.add(c.id);
      checkFields(c.props, `controller "${c.id}"`, manifests, problems, true);
    }
    const nodeKinds = new Set<string>();
    for (const t of m.nodeTypes ?? []) {
      if (!own(t.kind)) problems.push(`plugin "${m.id}": node type "${t.kind}" must be named "${prefix}<name>"`);
      if (nodeKinds.has(t.kind)) problems.push(`plugin "${m.id}": node type "${t.kind}" is defined twice`);
      nodeKinds.add(t.kind);
      if (!(t.size.width > 0 && t.size.height > 0)) problems.push(`node type "${t.kind}": its size must be at least one tile`);
      checkFields(t.props, `node type "${t.kind}"`, manifests, problems, true);
    }
    const autoloadNames = new Set<string>();
    for (const a of m.autoloads ?? []) {
      if (!own(a.name)) problems.push(`plugin "${m.id}": autoload "${a.name}" must be named "${prefix}<name>"`);
      if (autoloadNames.has(a.name)) problems.push(`plugin "${m.id}": autoload "${a.name}" is defined twice`);
      autoloadNames.add(a.name);
      if (!a.script || a.script.includes(':')) problems.push(`plugin "${m.id}": autoload "${a.name}" must name one of its own scripts`);
    }
    for (const s of m.settings ?? []) {
      if (s.kind === 'pick' && s.hook && !(m.hooks ?? []).some((h) => h.id === s.hook)) problems.push(`plugin "${m.id}": setting "${s.key}" picks scripts with hook "${s.hook}", which it does not declare`);
    }
    for (const c of m.categories ?? []) {
      if (c.id !== m.id && !own(c.id)) problems.push(`plugin "${m.id}": category "${c.id}" must be "${m.id}" or "${prefix}<name>"`);
    }
    for (const d of m.dependsOn ?? []) if (!manifests.some((x) => x.id === d)) problems.push(`plugin "${m.id}" needs "${d}", which is not installed`);
  }
  const order = dependencyOrder(manifests, manifests.map((m) => m.id));
  problems.push(...order.problems);
  return problems;
}

// ── which plugins run, in which order ───────────────────────────────────────────────────────────

/**
 * The plugins to set up for the wanted ids: each one's dependencies are added (and come first). Unknown ids and
 * dependency cycles are reported and left out.
 */
export function dependencyOrder(manifests: readonly PluginManifest[], wanted: readonly string[]): { order: string[]; problems: string[] } {
  const order: string[] = [];
  const problems: string[] = [];
  const visiting = new Set<string>();
  const visit = (id: string, from?: string): boolean => {
    if (order.includes(id)) return true;
    const m = findManifest(manifests, id);
    if (!m) {
      problems.push(from ? `plugin "${from}" needs "${id}", which is not installed` : `plugin "${id}" is not installed`);
      return false;
    }
    if (visiting.has(id)) {
      problems.push(`plugins depend on each other in a circle: ${[...visiting, id].join(' -> ')}`);
      return false;
    }
    visiting.add(id);
    const ok = (m.dependsOn ?? []).every((d) => visit(d, id));
    visiting.delete(id);
    if (ok) order.push(id);
    return ok;
  };
  for (const id of wanted) visit(id);
  return { order, problems: [...new Set(problems)] };
}

/** Installed plugins that need `id` (directly or through another), so switching it off would break them. */
export function dependentsOf(manifests: readonly PluginManifest[], id: string, among: readonly string[]): string[] {
  return among.filter((other) => other !== id && dependencyOrder(manifests, [other]).order.includes(id));
}

// ── project/plugins.json ────────────────────────────────────────────────────────────────────────

export function defaultPluginSettings(manifest: PluginManifest): Record<string, PluginSettingValue> {
  return cleanSettingsBag(manifest.settings ?? [], undefined);
}

/** A project that has no plugins.json yet: the plugins that are on by default, default settings. */
export function defaultPluginProject(manifests: readonly PluginManifest[]): PluginProject {
  return normalizePluginProject(null, manifests);
}

/**
 * A usable PluginProject from anything. Without a file the plugins marked `enabledByDefault` are on. Unknown plugin ids
 * are dropped from `enabled` (their settings are kept, so installing the plugin again brings them back), dependencies
 * of enabled plugins are switched on too, and settings are cleaned against each installed plugin's schema.
 */
export function normalizePluginProject(raw: unknown, manifests: readonly PluginManifest[]): PluginProject {
  const src = isRecord(raw) ? raw : null;
  const wanted = src && Array.isArray(src.enabled)
    ? src.enabled.filter((x): x is string => typeof x === 'string')
    : manifests.filter((m) => m.enabledByDefault).map((m) => m.id);
  const installed = wanted.filter((id) => manifests.some((m) => m.id === id));
  const { order } = dependencyOrder(manifests, installed);
  const rawSettings = src && isRecord(src.settings) ? src.settings : {};
  const settings: PluginProject['settings'] = {};
  for (const [id, bag] of Object.entries(rawSettings)) {
    if (!isRecord(bag)) continue;
    const m = findManifest(manifests, id);
    if (m) {
      if (m.settings?.length) settings[id] = cleanSettingsBag(m.settings, bag);
    } else {
      const kept: Record<string, PluginSettingValue> = {};
      for (const [k, v] of Object.entries(bag)) if (typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v))) kept[k] = v;
      settings[id] = kept;
    }
  }
  for (const m of manifests) if (m.settings?.length && !settings[m.id]) settings[m.id] = defaultPluginSettings(m);
  return { version: 1, enabled: order, settings };
}

/** The project with a plugin switched on (with its dependencies) or off (refused while an enabled plugin needs it). */
export function withPluginEnabled(project: PluginProject, manifests: readonly PluginManifest[], id: string, on: boolean): { project: PluginProject; blockedBy?: string[] } {
  if (on) {
    if (project.enabled.includes(id)) return { project };
    const { order } = dependencyOrder(manifests, [...project.enabled, id]);
    return { project: { ...project, enabled: order } };
  }
  const blockedBy = dependentsOf(manifests, id, project.enabled);
  if (blockedBy.length > 0) return { project, blockedBy };
  return { project: { ...project, enabled: project.enabled.filter((x) => x !== id) } };
}

/** The project with one plugin setting replaced (and cleaned). */
export function withPluginSetting(project: PluginProject, manifest: PluginManifest, key: string, value: PluginSettingValue): PluginProject {
  const bag = { ...(project.settings[manifest.id] ?? defaultPluginSettings(manifest)), [key]: value };
  return { ...project, settings: { ...project.settings, [manifest.id]: cleanSettingsBag(manifest.settings ?? [], bag) } };
}

// ── collection records ──────────────────────────────────────────────────────────────────────────

function tidyFolder(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const folder = raw.split('/').map((p) => p.trim()).filter(Boolean).join('/');
  return folder || undefined;
}

/** One field value cleaned against its definition; undefined = drop it (the record falls back to the default). */
export function cleanFieldValue(field: FieldDef, value: unknown): unknown {
  if (value === undefined || value === null) return undefined;
  const isStr = typeof value === 'string';
  if (field.multiple && (field.kind === 'select' || field.kind === 'record' || field.kind === 'text')) {
    if (!Array.isArray(value)) return undefined;
    const list = value.filter((x): x is string => typeof x === 'string' && x !== '');
    const valid = field.kind === 'select' && field.options ? list.filter((x) => field.options!.some((o) => o.value === x)) : list;
    return [...new Set(valid)];
  }
  switch (field.kind) {
    case 'number': {
      if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
      let n = value;
      if (field.min !== undefined) n = Math.max(field.min, n);
      if (field.max !== undefined) n = Math.min(field.max, n);
      if (field.step !== undefined && field.step >= 1) n = Math.round(n);
      return n;
    }
    case 'boolean':
      return typeof value === 'boolean' ? value : undefined;
    case 'select':
      return isStr && (!field.options || field.options.some((o) => o.value === value)) ? value : undefined;
    case 'color':
      return isStr && /^#[0-9a-fA-F]{6}$/.test(value) ? value.toLowerCase() : undefined;
    case 'list': {
      if (!Array.isArray(value)) return undefined;
      return value.filter(isRecord).map((entry) => {
        const out: Record<string, unknown> = {};
        for (const f of field.fields ?? []) {
          const v = cleanFieldValue(f, entry[f.key]);
          if (v !== undefined) out[f.key] = v;
        }
        return out;
      });
    }
    default:
      return isStr ? value : undefined;
  }
}

/** A new record with the collection's defaults. */
export function newRecord(collection: CollectionDef, id: string, name = id): PluginRecord {
  return { ...cleanRecordFields(collection, collection.defaults), id, name };
}

function cleanRecordFields(collection: CollectionDef, raw: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const f of collection.fields) {
    const v = cleanFieldValue(f, raw[f.key]);
    const fallback = cleanFieldValue(f, collection.defaults[f.key]);
    if (v !== undefined) out[f.key] = v;
    else if (fallback !== undefined) out[f.key] = fallback;
  }
  return out;
}

/**
 * The records of a collection file (or a bare array) cleaned: records without a usable id are dropped, the first of a
 * duplicate id wins, names default to the id, fields not in the definition are dropped and bad values fall back to the
 * collection's defaults. Never throws.
 */
export function normalizeRecords(collection: CollectionDef, raw: unknown): PluginRecord[] {
  const list = Array.isArray(raw) ? raw : isRecord(raw) && Array.isArray(raw.records) ? raw.records : [];
  const seen = new Set<string>();
  const out: PluginRecord[] = [];
  for (const r of list) {
    if (!isRecord(r) || typeof r.id !== 'string' || r.id.trim() === '' || seen.has(r.id)) continue;
    seen.add(r.id);
    const folder = tidyFolder(r.folder);
    out.push({ ...cleanRecordFields(collection, r), id: r.id, name: typeof r.name === 'string' && r.name.trim() ? r.name : r.id, ...(folder ? { folder } : {}) });
  }
  return out;
}

/** Problems with the records' references to other collections (`record` fields), as `<record id>: message`. */
export function checkRecordReferences(collection: CollectionDef, records: readonly PluginRecord[], recordIds: Record<string, readonly string[]>): string[] {
  const problems: string[] = [];
  const check = (fields: readonly FieldDef[], values: Record<string, unknown>, owner: string) => {
    for (const f of fields) {
      const v = values[f.key];
      if (f.kind === 'record' && f.collection && recordIds[f.collection]) {
        const ids = Array.isArray(v) ? v : v ? [v] : [];
        for (const id of ids) if (typeof id === 'string' && !recordIds[f.collection].includes(id)) problems.push(`${owner}: ${f.label} "${id}" does not exist`);
      }
      if (f.kind === 'list' && Array.isArray(v)) v.forEach((entry, i) => isRecord(entry) && check(f.fields ?? [], entry, `${owner} (${f.label} ${i + 1})`));
    }
  };
  for (const r of records) check(collection.fields, r, r.id);
  return problems;
}

// ── the game's data/plugins.json ────────────────────────────────────────────────────────────────

/**
 * What the game loads: the enabled plugins in set-up order, each with its cleaned settings and records.
 * `collections` holds the raw collection files by `<pluginId>.<collectionId>`.
 */
export function buildPluginBundle(projectRaw: unknown, collections: Record<string, unknown>, manifests: readonly PluginManifest[]): PluginBundle {
  const project = normalizePluginProject(projectRaw, manifests);
  const plugins: PluginBundleEntry[] = [];
  for (const id of project.enabled) {
    const m = findManifest(manifests, id);
    if (!m) continue;
    const records: Record<string, PluginRecord[]> = {};
    for (const c of m.collections ?? []) records[c.id] = normalizeRecords(c, collections[collectionKey(m.id, c.id)]);
    plugins.push({ id: m.id, version: m.version, settings: project.settings[m.id] ?? defaultPluginSettings(m), collections: records });
  }
  return { version: 1, plugins };
}

/** Reads `data/plugins.json` defensively (the game's side): unknown plugins are dropped, missing parts filled in. */
export function readPluginBundle(raw: unknown, manifests: readonly PluginManifest[]): PluginBundle | null {
  if (!isRecord(raw) || !Array.isArray(raw.plugins)) return null;
  const plugins: PluginBundleEntry[] = [];
  for (const p of raw.plugins) {
    if (!isRecord(p) || typeof p.id !== 'string') continue;
    const m = findManifest(manifests, p.id);
    if (!m || plugins.some((x) => x.id === m.id)) continue;
    const cols = isRecord(p.collections) ? p.collections : {};
    const records: Record<string, PluginRecord[]> = {};
    for (const c of m.collections ?? []) records[c.id] = normalizeRecords(c, cols[c.id]);
    plugins.push({ id: m.id, version: m.version, settings: cleanSettingsBag(m.settings ?? [], p.settings), collections: records });
  }
  // Dependencies first; a plugin whose dependency is not in the bundle is left out (it could not be set up).
  const ids = plugins.map((p) => p.id);
  const ordered = dependencyOrder(manifests, ids).order.filter((id) => ids.includes(id) && (findManifest(manifests, id)?.dependsOn ?? []).every((d) => ids.includes(d)));
  return { version: 1, plugins: ordered.map((id) => plugins.find((p) => p.id === id)!) };
}
