import fs from 'fs';
import path from 'path';
import { atomicWriteFileSync } from './atomicWrite.js';
import { AUDIO_EXTENSIONS, AUDIO_FILE } from './audioStore.js';
import { applyChange, JsonConflict } from './jsonPatch.js';
import { labelOf, type FileChange } from './journalLabels.js';
import { DIALOGUES_DIR, SPEAKERS_FILE, TRANSLATIONS_DIR } from './textStore.js';

/**
 * The undo history of everything the editor writes into the project folder (docs/editor-undo.md). Each call that changes files is
 * wrapped: the files it may touch are read before and after, and what differs is one step that can be taken back and done again,
 * whatever it was (a deleted picture, a renamed scene, a game setting). It lives in memory, for as long as the editor runs.
 *
 * The open maps and scenes have a history of their own in the editor (lib/history.ts), so their autosaves are not recorded.
 */

export interface JournalStep {
  id: number;
  /** When it was made (ms). */
  at: number;
  label: string;
  /** Taken back, and can be done again. */
  undone: boolean;
}

interface Entry extends JournalStep {
  changes: FileChange[];
  /** The label was given (a group); else it is worked out from the files. */
  named: boolean;
  /** The last write that went into it. */
  touched: number;
  channel: string;
  bytes: number;
}

type Content = Buffer | 'folder';
type Snapshot = Map<string, Content>;

/** How many steps are kept, and how much memory they may take. */
export const MAX_STEPS = 200;
const MAX_BYTES = 256 * 1024 * 1024;
/** Saves of the same file this soon after each other are one step (typing a name, a slider). */
const SAME_FILE_MS = 1500;
/** Writes this soon after each other belong to one action (a map group's levels, then the group itself). */
const SAME_ACTION_MS = 150;
/** A group that was never closed (the window was reloaded half way) ends by itself. */
const GROUP_LIMIT_MS = 10 * 60_000;

const skipped = (name: string): boolean => name === '.DS_Store' || name.endsWith('.tmp');
const same = (a: Content | null, b: Content | null): boolean => a === b || (Buffer.isBuffer(a) && Buffer.isBuffer(b) && a.equals(b));

export class Journal {
  private entries: Entry[] = [];
  private nextId = 1;
  private group: { label: string; until: number; entry: Entry | null; depth: number } | null = null;

  constructor(
    private readonly root: string,
    private readonly now: () => number = Date.now,
  ) {}

  steps(): JournalStep[] {
    return this.entries.map(({ id, at, label, undone }) => ({ id, at, label, undone }));
  }

  /** Everything until `endGroup` is one step called `label` ('' = named by what changed). */
  beginGroup(label: string): void {
    if (this.group && this.now() <= this.group.until) this.group.depth++; // (a bulk import inside a bigger action)
    else this.group = { label, until: this.now() + GROUP_LIMIT_MS, entry: null, depth: 1 };
  }

  endGroup(): void {
    if (this.group && --this.group.depth <= 0) this.group = null;
  }

  /** Runs `write` and records what it changed of `paths` (files or folders, from the project folder). Only what it does right away counts. */
  record<T>(channel: string, paths: readonly string[], write: () => T): T {
    const before = this.read(paths);
    const result = write();
    const after = this.read(paths);
    const changes: FileChange[] = [];
    for (const p of new Set([...before.keys(), ...after.keys()])) {
      const a = before.get(p) ?? null;
      const b = after.get(p) ?? null;
      if (!same(a, b)) changes.push({ path: p, before: a, after: b });
    }
    if (changes.length > 0) this.add(channel, changes);
    return result;
  }

  private add(channel: string, changes: FileChange[]): void {
    const now = this.now();
    if (this.group && now > this.group.until) this.group = null;
    const last = this.entries[this.entries.length - 1];
    const open = last && !last.undone ? last : null;
    let into: Entry | null = null;
    if (this.group) into = this.group.entry;
    else if (open && !open.named) {
      const sameFiles = open.channel === channel && changes.every((c) => open.changes.some((o) => o.path === c.path && o.before !== null && o.after !== null));
      if (now - open.touched < SAME_ACTION_MS) into = open;
      // Another thing of the same file is a step of its own: the label says which thing it is.
      else if (sameFiles && now - open.touched < SAME_FILE_MS && labelOf(changes) === open.label) into = open;
    }
    if (!into) {
      // A new change: what was taken back before it cannot be done again.
      this.entries = this.entries.filter((e) => !e.undone);
      into = { id: this.nextId++, at: now, label: '', undone: false, changes: [], named: !!this.group?.label, touched: now, channel, bytes: 0 };
      this.entries.push(into);
      if (this.group) this.group.entry = into;
    }
    for (const c of changes) {
      const known = into.changes.find((o) => o.path === c.path);
      if (known) known.after = c.after;
      else into.changes.push({ ...c });
    }
    into.changes = into.changes.filter((c) => !same(c.before, c.after));
    into.touched = now;
    into.label = this.group?.label || (into.named ? into.label : labelOf(into.changes));
    into.bytes = into.changes.reduce((n, c) => n + (Buffer.isBuffer(c.before) ? c.before.length : 0) + (Buffer.isBuffer(c.after) ? c.after.length : 0), 0);
    if (into.changes.length === 0) this.entries = this.entries.filter((e) => e !== into);
    this.trim();
  }

  private trim(): void {
    let total = this.entries.reduce((n, e) => n + e.bytes, 0);
    while (this.entries.length > 1 && (this.entries.length > MAX_STEPS || total > MAX_BYTES)) total -= this.entries.shift()!.bytes;
  }

  /** Takes a step back (`undo`) or does it again. Without `id`: the last one made, or the first one taken back. Throws when it cannot. */
  move(undo: boolean, id?: number): { step: JournalStep; paths: string[] } {
    const list = this.entries.filter((e) => e.undone !== undo);
    const entry = id !== undefined ? list.find((e) => e.id === id) : undo ? list[list.length - 1] : list[0];
    if (!entry) throw new Error(undo ? 'There is nothing to undo' : 'There is nothing to redo');
    this.group = null;
    this.write(entry.changes.map((c) => ({ path: c.path, before: undo ? c.after : c.before, after: undo ? c.before : c.after })), undo ? 'undone' : 'redone', entry.label);
    entry.undone = undo;
    const { at, label, undone } = entry;
    return { step: { id: entry.id, at, label, undone }, paths: entry.changes.map((c) => c.path) };
  }

  /** Brings the files from `before` to `after`; a JSON file changed since keeps its other changes. All or nothing. */
  private write(changes: FileChange[], what: string, label: string): void {
    const now = this.read(changes.map((c) => c.path), false);
    const todo = changes.map((c) => {
      const current = now.get(c.path) ?? null;
      if (same(current, c.before) || same(current, c.after)) return c;
      if (Buffer.isBuffer(current) && Buffer.isBuffer(c.before) && Buffer.isBuffer(c.after) && c.path.endsWith('.json')) {
        try {
          const json = (b: Buffer): unknown => JSON.parse(b.toString('utf8'));
          return { ...c, after: Buffer.from(JSON.stringify(applyChange(json(current), json(c.before), json(c.after)), null, 2)) };
        } catch (e) {
          if (!(e instanceof JsonConflict) && !(e instanceof SyntaxError)) throw e;
        }
      }
      throw new Error(`"${label}" cannot be ${what}: ${c.path} was changed since`);
    });
    const abs = (p: string): string => path.join(this.root, ...p.split('/'));
    const short = [...todo].sort((a, b) => a.path.length - b.path.length);
    for (const c of short) if (c.after === 'folder') fs.mkdirSync(abs(c.path), { recursive: true });
    for (const c of short) {
      if (!Buffer.isBuffer(c.after)) continue;
      fs.mkdirSync(path.dirname(abs(c.path)), { recursive: true });
      atomicWriteFileSync(abs(c.path), c.after);
    }
    for (const c of short) if (c.after === null && c.before !== 'folder') fs.rmSync(abs(c.path), { force: true });
    for (const c of [...short].reverse()) {
      if (c.after !== null || c.before !== 'folder') continue;
      // (a folder that holds something new stays)
      if (fs.existsSync(abs(c.path)) && fs.readdirSync(abs(c.path)).filter((n) => !skipped(n)).length === 0) fs.rmSync(abs(c.path), { recursive: true });
    }
  }

  /** The files and folders at `paths`, folders with everything in them (`deep`). */
  private read(paths: readonly string[], deep = true): Snapshot {
    const out: Snapshot = new Map();
    const visit = (rel: string): void => {
      const abs = path.join(this.root, ...rel.split('/'));
      const stat = fs.lstatSync(abs, { throwIfNoEntry: false });
      if (!stat || stat.isSymbolicLink()) return;
      if (stat.isFile()) out.set(rel, fs.readFileSync(abs));
      else if (stat.isDirectory()) {
        out.set(rel, 'folder');
        if (deep) for (const name of fs.readdirSync(abs)) if (!skipped(name)) visit(`${rel}/${name}`);
      }
    };
    for (const p of paths) visit(p);
    return out;
  }
}

const up = (id: string): string => (id.includes('/') ? id.slice(0, id.lastIndexOf('/')) : '');
const join = (...parts: (string | null | undefined)[]): string => parts.filter(Boolean).join('/');
const leaf = (id: string): string => id.slice(id.lastIndexOf('/') + 1);

const TILESETS = (): string[] => ['tilesets'];
/** What a tileset's file says about its tiles (saved after every stroke of its editor, so only it is read). */
const TILESET_DATA = (folder: string | null, file: string): string[] => [join('tilesets', folder, `${file.replace(/\.png$/i, '')}.json`)];
const MAPS = (): string[] => ['maps'];
const CHARACTERS = (): string[] => ['database/characters'];
const SCRIPTS = (): string[] => ['scripts'];
const SHADERS = (): string[] => ['shaders'];
const COMMON = (): string[] => ['common'];
/** A sound has a file per format. */
const soundFiles = (id: string): string[] => AUDIO_EXTENSIONS.map((ext) => `audio/${id}.${ext}`);

/**
 * The files (or whole folders, where they are small) each channel may change, from its arguments. A channel that writes into the
 * project and is not here is caught by a test (journal.test.ts).
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const TOUCHES: Record<string, (...args: any[]) => string[]> = {
  'import-tileset': TILESETS,
  'create-folder': TILESETS,
  'rename-folder': TILESETS,
  'rename-tileset': TILESETS,
  'move-tileset': TILESETS,
  'delete-folder': TILESETS,
  'save-tileset-autotiles': TILESET_DATA,
  'save-tileset-meta': TILESET_DATA,
  'rename-tileset-file': TILESETS,
  'delete-tileset': TILESETS,
  'move-tileset-folder': TILESETS,
  'save-tileset-settings': () => ['tileset-settings.json'],
  'create-map': MAPS,
  'save-map': MAPS,
  'delete-map': MAPS,
  'create-map-folder': MAPS,
  'delete-map-folder': MAPS,
  'rename-map-folder': MAPS,
  'rename-map': MAPS,
  'move-map': MAPS,
  'save-character': CHARACTERS,
  'rename-character': CHARACTERS,
  'delete-character': CHARACTERS,
  'create-character-folder': CHARACTERS,
  'rename-character-folder': CHARACTERS,
  'move-character-folder': CHARACTERS,
  'delete-character-folder': CHARACTERS,
  'import-graphic': (_source: string, id: string) => [join('graphics', id)],
  'replace-graphic': (_source: string, id: string) => [join('graphics', id)],
  'rename-graphic': (id: string, to: string) => [join('graphics', id), join('graphics', to)],
  'delete-graphic': (id: string) => [join('graphics', id)],
  'create-graphic-folder': (parent: string | null, name: string) => [join('graphics', parent, name)],
  'rename-graphic-folder': (id: string, name: string) => [join('graphics', id), join('graphics', up(id), name)],
  'move-graphic-folder': (id: string, parent: string | null) => [join('graphics', id), join('graphics', parent, leaf(id))],
  'delete-graphic-folder': (id: string) => [join('graphics', id)],
  'save-database': () => ['database.json'],
  'save-game-settings': () => ['game-settings.json'],
  'save-looks': () => ['looks.json'],
  'save-shader': SHADERS,
  'delete-shader': SHADERS,
  'rename-shader': SHADERS,
  'save-map-groups': () => ['map-groups.json'],
  'save-plugin-project': () => ['plugins.json'],
  'save-plugin-collection': (plugin: string) => [join('plugins', plugin)],
  'save-prefabs': () => ['prefabs.json'],
  'save-script': SCRIPTS,
  'create-script': SCRIPTS,
  'delete-script': SCRIPTS,
  'rename-script': SCRIPTS,
  'create-script-folder': SCRIPTS,
  'rename-script-folder': SCRIPTS,
  'delete-script-folder': SCRIPTS,
  'save-autoloads': () => ['autoloads.json'],
  'save-packs': () => ['packs.json'],
  'save-resource': () => ['resources'],
  'save-scene': (id: string) => [`scenes/${id}.json`],
  'delete-scene': (id: string) => [`scenes/${id}.json`],
  'rename-scene': (from: string, to: string) => [`scenes/${from}.json`, `scenes/${to}.json`],
  'import-audio': (_source: string, id: string) => soundFiles(id),
  'replace-audio': (_source: string, id: string) => soundFiles(id),
  'rename-audio': (id: string, to: string) => [...soundFiles(id), ...soundFiles(to)],
  'delete-audio': (id: string) => soundFiles(id),
  'create-audio-folder': (parent: string | null, name: string) => [join('audio', parent, name)],
  'rename-audio-folder': (id: string, name: string) => [join('audio', id), join('audio', up(id), name)],
  'move-audio-folder': (id: string, parent: string | null) => [join('audio', id), join('audio', parent, leaf(id))],
  'delete-audio-folder': (id: string) => [join('audio', id)],
  'save-audio-settings': () => [AUDIO_FILE],
  'save-dialogue': (dialogue: { id?: unknown } | null) => [`${DIALOGUES_DIR}/${String(dialogue?.id)}.json`],
  'delete-dialogue': (id: string) => [`${DIALOGUES_DIR}/${id}.json`],
  'save-speakers': () => [SPEAKERS_FILE],
  'save-translations': (language: string) => [`${TRANSLATIONS_DIR}/${language}.json`],
  'save-common-event': COMMON,
  'delete-common-event': COMMON,
};

/** Channels whose last argument `true` says the editor keeps the step itself (the autosave of an open map or scene): where it is. */
const QUIET: Record<string, number> = { 'save-map': 3, 'save-scene': 2 };

/** The same channel, recorded in the journal. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function journaled<F extends (...args: any[]) => unknown>(journal: Journal, channel: string, fn: F): F {
  const touches = TOUCHES[channel];
  if (!touches) return fn;
  return ((...args: unknown[]) => {
    if (channel in QUIET && args[QUIET[channel]] === true) return fn(...args);
    // (arguments a store refuses name no file: the store says what is wrong)
    const paths = args.some((a) => typeof a === 'string' && a.split('/').includes('..')) ? [] : touches(...args).filter(Boolean);
    return journal.record(channel, paths, () => fn(...args));
  }) as F;
}
