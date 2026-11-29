import fs from 'fs';
import path from 'path';
import { atomicWriteFileSync, atomicWriteJsonSync } from './atomicWrite.js';
import { pathExists } from './folderOps.js';
import { resolveInside } from './pathSafety.js';

/**
 * Electron-free storage for scripts (docs/scenes-and-scripting-plan.md "Phase 4"): the TypeScript files
 * `project/scripts/**.ts` (the id of a script is its path without `.ts`, `demo/elevator`), the list of autoloads
 * `project/autoloads.json`, the state of the script packs `project/packs.json` and the records of script resource tables
 * `project/resources/<id>.json`. What a script
 * means (its metadata) is read by `scripts/script-meta.mjs` in a child Node; this only keeps the files inside the project.
 */

export const SCRIPTS_DIR = 'scripts';
export const AUTOLOADS_FILE = 'autoloads.json';
export const PACKS_FILE = 'packs.json';
export const RESOURCES_DIR = 'resources';
const EXT = '.ts';

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

// ── scripts ──

const SEGMENT = '[A-Za-z0-9][A-Za-z0-9_-]*';
const ID = new RegExp(`^${SEGMENT}(/${SEGMENT})*(\\.test)?$`);

/**
 * A script id or folder path: segments of letters, digits, `-` and `_` joined with `/` (`puzzles/boulder`); a test of the
 * scripts ends in `.test` (`puzzles/boulder.test`).
 */
export function isValidScriptId(id: unknown): id is string {
  return typeof id === 'string' && id.length <= 120 && ID.test(id);
}

function scriptFile(projectDir: string, id: string): string {
  if (!isValidScriptId(id)) throw new Error(`Invalid script id "${String(id)}" (letters, digits, - and _, folders with /)`);
  return resolveInside(projectDir, [SCRIPTS_DIR, ...`${id}${EXT}`.split('/')]);
}

function scriptFolder(projectDir: string, folder: string): string {
  if (!isValidScriptId(folder)) throw new Error(`Invalid folder "${String(folder)}" (letters, digits, - and _, folders with /)`);
  return resolveInside(projectDir, [SCRIPTS_DIR, ...folder.split('/')], { allowBase: false });
}

export interface ScriptFile {
  id: string;
  source: string;
}

/** Every script of the project (sorted by id) and every folder below `project/scripts` (empty ones too). */
export function listScripts(projectDir: string): { scripts: ScriptFile[]; folders: string[] } {
  const root = resolveInside(projectDir, [SCRIPTS_DIR]);
  const scripts: ScriptFile[] = [];
  const folders: string[] = [];
  const walk = (dir: string) => {
    if (!pathExists(dir)) return;
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.name.startsWith('.') || e.name === 'node_modules') continue;
      const full = path.join(dir, e.name);
      const rel = path.relative(root, full).split(path.sep).join('/');
      if (e.isDirectory()) {
        if (isValidScriptId(rel)) folders.push(rel);
        walk(full);
      } else if (e.isFile() && e.name.endsWith(EXT) && !e.name.endsWith(`.d${EXT}`)) {
        const id = rel.slice(0, -EXT.length);
        if (isValidScriptId(id)) scripts.push({ id, source: fs.readFileSync(full, 'utf8') });
      }
    }
  };
  walk(root);
  const byId = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  scripts.sort((a, b) => byId(a.id, b.id));
  folders.sort(byId);
  return { scripts, folders };
}

/** Writes a script (creating its folders); `create` refuses to replace an existing one. */
export function saveScript(projectDir: string, id: string, source: string, create = false): { script: ScriptFile } {
  if (typeof source !== 'string') throw new Error('script source must be text');
  const file = scriptFile(projectDir, id);
  if (create && pathExists(file)) throw new Error(`Script "${id}" already exists`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  atomicWriteFileSync(file, source);
  return { script: { id, source } };
}

export function deleteScript(projectDir: string, id: string): { id: string } {
  const file = scriptFile(projectDir, id);
  if (pathExists(file)) fs.rmSync(file);
  return { id };
}

/** Renames or moves a script (`a/b` to `c/d`). */
export function renameScript(projectDir: string, id: string, newId: string): { id: string } {
  const from = scriptFile(projectDir, id);
  const to = scriptFile(projectDir, newId);
  if (!pathExists(from)) throw new Error(`Script "${id}" does not exist`);
  if (pathExists(to)) throw new Error(`Script "${newId}" already exists`);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.renameSync(from, to);
  return { id: newId };
}

export function createScriptFolder(projectDir: string, folder: string): { folder: string } {
  const dir = scriptFolder(projectDir, folder);
  if (pathExists(dir)) throw new Error('A folder with that name already exists');
  fs.mkdirSync(dir, { recursive: true });
  return { folder };
}

/** Renames or moves a folder with everything in it. */
export function renameScriptFolder(projectDir: string, folder: string, newFolder: string): { folder: string } {
  const from = scriptFolder(projectDir, folder);
  const to = scriptFolder(projectDir, newFolder);
  if (!pathExists(from)) throw new Error('Folder does not exist');
  if (pathExists(to)) throw new Error('A folder with that name already exists');
  if (`${newFolder}/`.startsWith(`${folder}/`)) throw new Error('A folder cannot move into itself');
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.renameSync(from, to);
  return { folder: newFolder };
}

/** Deletes a folder and every script in it. */
export function deleteScriptFolder(projectDir: string, folder: string): { folder: string } {
  const dir = scriptFolder(projectDir, folder);
  if (pathExists(dir)) fs.rmSync(dir, { recursive: true, force: true });
  return { folder };
}

/** The file of a script (the main process opens it in the author's own editor). */
export function scriptPath(projectDir: string, id: string): string {
  const file = scriptFile(projectDir, id);
  if (!pathExists(file)) throw new Error(`Script "${id}" does not exist`);
  return file;
}

// ── autoloads ──

const NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;

/** Problems with an autoloads file `{ autoloads: [{ name, script }] }` (empty list = storable). */
export function validateAutoloads(file: unknown): string[] {
  if (!isObject(file)) return ['autoloads must be a JSON object'];
  if (!Array.isArray(file.autoloads)) return ['autoloads must be a list'];
  const errors: string[] = [];
  const names = new Set<string>();
  file.autoloads.forEach((a, i) => {
    if (!isObject(a)) return errors.push(`autoload ${i} must be an object`);
    if (typeof a.name !== 'string' || !NAME.test(a.name)) errors.push(`autoload ${i} needs a name (letters, digits and _)`);
    else if (names.has(a.name)) errors.push(`autoload name "${a.name}" is used twice`);
    else names.add(a.name);
    if (!isValidScriptId(a.script)) errors.push(`autoload ${i} needs a script id`);
  });
  return errors;
}

/** The stored autoloads file, or null when the project has none. */
export function getAutoloads(projectDir: string): { autoloads: unknown | null } {
  const file = resolveInside(projectDir, [AUTOLOADS_FILE]);
  if (!pathExists(file)) return { autoloads: null };
  const parsed: unknown = JSON.parse(fs.readFileSync(file, 'utf8'));
  return { autoloads: isObject(parsed) ? parsed : null };
}

export function saveAutoloads(projectDir: string, autoloads: unknown): { autoloads: unknown } {
  const errors = validateAutoloads(autoloads);
  if (errors.length > 0) throw new Error(`Invalid autoloads: ${errors.join('; ')}`);
  fs.mkdirSync(projectDir, { recursive: true });
  atomicWriteJsonSync(resolveInside(projectDir, [AUTOLOADS_FILE]), autoloads);
  return { autoloads };
}

// ── script packs (shared/script/packs.ts: { version: 1, packs: { <id>: { enabled, settings } } }) ──

/** What is wrong with a packs file (empty = it can be written). */
export function validatePacks(file: unknown): string[] {
  if (!isObject(file)) return ['packs must be a JSON object'];
  if (!isObject(file.packs)) return ['packs must map pack ids to { enabled, settings }'];
  const errors: string[] = [];
  for (const [id, p] of Object.entries(file.packs)) {
    if (!isValidScriptId(id)) errors.push(`"${id}" is not a pack id (a folder of project/scripts)`);
    if (!isObject(p)) errors.push(`pack "${id}" must be an object`);
    else {
      if (p.enabled !== undefined && typeof p.enabled !== 'boolean') errors.push(`pack "${id}": enabled must be true or false`);
      if (p.settings !== undefined && !isObject(p.settings)) errors.push(`pack "${id}": settings must be an object`);
    }
  }
  return errors;
}

/** The stored packs file, or null when the project has none. */
export function getPacks(projectDir: string): { packs: unknown | null } {
  const file = resolveInside(projectDir, [PACKS_FILE]);
  if (!pathExists(file)) return { packs: null };
  const parsed: unknown = JSON.parse(fs.readFileSync(file, 'utf8'));
  return { packs: isObject(parsed) ? parsed : null };
}

export function savePacks(projectDir: string, packs: unknown): { packs: unknown } {
  const errors = validatePacks(packs);
  if (errors.length > 0) throw new Error(`Invalid packs: ${errors.join('; ')}`);
  fs.mkdirSync(projectDir, { recursive: true });
  atomicWriteJsonSync(resolveInside(projectDir, [PACKS_FILE]), packs);
  return { packs };
}

// ── resources ──

const RESOURCE_ID = /^[a-z][a-z0-9_-]*(\.[a-z][a-z0-9_-]*)+$/;

function resourceFile(projectDir: string, id: string): string {
  if (typeof id !== 'string' || !RESOURCE_ID.test(id)) throw new Error(`Invalid resource id "${String(id)}" (like demo.quests)`);
  return resolveInside(projectDir, [RESOURCES_DIR, `${id}.json`]);
}

/** Every resource file below `project/resources`, by id (the raw JSON; unreadable files are reported in `warnings`). */
export function listResources(projectDir: string): { resources: Record<string, unknown>; warnings: { file: string; error: string }[] } {
  const resources: Record<string, unknown> = {};
  const warnings: { file: string; error: string }[] = [];
  const root = resolveInside(projectDir, [RESOURCES_DIR]);
  if (!pathExists(root)) return { resources, warnings };
  for (const e of fs.readdirSync(root, { withFileTypes: true })) {
    const id = e.name.replace(/\.json$/, '');
    if (!e.isFile() || id === e.name || !RESOURCE_ID.test(id)) continue;
    try {
      resources[id] = JSON.parse(fs.readFileSync(path.join(root, e.name), 'utf8'));
    } catch (err) {
      warnings.push({ file: `${RESOURCES_DIR}/${e.name}`, error: err instanceof Error ? err.message : String(err) });
    }
  }
  return { resources, warnings };
}

/** Writes the records of one resource table (`{ version: 1, records: [...] }`, every record with a unique id). */
export function saveResource(projectDir: string, id: string, file: unknown): { file: unknown } {
  const target = resourceFile(projectDir, id);
  if (!isObject(file) || !Array.isArray(file.records)) throw new Error('A resource file needs a list of records');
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
