import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { infoPlist, launcherScript } from './launcher.mjs';

test('the launcher script quotes the repo path and runs the dev mode', () => {
  const s = launcherScript({ repo: "/Users/me/It's here/elementals", logFile: '/tmp/x.log' });
  assert.match(s, /REPO='\/Users\/me\/It'\\''s here\/elementals'/);
  assert.match(s, /npm run dev/);
  assert.equal(spawnSync('bash', ['-n'], { input: s }).status, 0, 'valid bash');
});

test('the Info.plist names the executable and hides the Dock icon', () => {
  const p = infoPlist();
  assert.match(p, /<key>CFBundleExecutable<\/key><string>launcher<\/string>/);
  assert.match(p, /<key>LSUIElement<\/key><true\/>/);
});
