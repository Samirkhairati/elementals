# Elementals

A 2D tile-based game and desktop map editor engine.

---

## 📦 Project Structure

* **`game/`**: Web-based Phaser 3 + TypeScript game.
* **`editor/`**: React + Dockview + Electron desktop map editor.
* **`project/`**: Shared maps, tilesets, and JSON data.
* **`scripts/`**: Development runners and utilities.

---

## 🚀 Quick Start

### Install Dependencies
Use **Node 24** (`nvm use`, reads `.nvmrc`). Other versions are refused by `npm install` (`engine-strict`) and by `npm run dev`:
on Node 26, Electron's installer exits 0 after a partial extract and the binary is silently missing.

Each checkout (and every `git worktree`) needs its own install; `node_modules` is not shared:
```bash
npm install --prefix game
npm install --prefix editor
```

### Start Development
Simply run in any workspace or worktree:
```bash
npm run dev
```
* Starts the Phaser Game dev server (`http://localhost:5175` in the main checkout).
* Starts the Electron Editor (Vite on `http://localhost:5174` in the main checkout).
* If either process exits, or on `Ctrl+C`, everything is shut down together.
* Missing installs or busy ports stop the runner with an actionable message instead of failing halfway.

### Multi-worktree
Ports are `base + offset * 100`. The main checkout uses offset `0`; each linked worktree gets a **stable offset `1..99` hashed from its path** (so removing other worktrees never moves your servers), and is moved to the next free offset if its ports are busy. Window/tab titles show the worktree name.

| | Game | Editor |
|---|---|---|
| main | `5175` | `5174` |
| `npm run dev:wt` (offset 1) | `5275` | `5274` |
| `npm run dev:wt2` (offset 2) | `5375` | `5374` |

Useful flags: `node scripts/dev.mjs --list` (show worktree, offset and ports), `--dry-run` (show commands/env), `--offset N`. Env overrides: `PORT_OFFSET`, `GAME_PORT`, `PORT`, `WORKTREE_NAME`. See [`CLAUDE.md`](./CLAUDE.md) for the full rules.

---

### Worktree launcher (no Claude needed)
```bash
npm run wt                      # the launcher: every worktree with its editor and game links
npm run wt -- list              # worktrees with ports and status (running, deps missing, dirty)
npm run wt -- run feature-x     # start game + editor for that worktree (number, branch, dir name or prefix)
npm run wt -- new feature-x     # create a worktree + branch and npm install it
npm run wt -- rm feature-x      # remove a worktree (branch is kept)
```
The launcher is one screen that keeps itself up to date: pick a worktree with the arrow keys, **Enter** starts its game and its editor
(in the browser; **d** with the desktop editor instead), **e** / **g** open them, **s** stops, **l** shows the log, **n** makes a worktree,
**x** removes one, **q** quits and stops what was started there. Several can run at once, each on free ports. What a worktree is missing is
installed first, and Node 24 is found in nvm when the terminal has another version. Servers started in another terminal are listed too, with the ports they really use.

Each worktree runs on its own `project/`, whatever `ELEMENTALS_PROJECT_DIR` says in your terminal. The screen shows how many maps each
editor lists and warns when that is not what the worktree has (an editor started by hand on another or an empty project folder).

On macOS you can also double-click `wt.command`. For a short command from any terminal add
`alias wt='node /path/to/elementals/scripts/wt.mjs'` to `~/.zshrc`. New worktrees are created in
`../elementals-worktrees/` (override with `ELEMENTALS_WORKTREES_DIR`).

## 📖 Additional Docs

* See [`CLAUDE.md`](./CLAUDE.md) for commands, architecture and conventions.
* See [`editor/README.md`](./editor/README.md) for editor-specific instructions.
