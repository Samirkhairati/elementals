import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Journal, TOUCHES } from './journal';
import { createProjectChannels, type ChannelFn } from './projectApi';

let root: string;
let now = 0;
const file = (p: string) => path.join(root, ...p.split('/'));
const write = (p: string, v: unknown) => {
  fs.mkdirSync(path.dirname(file(p)), { recursive: true });
  fs.writeFileSync(file(p), typeof v === 'string' ? v : JSON.stringify(v, null, 2));
};
const read = (p: string): unknown => JSON.parse(fs.readFileSync(file(p), 'utf8'));

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'journal-'));
  now = 1000;
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

describe('Journal', () => {
  const settings = (scatter: unknown[]) => ({ customData: [], patterns: [], scatter });
  const meadow = { id: 'm', name: 'Meadow' };
  const save = (journal: Journal, v: unknown) => journal.record('save-tileset-settings', ['tileset-settings.json'], () => write('tileset-settings.json', v));
  const later = (ms = 5000) => (now += ms);

  it('brings a deleted preset back and deletes it again, and says what it was', () => {
    write('tileset-settings.json', settings([meadow]));
    const journal = new Journal(root, () => now);
    save(journal, settings([]));
    expect(journal.steps()).toMatchObject([{ label: 'Delete Scatter preset "Meadow"', undone: false }]);
    expect(journal.move(true).paths).toEqual(['tileset-settings.json']);
    expect(read('tileset-settings.json')).toEqual(settings([meadow]));
    expect(journal.steps()[0].undone).toBe(true);
    journal.move(false);
    expect(read('tileset-settings.json')).toEqual(settings([]));
  });

  it('the presets saved under their old name are the same presets', () => {
    write('tileset-settings.json', { customData: [], patterns: [], vegetation: [meadow, { id: 'p', name: 'Pines' }] });
    const journal = new Journal(root, () => now);
    save(journal, settings([{ id: 'p', name: 'Pines' }]));
    expect(journal.steps()[0].label).toBe('Delete Scatter preset "Meadow"');
  });

  it('keeps what was changed since in the same file', () => {
    write('tileset-settings.json', settings([meadow]));
    const journal = new Journal(root, () => now);
    save(journal, settings([]));
    write('tileset-settings.json', { ...settings([{ id: 'p', name: 'Pines' }]), patterns: [{ id: 'x' }] });
    journal.move(true);
    expect(read('tileset-settings.json')).toEqual({ customData: [], patterns: [{ id: 'x' }], scatter: [meadow, { id: 'p', name: 'Pines' }] });
  });

  it('refuses, and writes nothing, when the thing itself was changed since', () => {
    write('a.json', { n: 1 });
    const journal = new Journal(root, () => now);
    journal.record('x', ['a.json', 'b.json'], () => (write('a.json', { n: 2 }), write('b.json', { n: 2 })));
    write('b.json', { n: 3 });
    expect(() => journal.move(true)).toThrow(/b\.json was changed since/);
    expect(read('a.json')).toEqual({ n: 2 });
  });

  it('a folder with everything in it comes back, and a new one goes when it is empty', () => {
    write('graphics/trees/big/oak.png', 'oak');
    write('graphics/trees/pine.png', 'pine');
    const journal = new Journal(root, () => now);
    journal.record('delete-graphic-folder', ['graphics/trees'], () => fs.rmSync(file('graphics/trees'), { recursive: true }));
    expect(journal.steps()[0].label).toBe('Delete 2 pictures');
    journal.move(true);
    expect(fs.readFileSync(file('graphics/trees/big/oak.png'), 'utf8')).toBe('oak');
    later();
    journal.record('create-graphic-folder', ['graphics/rocks'], () => fs.mkdirSync(file('graphics/rocks')));
    expect(journal.steps().map((s) => s.label)).toEqual(['Add folder "rocks"']);
    journal.move(true);
    expect(fs.existsSync(file('graphics/rocks'))).toBe(false);
  });

  it('typing in one file is one step, another thing or a pause starts the next', () => {
    write('database.json', { switches: [{ id: 's', name: 'Door' }], variables: [{ id: 'v', name: 'Gold', initial: 0 }] });
    const journal = new Journal(root, () => now);
    const db = (name: string, initial = 0) => journal.record('save-database', ['database.json'], () => write('database.json', { switches: [{ id: 's', name: 'Door' }], variables: [{ id: 'v', name, initial }] }));
    db('Gold', 1);
    later(400);
    db('Gold', 12);
    later(400);
    db('Coins', 12);
    later(5000);
    db('Coins', 5);
    expect(journal.steps().map((s) => s.label)).toEqual(['Change variable "Gold"', 'Rename variable "Gold" to "Coins"', 'Change variable "Coins"']);
    journal.move(true);
    journal.move(true);
    journal.move(true);
    expect(read('database.json')).toMatchObject({ variables: [{ name: 'Gold', initial: 0 }] });
  });

  it('a group is one step, also with a group inside it', () => {
    write('scenes/a.json', { kind: 'node', g: 'old.png' });
    write('graphics/old.png', 'x');
    const journal = new Journal(root, () => now);
    journal.beginGroup('Move old');
    journal.record('rename-graphic', ['graphics/old.png', 'graphics/new.png'], () => fs.renameSync(file('graphics/old.png'), file('graphics/new.png')));
    journal.beginGroup('');
    later(3000);
    journal.endGroup();
    journal.record('save-scene', ['scenes/a.json'], () => write('scenes/a.json', { kind: 'node', g: 'new.png' }));
    journal.endGroup();
    expect(journal.steps()).toMatchObject([{ label: 'Move old' }]);
    journal.move(true);
    expect(read('scenes/a.json')).toMatchObject({ g: 'old.png' });
    expect(fs.existsSync(file('graphics/old.png'))).toBe(true);
    expect(fs.existsSync(file('graphics/new.png'))).toBe(false);
  });

  it('a new change drops what was undone', () => {
    write('a.json', { n: 1 });
    const journal = new Journal(root, () => now);
    const set = (n: number) => journal.record('x', ['a.json'], () => write('a.json', { n }));
    set(2);
    journal.move(true);
    later();
    set(5);
    expect(journal.steps()).toHaveLength(1);
    expect(() => journal.move(false)).toThrow(/nothing to redo/);
  });
});

describe('the project channels', () => {
  const channels = () => createProjectChannels(root) as Record<string, ChannelFn>;
  const scene = { schemaVersion: 13, kind: 'node', root: { id: 'r', type: 'group', name: 'Camp', children: [] } };

  it('undo a deleted scene', async () => {
    const c = channels();
    write('scenes/camp.json', scene);
    await c['delete-scene']('camp');
    expect(fs.existsSync(file('scenes/camp.json'))).toBe(false);
    expect(await c['undo-change'](null)).toMatchObject({ success: true, paths: ['scenes/camp.json'], step: { label: 'Delete scene "camp"' } });
    expect(read('scenes/camp.json')).toEqual(scene);
    expect(await c['redo-change']()).toMatchObject({ success: true });
    expect(fs.existsSync(file('scenes/camp.json'))).toBe(false);
  });

  it('leave the autosave of an open scene to the editor', async () => {
    const c = channels();
    await c['save-scene']('camp', scene, true);
    expect(await c['get-history']()).toEqual({ success: true, steps: [] });
    await c['save-scene']('camp', { ...scene, description: 'x' });
    expect(await c['get-history']()).toMatchObject({ steps: [{ label: expect.stringContaining('camp') }] });
  });

  it('say so when there is nothing to undo, and never leave the project folder', async () => {
    const c = channels();
    expect(await c['undo-change']()).toMatchObject({ success: false, error: 'There is nothing to undo' });
    expect(await c['delete-graphic']('../secret.png')).toMatchObject({ success: false });
    expect(await c['get-history']()).toMatchObject({ steps: [] });
  });

  it('undo a deleted sound with all its formats, and what was written for the player', async () => {
    const c = channels();
    write('audio/sfx/door.ogg', 'ogg');
    write('audio/sfx/door.mp3', 'mp3');
    await c['delete-audio']('sfx/door');
    expect(fs.existsSync(file('audio/sfx/door.ogg'))).toBe(false);
    expect(await c['undo-change'](null)).toMatchObject({ success: true, step: { label: 'Delete sound "door"' } });
    expect([fs.existsSync(file('audio/sfx/door.ogg')), fs.existsSync(file('audio/sfx/door.mp3'))]).toEqual([true, true]);
    await c['save-dialogue']({ id: 'hello', name: 'Hello', lines: [], choices: [] });
    expect(await c['undo-change'](null)).toMatchObject({ success: true, step: { label: 'Add dialogue "hello"' } });
    expect(fs.existsSync(file('dialogues/hello.json'))).toBe(false);
  });

  it('all are recorded: every channel that is not known to only read or export', () => {
    const readOnly = /^(get-|list-|read-|begin-|end-|undo-|redo-|sync-|export-)/;
    const missing = Object.keys(channels()).filter((k) => !readOnly.test(k) && !(k in TOUCHES));
    expect(missing).toEqual([]);
    expect(Object.keys(TOUCHES).filter((k) => !(k in channels()))).toEqual([]);
  });
});
