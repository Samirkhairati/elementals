import fs from 'fs';
import path from 'path';
import { atomicWriteJsonSync } from './atomicWrite.js';
import { pathExists, walkTree, type ListWarning } from './folderOps.js';
import { resolveInside } from './pathSafety.js';

/**
 * Electron-free storage for scenes: `project/scenes/<id>.json`, the id being the path below that folder without `.json`
 * (`npcs/villager`). Each file is a saved node tree (shared/scenes.ts gives it its meaning; the main process cannot
 * import shared/). This only keeps the files well-formed and inside the scenes folder. Every function takes the scenes
 * root and throws on failure; the IPC layer turns exceptions into `{ success: false, error }`.
 */

export const SCENES_DIR = 'scenes';
const EXT = '.json';

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Same rule as `isValidSceneId` in shared/scenes.ts: parts of letters, digits, `_ - . ( )` and spaces; no empty part, no `..`, no leading dot. */
export function assertSceneId(id: unknown): asserts id is string {
  const ok =
    typeof id === 'string' &&
    id.length > 0 &&
    id.length <= 200 &&
    id.split('/').every((part) => part.length > 0 && part !== '..' && !part.startsWith('.') && /^[\w .()-]+$/.test(part));
  if (!ok) throw new Error(`Invalid scene id: ${JSON.stringify(id)}`);
}

/** Problems with a scene file (empty list = storable). */
export function validateScene(file: unknown): string[] {
  if (!isObject(file)) return ['a scene must be a JSON object'];
  if (file.kind !== 'node') return ['a scene needs kind "node"'];
  if (!isObject(file.root) || typeof file.root.type !== 'string' || typeof file.root.id !== 'string' || !file.root.id) {
    return ['a scene needs a root node'];
  }
  return [];
}

const fileOf = (scenesDir: string, id: string): string => {
  assertSceneId(id);
  return resolveInside(scenesDir, [`${id}${EXT}`]);
};

/** Every scene below the folder (recursively): its id and the raw file content. Unreadable files come back as warnings. */
export function listScenes(scenesDir: string): { scenes: { id: string; scene: unknown }[]; warnings: ListWarning[] } {
  const warnings: ListWarning[] = [];
  const scenes: { id: string; scene: unknown }[] = [];
  walkTree(
    scenesDir,
    ({ name, fullPath, folderPath }) => {
      if (!name.endsWith(EXT)) return;
      const id = [folderPath, name.slice(0, -EXT.length)].filter(Boolean).join('/').split(path.sep).join('/');
      const parsed: unknown = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
      if (!isObject(parsed)) throw new Error('Scene file does not contain a JSON object');
      scenes.push({ id, scene: parsed });
    },
    warnings
  );
  return { scenes, warnings };
}

export function readScene(scenesDir: string, id: string): { scene: unknown | null } {
  const file = fileOf(scenesDir, id);
  if (!pathExists(file)) return { scene: null };
  return { scene: JSON.parse(fs.readFileSync(file, 'utf8')) };
}

/** Writes (creates or replaces) a scene, making its folders. */
export function saveScene(scenesDir: string, id: string, scene: unknown): { id: string } {
  const errors = validateScene(scene);
  if (errors.length > 0) throw new Error(`Invalid scene: ${errors.join('; ')}`);
  const file = fileOf(scenesDir, id);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  atomicWriteJsonSync(file, scene);
  return { id };
}

/** Deletes a scene file (and the folders it leaves empty, never the scenes root). */
export function deleteScene(scenesDir: string, id: string): { id: string } {
  const file = fileOf(scenesDir, id);
  if (!pathExists(file)) throw new Error('Scene does not exist.');
  fs.rmSync(file);
  pruneEmptyFolders(scenesDir, path.dirname(file));
  return { id };
}

/** Moves or renames a scene: `from` to `to` (both ids; the destination must be free). */
export function renameScene(scenesDir: string, from: string, to: string): { from: string; to: string } {
  const src = fileOf(scenesDir, from);
  const dest = fileOf(scenesDir, to);
  if (!pathExists(src)) throw new Error('Scene does not exist.');
  if (src !== dest && pathExists(dest)) throw new Error('A scene with that name already exists.');
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.renameSync(src, dest);
  pruneEmptyFolders(scenesDir, path.dirname(src));
  return { from, to };
}

function pruneEmptyFolders(root: string, from: string): void {
  const base = path.resolve(root);
  let dir = path.resolve(from);
  while (dir !== base && dir.startsWith(base + path.sep)) {
    if (fs.readdirSync(dir).length > 0) return;
    fs.rmdirSync(dir);
    dir = path.dirname(dir);
  }
}
