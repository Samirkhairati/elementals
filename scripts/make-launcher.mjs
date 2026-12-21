#!/usr/bin/env node
// Makes a double-clickable macOS app that starts the dev mode (`npm run dev`: game + Electron editor,
// both run from the source, so every launch and every edit is current).
//
//   npm run launcher                    -> ~/Applications/Elementals Editor.app
//   npm run launcher -- --out ~/Desktop
//
// It points at the checkout it was made from (a worktree makes its own). Quitting the editor stops
// the game server too. Output goes to ~/Library/Logs/Elementals Editor.log.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { APP_NAME, infoPlist, launcherScript } from './lib/launcher.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

if (process.platform !== 'darwin') {
  console.error('The launcher app is for macOS only; use `npm run dev`.');
  process.exit(1);
}

const args = process.argv.slice(2);
const outAt = args.indexOf('--out');
const outDir = path.resolve(outAt >= 0 && args[outAt + 1] ? args[outAt + 1].replace(/^~(?=\/|$)/, os.homedir()) : path.join(os.homedir(), 'Applications'));
const icon = path.join(ROOT, 'editor', 'build', 'icon.icns');
if (!fs.existsSync(icon)) {
  console.error(`Missing ${icon}`);
  process.exit(1);
}

const app = path.join(outDir, `${APP_NAME}.app`);
fs.rmSync(app, { recursive: true, force: true });
fs.mkdirSync(path.join(app, 'Contents', 'MacOS'), { recursive: true });
fs.mkdirSync(path.join(app, 'Contents', 'Resources'), { recursive: true });
fs.writeFileSync(path.join(app, 'Contents', 'Info.plist'), infoPlist());
const exe = path.join(app, 'Contents', 'MacOS', 'launcher');
fs.writeFileSync(exe, launcherScript({ repo: ROOT, logFile: path.join(os.homedir(), 'Library', 'Logs', `${APP_NAME}.log`) }));
fs.chmodSync(exe, 0o755);
fs.copyFileSync(icon, path.join(app, 'Contents', 'Resources', 'icon.icns'));
// Let Finder pick the new icon up.
fs.utimesSync(app, new Date(), new Date());

console.log(`Made ${app}\nDouble-click it (or drag it to the Dock). Runs ${ROOT}`);
