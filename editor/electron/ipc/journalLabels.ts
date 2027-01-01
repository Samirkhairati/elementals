import { sameJson } from './jsonPatch.js';

/** A file (or an empty folder) before and after a change; null = not there. */
export interface FileChange {
  /** From the project folder, with `/`. */
  path: string;
  before: Buffer | 'folder' | null;
  after: Buffer | 'folder' | null;
}

const stem = (path: string): string => path.slice(path.lastIndexOf('/') + 1).replace(/\.[a-z0-9]+$/i, '');

/** What a file is called in the History panel. */
function nounOf(path: string): { noun: string; name: string } {
  const top = path.split('/')[0];
  const name = stem(path);
  if (top === 'scenes') return { noun: path.startsWith('scenes/maps/') ? 'map' : 'scene', name };
  if (top === 'maps') return { noun: 'map', name };
  if (top === 'graphics') return { noun: 'picture', name };
  if (top === 'tilesets') return { noun: 'tileset', name };
  if (top === 'scripts') return { noun: 'script', name };
  if (top === 'shaders') return { noun: 'shader', name };
  if (top === 'common') return { noun: 'common event', name };
  if (top === 'audio') return { noun: 'sound', name };
  if (top === 'dialogues') return { noun: 'dialogue', name };
  if (top === 'translations') return { noun: 'translation', name };
  if (top === 'resources') return { noun: 'table', name: name.slice(name.lastIndexOf('.') + 1) };
  if (top === 'plugins') return { noun: 'table', name };
  if (path.startsWith('database/characters/')) return { noun: 'sprite', name };
  return { noun: '', name: FILES[path] ?? name };
}

const FILES: Record<string, string> = {
  'tileset-settings.json': 'tileset settings',
  'game-settings.json': 'game settings',
  'looks.json': 'looks',
  'map-groups.json': 'map groups',
  'database.json': 'switches and variables',
  'plugins.json': 'plugins',
  'prefabs.json': 'scenes',
  'autoloads.json': 'autoloads',
  'packs.json': 'script packs',
  'audio.json': 'sound settings',
  'speakers.json': 'speakers',
};

/** What the things of a list are called, by the list's name. */
const LISTS: Record<string, string> = {
  scatter: 'Scatter preset',
  patterns: 'pattern',
  customData: 'custom data layer',
  switches: 'switch',
  variables: 'variable',
  stages: 'stage',
  groups: 'map group',
  profiles: 'time profile',
  presets: 'look preset',
  records: 'record',
  autotiles: 'terrain set',
  prefabs: 'scene',
  themes: 'window theme',
};

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const keyOf = (v: unknown): unknown => (isObject(v) ? (v.id ?? v.name) : v);
const nameOf = (v: unknown): string => (isObject(v) ? String(v.name ?? v.id ?? '') : String(v));
const words = (key: string): string => key.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();

/** The first difference between two JSON values, said as a step: `Delete Scatter preset "Meadow"`; null when it is nothing special. */
export function describeJson(before: unknown, after: unknown): string | null {
  if (!isObject(before) || !isObject(after)) return null;
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const a = before[key];
    const b = after[key];
    if (sameJson(a, b)) continue;
    const list = Array.isArray(a) || Array.isArray(b);
    if (!list) {
      if (isObject(a) && isObject(b)) {
        const inner = describeJson(a, b);
        return inner ?? `Change ${words(key)}`;
      }
      return `Change ${words(key)}`;
    }
    const noun = LISTS[key] ?? words(key).replace(/s$/, '');
    const old = Array.isArray(a) ? a : [];
    const now = Array.isArray(b) ? b : [];
    const gone = old.filter((v) => !now.some((w) => sameJson(keyOf(v), keyOf(w))));
    const made = now.filter((v) => !old.some((w) => sameJson(keyOf(v), keyOf(w))));
    const say = (verb: string, some: unknown[]) => (some.length === 1 ? `${verb} ${noun} "${nameOf(some[0])}"` : `${verb} ${some.length} ${noun}s`);
    if (gone.length > 0 && made.length === 0) return say('Delete', gone);
    if (made.length > 0 && gone.length === 0) return say('Add', made);
    const changed = now.find((v) => old.some((w) => sameJson(keyOf(v), keyOf(w)) && !sameJson(v, w)));
    if (!changed) return `Reorder ${noun}s`;
    const was = old.find((w) => sameJson(keyOf(w), keyOf(changed)));
    if (isObject(was) && isObject(changed) && was.name !== changed.name) return `Rename ${noun} "${nameOf(was)}" to "${nameOf(changed)}"`;
    return `Change ${noun} "${nameOf(changed)}"`;
  }
  return null;
}

const parse = (v: FileChange['before']): unknown => {
  if (!Buffer.isBuffer(v)) return undefined;
  try {
    const value: unknown = JSON.parse(v.toString('utf8'));
    // (what the Scatter presets were called: reading the old name and writing the new one is no change)
    if (!isObject(value) || !('vegetation' in value)) return value;
    const { vegetation, ...rest } = value;
    return { scatter: vegetation, ...rest };
  } catch {
    return undefined;
  }
};

const said = (verb: string, { noun, name }: { noun: string; name: string }): string => (noun ? `${verb} ${noun} "${name}"` : `${verb} ${name}`);

/** What a change of files is called in the History panel. */
export function labelOf(changes: readonly FileChange[]): string {
  const files = changes.filter((c) => c.before !== 'folder' && c.after !== 'folder');
  if (files.length === 0) {
    const [first] = changes;
    return first ? `${first.before === null ? 'Add' : 'Delete'} folder "${stem(first.path)}"` : 'Change';
  }
  const gone = files.filter((c) => c.after === null);
  const made = files.filter((c) => c.before === null);
  const kept = files.filter((c) => c.before !== null && c.after !== null);
  // A tileset is its picture and its data: the picture names it.
  const pick = (list: FileChange[]) => list.find((c) => !c.path.endsWith('.json')) ?? list[0];
  const pictures = (list: FileChange[]) => new Set(list.map((c) => c.path.replace(/\.[a-z0-9]+$/i, ''))).size;
  if (gone.length > 0 && made.length > 0) {
    const from = pick(gone);
    const to = pick(made);
    const moved = stem(from.path) === stem(to.path);
    if (pictures(gone) > 1) return `Move ${pictures(gone)} ${nounOf(from.path).noun || 'file'}s`;
    return moved ? said('Move', nounOf(to.path)) : `${said('Rename', nounOf(from.path))} to "${stem(to.path)}"`;
  }
  const list = gone.length > 0 ? gone : made.length > 0 ? made : kept;
  const verb = gone.length > 0 ? 'Delete' : made.length > 0 ? 'Add' : 'Change';
  const n = pictures(list);
  if (n > 1 && kept.length !== files.length) return `${verb} ${n} ${nounOf(list[0].path).noun || 'file'}s`;
  const main = pick(list);
  if (verb !== 'Change') return said(verb, nounOf(main.path));
  const what = describeJson(parse(main.before), parse(main.after));
  const where = nounOf(main.path);
  const label = what === null ? said('Change', where) : where.noun ? `${what} (${where.noun} ${where.name})` : what;
  return n > 1 ? `${label} and ${n - 1} more` : label;
}
