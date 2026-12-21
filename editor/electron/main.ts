import { app, BrowserWindow, powerSaveBlocker, shell } from 'electron';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { setupMenu } from './menu.js';
import { registerProjectHandlers } from './ipc/projectHandlers.js';
import { projectDirs } from './ipc/projectApi.js';
import os from 'os';
import { formatWindowTitle, getWorktreeName } from './worktreeName.js';
import { isAllowedNavigation, isGameUrl, parsePort } from './devServer.js';

// Dev-only workaround for editor freezes: prevent macOS App Nap & idle process suspension.
// Packaged builds should behave like a normal app and not keep the machine awake.
if (!app.isPackaged) {
  app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
  app.commandLine.appendSwitch('disable-renderer-backgrounding');
  app.commandLine.appendSwitch('disable-background-timer-throttling');
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// dist-electron/ lives in editor/, which lives in the repo root
const REPO_ROOT = path.resolve(__dirname, '../..');
// The project directory is located beside the 'editor' folder. ELEMENTALS_PROJECT_DIR points the
// editor at another copy of it (QA, experiments) without touching the real authored data.
const PROJECT_DIR = process.env.ELEMENTALS_PROJECT_DIR
  ? path.resolve(process.env.ELEMENTALS_PROJECT_DIR)
  : path.join(REPO_ROOT, 'project');
const { mapsDir: MAPS_DIR, tilesetsDir: TILESETS_DIR, charactersDir: CHARACTERS_DIR, graphicsDir: GRAPHICS_DIR } = projectDirs(PROJECT_DIR);
const DIST_DIR = path.join(__dirname, '../dist');
// The app icon pack (build/ is also electron-builder's buildResources, which picks icon.icns / icon.ico up for packaged apps).
const ICON_PATH = path.join(__dirname, '../build/icon.png');
const MAC_ICON_PATH = path.join(__dirname, '../build/icon-mac.png');

function ensureDirectories(): void {
  // recursive mkdir is a no-op for existing directories and also creates PROJECT_DIR
  fs.mkdirSync(MAPS_DIR, { recursive: true });
  fs.mkdirSync(TILESETS_DIR, { recursive: true });
  fs.mkdirSync(CHARACTERS_DIR, { recursive: true });
  fs.mkdirSync(GRAPHICS_DIR, { recursive: true });
}

function createWindow(): void {
  const port = parsePort(process.env.PORT);
  const worktree = getWorktreeName(REPO_ROOT);
  const title = formatWindowTitle(worktree, port, PROJECT_DIR, os.homedir());
  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    title: title,
    ...(fs.existsSync(ICON_PATH) ? { icon: ICON_PATH } : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      // Must stay true: the preload is a CommonJS script (`require('electron')`) inside a
      // "type": "module" package. Only the sandboxed preload loader runs it as CJS; with
      // sandbox:false Electron treats preload.js as ESM, `require` is undefined and
      // window.electronAPI is never exposed.
      sandbox: true,
      // Part of the dev-only freeze workaround above.
      backgroundThrottling: app.isPackaged,
    },
  });

  win.on('page-title-updated', (e) => {
    e.preventDefault();
  });

  win.setTitle(title);
  setupMenu(win, PROJECT_DIR);

  const policy = { isPackaged: app.isPackaged, port, distDir: DIST_DIR };
  win.webContents.on('will-navigate', (event, url) => {
    if (!isAllowedNavigation(url, policy)) event.preventDefault();
  });
  // Play opens the game (its dev server on localhost) in the user's browser; nothing else opens a window.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (isGameUrl(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });

  if (!app.isPackaged) {
    win.loadURL(`http://localhost:${port}`);
  } else {
    win.loadFile(path.join(DIST_DIR, 'index.html'));
  }
}

app.whenReady().then(() => {
  if (!app.isPackaged) {
    const blockerId = powerSaveBlocker.start('prevent-app-suspension');
    app.on('will-quit', () => {
      if (powerSaveBlocker.isStarted(blockerId)) powerSaveBlocker.stop(blockerId);
    });
  }
  // A plain dev run is Electron, so the Dock shows Electron's icon until we set ours (a packaged app, and the
  // launcher app of scripts/make-launcher.mjs, have it in their bundle).
  if (process.platform === 'darwin' && !app.isPackaged && !process.env.ELEMENTALS_LAUNCHER && fs.existsSync(MAC_ICON_PATH)) {
    app.dock?.setIcon(MAC_ICON_PATH);
  }
  ensureDirectories();
  registerProjectHandlers(PROJECT_DIR);
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  // In dev the runner (scripts/dev.mjs) treats Electron exiting as "stop everything",
  // so quit on macOS too; packaged builds keep the usual macOS behaviour.
  if (process.platform !== 'darwin' || !app.isPackaged) {
    app.quit();
  }
});
