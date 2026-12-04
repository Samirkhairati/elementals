import fs from 'fs';
import { atomicWriteJsonSync } from './atomicWrite.js';
import { pathExists } from './folderOps.js';
import { resolveInside } from './pathSafety.js';

/**
 * Electron-free storage for the map groups' names (docs/maps.md "Map groups and connections"): `project/map-groups.json`,
 * `{ version: 1, groups: [{ id, name }] }`. Which maps are in a group, and where, is each level's own `level.group`. The
 * meaning lives in shared/mapGroups.ts, which the main process cannot import; this only keeps the file well-formed.
 */

export const MAP_GROUPS_FILE = 'map-groups.json';

const ID = /^[a-z0-9][a-z0-9_-]*$/;
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Problems with a map groups file (empty list = storable). */
export function validateMapGroups(file: unknown): string[] {
  if (!isObject(file)) return ['map groups must be a JSON object'];
  if (!Array.isArray(file.groups)) return ['groups must be a list'];
  const errors: string[] = [];
  const ids = new Set<string>();
  file.groups.forEach((g, i) => {
    if (!isObject(g) || typeof g.id !== 'string' || g.id.length > 64 || !ID.test(g.id)) errors.push(`groups[${i}] needs an id of lower-case letters, digits, - and _`);
    else if (ids.has(g.id)) errors.push(`group id "${g.id}" is used twice`);
    else ids.add(g.id);
    if (isObject(g) && typeof g.name !== 'string') errors.push(`groups[${i}] needs a name`);
  });
  return errors;
}

/** The stored file, or null when the project has none (no groups; nothing is written). */
export function getMapGroups(projectDir: string): { groups: unknown | null } {
  const file = resolveInside(projectDir, [MAP_GROUPS_FILE]);
  if (!pathExists(file)) return { groups: null };
  const parsed: unknown = JSON.parse(fs.readFileSync(file, 'utf8'));
  return { groups: isObject(parsed) ? parsed : null };
}

export function saveMapGroups(projectDir: string, groups: unknown): { groups: unknown } {
  const errors = validateMapGroups(groups);
  if (errors.length > 0) throw new Error(`Invalid map groups: ${errors.join('; ')}`);
  fs.mkdirSync(projectDir, { recursive: true });
  atomicWriteJsonSync(resolveInside(projectDir, [MAP_GROUPS_FILE]), groups);
  return { groups };
}
