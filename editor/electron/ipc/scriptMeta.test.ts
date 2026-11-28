import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { describe, expect, it } from 'vitest';
import { readScriptMeta } from './scriptMeta';

const repoProject = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'project');

describe('readScriptMeta', () => {
  it('reads the metadata of the repo project through a child Node', async () => {
    const { scripts } = await readScriptMeta(repoProject);
    const elevator = scripts.find((s) => s.id === 'demo/elevator');
    expect(elevator?.error).toBeUndefined();
    expect((elevator?.meta as { methods: { name: string }[] }).methods.map((m) => m.name)).toContain('goTo');
  }, 30_000);

  it('says so when the repo scripts are not beside the project', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'meta-'));
    try {
      await expect(readScriptMeta(path.join(dir, 'project'))).rejects.toThrow(/script-meta/);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
