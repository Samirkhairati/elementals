import fs from 'fs';
import path from 'path';
import { atomicWriteJsonSync } from './atomicWrite.js';
import { pathExists } from './folderOps.js';
import { resolveInside } from './pathSafety.js';

/**
 * Electron-free storage for plugin data (docs/plugins.md): `project/plugins.json` (which plugins the project uses and
 * their settings) and the records of plugin collections, `project/plugins/<pluginId>/<collectionId>.json`. What the
 * data means lives in shared/plugins, which the main process cannot import; this only keeps the files well-formed and
 * inside the project (the renderer and the asset sync clean the values themselves).
 */

export const PLUGINS_FILE = 'plugins.json';
export const PLUGINS_DIR = 'plugins';

const ID = /^[a-z][a-z0-9-]*$/;
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Problems with a plugins.json value (empty list = storable). */
export function validatePluginProject(project: unknown): string[] {
  if (!isObject(project)) return ['plugins must be a JSON object'];
  const errors: string[] = [];
  if (!Array.isArray(project.enabled) || project.enabled.some((id) => typeof id !== 'string' || !ID.test(id))) errors.push('enabled must be a list of plugin ids');
  if (project.settings !== undefined) {
    if (!isObject(project.settings)) errors.push('settings must be an object');
    else {
      for (const [id, bag] of Object.entries(project.settings)) {
        if (!isObject(bag)) {
          errors.push(`settings.${id} must be an object`);
          continue;
        }
        for (const [key, value] of Object.entries(bag)) {
          if (!(typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value)))) errors.push(`settings.${id}.${key} must be a number or true/false`);
        }
      }
    }
  }
  return errors;
}

/** The stored plugins.json, or null when the project has none (the default plugins apply; nothing is written). */
export function getPluginProject(projectDir: string): { project: unknown | null } {
  const file = resolveInside(projectDir, [PLUGINS_FILE]);
  if (!pathExists(file)) return { project: null };
  const parsed: unknown = JSON.parse(fs.readFileSync(file, 'utf8'));
  return { project: isObject(parsed) ? parsed : null };
}

export function savePluginProject(projectDir: string, project: unknown): { project: unknown } {
  const errors = validatePluginProject(project);
  if (errors.length > 0) throw new Error(`Invalid plugins file: ${errors.join('; ')}`);
  fs.mkdirSync(projectDir, { recursive: true });
  atomicWriteJsonSync(resolveInside(projectDir, [PLUGINS_FILE]), project);
  return { project };
}

function collectionFile(projectDir: string, pluginId: string, collectionId: string): string {
  if (!ID.test(pluginId)) throw new Error(`Invalid plugin id "${String(pluginId)}"`);
  if (!ID.test(collectionId)) throw new Error(`Invalid collection id "${String(collectionId)}"`);
  return resolveInside(projectDir, [PLUGINS_DIR, pluginId, `${collectionId}.json`]);
}

/**
 * Every collection file below `project/plugins`, by `<pluginId>.<collectionId>` (the raw JSON; files that cannot be
 * read are reported in `warnings` and left out).
 */
export function listPluginCollections(projectDir: string): { collections: Record<string, unknown>; warnings: { file: string; error: string }[] } {
  const collections: Record<string, unknown> = {};
  const warnings: { file: string; error: string }[] = [];
  const root = resolveInside(projectDir, [PLUGINS_DIR]);
  if (!pathExists(root)) return { collections, warnings };
  for (const plugin of fs.readdirSync(root, { withFileTypes: true })) {
    if (!plugin.isDirectory() || !ID.test(plugin.name)) continue;
    for (const file of fs.readdirSync(path.join(root, plugin.name), { withFileTypes: true })) {
      const stem = file.name.replace(/\.json$/, '');
      if (!file.isFile() || stem === file.name || !ID.test(stem)) continue;
      const rel = `${PLUGINS_DIR}/${plugin.name}/${file.name}`;
      try {
        collections[`${plugin.name}.${stem}`] = JSON.parse(fs.readFileSync(path.join(root, plugin.name, file.name), 'utf8'));
      } catch (e) {
        warnings.push({ file: rel, error: e instanceof Error ? e.message : String(e) });
      }
    }
  }
  return { collections, warnings };
}

/** Writes one collection file (`{ version: 1, records: [...] }`; every record needs a unique id). */
export function savePluginCollection(projectDir: string, pluginId: string, collectionId: string, file: unknown): { file: unknown } {
  const target = collectionFile(projectDir, pluginId, collectionId);
  if (!isObject(file) || !Array.isArray(file.records)) throw new Error('A collection file needs a list of records');
  const ids = new Set<string>();
  file.records.forEach((r, i) => {
    if (!isObject(r) || typeof r.id !== 'string' || r.id === '') throw new Error(`records[${i}] needs an id`);
    if (ids.has(r.id)) throw new Error(`record id "${r.id}" is used twice`);
    ids.add(r.id);
  });
  fs.mkdirSync(path.dirname(target), { recursive: true });
  atomicWriteJsonSync(target, file);
  return { file };
}
