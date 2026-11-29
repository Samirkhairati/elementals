import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  createScriptFolder,
  deleteScript,
  deleteScriptFolder,
  getAutoloads,
  isValidScriptId,
  getPacks,
  savePacks,
  validatePacks,
  listResources,
  listScripts,
  renameScript,
  renameScriptFolder,
  saveAutoloads,
  saveResource,
  saveScript,
  scriptPath,
  validateAutoloads,
} from './scriptStore';

const dirs: string[] = [];
const tmp = () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'script-store-'));
  dirs.push(d);
  return d;
};
afterEach(() => {
  while (dirs.length) fs.rmSync(dirs.pop()!, { recursive: true, force: true });
});

describe('scriptStore scripts', () => {
  it('lists, saves, renames, moves and deletes scripts with their folders', () => {
    const dir = tmp();
    expect(listScripts(dir)).toEqual({ scripts: [], folders: [] });
    saveScript(dir, 'demo/elevator', 'export default 1');
    saveScript(dir, 'top', 'export default 2');
    createScriptFolder(dir, 'empty/inner');
    fs.writeFileSync(path.join(dir, 'scripts', 'tsconfig.json'), '{}');
    fs.writeFileSync(path.join(dir, 'scripts', 'types.d.ts'), '');
    const listed = listScripts(dir);
    expect(listed.scripts.map((s) => s.id)).toEqual(['demo/elevator', 'top']);
    expect(listed.folders).toEqual(['demo', 'empty', 'empty/inner']);

    renameScript(dir, 'top', 'demo/top');
    expect(listScripts(dir).scripts.map((s) => s.id)).toEqual(['demo/elevator', 'demo/top']);
    expect(() => renameScript(dir, 'demo/top', 'demo/elevator')).toThrow(/already exists/);
    expect(() => renameScript(dir, 'nope', 'x')).toThrow(/does not exist/);

    renameScriptFolder(dir, 'demo', 'lab');
    expect(listScripts(dir).scripts.map((s) => s.id)).toEqual(['lab/elevator', 'lab/top']);
    expect(() => renameScriptFolder(dir, 'lab', 'lab/inside')).toThrow(/into itself/);

    deleteScript(dir, 'lab/top');
    expect(() => scriptPath(dir, 'lab/top')).toThrow(/does not exist/);
    deleteScriptFolder(dir, 'lab');
    expect(listScripts(dir).scripts).toEqual([]);
  });

  it('packs.json: saved when valid, refused otherwise, null when missing', () => {
    const dir = tmp();
    expect(getPacks(dir)).toEqual({ packs: null });
    const file = { version: 1, packs: { weather: { enabled: false, settings: { rain: 1 } } } };
    savePacks(dir, file);
    expect(getPacks(dir)).toEqual({ packs: file });
    expect(validatePacks({ packs: { '../x': {}, a: { enabled: 'yes' }, b: { settings: [] }, c: 3 } })).toEqual([
      '"../x" is not a pack id (a folder of project/scripts)',
      'pack "a": enabled must be true or false',
      'pack "b": settings must be an object',
      'pack "c" must be an object',
    ]);
    expect(() => savePacks(dir, { packs: 3 })).toThrow(/Invalid packs/);
  });

  it('a test of the scripts (<name>.test.ts) is listed and saved like a script', () => {
    const dir = tmp();
    saveScript(dir, 'demo/door', 'x', true);
    saveScript(dir, 'demo/door.test', 't', true);
    expect(listScripts(dir).scripts.map((s) => s.id)).toEqual(['demo/door', 'demo/door.test']);
    expect(fs.existsSync(path.join(dir, 'scripts', 'demo', 'door.test.ts'))).toBe(true);
  });

  it('refuses to overwrite on create and to leave the project', () => {
    const dir = tmp();
    saveScript(dir, 'a', 'x', true);
    expect(() => saveScript(dir, 'a', 'y', true)).toThrow(/already exists/);
    saveScript(dir, 'a', 'y');
    expect(listScripts(dir).scripts[0].source).toBe('y');
    for (const bad of ['../x', '/etc/passwd', 'a//b', '.hidden', 'a b', 'a/../b', '']) {
      expect(isValidScriptId(bad), bad).toBe(false);
      expect(() => saveScript(dir, bad, 'x'), bad).toThrow();
    }
    expect(() => deleteScriptFolder(dir, '..')).toThrow();
  });
});

describe('scriptStore autoloads and resources', () => {
  it('stores autoloads and refuses malformed ones', () => {
    const dir = tmp();
    expect(getAutoloads(dir)).toEqual({ autoloads: null });
    saveAutoloads(dir, { autoloads: [{ name: 'clock', script: 'autoload/clock' }] });
    expect(getAutoloads(dir).autoloads).toEqual({ autoloads: [{ name: 'clock', script: 'autoload/clock' }] });
    expect(validateAutoloads({ autoloads: [{ name: 'a', script: 'x' }, { name: 'a', script: 'y' }] })).toEqual(['autoload name "a" is used twice']);
    expect(() => saveAutoloads(dir, { autoloads: [{ name: 'bad name', script: 'x' }] })).toThrow(/name/);
    expect(() => saveAutoloads(dir, { autoloads: [{ name: 'a', script: '../x' }] })).toThrow(/script/);
  });

  it('stores resource tables by id', () => {
    const dir = tmp();
    saveResource(dir, 'demo.quests', { version: 1, records: [{ id: 'a', name: 'A' }] });
    expect(listResources(dir).resources).toEqual({ 'demo.quests': { version: 1, records: [{ id: 'a', name: 'A' }] } });
    expect(() => saveResource(dir, 'demo.quests', { records: [{ id: 'a' }, { id: 'a' }] })).toThrow(/twice/);
    expect(() => saveResource(dir, '../x', { records: [] })).toThrow(/Invalid resource id/);
    expect(() => saveResource(dir, 'noNamespace', { records: [] })).toThrow(/Invalid resource id/);
  });
});
