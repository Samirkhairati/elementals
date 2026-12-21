import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { infoPlistEdits, launcherScript } from './launcher.mjs';

const script = (repo) => launcherScript({ repo, logFile: '/tmp/x.log', electronDist: '/src/dist' });

test('the launcher script quotes the repo path and runs the dev mode with its own Electron', () => {
  const s = script("/Users/me/It's here/elementals");
  assert.match(s, /REPO='\/Users\/me\/It'\\''s here\/elementals'/);
  assert.match(s, /npm run dev/);
  assert.match(s, /ELEMENTALS_ELECTRON_BIN="\$APP_ELECTRON"/);
  assert.equal(spawnSync('bash', ['-n'], { input: s }).status, 0, 'valid bash');
});

test('the Info.plist edits name the executable and keep the app in the Dock', () => {
  const e = infoPlistEdits();
  assert.equal(e.set.CFBundleExecutable, 'launcher');
  assert.equal(e.set.CFBundleIconFile, 'icon');
  assert.ok(e.remove.includes('LSUIElement'), 'a UI element app would have no Dock icon');
});
