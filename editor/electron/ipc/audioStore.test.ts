import fs from 'fs';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as shared from '../../../shared/audio';
import { makeTempDirTracker } from '../__testutils__/helpers';
import * as store from './audioStore';

const tmp = makeTempDirTracker();
let root: string;
let dir: string;

const put = (rel: string, bytes = 'sound') => {
  const full = path.join(root, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, bytes);
  return full;
};
const has = (rel: string) => fs.existsSync(path.join(root, rel));
const ids = () => store.listAudio(root, dir).files.map((f) => `${f.id}.${f.ext}`);

beforeEach(() => {
  root = tmp.create();
  dir = path.join(root, 'audio');
});
afterEach(() => tmp.cleanup());

describe('the audio library', () => {
  it('knows the same formats and names as the shared contract', () => {
    expect(store.AUDIO_EXTENSIONS).toEqual(shared.AUDIO_EXTENSIONS);
    for (const id of ['door', 'sfx/My door-2', 'a.b', '../x', 'a//b', '.a', 'a.', 'a ', '']) {
      put('audio/keep.ogg');
      if (shared.isValidSoundId(id)) {
        store.renameAudio(dir, 'keep', id);
        store.deleteAudio(dir, id);
      } else expect(() => store.renameAudio(dir, 'keep', id)).toThrow(/name must be/);
    }
  });

  it('lists files, empty folders and the settings, and is empty in a project without sounds', () => {
    expect(store.listAudio(root, dir)).toEqual({ files: [], folders: [], settings: null, warnings: [] });
    put('audio/sfx/door.ogg', '12345');
    put('audio/sfx/door.mp3');
    put('audio/notes.txt');
    fs.mkdirSync(path.join(dir, 'music'));
    put('audio.json', '{"sounds":{}}');
    const list = store.listAudio(root, dir);
    expect(ids()).toEqual(['sfx/door.mp3', 'sfx/door.ogg']);
    expect(list.files[1].bytes).toBe(5);
    expect(list.folders).toEqual(['music', 'sfx']);
    expect(list.settings).toEqual({ sounds: {} });
  });

  it('imports by copying, another format joins, the same one is refused', () => {
    const source = put('from/Door.OGG', 'abc');
    store.importAudio(dir, source, 'sfx/door');
    expect(fs.readFileSync(path.join(dir, 'sfx/door.ogg'), 'utf8')).toBe('abc');
    expect(() => store.importAudio(dir, source, 'sfx/door')).toThrow(/already exists/);
    store.importAudio(dir, put('from/door.mp3'), 'sfx/door');
    expect(ids()).toEqual(['sfx/door.mp3', 'sfx/door.ogg']);
    expect(has('from/Door.OGG')).toBe(true);
    expect(() => store.importAudio(dir, put('from/a.txt'), 'a')).toThrow(/Only sound files/);
    expect(() => store.importAudio(dir, put('from/a.ogg', ''), 'a')).toThrow(/empty/);
    expect(() => store.importAudio(dir, 'a.ogg', 'a')).toThrow(/absolute/);
  });

  it('replaces every format of a sound with the new file', () => {
    put('audio/a.ogg');
    put('audio/a.wav');
    store.replaceAudio(dir, put('from/x.mp3', 'new'), 'a');
    expect(ids()).toEqual(['a.mp3']);
    store.replaceAudio(dir, put('from/y.mp3', 'newer'), 'a');
    expect(store.readAudio(dir, 'a')).toEqual({ base64: Buffer.from('newer').toString('base64'), mime: 'audio/mpeg' });
    expect(() => store.replaceAudio(dir, put('from/y.mp3'), 'b')).toThrow(/does not exist/);
  });

  it('renames, moves and deletes a sound with all its files', () => {
    put('audio/a.ogg');
    put('audio/a.mp3');
    put('audio/b.wav');
    expect(() => store.renameAudio(dir, 'a', 'b')).toThrow(/already exists/);
    store.renameAudio(dir, 'a', 'sfx/doors/open');
    expect(ids()).toEqual(['b.wav', 'sfx/doors/open.mp3', 'sfx/doors/open.ogg']);
    store.renameAudio(dir, 'b', 'B');
    expect(ids()).toContain('B.wav');
    store.deleteAudio(dir, 'sfx/doors/open');
    expect(ids()).toEqual(['B.wav']);
    expect(() => store.deleteAudio(dir, 'gone')).toThrow(/does not exist/);
  });

  it('works on folders, and never outside the library', () => {
    put('audio/sfx/door.ogg');
    store.createAudioFolder(dir, 'sfx', 'doors');
    store.renameAudioFolder(dir, 'sfx', 'effects');
    store.createAudioFolder(dir, null, 'all');
    store.moveAudioFolder(dir, 'effects', 'all');
    expect(ids()).toEqual(['all/effects/door.ogg']);
    store.deleteAudioFolder(dir, 'all');
    expect(ids()).toEqual([]);
    expect(() => store.deleteAudioFolder(dir, '..')).toThrow();
    expect(() => store.readAudio(dir, '../audio')).toThrow(/name must be/);
  });

  it('keeps the settings file well-formed', () => {
    const settings = { version: 1, sounds: { a: { volume: 0.5 } }, footsteps: { kinds: {}, other: [] } };
    store.saveAudioSettings(root, settings);
    expect(store.listAudio(root, dir).settings).toEqual(settings);
    expect(() => store.saveAudioSettings(root, [])).toThrow(/JSON object/);
    expect(() => store.saveAudioSettings(root, { sounds: { a: 3 } })).toThrow(/sounds/);
  });
});
