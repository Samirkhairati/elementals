import fs from 'fs';
import path from 'path';
import { atomicWriteJsonSync } from './atomicWrite.js';
import { createCharacterFolder, deleteCharacterFolder, moveCharacterFolder, renameCharacterFolder } from './characterStore.js';
import { pathExists, walkTree, type ListWarning } from './folderOps.js';
import { resolveInside, resolveStrictlyInside } from './pathSafety.js';

/**
 * Electron-free storage for the audio library: the files of project/audio and `project/audio.json` (what each sound is, and the
 * footsteps). A sound's id is its path without the extension, so one sound may have several files (door.ogg and door.mp3) that
 * move together. What the settings mean lives in shared/audio.ts, which the main process cannot import; rewriting what refers to
 * a renamed sound is the caller's job (editor/src/lib/soundOps.ts).
 */

/** The same list as AUDIO_EXTENSIONS of shared/audio.ts (a test compares them). */
export const AUDIO_EXTENSIONS: readonly string[] = ['ogg', 'webm', 'm4a', 'mp3', 'wav', 'flac'];
export const AUDIO_FILE = 'audio.json';
/** Longer files are no game sounds (and would not fit through the browser harness). */
export const MAX_AUDIO_BYTES = 32 * 1024 * 1024;

const SEGMENT = /^[A-Za-z0-9][A-Za-z0-9 _.-]*$/;
/** As isValidSoundId of shared/audio.ts. */
const validId = (id: string): boolean => id.split('/').every((s) => SEGMENT.test(s) && !s.endsWith('.') && !s.endsWith(' ') && !s.includes('..'));
const MIME: Record<string, string> = { ogg: 'audio/ogg', webm: 'audio/webm', m4a: 'audio/mp4', mp3: 'audio/mpeg', wav: 'audio/wav', flac: 'audio/flac' };

export interface AudioFileInfo {
  /** The sound it belongs to. */
  id: string;
  ext: string;
  bytes: number;
  mtimeMs: number;
}

export interface AudioListing {
  files: AudioFileInfo[];
  folders: string[];
  /** project/audio.json as stored (null = none yet). */
  settings: unknown | null;
  warnings: ListWarning[];
}

const extensionOf = (name: string): string => path.extname(name).slice(1).toLowerCase();
const posix = (p: string): string => p.split(path.sep).join('/');

function checkId(id: unknown): string {
  if (typeof id !== 'string' || !validId(id)) throw new Error('A sound\'s name must be a "/"-separated path of letters, digits, "_" and "-"');
  return id;
}

/** The files of a sound, one per format. */
function filesOf(audioDir: string, id: string): string[] {
  checkId(id);
  return AUDIO_EXTENSIONS.map((ext) => resolveStrictlyInside(audioDir, [`${id}.${ext}`])).filter(pathExists);
}

function existing(audioDir: string, id: string): string[] {
  const files = filesOf(audioDir, id);
  if (files.length === 0) throw new Error(`Sound "${id}" does not exist.`);
  return files;
}

function checkSource(sourcePath: unknown): string {
  if (typeof sourcePath !== 'string' || !path.isAbsolute(sourcePath)) throw new Error('Import source must be an absolute path');
  const ext = extensionOf(sourcePath);
  if (!AUDIO_EXTENSIONS.includes(ext)) throw new Error(`Only sound files can be imported (${AUDIO_EXTENSIONS.join(', ')})`);
  const stat = fs.statSync(sourcePath);
  if (!stat.isFile()) throw new Error('Import source is not a file');
  if (stat.size === 0) throw new Error('The file is empty');
  if (stat.size > MAX_AUDIO_BYTES) throw new Error(`The file is too large (at most ${MAX_AUDIO_BYTES / 1024 / 1024} MB)`);
  return ext;
}

export function listAudio(projectDir: string, audioDir: string): AudioListing {
  const warnings: ListWarning[] = [];
  const files: AudioFileInfo[] = [];
  const folders = walkTree(audioDir, ({ name, fullPath, folderPath }) => {
    const ext = extensionOf(name);
    if (!AUDIO_EXTENSIONS.includes(ext)) return;
    const id = posix(path.join(folderPath ?? '', name.slice(0, -(ext.length + 1))));
    if (!validId(id)) throw new Error('The name may only hold letters, digits, "_" and "-"');
    const stat = fs.statSync(fullPath);
    files.push({ id, ext, bytes: stat.size, mtimeMs: stat.mtimeMs });
  }, warnings).map(posix);
  const file = resolveInside(projectDir, [AUDIO_FILE]);
  const settings: unknown = pathExists(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
  return { files, folders, settings, warnings };
}

/** The bytes of a sound's file of the format `ext` (its first one when not given). */
export function readAudio(audioDir: string, id: string, ext?: string): { base64: string; mime: string } {
  const files = existing(audioDir, id);
  const file = files.find((f) => extensionOf(f) === ext) ?? files[0];
  return { base64: fs.readFileSync(file).toString('base64'), mime: MIME[extensionOf(file)] };
}

function copyIn(sourcePath: string, target: string): void {
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const temp = `${target}.${process.pid}.tmp`;
  try {
    fs.copyFileSync(sourcePath, temp);
    fs.renameSync(temp, target);
  } finally {
    fs.rmSync(temp, { force: true });
  }
}

/** Copies a sound into the library as `id`; another format of a sound that is there joins it, the same format is refused. */
export function importAudio(audioDir: string, sourcePath: string, id: string): { id: string } {
  const ext = checkSource(sourcePath);
  const target = resolveStrictlyInside(audioDir, [`${checkId(id)}.${ext}`]);
  if (pathExists(target)) throw new Error(`A sound called "${id}" already exists`);
  copyIn(sourcePath, target);
  return { id };
}

/** Puts another file in the place of a sound: its name stays, so everything that plays it plays the new one. */
export function replaceAudio(audioDir: string, sourcePath: string, id: string): { id: string } {
  const ext = checkSource(sourcePath);
  const old = existing(audioDir, id);
  const target = resolveStrictlyInside(audioDir, [`${id}.${ext}`]);
  copyIn(sourcePath, target);
  for (const file of old) if (file !== target) fs.rmSync(file);
  return { id };
}

/** Renames and/or moves a sound with all its files (missing folders are created). Refuses to overwrite. */
export function renameAudio(audioDir: string, id: string, newId: string): { id: string } {
  const files = existing(audioDir, id);
  if (newId === id) return { id };
  // On a file system that ignores case, `Door` "exists" while `door` is renamed to it.
  if (newId.toLowerCase() !== id.toLowerCase() && filesOf(audioDir, newId).length > 0) throw new Error(`A sound called "${newId}" already exists`);
  for (const from of files) {
    const to = resolveStrictlyInside(audioDir, [`${checkId(newId)}.${extensionOf(from)}`]);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.renameSync(from, to);
  }
  return { id: newId };
}

export function deleteAudio(audioDir: string, id: string): void {
  for (const file of existing(audioDir, id)) fs.rmSync(file);
}

export const createAudioFolder = (audioDir: string, parentId: string | null, name: string): { folderId: string } => createCharacterFolder(audioDir, parentId, name);
export const renameAudioFolder = (audioDir: string, folderId: string, newName: string): { folderId: string } => renameCharacterFolder(audioDir, folderId, newName);
export const moveAudioFolder = (audioDir: string, folderId: string, newParentId: string | null): { folderId: string } => moveCharacterFolder(audioDir, folderId, newParentId);
export const deleteAudioFolder = (audioDir: string, folderId: string): void => deleteCharacterFolder(audioDir, folderId);

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Problems with a settings value (empty list = storable). */
export function validateAudioSettings(settings: unknown): string[] {
  if (!isObject(settings)) return ['audio settings must be a JSON object'];
  const errors: string[] = [];
  if (settings.sounds !== undefined && (!isObject(settings.sounds) || !Object.values(settings.sounds).every(isObject))) errors.push('sounds must be an object of sounds');
  if (settings.footsteps !== undefined && !isObject(settings.footsteps)) errors.push('footsteps must be an object');
  return errors;
}

export function saveAudioSettings(projectDir: string, settings: unknown): { settings: unknown } {
  const errors = validateAudioSettings(settings);
  if (errors.length > 0) throw new Error(`Invalid audio settings: ${errors.join('; ')}`);
  atomicWriteJsonSync(resolveInside(projectDir, [AUDIO_FILE]), settings);
  return { settings };
}
