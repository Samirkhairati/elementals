import fs from 'fs';
import path from 'path';
import { atomicWriteJsonSync } from './atomicWrite.js';
import {
  createFolder,
  deleteFolder,
  pathExists,
  renameFolder,
  resolveExistingFolder,
  walkTree,
  type ListWarning,
} from './folderOps.js';
import { assertSafeFileName, resolveInside, resolveStrictlyInside } from './pathSafety.js';
import { errorMessage } from './result.js';
import { readPngSizeFromFile } from './pngHeader.js';
import { TilesetCache } from './tilesetCache.js';

/**
 * Electron-free tileset storage. Every function takes the tilesets root explicitly and
 * throws on failure; the IPC layer turns exceptions into `{ success: false, error }`.
 */

const PNG_EXT = '.png';
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export interface TilesetFile {
  name: string;
  fileName: string;
  folderPath: string | null;
  dataUrl: string;
  /** Pixel size, read from the PNG header (0 when it cannot be read). */
  width: number;
  height: number;
  /** The `autotiles` of its metadata as stored (docs/tilesets.md); the renderer cleans them (shared/autotile.ts). */
  autotiles?: unknown[];
  /** How its picture is cut and its tiles' data (docs/tilesets.md), as stored; the renderer cleans them (shared/tileset.ts). */
  atlas?: unknown;
  tiles?: unknown;
  /** The TileMap cell sizes it is offered for, as stored. */
  cellSizes?: unknown[];
}

/** The Godot-style parts of a tileset's metadata the editor writes: a key that is null (or an empty list) is taken out. */
export interface TilesetMetaPatch {
  autotiles?: unknown[] | null;
  atlas?: unknown;
  tiles?: unknown;
  cellSizes?: unknown[] | null;
}

export interface TilesetListing {
  folders: string[];
  tilesets: TilesetFile[];
  warnings: ListWarning[];
}

interface TilesetMetadata {
  name?: unknown;
  [key: string]: unknown;
}

function pngSize(pngPath: string): { width: number; height: number } {
  try {
    return readPngSizeFromFile(pngPath);
  } catch {
    return { width: 0, height: 0 };
  }
}

const jsonSiblingOf = (pngPath: string): string => pngPath.slice(0, -PNG_EXT.length) + '.json';
const jsonNameOf = (pngFileName: string): string => pngFileName.slice(0, -PNG_EXT.length) + '.json';

function readMetadata(jsonPath: string): TilesetMetadata {
  const parsed: unknown = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error('Tileset metadata is not a JSON object');
  }
  return parsed as TilesetMetadata;
}

export function listTilesets(tilesetsDir: string, cache: TilesetCache): TilesetListing {
  const warnings: ListWarning[] = [];
  const tilesets: TilesetFile[] = [];
  const live = new Set<string>();

  const folders = walkTree(
    tilesetsDir,
    ({ name: fileName, fullPath, folderPath }) => {
      if (!fileName.endsWith(PNG_EXT)) return;

      let name = path.parse(fileName).name;
      let autotiles: unknown[] | undefined;
      let atlas: unknown;
      let tiles: unknown;
      let cellSizes: unknown[] | undefined;
      const jsonPath = jsonSiblingOf(fullPath);
      if (pathExists(jsonPath)) {
        try {
          const meta = readMetadata(jsonPath);
          if (typeof meta.name === 'string' && meta.name) name = meta.name;
          if (Array.isArray(meta.autotiles)) autotiles = meta.autotiles;
          if (meta.atlas && typeof meta.atlas === 'object') atlas = meta.atlas;
          if (meta.tiles && typeof meta.tiles === 'object') tiles = meta.tiles;
          if (Array.isArray(meta.cellSizes)) cellSizes = meta.cellSizes;
        } catch (error: unknown) {
          warnings.push({
            file: path.relative(tilesetsDir, jsonPath),
            error: errorMessage(error),
          });
        }
      }

      const dataUrl = cache.getDataUrl(fullPath);
      live.add(fullPath);
      tilesets.push({ name, fileName, folderPath, dataUrl, ...pngSize(fullPath), ...(autotiles ? { autotiles } : {}), ...(atlas ? { atlas } : {}), ...(tiles ? { tiles } : {}), ...(cellSizes ? { cellSizes } : {}) });
    },
    warnings
  );

  cache.retainOnly(live);
  return { folders, tilesets, warnings };
}

/** Make sure `sourcePath` is an existing regular file with PNG content. */
function assertPngSource(sourcePath: string): void {
  if (typeof sourcePath !== 'string' || sourcePath.includes('\0') || !path.isAbsolute(sourcePath)) {
    throw new Error('Tileset source must be an absolute file path');
  }
  if (path.extname(sourcePath).toLowerCase() !== PNG_EXT) {
    throw new Error('Tileset source must be a .png file');
  }
  const stat = fs.statSync(sourcePath);
  if (!stat.isFile()) throw new Error('Tileset source is not a regular file');
  const fd = fs.openSync(sourcePath, 'r');
  try {
    const header = Buffer.alloc(PNG_SIGNATURE.length);
    const read = fs.readSync(fd, header, 0, header.length, 0);
    if (read < PNG_SIGNATURE.length || !header.equals(PNG_SIGNATURE)) {
      throw new Error('Tileset source is not a valid PNG image');
    }
  } finally {
    fs.closeSync(fd);
  }
}

/** File names (`grass.png`) of every tileset below the root: the ids maps store, so they are unique project-wide. */
export function allTilesetFileNames(tilesetsDir: string): Set<string> {
  const names = new Set<string>();
  walkTree(tilesetsDir, ({ name }) => { if (name.endsWith(PNG_EXT)) names.add(name); }, []);
  return names;
}

export function importTileset(
  tilesetsDir: string,
  cache: TilesetCache,
  sourcePath: string,
  name: string,
  folderPath: string | null = null,
  fileStem?: string
): { tileset: TilesetFile } {
  assertPngSource(sourcePath);

  const parsed = path.parse(path.basename(sourcePath));
  // The file name (the id maps store) is the source's unless the caller picked one.
  const stem = (typeof fileStem === 'string' && fileStem.trim() !== '' ? fileStem.trim() : parsed.name).replace(/^\.+/, '') || 'tileset';
  const displayName = typeof name === 'string' && name.trim() !== '' ? name : stem;

  const targetDir = resolveInside(tilesetsDir, [folderPath]);
  fs.mkdirSync(targetDir, { recursive: true });

  // Maps refer to a tileset by its file name alone, so the name has to be free in every folder.
  const taken = allTilesetFileNames(tilesetsDir);
  let fileName = `${stem}${PNG_EXT}`;
  for (let counter = 1; ; counter++) {
    const candidate = path.join(targetDir, fileName);
    if (!taken.has(fileName) && !pathExists(candidate) && !pathExists(jsonSiblingOf(candidate))) break;
    fileName = `${stem}_${counter}${PNG_EXT}`;
  }
  assertSafeFileName(fileName, PNG_EXT);

  const finalDest = path.join(targetDir, fileName);
  fs.copyFileSync(sourcePath, finalDest, fs.constants.COPYFILE_EXCL);
  try {
    atomicWriteJsonSync(jsonSiblingOf(finalDest), { name: displayName });
  } catch (error: unknown) {
    fs.rmSync(finalDest, { force: true }); // roll back so no half-imported tileset remains
    throw error;
  }

  cache.invalidate(finalDest);
  return {
    tileset: { name: displayName, fileName, folderPath, dataUrl: cache.getDataUrl(finalDest), ...pngSize(finalDest) },
  };
}

/** Change the display name stored in the tileset's metadata file. */
export function renameTileset(
  tilesetsDir: string,
  folderPath: string | null,
  fileName: string,
  newName: string
): void {
  assertSafeFileName(fileName, PNG_EXT);
  if (typeof newName !== 'string' || newName.trim() === '') {
    throw new Error('Tileset name must not be empty');
  }
  const pngPath = resolveInside(tilesetsDir, [folderPath, fileName]);
  if (!pathExists(pngPath)) throw new Error('Tileset does not exist.');

  const jsonPath = jsonSiblingOf(pngPath);
  const metadata = pathExists(jsonPath) ? readMetadata(jsonPath) : {};
  atomicWriteJsonSync(jsonPath, { ...metadata, name: newName });
}

/**
 * Store the tileset's autotile sets (docs/tilesets.md) in its metadata file, keeping everything else there; an empty list
 * takes the key out. The renderer cleans them before sending (shared/autotile.ts): here they only have to be a list.
 */
export function setTilesetAutotiles(tilesetsDir: string, folderPath: string | null, fileName: string, autotiles: unknown): void {
  if (!Array.isArray(autotiles)) throw new Error('Autotiles must be a list');
  setTilesetMeta(tilesetsDir, folderPath, fileName, { autotiles });
}

const isPlainObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Store the Godot-style parts of a tileset's metadata (docs/tilesets.md): its autotile (terrain) sets, its atlas, its tiles'
 * data and its cell sizes, keeping everything else there. Only the keys given change; null, an empty list or an empty object takes a key out.
 * The renderer cleans them before sending (shared/tileset.ts): here they only have to have the right shape.
 */
export function setTilesetMeta(tilesetsDir: string, folderPath: string | null, fileName: string, patch: TilesetMetaPatch): void {
  assertSafeFileName(fileName, PNG_EXT);
  if (!isPlainObject(patch)) throw new Error('Tileset metadata must be an object');
  for (const key of ['autotiles', 'cellSizes'] as const) {
    const v = patch[key];
    if (v !== undefined && v !== null && !Array.isArray(v)) throw new Error(`${key} must be a list`);
  }
  for (const key of ['atlas', 'tiles'] as const) {
    const v = patch[key];
    if (v !== undefined && v !== null && !isPlainObject(v)) throw new Error(`${key} must be an object`);
  }
  const pngPath = resolveInside(tilesetsDir, [folderPath, fileName]);
  if (!pathExists(pngPath)) throw new Error('Tileset does not exist.');
  const jsonPath = jsonSiblingOf(pngPath);
  const metadata = pathExists(jsonPath) ? readMetadata(jsonPath) : { name: path.parse(fileName).name };
  const next: TilesetMetadata = { ...metadata };
  for (const key of ['autotiles', 'atlas', 'tiles', 'cellSizes'] as const) {
    if (!(key in patch)) continue;
    const v = patch[key];
    const empty = v === undefined || v === null || (Array.isArray(v) ? v.length === 0 : isPlainObject(v) && Object.keys(v).length === 0);
    if (empty) delete next[key];
    else next[key] = v;
  }
  atomicWriteJsonSync(jsonPath, next);
}

/** Move a tileset (PNG + metadata) to another folder. Refuses to overwrite anything. */
export function moveTileset(
  tilesetsDir: string,
  cache: TilesetCache,
  fileName: string,
  oldFolder: string | null,
  newFolder: string | null
): void {
  assertSafeFileName(fileName, PNG_EXT);
  const oldPng = resolveInside(tilesetsDir, [oldFolder, fileName]);
  if (!pathExists(oldPng)) throw new Error('Tileset does not exist.');

  const newDir = resolveExistingFolder(tilesetsDir, newFolder);
  const newPng = path.join(newDir, fileName);
  if (newPng === oldPng) return;

  const oldJson = jsonSiblingOf(oldPng);
  const newJson = path.join(newDir, jsonNameOf(fileName));
  if (pathExists(newPng) || pathExists(newJson)) {
    throw new Error('A tileset with that file name already exists in the destination folder');
  }

  fs.renameSync(oldPng, newPng);
  if (pathExists(oldJson)) {
    try {
      fs.renameSync(oldJson, newJson);
    } catch (error: unknown) {
      fs.renameSync(newPng, oldPng); // roll back so PNG and metadata stay together
      throw error;
    }
  }
  cache.invalidate(oldPng);
  cache.invalidate(newPng);
}

export function createTilesetFolder(
  tilesetsDir: string,
  parentPath: string | null,
  folderName: string
): { folderPath: string } {
  return createFolder(tilesetsDir, parentPath, folderName);
}

export function renameTilesetFolder(
  tilesetsDir: string,
  cache: TilesetCache,
  oldFolderPath: string,
  newFolderName: string
): { newFolderPath: string } {
  const { newFolderPath, from } = renameFolder(tilesetsDir, oldFolderPath, newFolderName);
  cache.invalidateTree(from);
  return { newFolderPath };
}

export function deleteTilesetFolder(tilesetsDir: string, cache: TilesetCache, folderPath: string): void {
  const { removed } = deleteFolder(tilesetsDir, folderPath);
  cache.invalidateTree(removed);
}

const STEM = /^[a-zA-Z0-9][a-zA-Z0-9_-]*$/;

/**
 * Give the tileset a new file name (`grass.png` -> `meadow.png`), which is the id maps store; the metadata file
 * follows. Refuses a name any tileset in any folder already has. Rewriting the maps is the caller's job.
 */
export function renameTilesetFile(
  tilesetsDir: string,
  cache: TilesetCache,
  folderPath: string | null,
  fileName: string,
  newStem: string
): { fileName: string } {
  assertSafeFileName(fileName, PNG_EXT);
  if (typeof newStem !== 'string' || !STEM.test(newStem)) {
    throw new Error('A tileset file name uses letters, digits, "_" and "-" only');
  }
  const newFileName = `${newStem}${PNG_EXT}`;
  if (newFileName === fileName) return { fileName };
  const oldPng = resolveInside(tilesetsDir, [folderPath, fileName]);
  if (!pathExists(oldPng)) throw new Error('Tileset does not exist.');
  if (allTilesetFileNames(tilesetsDir).has(newFileName)) {
    throw new Error(`A tileset called "${newFileName}" already exists`);
  }
  const newPng = path.join(path.dirname(oldPng), newFileName);
  const oldJson = jsonSiblingOf(oldPng);
  const newJson = jsonSiblingOf(newPng);
  if (pathExists(newPng) || pathExists(newJson)) throw new Error(`A tileset called "${newFileName}" already exists`);
  fs.renameSync(oldPng, newPng);
  if (pathExists(oldJson)) {
    try {
      fs.renameSync(oldJson, newJson);
    } catch (error: unknown) {
      fs.renameSync(newPng, oldPng);
      throw error;
    }
  }
  cache.invalidate(oldPng);
  cache.invalidate(newPng);
  return { fileName: newFileName };
}

/** Delete a tileset (PNG and metadata). Whether maps still use it is the caller's check. */
export function deleteTileset(tilesetsDir: string, cache: TilesetCache, folderPath: string | null, fileName: string): void {
  assertSafeFileName(fileName, PNG_EXT);
  const png = resolveInside(tilesetsDir, [folderPath, fileName]);
  if (!pathExists(png)) throw new Error('Tileset does not exist.');
  fs.rmSync(png);
  fs.rmSync(jsonSiblingOf(png), { force: true });
  cache.invalidate(png);
}

/** Move a whole folder (with everything in it) below another folder, or to the top when `newParent` is null. */
export function moveTilesetFolder(
  tilesetsDir: string,
  cache: TilesetCache,
  folderPath: string,
  newParent: string | null
): { newFolderPath: string } {
  const from = resolveStrictlyInside(tilesetsDir, [folderPath]);
  if (!pathExists(from) || !fs.lstatSync(from).isDirectory()) throw new Error('Folder does not exist.');
  if (newParent !== null) {
    resolveExistingFolder(tilesetsDir, newParent);
    if (newParent === folderPath || newParent.startsWith(`${folderPath}/`)) throw new Error('A folder cannot be moved into itself');
  }
  const leaf = folderPath.split('/').pop() as string;
  const newFolderPath = newParent ? `${newParent}/${leaf}` : leaf;
  if (newFolderPath === folderPath) return { newFolderPath };
  const to = resolveStrictlyInside(tilesetsDir, [newFolderPath]);
  if (pathExists(to)) throw new Error('A folder with that name already exists');
  fs.renameSync(from, to);
  cache.invalidateTree(from);
  return { newFolderPath };
}
