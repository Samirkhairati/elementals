import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import { getPluginProject, listPluginCollections, savePluginCollection, savePluginProject, validatePluginProject } from './pluginStore';

const dirs: string[] = [];
const tmp = () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'plugin-store-'));
  dirs.push(d);
  return d;
};
afterEach(() => {
  while (dirs.length) fs.rmSync(dirs.pop()!, { recursive: true, force: true });
});

describe('pluginStore', () => {
  it('has no plugins.json until one is saved, then reads it back', () => {
    const dir = tmp();
    expect(getPluginProject(dir)).toEqual({ project: null });
    savePluginProject(dir, { version: 1, enabled: ['creatures'], settings: { creatures: { partySize: 6, wild: true } } });
    expect(getPluginProject(dir).project).toEqual({ version: 1, enabled: ['creatures'], settings: { creatures: { partySize: 6, wild: true } } });
  });

  it('refuses malformed plugin files', () => {
    expect(validatePluginProject([])).not.toEqual([]);
    expect(validatePluginProject({ enabled: ['Bad Id'] })).not.toEqual([]);
    expect(validatePluginProject({ enabled: [], settings: { a: { b: 'text' } } })).toEqual(['settings.a.b must be a number or true/false']);
    expect(() => savePluginProject(tmp(), { enabled: 'creatures' })).toThrow(/enabled/);
  });

  it('saves and lists collection files by plugin and collection id', () => {
    const dir = tmp();
    savePluginCollection(dir, 'creatures', 'species', { version: 1, records: [{ id: 'a', name: 'A' }] });
    fs.writeFileSync(path.join(dir, 'plugins', 'creatures', 'broken.json'), '{');
    fs.writeFileSync(path.join(dir, 'plugins', 'creatures', 'notes.txt'), 'x');
    const { collections, warnings } = listPluginCollections(dir);
    expect(collections).toEqual({ 'creatures.species': { version: 1, records: [{ id: 'a', name: 'A' }] } });
    expect(warnings.map((w) => w.file)).toEqual(['plugins/creatures/broken.json']);
  });

  it('keeps collection files inside the project and their ids unique', () => {
    const dir = tmp();
    expect(() => savePluginCollection(dir, '../evil', 'species', { records: [] })).toThrow(/plugin id/);
    expect(() => savePluginCollection(dir, 'creatures', 'a/b', { records: [] })).toThrow(/collection id/);
    expect(() => savePluginCollection(dir, 'creatures', 'species', { records: [{ id: 'x' }, { id: 'x' }] })).toThrow(/twice/);
    expect(() => savePluginCollection(dir, 'creatures', 'species', { records: [{ name: 'no id' }] })).toThrow(/needs an id/);
  });
});
