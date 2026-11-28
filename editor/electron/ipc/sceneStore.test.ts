import fs from 'fs';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { makeTempDirTracker } from '../__testutils__/helpers';
import { assertSceneId, deleteScene, listScenes, readScene, renameScene, saveScene, validateScene } from './sceneStore';

const tmp = makeTempDirTracker();
let dir: string;
beforeEach(() => {
  dir = path.join(tmp.create(), 'scenes');
});
afterEach(() => tmp.cleanup());

const lamp = { schemaVersion: 12, kind: 'node', root: { id: 'lamp', type: 'group', name: 'Lamp', children: [] } };

describe('sceneStore', () => {
  it('a project without scenes lists none and writes nothing', () => {
    expect(listScenes(dir)).toEqual({ scenes: [], warnings: [] });
    expect(readScene(dir, 'lamp')).toEqual({ scene: null });
    expect(fs.existsSync(dir)).toBe(false);
  });

  it('saves into folders, lists recursively by id and reads back', () => {
    saveScene(dir, 'props/lamp', lamp);
    saveScene(dir, 'sign', lamp);
    expect(JSON.parse(fs.readFileSync(path.join(dir, 'props', 'lamp.json'), 'utf8'))).toEqual(lamp);
    expect(listScenes(dir).scenes.map((s) => s.id).sort()).toEqual(['props/lamp', 'sign']);
    expect(readScene(dir, 'props/lamp')).toEqual({ scene: lamp });
  });

  it('renames and moves a scene, tidies the emptied folder and refuses a taken name', () => {
    saveScene(dir, 'props/lamp', lamp);
    saveScene(dir, 'sign', lamp);
    renameScene(dir, 'props/lamp', 'lights/street-lamp');
    expect(listScenes(dir).scenes.map((s) => s.id).sort()).toEqual(['lights/street-lamp', 'sign']);
    expect(fs.existsSync(path.join(dir, 'props'))).toBe(false);
    expect(() => renameScene(dir, 'sign', 'lights/street-lamp')).toThrow(/already exists/);
    expect(() => renameScene(dir, 'nope', 'x')).toThrow(/does not exist/);
  });

  it('deletes a scene and its emptied folders but never the scenes root', () => {
    saveScene(dir, 'a/b/c', lamp);
    deleteScene(dir, 'a/b/c');
    expect(fs.existsSync(path.join(dir, 'a'))).toBe(false);
    expect(fs.existsSync(dir)).toBe(true);
    expect(() => deleteScene(dir, 'a/b/c')).toThrow(/does not exist/);
  });

  it('refuses unsafe ids and malformed scenes', () => {
    for (const bad of ['', '../x', 'a/../../x', '/abs', 'a//b', '.hidden', 'x\0y']) expect(() => assertSceneId(bad)).toThrow(/Invalid scene id/);
    expect(() => saveScene(dir, '../escape', lamp)).toThrow(/Invalid scene id/);
    expect(validateScene(lamp)).toEqual([]);
    expect(validateScene(null)).toHaveLength(1);
    expect(validateScene({ kind: 'node' })).toEqual(['a scene needs a root node']);
    expect(() => saveScene(dir, 'x', { kind: 'node' })).toThrow(/Invalid scene/);
    expect(fs.existsSync(dir)).toBe(false);
  });

  it('reports a broken file as a warning and still lists the others', () => {
    saveScene(dir, 'good', lamp);
    fs.writeFileSync(path.join(dir, 'broken.json'), '{ nope');
    const { scenes, warnings } = listScenes(dir);
    expect(scenes.map((s) => s.id)).toEqual(['good']);
    expect(warnings).toHaveLength(1);
  });
});
