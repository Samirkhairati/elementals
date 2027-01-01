import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { deleteDialogue, getTexts, saveDialogue, saveSpeakers, saveTranslations } from './textStore';

let dir = '';
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'texts-'));
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

const intro = { version: 1, id: 'intro', name: 'Intro', play: 'all', lines: [], choices: [] };

describe('textStore', () => {
  it('has nothing in a project without texts and writes nothing', () => {
    expect(getTexts(dir)).toEqual({ dialogues: [], speakers: null, translations: {}, warnings: [] });
    expect(fs.readdirSync(dir)).toEqual([]);
  });
  it('saves, reads and deletes', () => {
    saveDialogue(dir, intro);
    saveSpeakers(dir, { version: 1, speakers: [{ id: 'oak', name: 'Oak' }] });
    saveTranslations(dir, 'pt-br', { version: 1, texts: { Hi: 'Oi' } });
    expect(getTexts(dir)).toEqual({
      dialogues: [intro],
      speakers: { version: 1, speakers: [{ id: 'oak', name: 'Oak' }] },
      translations: { 'pt-br': { version: 1, texts: { Hi: 'Oi' } } },
      warnings: [],
    });
    deleteDialogue(dir, 'intro');
    expect(getTexts(dir).dialogues).toEqual([]);
    expect(() => deleteDialogue(dir, 'intro')).toThrow(/does not exist/);
  });
  it('refuses unsafe names and broken values', () => {
    expect(() => saveDialogue(dir, { ...intro, id: '../x' })).toThrow(/Invalid dialogue id/);
    expect(() => saveDialogue(dir, { ...intro, name: ' ' })).toThrow(/name/);
    expect(() => saveTranslations(dir, '../de', { texts: {} })).toThrow(/Invalid language/);
    expect(() => saveTranslations(dir, 'de', [])).toThrow(/texts/);
    expect(() => saveSpeakers(dir, { speakers: [{ id: 'A' }] })).toThrow(/speakers\[0\]/);
  });
  it('reports a file it cannot read and keeps the others', () => {
    saveDialogue(dir, intro);
    fs.writeFileSync(path.join(dir, 'dialogues', 'bad.json'), '{');
    fs.writeFileSync(path.join(dir, 'dialogues', 'other.json'), JSON.stringify(intro));
    const texts = getTexts(dir);
    expect(texts.dialogues).toEqual([intro]);
    expect(texts.warnings.map((w) => w.file)).toEqual(['dialogues/bad.json', 'dialogues/other.json']);
  });
});
