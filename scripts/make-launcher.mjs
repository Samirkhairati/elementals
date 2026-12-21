#!/usr/bin/env node
// Makes a double-clickable macOS app that starts the dev mode (`npm run dev`: game + Electron editor,
// both run from the source, so every launch and every edit is current).
//
//   npm run launcher                    -> /Applications/Elementals Editor.app
//   npm run launcher -- --out ~/Desktop
//
// The app carries its own copy of the Electron binary (scripts/lib/launcher.mjs), so the editor window is
// the app itself: one Dock icon, pinnable, Cmd+Q quits it. It points at the checkout it was made from (a
// worktree makes its own). Quitting the editor stops the game server too. Output goes to
// ~/Library/Logs/Elementals Editor.log. Needs `npm install --prefix editor` first.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { APP_NAME, infoPlistEdits, launcherScript } from './lib/launcher.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

if (process.platform !== 'darwin') {
  console.error('The launcher app is for macOS only; use `npm run dev`.');
  process.exit(1);
}

const args = process.argv.slice(2);
const outAt = args.indexOf('--out');
const outDir = path.resolve(outAt >= 0 && args[outAt + 1] ? args[outAt + 1].replace(/^~(?=\/|$)/, os.homedir()) : '/Applications');
const icon = path.join(ROOT, 'editor', 'build', 'icon.icns');
const electronDist = path.join(ROOT, 'editor', 'node_modules', 'electron', 'dist');
const electronApp = path.join(electronDist, 'Electron.app');
const electronBin = path.join(electronApp, 'Contents', 'MacOS', 'Electron');
for (const need of [icon, electronBin]) {
  if (!fs.existsSync(need)) {
    console.error(`Missing ${need}${need === electronBin ? '\nRun: npm install --prefix editor' : ''}`);
    process.exit(1);
  }
}

const app = path.join(outDir, `${APP_NAME}.app`);
const contents = path.join(app, 'Contents');
fs.rmSync(app, { recursive: true, force: true });
fs.mkdirSync(path.join(contents, 'MacOS'), { recursive: true });
fs.mkdirSync(path.join(contents, 'Resources'), { recursive: true });

// Electron's own Info.plist, renamed (it carries the keys Electron reads at startup).
const plist = path.join(contents, 'Info.plist');
fs.copyFileSync(path.join(electronApp, 'Contents', 'Info.plist'), plist);
const edits = infoPlistEdits();
for (const [key, value] of Object.entries(edits.set)) execFileSync('plutil', ['-replace', key, '-string', value, plist]);
for (const key of edits.remove) {
  try {
    execFileSync('plutil', ['-remove', key, plist], { stdio: 'ignore' });
  } catch {
    // not there
  }
}
fs.copyFileSync(path.join(electronApp, 'Contents', 'PkgInfo'), path.join(contents, 'PkgInfo'));

// Electron's binary, frameworks and resources (locales, default_app.asar), but not its icon. The frameworks
// are cloned (APFS: no extra disk space); the launcher script refreshes them when npm installs another Electron.
fs.copyFileSync(electronBin, path.join(contents, 'MacOS', 'Electron'));
fs.copyFileSync(path.join(electronDist, 'version'), path.join(contents, 'electron-version'));
execFileSync('cp', ['-cR', path.join(electronApp, 'Contents', 'Frameworks'), path.join(contents, 'Frameworks')]);
const electronResources = path.join(electronApp, 'Contents', 'Resources');
for (const name of fs.readdirSync(electronResources)) {
  if (name !== 'electron.icns') execFileSync('cp', ['-cR', path.join(electronResources, name), path.join(contents, 'Resources', name)]);
}
const exe = path.join(contents, 'MacOS', 'launcher');
fs.writeFileSync(exe, launcherScript({ repo: ROOT, logFile: path.join(os.homedir(), 'Library', 'Logs', `${APP_NAME}.log`), electronDist }));
fs.chmodSync(exe, 0o755);
fs.copyFileSync(icon, path.join(contents, 'Resources', 'icon.icns'));
// Let Finder pick the new icon up.
fs.utimesSync(app, new Date(), new Date());

console.log(`Made ${app}\nDouble-click it (or drag it to the Dock). Runs ${ROOT}`);
