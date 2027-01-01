// The dev servers of the worktrees, for the launcher's screen (scripts/wt.mjs): which ones run (also those started in another
// terminal, on any port), how many maps an editor really shows, and starting / stopping them.
// Everything with side effects is injectable.
import { execFile, spawn as nodeSpawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checkInstalls } from './installs.mjs';
import { buildPlan, npmCommand } from './plan.mjs';
import { createSupervisor } from './supervisor.mjs';
import { defaultIsPortFree } from './worktree.mjs';

/** Env that would silently override a worktree's own ports, name or project folder. */
export const LEAKY_ENV = ['WORKTREE_NAME', 'VITE_WORKTREE_NAME', 'PORT', 'GAME_PORT', 'PORT_OFFSET', 'ELEMENTALS_PROJECT_DIR'];

export function cleanEnv(env = process.env, nodeDir = null) {
  const out = { ...env };
  for (const key of LEAKY_ENV) delete out[key];
  if (nodeDir) out.PATH = `${nodeDir}${path.delimiter}${env.PATH ?? ''}`;
  return out;
}

// ── Node ────────────────────────────────────────────────────────────────────────────────────────

/**
 * The Node to run a worktree with: this one when its major is the one in .nvmrc, else the newest such version nvm has.
 * Returns { version, dir } (`dir` = its bin directory, null = the one already running); the wrong version when there is none.
 */
export function nodeFor(rootDir, { version = process.versions.node, env = process.env, home = os.homedir(), readFile = fs.readFileSync, readdir = fs.readdirSync } = {}) {
  const current = { version, dir: null };
  let want;
  try {
    want = /^v?(\d+)/.exec(String(readFile(path.join(rootDir, '.nvmrc'), 'utf8')).trim())?.[1];
  } catch {
    return current;
  }
  if (!want || version.split('.')[0] === want) return current;
  const versions = path.join(env.NVM_DIR || path.join(home, '.nvm'), 'versions', 'node');
  let found = [];
  try {
    found = readdir(versions).filter((v) => v.startsWith(`v${want}.`));
  } catch {
    // no nvm
  }
  if (found.length === 0) return current;
  const best = found.sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).at(-1);
  return { version: best.slice(1), dir: path.join(versions, best, 'bin') };
}

// ── What runs ───────────────────────────────────────────────────────────────────────────────────

/** Runs a command; its output also when it exits with an error (lsof does when one of several things is not there). */
const output = (command, args) =>
  new Promise((resolve) => execFile(command, args, { encoding: 'utf8', timeout: 5000 }, (_error, stdout) => resolve(stdout ?? '')));

/** `lsof -Fpn` output as [{ pid, names }]. */
export function parseLsof(text) {
  const out = [];
  for (const line of String(text).split('\n')) {
    if (line.startsWith('p')) out.push({ pid: Number(line.slice(1)), names: [] });
    else if (line.startsWith('n')) out.at(-1)?.names.push(line.slice(1));
  }
  return out;
}

/**
 * The running dev servers of some worktrees: a Node process that listens on a port and runs in a worktree's `game` or `editor`
 * folder. Returns a Map: worktree path -> { game?: { port, pid }, editor?: { port, pid } }, the one of several on its usual port.
 */
export async function findServers(worktrees, { run = output, realpath = fs.realpathSync } = {}) {
  const found = new Map();
  const listening = parseLsof(await run('lsof', ['-nP', '-iTCP', '-sTCP:LISTEN', '-a', '-c', 'node', '-Fpn']));
  if (listening.length === 0) return found;
  const cwds = new Map(parseLsof(await run('lsof', ['-a', '-p', listening.map((p) => p.pid).join(','), '-d', 'cwd', '-Fpn'])).map((p) => [p.pid, p.names[0]]));
  const real = (p) => {
    try {
      return realpath(p);
    } catch {
      return p;
    }
  };
  for (const wt of worktrees) {
    const servers = {};
    for (const kind of ['game', 'editor']) {
      const dir = path.join(real(wt.path), kind);
      const ports = listening
        .filter((p) => cwds.get(p.pid) === dir)
        .flatMap((p) => p.names.map((name) => ({ pid: p.pid, port: Number(/:(\d+)$/.exec(name)?.[1]) })))
        .filter((s) => s.port > 0);
      if (ports.length > 0) servers[kind] = ports.find((s) => s.port === wt[`${kind}Port`]) ?? ports[0];
    }
    if (servers.game || servers.editor) found.set(wt.path, servers);
  }
  return found;
}

// ── Maps ────────────────────────────────────────────────────────────────────────────────────────

/** A scene file that is a map (`map` in older files). */
const isLevel = (scene) => Boolean(scene && typeof scene === 'object' && (scene.level || scene.map));

/** How many maps a project folder holds; null when there is no such folder. */
export function mapsOnDisk(projectDir) {
  if (!fs.existsSync(projectDir)) return null;
  const files = (dir) => {
    try {
      return fs.readdirSync(path.join(projectDir, dir), { recursive: true }).filter((f) => String(f).endsWith('.json')).map((f) => path.join(projectDir, dir, String(f)));
    } catch {
      return [];
    }
  };
  const levels = files('scenes').filter((file) => {
    try {
      return isLevel(JSON.parse(fs.readFileSync(file, 'utf8')));
    } catch {
      return false;
    }
  });
  return files('maps').length + levels.length;
}

/** How many maps the editor at a port lists; null when it cannot be asked (an older one, or not ready). */
export async function mapsInEditor(port, { fetch: get = fetch } = {}) {
  const ask = async (channel) => {
    const res = await get(`http://localhost:${port}/__api/${channel}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"args":[]}',
      signal: AbortSignal.timeout(10000),
    });
    return res.json();
  };
  try {
    const maps = await ask('get-maps');
    if (!maps.success) return null;
    const scenes = await ask('list-scenes').catch(() => null);
    return maps.maps.length + (scenes?.success ? scenes.scenes.filter((s) => isLevel(s.scene)).length : 0);
  } catch {
    return null;
  }
}

// ── Starting and stopping ───────────────────────────────────────────────────────────────────────

const LOG_LINES = 500;
// eslint-disable-next-line no-control-regex
const ANSI = /\x1b\[[0-9;?]*[A-Za-z]/g;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const answers = async (port) => {
  try {
    return (await fetch(`http://localhost:${port}/`, { signal: AbortSignal.timeout(2000) })).ok;
  } catch {
    return false;
  }
};

/**
 * Starts worktrees and keeps track of them. A run is { phase, gamePort, editorPort, log, error, desktop, startedAt } with the phases
 * `installing`, `preparing`, `starting`, `running`, `stopping` and `failed` (kept until the next start, for its message and log).
 */
export function createRunner({
  onChange = () => {},
  spawn = nodeSpawn,
  plan = buildPlan,
  installs = checkInstalls,
  node = nodeFor,
  isPortFree = defaultIsPortFree,
  ready = answers,
  supervise = createSupervisor,
  exists = fs.existsSync,
  env = process.env,
  timeoutMs = 90000,
} = {}) {
  const runs = new Map();
  const active = (run) => run !== undefined && run.phase !== 'failed';

  const say = (run, text) => {
    for (const line of String(text).replace(ANSI, '').split(/\r?\n/)) if (line.trim()) run.log.push(line.trimEnd());
    run.log.splice(0, Math.max(0, run.log.length - LOG_LINES));
    onChange();
  };
  const piped = (run) => (command, args, options) => {
    const child = spawn(command, args, { ...options, stdio: ['ignore', 'pipe', 'pipe'] });
    for (const stream of [child.stdout, child.stderr]) stream?.setEncoding('utf8').on('data', (text) => say(run, text));
    return child;
  };
  const setPhase = (run, phase) => {
    run.phase = phase;
    onChange();
  };

  /** One command to its end, under the run's supervisor so that stopping the run stops it. Its exit code. */
  async function step(run, command, args, options) {
    const sup = supervise({ spawn: piped(run), log: () => {} });
    run.sup = sup;
    sup.start(command, command, args, options);
    return sup.done;
  }

  async function prepare(wt, run) {
    const { version, dir } = node(wt.path);
    const childEnv = cleanEnv(env, dir);
    const npm = npmCommand();
    const options = { cwd: wt.path, env: childEnv };

    const missing = installs(wt.path, { nodeVersion: version });
    const wrongNode = missing.find((p) => p.pkg === 'node');
    if (wrongNode) throw new Error(`Needs ${/needs (Node \d+)/.exec(wrongNode.missing)?.[1] ?? 'another Node'}: nvm install`);
    for (const pkg of ['game', 'editor']) {
      if (!missing.some((p) => p.pkg === pkg)) continue;
      setPhase(run, 'installing');
      say(run, `npm install (${pkg})`);
      if ((await step(run, npm.command, ['install', '--prefix', pkg], { ...options, shell: npm.shell })) !== 0) throw new Error(`npm install failed for the ${pkg}`);
      if (run.stopping) return null;
    }

    setPhase(run, 'preparing');
    if (exists(path.join(wt.path, 'scripts', 'sync-assets.mjs'))) {
      // as `npm run dev` does: a project with an error still starts, the editor is where it gets fixed
      const code = await step(run, dir ? path.join(dir, 'node') : process.execPath, ['scripts/sync-assets.mjs', '--write'], options);
      if (run.stopping) return null;
      if (code !== 0) say(run, 'The asset sync reported a problem: the game uses the files it had.');
    }
    const taken = new Set([...runs.values()].filter((r) => r !== run && active(r)).flatMap((r) => [r.gamePort, r.editorPort]));
    const made = await plan({ rootDir: wt.path, env: childEnv, isPortFree: async (port) => !taken.has(port) && isPortFree(port) });
    if (made.runtime.busy.length > 0) throw new Error(`Port ${made.runtime.busy.map((b) => b.port).join(' and ')} is in use by another program`);
    return { ...made, childEnv };
  }

  /** Waits until both servers answer; false = it stopped or took too long. */
  async function waitReady(run) {
    const end = Date.now() + timeoutMs;
    while (Date.now() < end && !run.stopping && !run.ended) {
      if ((await Promise.all([ready(run.gamePort), ready(run.editorPort)])).every(Boolean)) return true;
      await sleep(250);
    }
    return false;
  }

  /** Starts the game and the editor of a worktree: in the browser, or with its desktop window. Resolves when they answer. */
  async function start(wt, { desktop = false } = {}) {
    if (active(runs.get(wt.path))) return;
    const run = { phase: 'preparing', log: [], error: null, desktop, gamePort: null, editorPort: null, startedAt: null, sup: null, stopping: false, ended: false };
    runs.set(wt.path, run);
    onChange();
    const fail = (message) => {
      if (run.stopping) return;
      run.error = message;
      setPhase(run, 'failed');
    };
    try {
      const made = await prepare(wt, run);
      if (made && !run.stopping) {
        run.gamePort = made.runtime.gamePort;
        run.editorPort = made.runtime.editorPort;
        setPhase(run, 'starting');
        const sup = supervise({ spawn: piped(run), log: (m) => say(run, m) });
        run.sup = sup;
        for (const cmd of made.commands) {
          const args = cmd.name === 'editor' && !desktop ? ['run', 'dev', '--prefix', 'editor'] : cmd.args;
          sup.start(cmd.name, cmd.command, args, { cwd: cmd.cwd, shell: cmd.shell, env: { ...made.childEnv, ...cmd.env } });
        }
        void sup.done.then((code) => {
          run.ended = true;
          // closing the desktop window ends a run on purpose
          if (desktop && code === 0 && !run.stopping) {
            runs.delete(wt.path);
            onChange();
          } else fail('It stopped by itself');
        });
        if (await waitReady(run)) {
          run.startedAt = Date.now();
          setPhase(run, 'running');
        } else if (!run.ended && !run.stopping) {
          await sup.shutdown(1);
          fail('It did not answer in time');
        }
      }
    } catch (error) {
      fail(error.message);
    }
    if (run.stopping && run.sup === null) runs.delete(wt.path);
  }

  /** Stops what `start` started, with every process it made. */
  async function stop(wtPath) {
    const run = runs.get(wtPath);
    if (!active(run)) return;
    run.stopping = true;
    setPhase(run, 'stopping');
    await run.sup?.shutdown(0);
    if (runs.get(wtPath) === run) runs.delete(wtPath);
    onChange();
  }

  return {
    start,
    stop,
    get: (wtPath) => runs.get(wtPath),
    isActive: (wtPath) => active(runs.get(wtPath)),
    activeCount: () => [...runs.values()].filter(active).length,
    stopAll: () => Promise.all([...runs.keys()].map(stop)),
    /** At once, for a process that is exiting. */
    forceKill: () => runs.forEach((run) => run.sup?.forceKill()),
  };
}
