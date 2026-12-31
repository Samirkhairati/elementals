import fs from 'fs';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { makeTempDirTracker } from '../__testutils__/helpers';
import { defaultGameSettings } from '../../../shared/gameSettings';
import { getGameSettings, saveGameSettings, validateGameSettings } from './gameSettingsStore';

const tmp = makeTempDirTracker();
let dir: string;
beforeEach(() => {
  dir = tmp.create();
});
afterEach(() => tmp.cleanup());

describe('gameSettingsStore', () => {
  it('a project without settings has none (nothing is written)', () => {
    expect(getGameSettings(dir)).toEqual({ settings: null });
    expect(fs.readdirSync(dir)).toEqual([]);
  });

  it('saves and reads them back', () => {
    const settings = { display: { visibleTilesX: 36, integerScaling: true }, camera: { followLag: 0.1 } };
    saveGameSettings(dir, settings);
    expect(JSON.parse(fs.readFileSync(path.join(dir, 'game-settings.json'), 'utf8'))).toEqual(settings);
    expect(getGameSettings(dir)).toEqual({ settings });
  });

  it('keeps the default settings as they are, and languages', () => {
    expect(validateGameSettings(defaultGameSettings())).toEqual([]);
    expect(validateGameSettings({ text: { languages: [{ id: 'en', name: 'English' }, { id: 'de', name: 'Deutsch' }] } })).toEqual([]);
    expect(validateGameSettings({ text: { languages: [{ id: 'en' }] } })).toHaveLength(1);
  });

  it('refuses anything that is not categories of numbers, switches, names and the Input Map', () => {
    expect(validateGameSettings({ a: { b: 1, c: true, d: 'player' } })).toEqual([]);
    expect(validateGameSettings({ controls: { actions: [{ name: 'jump', keys: ['J', 'SPACE'] }] } })).toEqual([]);
    expect(validateGameSettings({ controls: { actions: [{ name: 'jump', keys: [1] }, 'up'] } })).toHaveLength(1);
    expect(validateGameSettings(null)).toHaveLength(1);
    expect(validateGameSettings({ a: 1 })).toHaveLength(1);
    expect(validateGameSettings({ a: { b: null, c: Number.NaN } })).toHaveLength(2);
    expect(() => saveGameSettings(dir, { a: { b: {} } })).toThrow(/Invalid game settings/);
    expect(fs.existsSync(path.join(dir, 'game-settings.json'))).toBe(false);
  });
});
