import fs from 'fs';
import path from 'path';
import { atomicWriteJsonSync } from './atomicWrite.js';
import { pathExists } from './folderOps.js';
import { assertSafeFileName, resolveInside } from './pathSafety.js';

/**
 * Electron-free storage for what the player reads (docs/dialogues.md): `project/dialogues/<id>.json` (one file per dialogue),
 * `project/speakers.json` and `project/translations/<language>.json`. What they mean lives in shared/text, which the main process
 * cannot import; this only keeps the files well-formed and their names safe.
 */

export const DIALOGUES_DIR = 'dialogues';
export const TRANSLATIONS_DIR = 'translations';
export const SPEAKERS_FILE = 'speakers.json';

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Same rule as `isDialogueId` (shared/text/dialogues.ts). */
export const isValidDialogueId = (id: unknown): id is string => typeof id === 'string' && id.length <= 64 && /^[a-z0-9][a-z0-9_-]*$/.test(id);
/** Same rule as `isLanguageId` (shared/text/languages.ts). */
export const isValidLanguageId = (id: unknown): id is string => typeof id === 'string' && id.length <= 24 && /^[a-z]{2,3}(-[a-z0-9]{2,8})*$/.test(id);

export interface ProjectTexts {
  /** The dialogue files as stored, by id. */
  dialogues: unknown[];
  /** `speakers.json` as stored; null without one. */
  speakers: unknown | null;
  /** Each translation file as stored, by language. */
  translations: Record<string, unknown>;
  warnings: { file: string; error: string }[];
}

function readDir(projectDir: string, dir: string, warnings: ProjectTexts['warnings'], read: (id: string, json: unknown) => void): void {
  const full = resolveInside(projectDir, [dir]);
  if (!pathExists(full)) return;
  for (const name of fs.readdirSync(full).filter((f) => f.endsWith('.json') && !f.startsWith('.')).sort()) {
    try {
      read(name.slice(0, -'.json'.length), JSON.parse(fs.readFileSync(path.join(full, name), 'utf8')));
    } catch (e) {
      warnings.push({ file: `${dir}/${name}`, error: e instanceof Error ? e.message : String(e) });
    }
  }
}

/** Everything; a file that cannot be read is reported and left alone. */
export function getTexts(projectDir: string): ProjectTexts {
  const out: ProjectTexts = { dialogues: [], speakers: null, translations: {}, warnings: [] };
  readDir(projectDir, DIALOGUES_DIR, out.warnings, (id, json) => {
    if (!isObject(json) || json.id !== id || !isValidDialogueId(id)) throw new Error('its id does not match the file name');
    out.dialogues.push(json);
  });
  readDir(projectDir, TRANSLATIONS_DIR, out.warnings, (id, json) => {
    if (!isValidLanguageId(id)) throw new Error('the file name is not a language (de, pt-br)');
    if (!isObject(json) || !isObject(json.texts)) throw new Error('texts must be an object');
    out.translations[id] = json;
  });
  const speakers = resolveInside(projectDir, [SPEAKERS_FILE]);
  if (pathExists(speakers)) {
    try {
      out.speakers = JSON.parse(fs.readFileSync(speakers, 'utf8'));
    } catch (e) {
      out.warnings.push({ file: SPEAKERS_FILE, error: e instanceof Error ? e.message : String(e) });
    }
  }
  return out;
}

const dialogueFile = (projectDir: string, id: unknown): string => {
  if (!isValidDialogueId(id)) throw new Error(`Invalid dialogue id "${String(id)}"`);
  return resolveInside(projectDir, [DIALOGUES_DIR, assertSafeFileName(`${id}.json`, '.json')]);
};

export function saveDialogue(projectDir: string, dialogue: unknown): { dialogue: unknown } {
  if (!isObject(dialogue)) throw new Error('Invalid dialogue: it must be a JSON object');
  const file = dialogueFile(projectDir, dialogue.id);
  if (typeof dialogue.name !== 'string' || dialogue.name.trim() === '') throw new Error('Invalid dialogue: it needs a name');
  if (!Array.isArray(dialogue.lines) || !Array.isArray(dialogue.choices)) throw new Error('Invalid dialogue: lines and choices must be lists');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  atomicWriteJsonSync(file, dialogue);
  return { dialogue };
}

export function deleteDialogue(projectDir: string, id: string): Record<string, never> {
  const file = dialogueFile(projectDir, id);
  if (!pathExists(file)) throw new Error(`Dialogue "${id}" does not exist`);
  fs.rmSync(file);
  return {};
}

export function saveSpeakers(projectDir: string, speakers: unknown): { speakers: unknown } {
  if (!isObject(speakers) || !Array.isArray(speakers.speakers)) throw new Error('Invalid speakers: speakers must be a list');
  speakers.speakers.forEach((s, i) => {
    if (!isObject(s) || !isValidDialogueId(s.id) || typeof s.name !== 'string') throw new Error(`Invalid speakers: speakers[${i}] needs an id and a name`);
  });
  fs.mkdirSync(projectDir, { recursive: true });
  atomicWriteJsonSync(resolveInside(projectDir, [SPEAKERS_FILE]), speakers);
  return { speakers };
}

export function saveTranslations(projectDir: string, language: string, translations: unknown): { translations: unknown } {
  if (!isValidLanguageId(language)) throw new Error(`Invalid language "${String(language)}"`);
  if (!isObject(translations) || !isObject(translations.texts)) throw new Error('Invalid translations: texts must be an object');
  const file = resolveInside(projectDir, [TRANSLATIONS_DIR, assertSafeFileName(`${language}.json`, '.json')]);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  atomicWriteJsonSync(file, translations);
  return { translations };
}
