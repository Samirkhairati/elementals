import fs from 'fs';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { makeTempDirTracker } from '../__testutils__/helpers';
import { getMapGroups, saveMapGroups, validateMapGroups } from './mapGroupStore';

const tmp = makeTempDirTracker();
let dir: string;
beforeEach(() => {
  dir = tmp.create();
});
afterEach(() => tmp.cleanup());

describe('mapGroupStore', () => {
  it('a project without groups has none (nothing is written)', () => {
    expect(getMapGroups(dir)).toEqual({ groups: null });
    expect(fs.readdirSync(dir)).toEqual([]);
  });

  it('saves and reads them back', () => {
    const groups = { version: 1, groups: [{ id: 'overworld', name: 'Overworld' }] };
    saveMapGroups(dir, groups);
    expect(JSON.parse(fs.readFileSync(path.join(dir, 'map-groups.json'), 'utf8'))).toEqual(groups);
    expect(getMapGroups(dir)).toEqual({ groups });
  });

  it('refuses bad ids, the same id twice and groups without a name', () => {
    expect(validateMapGroups({ groups: [{ id: 'a', name: 'A' }] })).toEqual([]);
    expect(validateMapGroups({ groups: [{ id: 'Bad Id', name: 'x' }] })).toHaveLength(1);
    expect(validateMapGroups({ groups: [{ id: 'a', name: 'A' }, { id: 'a', name: 'B' }] })).toHaveLength(1);
    expect(validateMapGroups({ groups: [{ id: 'a' }] })).toHaveLength(1);
    expect(validateMapGroups([])).toHaveLength(1);
    expect(() => saveMapGroups(dir, { groups: 1 })).toThrow(/Invalid map groups/);
  });
});
