// What the worktree launcher shows (scripts/wt.mjs): pure, a state in and lines of text out.
import path from 'node:path';

export const editorUrl = (port) => `http://localhost:${port}/#/editor`;
export const gameUrl = (port) => `http://localhost:${port}`;

const PHASES = { installing: 'installing…', preparing: 'getting ready…', starting: 'starting…', stopping: 'stopping…' };

/** "12 min", "2 h 5 min". */
export function since(ms) {
  const minutes = Math.floor(ms / 60000);
  if (minutes < 1) return 'just started';
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

/**
 * One worktree as the screen sees it: `run` = started here (see createRunner), `servers` = found running (see findServers), `maps` = { shown, own }.
 * state: running | busy | failed | stopped | missing; `outside` = started in another terminal.
 */
export function viewOf(wt, { run, servers, maps, now = Date.now() } = {}) {
  const view = { wt, state: 'stopped', outside: false, editorPort: null, gamePort: null, text: 'stopped', notes: [], warning: null };
  if (!wt.present) return { ...view, state: 'missing', text: 'its folder is gone' };
  if (run && PHASES[run.phase]) return { ...view, state: 'busy', text: PHASES[run.phase] };
  if (run?.phase === 'running') {
    Object.assign(view, { state: 'running', editorPort: run.editorPort, gamePort: run.gamePort, text: `running, ${since(now - run.startedAt)}` });
    if (run.desktop) view.notes.push('desktop editor');
  } else if (servers) {
    const both = servers.editor && servers.game;
    Object.assign(view, {
      state: 'running',
      outside: true,
      editorPort: servers.editor?.port ?? null,
      gamePort: servers.game?.port ?? null,
      text: both ? 'running in another terminal' : `only the ${servers.editor ? 'editor' : 'game'} runs, in another terminal`,
    });
  } else if (run?.phase === 'failed') {
    return { ...view, state: 'failed', text: run.error };
  } else {
    if (wt.missingInstalls.some((p) => p.pkg === 'node')) view.warning = 'needs another Node version (nvm install)';
    else if (wt.missingInstalls.length > 0) view.notes.push('will install first');
  }
  if (view.editorPort && maps?.shown !== null && maps !== undefined) {
    view.notes.push(`${maps.shown} map${maps.shown === 1 ? '' : 's'}`);
    if (maps.own !== null && maps.shown !== maps.own) {
      view.warning = `Its editor shows ${maps.shown} map${maps.shown === 1 ? '' : 's'}, this worktree has ${maps.own}: it was started on another project folder. Stop it and start it here.`;
    }
  }
  if (wt.dirty) view.notes.push('uncommitted changes');
  return view;
}

/** The keys that do something for a view: [key, what it does]. */
export function keysFor(view) {
  const keys = [];
  if (view?.state === 'stopped' || view?.state === 'failed') keys.push(['enter', view.state === 'failed' ? 'try again' : 'start'], ['d', 'start with desktop editor']);
  if (view?.editorPort) keys.push(['e', 'open editor']);
  if (view?.gamePort) keys.push(['g', 'open game']);
  if (view?.state === 'running' || view?.state === 'busy') keys.push(['s', 'stop']);
  if (view?.hasLog) keys.push(['l', 'log']);
  keys.push(['n', 'new']);
  if (view && !view.wt.isMain && (view.state === 'stopped' || view.state === 'failed')) keys.push(['x', 'remove']);
  keys.push(['r', 'refresh'], ['q', 'quit']);
  return keys;
}

const painter = (color) => {
  const paint = (code) => (s) => (color ? `\x1b[${code}m${s}\x1b[0m` : s);
  return { bold: paint('1'), dim: paint('2'), red: paint('31'), green: paint('32'), yellow: paint('33'), blue: paint('34'), cyan: paint('36') };
};

/** Cuts plain text to a width. */
export const fit = (text, width) => (text.length <= width ? text : `${text.slice(0, Math.max(0, width - 1))}…`);

/** Plain text in lines of a width, broken at spaces. */
export function wrap(text, width) {
  const lines = [''];
  for (const word of text.split(' ')) {
    if (lines.at(-1) && lines.at(-1).length + 1 + word.length > width) lines.push(word);
    else lines[lines.length - 1] += (lines.at(-1) ? ' ' : '') + word;
  }
  return lines;
}

/** `key label` pairs in rows of a width. */
function keyRows(keys, width, c) {
  const rows = [];
  let row = '';
  let used = 0;
  for (const [key, label] of keys) {
    const size = key.length + 1 + label.length;
    if (used > 0 && used + 3 + size > width) {
      rows.push(row);
      [row, used] = ['', 0];
    }
    row += `${used > 0 ? '   ' : ''}${c.cyan(key)} ${label}`;
    used += (used > 0 ? 3 : 0) + size;
  }
  return [...rows, row];
}

const shortPath = (p, home) => (home && p.startsWith(home + path.sep) ? `~${p.slice(home.length)}` : p);

/**
 * The whole screen as lines, at most `rows` of at most `cols` characters.
 * state: { views, selected, message: { text, kind }, prompt: { label, value } | { question }, log: string[] | null, home }
 */
export function renderScreen(state, { cols = 80, rows = 24, color = true } = {}) {
  const c = painter(color);
  const width = Math.max(40, cols) - 2;
  const { views, selected, message, prompt, log, home = '' } = state;
  const view = views[selected];
  const line = c.dim('─'.repeat(width));
  const ask = () =>
    prompt.question !== undefined
      ? [...wrap(prompt.question, width - 2).map((t) => c.yellow(t)), `${c.cyan('y')} yes   ${c.cyan('n')} no`]
      : [`${c.bold(prompt.label)} ${prompt.value}${c.cyan('▏')}`, c.dim('enter to go on, esc to cancel')];

  if (log) {
    const room = Math.max(1, rows - 5);
    const tail = log.slice(-room).map((l) => fit(l, width));
    return ['', c.bold(`Log of ${view.wt.name}`), line, ...tail, ...Array(Math.max(0, room - tail.length)).fill(''), line, `${c.cyan('l')} or ${c.cyan('esc')} back`].map((l) => (l ? ` ${l}` : ''));
  }

  const running = views.filter((v) => v.state === 'running').length;
  const head = ['', `${c.bold('Elementals worktrees')}  ${c.dim(running > 0 ? `${running} of ${views.length} running` : 'none running')}`, line];

  const nameWidth = Math.min(28, Math.max(...views.map((v) => v.wt.name.length), 8));
  const dots = { running: c.green('●'), busy: c.yellow('◐'), failed: c.red('✗'), missing: c.red('✗'), stopped: c.dim('○') };
  const blocks = views.map((v, i) => {
    const picked = i === selected;
    const rest = fit([v.text, ...v.notes].join(' · '), width - nameWidth - 6);
    const name = fit(v.wt.name, nameWidth).padEnd(nameWidth);
    const tint = { running: c.green, busy: c.yellow, failed: c.red, missing: c.red }[v.state] ?? c.dim;
    const out = [`${picked ? c.cyan('❯') : ' '} ${dots[v.state]} ${picked ? c.bold(name) : name}  ${tint(rest)}`];
    if (v.editorPort) out.push(`      Editor  ${c.blue(editorUrl(v.editorPort))}`);
    if (v.gamePort) out.push(`      Game    ${c.blue(gameUrl(v.gamePort))}`);
    if (v.warning) out.push(...wrap(v.warning, width - 6).map((t) => `      ${c.yellow(t)}`));
    return out;
  });

  const foot = [line];
  if (view) foot.push(c.dim(fit(shortPath(view.wt.path, home), width)));
  if (prompt) foot.push(...ask());
  else {
    if (message) foot.push(...wrap(message.text, width).map((t) => (message.kind === 'error' ? c.red(t) : c.green(t))));
    foot.push(...keyRows([['↑↓', 'pick'], ...keysFor(view)], width, c));
  }

  // more worktrees than fit: as many as do, the picked one among them
  const room = Math.max(1, rows - head.length - foot.length - 1);
  let [from, to] = [selected, selected + 1];
  const size = (a, b) => blocks.slice(a, b).reduce((n, block) => n + block.length, 0);
  while (from > 0 && size(from - 1, to) <= room) from--;
  while (to < blocks.length && size(from, to + 1) <= room) to++;
  const body = blocks.slice(from, to).flat().slice(0, room);
  return [...head, ...body, ...foot].map((l) => (l ? ` ${l}` : ''));
}
