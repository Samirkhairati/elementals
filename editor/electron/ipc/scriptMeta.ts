import fs from 'fs';
import path from 'path';
import { execFile } from 'child_process';
import { errorMessage } from './result.js';
import { findNode } from './gameAssets.js';

/**
 * The metadata of the project's scripts (props, signals, methods, graph nodes, resources, or the error of a file that
 * does not load), read by the repo's `scripts/script-meta.mjs` in a child Node 24: scripts are TypeScript the editor's
 * own (Electron) Node cannot import. Like the asset sync it needs the repo scripts beside the project and Node 24.
 */

export interface ScriptMetaEntry {
  id: string;
  meta?: unknown;
  error?: string;
}

const TIMEOUT_MS = 30_000;

export function readScriptMeta(projectDir: string, timeoutMs = TIMEOUT_MS): Promise<{ scripts: ScriptMetaEntry[] }> {
  const script = path.join(path.resolve(projectDir), '..', 'scripts', 'script-meta.mjs');
  if (!fs.existsSync(script)) return Promise.reject(new Error('Script details need the repo scripts next to the project (scripts/script-meta.mjs); they are not there.'));
  return new Promise((resolve, reject) => {
    execFile(
      findNode(),
      ['--no-warnings', script, '--dir', path.resolve(projectDir)],
      { timeout: timeoutMs, maxBuffer: 16 * 1024 * 1024, cwd: path.dirname(script) },
      (error, stdout, stderr) => {
        if (error) {
          const e = error as NodeJS.ErrnoException & { killed?: boolean };
          if (e.code === 'ENOENT') return reject(new Error('Node.js (version 24) was not found on the PATH, so script details cannot be read.'));
          if (e.killed) return reject(new Error(`Reading the scripts took longer than ${Math.round(timeoutMs / 1000)} seconds.`));
          const lines = stderr.split('\n').map((l) => l.trim()).filter(Boolean);
          return reject(new Error(lines.find((l) => /^\w*Error\b/.test(l)) ?? lines[0] ?? errorMessage(error)));
        }
        try {
          const parsed: unknown = JSON.parse(stdout.slice(stdout.indexOf('{')));
          if (typeof parsed !== 'object' || parsed === null || !Array.isArray((parsed as { scripts?: unknown }).scripts)) throw new Error('unexpected output');
          resolve({ scripts: (parsed as { scripts: ScriptMetaEntry[] }).scripts });
        } catch {
          reject(new Error('The script reader printed something unexpected.'));
        }
      }
    );
  });
}
