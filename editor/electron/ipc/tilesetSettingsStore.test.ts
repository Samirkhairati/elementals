import fs from 'fs';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { makeTempDirTracker } from '../__testutils__/helpers';
import { getTilesetSettings, saveTilesetSettings, validateTilesetSettings } from './tilesetSettingsStore';

const tmp = makeTempDirTracker();
let dir: string;
beforeEach(() => {
  dir = tmp.create();
});
afterEach(() => tmp.cleanup());

describe('tilesetSettingsStore', () => {
  it('a project without settings has none (nothing is written)', () => {
    expect(getTilesetSettings(dir)).toEqual({ settings: null });
    expect(fs.readdirSync(dir)).toEqual([]);
  });

  it('saves and reads them back', () => {
    const settings = { customData: [{ name: 'slow', type: 'bool' }], patterns: [] };
    saveTilesetSettings(dir, settings);
    expect(JSON.parse(fs.readFileSync(path.join(dir, 'tileset-settings.json'), 'utf8'))).toEqual(settings);
    expect(getTilesetSettings(dir)).toEqual({ settings });
  });

  it('refuses what is not an object or has lists of the wrong kind', () => {
    expect(validateTilesetSettings([])).toHaveLength(1);
    expect(validateTilesetSettings({ customData: {}, patterns: 1 })).toHaveLength(2);
    expect(() => saveTilesetSettings(dir, null)).toThrow(/Invalid/);
  });
});
