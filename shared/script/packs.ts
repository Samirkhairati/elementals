// Script packs (docs/game-runtime.md "Script packs"): a folder of `project/scripts` with a `pack.ts` (`definePack`). What the
// project stores for them (`project/packs.json`: enabled + settings per pack, written by the Scripts page) and what the game
// gets (`data/packs.json`, written by the sync: every pack with its settings cleaned against its definition and its
// autoloads as full script ids). Pure.

import { cleanPropValue } from './sdk.ts';
import type { PackMeta, PropMeta } from './types.ts';

/** The file name of a pack's declaration inside its folder. */
export const PACK_FILE = 'pack';

/** The pack a script id declares (`weather/pack` -> `weather`), or null when it is not a pack's `pack.ts`. */
export function packIdOfScript(scriptId: string): string | null {
  const suffix = `/${PACK_FILE}`;
  return scriptId.endsWith(suffix) && scriptId.length > suffix.length ? scriptId.slice(0, -suffix.length) : null;
}

/** The pack a script belongs to (the nearest folder with a pack), given the pack ids; null when none. */
export function packOfScript(scriptId: string, packIds: Iterable<string>): string | null {
  let best: string | null = null;
  for (const id of packIds) if (scriptId.startsWith(`${id}/`) && (best === null || id.length > best.length)) best = id;
  return best;
}

/** One pack as the project stores it. A pack that is not in the file is enabled with its default settings. */
export interface PackState {
  enabled: boolean;
  settings: Record<string, unknown>;
}

/** `project/packs.json`. */
export interface PacksFile {
  version: 1;
  packs: Record<string, PackState>;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** The packs file as read (anything that is not one gives an empty file). */
export function cleanPacksFile(raw: unknown): PacksFile {
  const packs: Record<string, PackState> = {};
  const list = isObject(raw) && isObject(raw.packs) ? raw.packs : {};
  for (const [id, v] of Object.entries(list)) {
    if (!id || !isObject(v)) continue;
    packs[id] = { enabled: v.enabled !== false, settings: isObject(v.settings) ? { ...v.settings } : {} };
  }
  return { version: 1, packs };
}

/** A pack as the game has it (`data/packs.json`). */
export interface GamePack {
  id: string;
  name: string;
  enabled: boolean;
  settings: Record<string, unknown>;
  /** Its autoloads, with full script ids. */
  autoloads: Array<{ name: string; script: string }>;
}

/** The settings of a pack: every declared one, its stored value when that is valid, else its default. */
export function packSettings(defs: readonly PropMeta[], stored: Readonly<Record<string, unknown>>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const def of defs) {
    const v = stored[def.name] === undefined ? undefined : cleanPropValue(def, stored[def.name]);
    out[def.name] = v === undefined ? def.default : v;
  }
  return out;
}

/** An autoload script of a pack as a full id: relative to the pack's folder. */
export const packScriptId = (packId: string, script: string): string => `${packId}/${script.replace(/^\.\//, '')}`;

/** What the game gets: every declared pack (sorted by id) with what the project stores for it. */
export function gamePacks(declared: ReadonlyArray<{ id: string; meta: PackMeta }>, file: PacksFile): GamePack[] {
  return [...declared]
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map(({ id, meta }) => {
      const state = file.packs[id];
      return {
        id,
        name: meta.name || id,
        enabled: state?.enabled !== false,
        settings: packSettings(meta.settings, state?.settings ?? {}),
        autoloads: meta.autoloads.map((a) => ({ name: a.name, script: packScriptId(id, a.script) })),
      };
    });
}

/** The packs of `data/packs.json` (entries that are not packs are left out). */
export function readGamePacks(raw: unknown): GamePack[] {
  const list = isObject(raw) && Array.isArray(raw.packs) ? raw.packs : [];
  const out: GamePack[] = [];
  for (const p of list) {
    if (!isObject(p) || typeof p.id !== 'string' || !p.id) continue;
    const autoloads = Array.isArray(p.autoloads) ? p.autoloads.filter((a): a is { name: string; script: string } => isObject(a) && typeof a.name === 'string' && typeof a.script === 'string') : [];
    out.push({ id: p.id, name: typeof p.name === 'string' ? p.name : p.id, enabled: p.enabled !== false, settings: isObject(p.settings) ? p.settings : {}, autoloads });
  }
  return out;
}

/**
 * The autoloads the game runs: the project's, then the enabled packs' (a name the project or an earlier pack uses is left out,
 * with a problem for each).
 */
export function autoloadsWithPacks(
  project: ReadonlyArray<{ name: string; script: string }>,
  packs: readonly GamePack[],
): { autoloads: Array<{ name: string; script: string }>; problems: string[] } {
  const autoloads = project.map((a) => ({ ...a }));
  const problems: string[] = [];
  const names = new Set(autoloads.map((a) => a.name));
  for (const pack of packs) {
    if (!pack.enabled) continue;
    for (const a of pack.autoloads) {
      if (names.has(a.name)) {
        problems.push(`pack "${pack.id}": the autoload name "${a.name}" is taken; its "${a.script}" does not run`);
        continue;
      }
      names.add(a.name);
      autoloads.push({ ...a });
    }
  }
  return { autoloads, problems };
}
