#!/usr/bin/env node
// Worktree launcher: list, start, create, install and remove git worktrees of this repo
// from one place. No dependencies, no Claude needed.
//
//   npm run wt                      the launcher's screen: start, stop, links (lib/wtScreen.mjs, lib/wtServers.mjs)
//   npm run wt -- list [--json]
//   npm run wt -- run <worktree> [-- <dev.mjs args>]
//   npm run wt -- new <branch> [--from <base>] [--no-install]
//   npm run wt -- install <worktree>
//   npm run wt -- rm <worktree> [--force] [--yes]
//
// <worktree> = list number, branch name, directory name, or a unique prefix of those.
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { emitKeypressEvents } from 'node:readline';
import readline from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { formatInstallProblems } from './lib/installs.mjs';
import {
  defaultWorktreesDir,
  describeWorktree,
  parseArgs,
  parseWorktreeList,
  resolveTarget,
  slugify,
} from './lib/wt.mjs';
import { editorUrl, gameUrl, renderScreen, viewOf } from './lib/wtScreen.mjs';
import { cleanEnv, createRunner, findServers, mapsInEditor, mapsOnDisk, nodeFor } from './lib/wtServers.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const isTTY = Boolean(process.stdin.isTTY && process.stdout.isTTY);
const useColor = Boolean(process.stdout.isTTY) && !process.env.NO_COLOR;
const paint = (code) => (s) => (useColor ? `\x1b[${code}m${s}\x1b[0m` : String(s));
const c = { bold: paint('1'), dim: paint('2'), red: paint('31'), green: paint('32'), yellow: paint('33'), cyan: paint('36') };

const help = () => `Elementals worktree launcher

Usage:
  npm run wt                          the launcher: every worktree with its editor and game links; start, stop, create, remove
  npm run wt -- list [--json]         show worktrees, ports and status
  npm run wt -- run <worktree> [-- args]   start game + editor for that worktree
  npm run wt -- new <branch> [--from <base>] [--no-install]
  npm run wt -- install <worktree>    npm install game + editor in that worktree
  npm run wt -- rm <worktree> [--force] [--yes]

<worktree> is the list number, branch name, directory name, or a unique prefix.
Each one always runs on its own project/ folder (ELEMENTALS_PROJECT_DIR is ignored here).
New worktrees go to ${newWorktreesDir()}
(override with ELEMENTALS_WORKTREES_DIR).

Shortcut for any terminal (add to ~/.zshrc):
  alias wt='node ${path.join(ROOT, 'scripts', 'wt.mjs')}'
`;

class CliError extends Error {}
const fail = (message) => {
  throw new CliError(message);
};

function git(args, cwd = ROOT) {
  try {
    return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  } catch (e) {
    const detail = String(e.stderr || e.message || '').trim();
    throw new CliError(detail || `git ${args.join(' ')} failed`);
  }
}

const gitOk = (args) => {
  try {
    execFileSync('git', args, { cwd: ROOT, stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
};

function listWorktrees() {
  return parseWorktreeList(git(['worktree', 'list', '--porcelain'])).filter((w) => !w.bare);
}

/** Where new worktrees go: beside the main checkout, whichever checkout this script is run from. */
function newWorktreesDir() {
  let main = ROOT;
  try {
    main = listWorktrees()[0]?.path ?? ROOT;
  } catch {
    // not a git checkout: the help still prints
  }
  return defaultWorktreesDir(main, process.env);
}

async function describeAll() {
  const list = listWorktrees();
  return Promise.all(list.map((w) => describeWorktree(w, { nodeVersion: nodeFor(w.path).version })));
}

// ── Output ──────────────────────────────────────────────────────────────────────────────────────

function statusBadges(w) {
  if (!w.present) return [c.red('missing on disk (run: git worktree prune)')];
  const badges = [w.running ? c.green('● running') : c.dim('○ stopped')];
  if (w.missingInstalls.some((p) => p.pkg === 'node')) badges.push(c.yellow('wrong Node'));
  else if (w.missingInstalls.length) badges.push(c.yellow('deps missing'));
  if (!w.hasRunner) badges.push(c.red('no dev runner (merge main into it)'));
  if (w.dirty) badges.push(c.yellow('uncommitted changes'));
  return badges;
}

function printTable(list) {
  const nameWidth = Math.max(8, ...list.map((w) => w.name.length));
  console.log(c.bold('\nElementals worktrees'));
  list.forEach((w, i) => {
    const num = String(i + 1).padStart(2);
    const ports = w.present ? `game :${w.gamePort}  editor :${w.editorPort}` : '';
    const kind = w.isMain ? c.cyan(' (main checkout)') : '';
    console.log(`${c.bold(num)}  ${w.name.padEnd(nameWidth)}  ${ports}  ${statusBadges(w).join('  ')}${kind}`);
    console.log(`    ${c.dim(w.path)}`);
  });
  console.log('');
}

// ── Prompts ─────────────────────────────────────────────────────────────────────────────────────

async function ask(question) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    return (await rl.question(question)).trim();
  } finally {
    rl.close();
  }
}

async function confirm(question, { yes = false, defaultYes = false } = {}) {
  if (yes) return true;
  if (!isTTY) fail(`${question} — not a terminal; pass --yes to confirm.`);
  const answer = (await ask(`${question} ${defaultYes ? '[Y/n]' : '[y/N]'} `)).toLowerCase();
  if (answer === '') return defaultYes;
  return answer === 'y' || answer === 'yes';
}

// ── Actions ─────────────────────────────────────────────────────────────────────────────────────

function npmCommand() {
  return process.platform === 'win32' ? { cmd: 'npm.cmd', shell: true } : { cmd: 'npm', shell: false };
}

function installDeps(wt) {
  const { cmd, shell } = npmCommand();
  const env = cleanEnv(process.env, nodeFor(wt.path).dir);
  for (const pkg of ['game', 'editor']) {
    console.log(c.cyan(`\n› npm install --prefix ${pkg}  (${wt.name})`));
    const res = spawnSync(cmd, ['install', '--prefix', pkg], { cwd: wt.path, stdio: 'inherit', shell, env });
    if (res.status !== 0) fail(`npm install failed for ${pkg} (exit ${res.status ?? res.signal}).`);
  }
}

function pickTarget(list, query) {
  const { wt, error } = resolveTarget(list, query);
  if (error) fail(error);
  return wt;
}

async function runWorktree(query, flags, passthrough) {
  const list = await describeAll();
  const wt = pickTarget(list, query);

  if (!wt.present) fail(`${wt.name}: directory is missing (${wt.path}). Run: git worktree prune`);
  if (!wt.hasRunner) {
    fail(`${wt.name}: has no scripts/dev.mjs (older branch). Merge main into it first:\n  git -C "${wt.path}" merge main`);
  }

  if (wt.missingInstalls.length) {
    console.log(c.yellow(formatInstallProblems(wt.missingInstalls)));
    // Installing on the wrong Node cannot work (engine-strict) and would only hide the real cause.
    if (wt.missingInstalls.some((p) => p.pkg === 'node')) fail('Switch Node first, then run this again.');
    if (await confirm('Install them now?', { yes: flags.yes, defaultYes: true })) {
      installDeps(wt);
    } else {
      fail('Cannot start without dependencies.');
    }
  }

  if (wt.running) {
    console.log(c.yellow(`${wt.name}: its ports (${wt.gamePort}/${wt.editorPort}) are already in use — it may already be running.`));
    if (!(await confirm('Start anyway?', { yes: flags.yes }))) return 0;
  }

  console.log(c.bold(`\nStarting ${c.cyan(wt.name)}  ${c.dim(wt.path)}\n`));
  const node = nodeFor(wt.path);

  return new Promise((resolve) => {
    const child = spawn(node.dir ? path.join(node.dir, 'node') : process.execPath, [path.join(wt.path, 'scripts', 'dev.mjs'), ...passthrough], {
      cwd: wt.path,
      stdio: 'inherit',
      env: cleanEnv(process.env, node.dir),
    });
    // Ctrl+C reaches the child through the terminal; stay alive until it has cleaned up.
    process.on('SIGINT', () => {});
    for (const sig of ['SIGTERM', 'SIGHUP']) process.on(sig, () => child.kill(sig));
    child.on('error', (e) => {
      console.error(c.red(`Could not start dev runner: ${e.message}`));
      resolve(1);
    });
    child.on('exit', (code, signal) => resolve(code ?? (signal ? 128 + (signal === 'SIGINT' ? 2 : 15) : 1)));
  });
}

/** Makes a worktree for a branch, a new one or one that exists. Returns { name, path }; throws a CliError. */
function createWorktree(branch, from, log = () => {}) {
  if (!gitOk(['check-ref-format', '--branch', branch])) fail(`"${branch}" is not a valid branch name.`);

  const dir = path.join(newWorktreesDir(), slugify(branch));
  if (fs.existsSync(dir)) fail(`${dir} already exists.`);
  fs.mkdirSync(path.dirname(dir), { recursive: true });

  const hasLocal = gitOk(['show-ref', '--verify', '--quiet', `refs/heads/${branch}`]);
  const hasRemote = gitOk(['show-ref', '--verify', '--quiet', `refs/remotes/origin/${branch}`]);
  let args;
  if (hasLocal) args = ['worktree', 'add', dir, branch];
  else if (hasRemote && !from) args = ['worktree', 'add', '--track', '-b', branch, dir, `origin/${branch}`];
  else args = ['worktree', 'add', '-b', branch, dir, from || 'HEAD'];

  log(c.cyan(`› git ${args.join(' ')}`));
  git(args);
  return { name: branch, path: dir };
}

async function newWorktree(branch, flags) {
  if (!branch) fail('Usage: wt new <branch> [--from <base>] [--no-install]');
  const wt = createWorktree(branch, flags.from, console.log);
  console.log(c.green(`Created ${wt.path}`));

  if (!flags['no-install']) installDeps(wt);
  else console.log(c.dim('Skipped npm install (run: npm run wt -- install ' + branch + ')'));
  console.log(c.bold(`\nStart it with: npm run wt -- run ${branch}`));
  return 0;
}

async function removeWorktree(query, flags) {
  const list = await describeAll();
  const wt = pickTarget(list, query);
  if (wt.isMain) fail('Refusing to remove the main checkout.');
  if (wt.running && !flags.force) fail(`${wt.name} looks like it is running (ports in use). Stop it first or pass --force.`);
  if (wt.dirty && !flags.force) fail(`${wt.name} has uncommitted changes. Commit/stash them or pass --force to discard.`);

  const warn = wt.dirty ? c.red(' It has uncommitted changes that will be LOST.') : '';
  if (!(await confirm(`Remove worktree "${wt.name}" at ${wt.path}?${warn} (the branch is kept)`, { yes: flags.yes }))) {
    console.log('Cancelled.');
    return 0;
  }
  git(['worktree', 'remove', ...(flags.force ? ['--force'] : []), wt.path]);
  console.log(c.green(`Removed ${wt.path}  (branch "${wt.branch ?? wt.name}" kept; delete with: git branch -d ${wt.branch ?? wt.name})`));
  return 0;
}

async function installWorktree(query) {
  const list = await describeAll();
  const wt = pickTarget(list, query);
  if (!wt.present) fail(`${wt.name}: directory is missing.`);
  installDeps(wt);
  console.log(c.green(`\nDependencies installed for ${wt.name}.`));
  return 0;
}

// ── The launcher's screen ───────────────────────────────────────────────────────────────────────

const openInBrowser = (url) => {
  const [cmd, ...args] = process.platform === 'darwin' ? ['open', url] : process.platform === 'win32' ? ['cmd', '/c', 'start', '', url] : ['xdg-open', url];
  spawn(cmd, args, { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
};

/** How often (ms) the running servers are looked up, and how long a count of an editor's maps holds. */
const POLL_MS = 2000;
const MAPS_MS = 30000;

async function dashboard() {
  const out = process.stdout;
  let list = await describeAll();
  let servers = new Map();
  const maps = new Map(); // editor port -> { pid, at, shown, own }
  let selected = Math.max(0, list.findIndex((w) => w.path === ROOT));
  let message = null;
  let prompt = null; // { label, value, done } or { question, done }
  let showLog = false;
  let closing = false;
  let finish = () => {};

  const runner = createRunner({ onChange: () => draw() });
  const view = (w) => {
    const run = runner.get(w.path);
    const found = servers.get(w.path);
    const port = run?.phase === 'running' ? run.editorPort : found?.editor?.port;
    return { ...viewOf(w, { run, servers: found, maps: maps.get(port) }), hasLog: Boolean(run?.log.length) };
  };
  const current = () => view(list[selected]);

  let frame = '';
  function draw() {
    if (closing) return;
    const log = showLog ? (runner.get(list[selected].path)?.log ?? null) : null;
    const lines = renderScreen({ views: list.map(view), selected, message, prompt, log, home: os.homedir() }, { cols: out.columns, rows: out.rows, color: useColor });
    const next = `\x1b[H${lines.map((l) => `${l}\x1b[K`).join('\n')}\x1b[J`;
    if (next !== frame) out.write(next);
    frame = next;
  }
  const say = (text, kind = 'ok') => {
    message = { text, kind };
    draw();
  };
  const reload = async () => {
    const at = list[selected]?.path;
    list = await describeAll();
    selected = Math.max(0, list.findIndex((w) => w.path === at));
    await poll();
  };

  /** Asks each running editor how many maps it shows and compares that with its worktree's own. */
  async function countMaps() {
    const editors = list.flatMap((w) => {
      const run = runner.get(w.path);
      const port = run?.phase === 'running' ? run.editorPort : run ? null : servers.get(w.path)?.editor?.port;
      return port ? [{ w, port, pid: servers.get(w.path)?.editor?.pid }] : [];
    });
    for (const port of maps.keys()) if (!editors.some((e) => e.port === port)) maps.delete(port);
    await Promise.all(
      editors.map(async ({ w, port, pid }) => {
        const was = maps.get(port);
        if (was && was.pid === pid && Date.now() - was.at < MAPS_MS) return;
        const shown = await mapsInEditor(port);
        maps.set(port, { pid, at: Date.now(), shown, own: mapsOnDisk(path.join(w.path, 'project')) });
      }),
    );
  }
  let polling = null;
  function poll() {
    polling ??= (async () => {
      try {
        servers = await findServers(list.filter((w) => w.present));
        await countMaps();
      } finally {
        polling = null;
        draw();
      }
    })();
    return polling;
  }

  async function start(desktop) {
    const wt = list[selected];
    message = null;
    await runner.start(wt, { desktop });
    await reload();
    const run = runner.get(wt.path);
    if (run?.phase === 'running') say(desktop ? `${wt.name} is up, its editor in a window of its own.` : `${wt.name} is up: e opens its editor, g its game.`);
  }

  async function stop() {
    const v = current();
    if (runner.isActive(v.wt.path)) {
      await runner.stop(v.wt.path);
      await reload();
      say(`${v.wt.name} stopped.`);
      return;
    }
    const found = servers.get(v.wt.path);
    prompt = {
      question: `${v.wt.name} was started in another terminal. Stop it?`,
      done: async () => {
        for (const { pid } of Object.values(found)) {
          try {
            process.kill(pid, 'SIGTERM');
          } catch {
            // gone already
          }
        }
        for (let i = 0; i < 20 && servers.has(v.wt.path); i++) {
          await new Promise((resolve) => setTimeout(resolve, 200));
          await poll();
        }
        if (servers.has(v.wt.path)) say(`${v.wt.name} did not stop: stop it in its own terminal.`, 'error');
        else say(`${v.wt.name} stopped.`);
      },
    };
    draw();
  }

  function create() {
    prompt = {
      label: 'New branch:',
      value: '',
      done: async (name) => {
        if (!name) return;
        const wt = createWorktree(name);
        list = await describeAll();
        selected = Math.max(0, list.findIndex((w) => w.name === wt.name));
        say(`${name} is made. Enter installs what it needs and starts it.`);
      },
    };
    draw();
  }

  function remove() {
    const { wt } = current();
    if (wt.dirty) return say(`${wt.name} has uncommitted changes. Commit them first, or: npm run wt -- rm ${wt.name} --force`, 'error');
    prompt = {
      question: `Remove the worktree ${wt.name}? Its folder is deleted, its branch stays.`,
      done: async () => {
        git(['worktree', 'remove', wt.path]);
        await reload();
        say(`${wt.name} removed. Its branch is still there.`);
      },
    };
    draw();
  }

  async function quit() {
    closing = true;
    if (runner.activeCount() > 0) out.write(`\x1b[H\x1b[J\n ${c.dim('Stopping what was started here…')}\n`);
    await runner.stopAll();
    finish(0);
  }
  function askQuit() {
    const n = runner.activeCount();
    if (n === 0) return quit();
    prompt = { question: `${n === 1 ? 'A worktree started here is' : `${n} worktrees started here are`} still running. Stop and quit?`, done: quit };
    draw();
  }

  async function onKey(text, key = {}) {
    if (closing) return;
    if (key.ctrl && key.name === 'c') return quit();
    if (prompt) {
      const p = prompt;
      if (key.name === 'escape' || (p.question !== undefined && text === 'n')) prompt = null;
      else if (p.question !== undefined) {
        if (text !== 'y' && key.name !== 'return') return;
        prompt = null;
        await p.done();
      } else if (key.name === 'return') {
        prompt = null;
        await p.done(p.value.trim());
      } else if (key.name === 'backspace') p.value = p.value.slice(0, -1);
      else if (text && !key.ctrl && !key.meta && text >= ' ') p.value += text;
      return draw();
    }
    if (showLog) {
      if (text === 'l' || text === 'q' || key.name === 'escape') showLog = false;
      return draw();
    }
    const v = current();
    const idle = v.state === 'stopped' || v.state === 'failed';
    if (key.name === 'up' || text === 'k') selected = (selected + list.length - 1) % list.length;
    else if (key.name === 'down' || text === 'j') selected = (selected + 1) % list.length;
    else if (/^[1-9]$/.test(text ?? '') && Number(text) <= list.length) selected = Number(text) - 1;
    else if (key.name === 'return') {
      if (idle) return start(false);
      if (v.state === 'running') return say(`${v.wt.name} already runs: e opens its editor, g its game, s stops it.`);
      return undefined;
    } else if (text === 'd' && idle) return start(true);
    else if (text === 'e' && v.editorPort) openInBrowser(editorUrl(v.editorPort));
    else if (text === 'g' && v.gamePort) openInBrowser(gameUrl(v.gamePort));
    else if (text === 's' && (v.state === 'running' || v.state === 'busy')) return stop();
    else if (text === 'l' && v.hasLog) showLog = true;
    else if (text === 'n') return create();
    else if (text === 'x' && idle && !v.wt.isMain) return remove();
    else if (text === 'r') {
      maps.clear();
      await reload();
    } else if (text === 'q') return askQuit();
    else return undefined;
    message = null;
    return draw();
  }

  const restore = () => out.write('\x1b[?25h\x1b[?1049l');
  const done = new Promise((resolve) => {
    finish = resolve;
  });
  const onKeypress = (text, key) =>
    void Promise.resolve(onKey(text, key)).catch((e) => {
      // a git message, or a bug: shown where the keys are, the servers stay up
      say(e.message, 'error');
    });
  process.on('exit', () => {
    runner.forceKill();
    restore();
  });
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => void quit());
  emitKeypressEvents(process.stdin);
  process.stdin.setRawMode(true);
  process.stdin.on('keypress', onKeypress);
  process.stdin.resume();
  out.on('resize', () => {
    frame = '';
    draw();
  });
  out.write('\x1b[?1049h\x1b[?25l\x1b[2J');
  draw();
  void poll();
  const timer = setInterval(() => void poll(), POLL_MS);

  const code = await done;
  clearInterval(timer);
  process.stdin.setRawMode(false);
  process.stdin.pause();
  return code;
}

// ── Entry ───────────────────────────────────────────────────────────────────────────────────────

export async function main(argv) {
  let args;
  try {
    args = parseArgs(argv);
  } catch (e) {
    console.error(c.red(e.message));
    return 2;
  }
  const { command, target, flags, passthrough } = args;

  try {
    if (flags.help || command === 'help') {
      console.log(help());
      return 0;
    }
    if (!command) {
      if (!isTTY) {
        printTable(await describeAll());
        return 0;
      }
      return await dashboard();
    }
    switch (command) {
      case 'list':
      case 'ls': {
        const list = await describeAll();
        if (flags.json) console.log(JSON.stringify(list, null, 2));
        else printTable(list);
        return 0;
      }
      case 'run':
      case 'start':
        return await runWorktree(target, flags, passthrough);
      case 'new':
      case 'add':
        return await newWorktree(target, flags);
      case 'install':
        return await installWorktree(target);
      case 'rm':
      case 'remove':
        return await removeWorktree(target, flags);
      default:
        // `wt feature-x` is shorthand for `wt run feature-x`
        return await runWorktree(command, flags, passthrough);
    }
  } catch (e) {
    if (e instanceof CliError) {
      console.error(c.red(e.message));
      return 1;
    }
    throw e;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (e) => {
      console.error(e);
      process.exit(1);
    },
  );
}
