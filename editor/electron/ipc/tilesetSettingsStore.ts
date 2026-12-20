import fs from 'fs';
import { atomicWriteJsonSync } from './atomicWrite.js';
import { pathExists } from './folderOps.js';
import { resolveInside } from './pathSafety.js';

/**
 * Electron-free storage for the TileSet's project-wide settings (docs/tilesets.md): `project/tileset-settings.json`,
 * `{ customData: [{ name, type }], patterns: [...] }`. The meaning lives in shared/tileset.ts (`cleanTilesetSettings`), which
 * the main process cannot import; this only keeps the file well-formed.
 */

export const TILESET_SETTINGS_FILE = 'tileset-settings.json';

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Problems with a settings file (empty list = storable). */
export function validateTilesetSettings(file: unknown): string[] {
  if (!isObject(file)) return ['tileset settings must be a JSON object'];
  const errors: string[] = [];
  if (file.customData !== undefined && !Array.isArray(file.customData)) errors.push('customData must be a list');
  if (file.patterns !== undefined && !Array.isArray(file.patterns)) errors.push('patterns must be a list');
  return errors;
}

/** The stored file, or null when the project has none (nothing is written until something is set). */
export function getTilesetSettings(projectDir: string): { settings: unknown | null } {
  const file = resolveInside(projectDir, [TILESET_SETTINGS_FILE]);
  if (!pathExists(file)) return { settings: null };
  const parsed: unknown = JSON.parse(fs.readFileSync(file, 'utf8'));
  return { settings: isObject(parsed) ? parsed : null };
}

export function saveTilesetSettings(projectDir: string, settings: unknown): { settings: unknown } {
  const errors = validateTilesetSettings(settings);
  if (errors.length > 0) throw new Error(`Invalid tileset settings: ${errors.join('; ')}`);
  fs.mkdirSync(projectDir, { recursive: true });
  atomicWriteJsonSync(resolveInside(projectDir, [TILESET_SETTINGS_FILE]), settings);
  return { settings };
}
