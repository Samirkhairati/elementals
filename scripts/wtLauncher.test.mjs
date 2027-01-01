// The launcher's screen: what it shows (lib/wtScreen.mjs) and the servers behind it (lib/wtServers.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fit, keysFor, renderScreen, since, viewOf, wrap } from './lib/wtScreen.mjs';
import { cleanEnv, createRunner, findServers, mapsInEditor, mapsOnDisk, nodeFor, parseLsof } from './lib/wtServers.mjs';

const wtOf = (name, more = {}) => ({ name, path: `/wts/${name}`, isMain: false, present: true, missingInstalls: [], dirty: false, gamePort: 5275, editorPort: 5274, ...more });
const keyNames = (view) => keysFor(view).map(([key]) => key);

// ── screen ──────────────────────────────────────────────────────────────────────────────────────

test('since, fit and wrap', () => {
  assert.equal(since(20_000), 'just started');
  assert.equal(since(12 * 60_000), '12 min');
  assert.equal(since(125 * 60_000), '2 h 5 min');
  assert.equal(fit('abcdef', 4), 'abc…');
  assert.deepEqual(wrap('one two three', 7), ['one two', 'three']);
});

test('viewOf: stopped, started here, started elsewhere, failed, gone', () => {
  const wt = wtOf('a');
  assert.equal(viewOf(wt).state, 'stopped');
  assert.equal(viewOf(wtOf('a', { present: false })).state, 'missing');

  const run = { phase: 'running', gamePort: 5375, editorPort: 5374, startedAt: 0 };
  const here = viewOf(wt, { run, now: 60_000, maps: { shown: 9, own: 9 } });
  assert.deepEqual([here.state, here.outside, here.editorPort, here.gamePort, here.warning], ['running', false, 5374, 5375, null]);
  assert.deepEqual(here.notes, ['9 maps']);

  const game = viewOf(wt, { servers: { game: { port: 8675, pid: 1 } } });
  assert.deepEqual([game.state, game.outside, game.editorPort, game.gamePort], ['running', true, null, 8675]);
  assert.match(game.text, /only the game/);

  const failed = viewOf(wt, { run: { phase: 'failed', error: 'npm install failed' } });
  assert.deepEqual([failed.state, failed.text], ['failed', 'npm install failed']);
});

test('viewOf: an editor that shows other maps than the worktree has is called out', () => {
  const servers = { editor: { port: 5199, pid: 1 } };
  assert.match(viewOf(wtOf('a'), { servers, maps: { shown: 0, own: 9 } }).warning, /shows 0 maps, this worktree has 9/);
  const unknown = viewOf(wtOf('a'), { servers, maps: { shown: null, own: 9 } });
  assert.deepEqual([unknown.warning, unknown.notes], [null, []], 'an editor that cannot be asked is no problem');
});

test('keysFor offers what the worktree can do', () => {
  assert.ok(keyNames(viewOf(wtOf('a'))).includes('enter'));
  assert.ok(keyNames(viewOf(wtOf('a'))).includes('x'));
  assert.ok(!keyNames(viewOf(wtOf('main', { isMain: true }))).includes('x'), 'the main checkout is never removed');
  const running = keyNames(viewOf(wtOf('a'), { servers: { game: { port: 1, pid: 1 } } }));
  assert.ok(running.includes('s') && running.includes('g'));
  assert.ok(!running.includes('e') && !running.includes('enter') && !running.includes('x'));
});

test('renderScreen: full links, and it always fits', () => {
  const views = Array.from({ length: 12 }, (_, i) => viewOf(wtOf(`tree-${i}`), { servers: { editor: { port: 6000 + i, pid: 1 }, game: { port: 7000 + i, pid: 2 } } }));
  const all = renderScreen({ views, selected: 0 }, { cols: 90, rows: 60, color: false }).join('\n');
  assert.ok(all.includes('http://localhost:6000/#/editor') && all.includes('http://localhost:7011'));
  for (const selected of [0, 6, 11]) {
    const lines = renderScreen({ views, selected }, { cols: 60, rows: 18, color: false });
    assert.ok(lines.length <= 18, `${lines.length} lines`);
    assert.ok(lines.every((l) => l.length <= 60));
    assert.ok(lines.some((l) => l.includes(`❯ ● tree-${selected} `)), 'the picked one is in view');
  }
  const log = renderScreen({ views, selected: 1, log: Array.from({ length: 99 }, (_, i) => `line ${i}`) }, { cols: 60, rows: 18, color: false });
  assert.ok(log.length <= 18 && log.some((l) => l.includes('line 98')));
});

// ── servers ─────────────────────────────────────────────────────────────────────────────────────

test('cleanEnv drops ports, names and the project folder, and puts a Node first', () => {
  const env = cleanEnv({ PATH: '/bin', PORT: '1', GAME_PORT: '2', ELEMENTALS_PROJECT_DIR: '/tmp/gone', HOME: '/h' }, '/node/bin');
  assert.deepEqual(env, { PATH: `/node/bin${path.delimiter}/bin`, HOME: '/h' });
});

test('nodeFor: the running one when it fits, else the newest fitting one of nvm', () => {
  const io = { env: {}, home: '/h', readFile: () => '24\n', readdir: () => ['v20.1.0', 'v24.9.0', 'v24.22.2'] };
  assert.deepEqual(nodeFor('/r', { ...io, version: '24.1.0' }), { version: '24.1.0', dir: null });
  assert.deepEqual(nodeFor('/r', { ...io, version: '20.10.0' }), { version: '24.22.2', dir: path.join('/h', '.nvm', 'versions', 'node', 'v24.22.2', 'bin') });
  assert.deepEqual(nodeFor('/r', { ...io, readdir: () => [], version: '20.10.0' }), { version: '20.10.0', dir: null });
});

test('findServers: by the folder a server runs in, whatever its port', async () => {
  const listening = 'p10\nf1\nn[::1]:8675\np11\nf1\nn127.0.0.1:5199\np12\nf1\nn*:3000\n';
  const cwds = 'p10\nfcwd\nn/wts/a/game\np11\nfcwd\nn/wts/a/editor\np12\nfcwd\nn/elsewhere\n';
  assert.deepEqual(parseLsof(listening)[0], { pid: 10, names: ['[::1]:8675'] });
  const run = async (_cmd, args) => (args.includes('cwd') ? cwds : listening);
  const found = await findServers([wtOf('a'), wtOf('b')], { run, realpath: (p) => p });
  assert.deepEqual([...found], [['/wts/a', { game: { pid: 10, port: 8675 }, editor: { pid: 11, port: 5199 } }]]);
  assert.equal((await findServers([wtOf('a')], { run: async () => '' })).size, 0);
});

test('maps: counted on disk and in an editor the same way', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wt-maps-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  assert.equal(mapsOnDisk(path.join(dir, 'gone')), null);
  fs.mkdirSync(path.join(dir, 'scenes', 'maps'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'maps'));
  fs.writeFileSync(path.join(dir, 'maps', 'old.json'), '{}');
  fs.writeFileSync(path.join(dir, 'scenes', 'maps', 'town.json'), '{"level":{}}');
  fs.writeFileSync(path.join(dir, 'scenes', 'chest.json'), '{"root":{}}');
  fs.writeFileSync(path.join(dir, 'scenes', 'broken.json'), '{');
  assert.equal(mapsOnDisk(dir), 2);

  const answer = { 'get-maps': { success: true, maps: [{}] }, 'list-scenes': { success: true, scenes: [{ scene: { level: {} } }, { scene: {} }] } };
  const get = async (url) => ({ json: async () => answer[url.split('/').at(-1)] });
  assert.equal(await mapsInEditor(1, { fetch: get }), 2);
  assert.equal(await mapsInEditor(1, { fetch: async () => { throw new Error('down'); } }), null);
});

/** A runner over fake processes; `exits` = the exit code a command ends with by itself. */
function rig({ exits = {}, ...options } = {}) {
  const started = [];
  const supervise = ({ spawn }) => {
    let end;
    const done = new Promise((resolve) => (end = resolve));
    return {
      done,
      forceKill: () => {},
      shutdown: async (code) => (end(code), done),
      start: (name, command, args, opts) => {
        spawn(command, args, opts);
        started.push({ name, args: args.join(' '), env: opts.env });
        const code = Object.entries(exits).find(([part]) => args.join(' ').includes(part))?.[1];
        if (code !== undefined) setImmediate(() => end(code));
      },
    };
  };
  const spawn = () => Object.assign(new EventEmitter(), { stdout: null, stderr: null });
  const plan = async ({ isPortFree }) => {
    const offset = (await isPortFree(5275)) ? 1 : 2;
    return {
      runtime: { gamePort: 5175 + offset * 100, editorPort: 5174 + offset * 100, busy: [] },
      commands: ['game', 'editor'].map((name) => ({ name, command: 'npm', args: ['run', name === 'game' ? 'dev' : 'electron:dev', '--prefix', name], cwd: '/', env: { PORT: '1' } })),
    };
  };
  const runner = createRunner({
    spawn, supervise, plan, installs: () => [], node: () => ({ version: '24.0.0', dir: null }), isPortFree: async () => true, ready: async () => true,
    exists: () => true, env: { ELEMENTALS_PROJECT_DIR: '/tmp/gone' }, ...options, // prettier-ignore
  });
  return { runner, started };
}
const synced = { 'sync-assets': 0 };

test('runner: starts both servers in the browser, on the own project, several at once; stop ends one', async () => {
  const { runner, started } = rig({ exits: synced });
  await runner.start(wtOf('a'));
  await runner.start(wtOf('b'));
  assert.deepEqual(started.slice(0, 3).map((s) => s.args), ['scripts/sync-assets.mjs --write', 'run dev --prefix game', 'run dev --prefix editor']);
  assert.ok(started.every((s) => s.env.ELEMENTALS_PROJECT_DIR === undefined));
  assert.deepEqual([runner.get('/wts/a').phase, runner.get('/wts/a').gamePort, runner.get('/wts/b').gamePort], ['running', 5275, 5375], 'no shared ports');
  await runner.stop('/wts/a');
  assert.equal(runner.get('/wts/a'), undefined);
  assert.equal(runner.activeCount(), 1);
});

test('runner: the desktop editor, and closing its window ends the run', async () => {
  let close;
  const closed = new Promise((resolve) => (close = resolve));
  const started = [];
  const supervise = () => ({ done: closed, forceKill: () => {}, shutdown: async () => closed, start: (_name, _command, args) => started.push(args.join(' ')) });
  const { runner } = rig({ supervise, exists: () => false });
  await runner.start(wtOf('a'), { desktop: true });
  assert.equal(started.at(-1), 'run electron:dev --prefix editor');
  assert.equal(runner.get('/wts/a').phase, 'running');
  close(0);
  await closed;
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(runner.get('/wts/a'), undefined, 'stopped, not failed');
});

test('runner: installs what is missing first; a failure says what failed and can be tried again', async () => {
  const installs = () => [{ pkg: 'editor', missing: 'vite', fix: '' }];
  const ok = rig({ exits: { ...synced, install: 0 }, installs });
  await ok.runner.start(wtOf('a'));
  assert.equal(ok.started[0].args, 'install --prefix editor');
  assert.equal(ok.runner.get('/wts/a').phase, 'running');

  const bad = rig({ exits: { ...synced, install: 1 }, installs });
  await bad.runner.start(wtOf('a'));
  assert.deepEqual([bad.runner.get('/wts/a').phase, bad.runner.get('/wts/a').error], ['failed', 'npm install failed for the editor']);
  assert.equal(bad.runner.isActive('/wts/a'), false);

  const node = rig({ installs: () => [{ pkg: 'node', missing: 'Node 20.1.0 (this project needs Node 24, see .nvmrc)' }] });
  await node.runner.start(wtOf('a'));
  assert.match(node.runner.get('/wts/a').error, /Node 24/);
});

test('runner: a server that dies or never answers is a failure', async () => {
  const died = rig({ exits: { ...synced, 'prefix game': 1 }, ready: async () => false });
  await died.runner.start(wtOf('a'));
  assert.deepEqual([died.runner.get('/wts/a').phase, died.runner.get('/wts/a').error], ['failed', 'It stopped by itself']);
  const silent = rig({ exits: synced, ready: async () => false, timeoutMs: 20 });
  await silent.runner.start(wtOf('a'));
  assert.equal(silent.runner.get('/wts/a').phase, 'failed');
});
