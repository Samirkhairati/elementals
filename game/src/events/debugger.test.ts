// The graph debugger (docs/phase5-plan.md E1, E2): runs report their nodes, breakpoints hold a run, Continue / Step, the
// throttled snapshots, the HMR link and the relay between the game and the editors.
import { describe, it, expect, beforeEach } from 'vitest';
import { COMMAND_CATALOG, type GraphNode } from '@shared/engine/index.ts';
import { makeRig, flush, type Rig } from '@/test/rig';
import { GraphDebugger, type DebugSnapshot } from './debugger';
import { linkDebugger, DEBUG_COMMAND_EVENT, DEBUG_EVENT } from './debugLink';
import { createDebugRelay } from './debugRelayCore';

const node = (id: string, type: string, params: Record<string, unknown> = {}, out: Record<string, string> = {}): GraphNode => ({ id, type, params: { ...(COMMAND_CATALOG[type]?.defaultParams ?? {}), ...params }, out, x: 0, y: 0 });
const set = (id: string, sw: string, next?: string) => node(id, 'setSwitch', { id: sw, value: true }, next ? { next } : {});

let rig: Rig;
let dbg: GraphDebugger;
let sent: DebugSnapshot[];
beforeEach(() => {
  rig = makeRig();
  sent = [];
  let t = 0;
  dbg = new GraphDebugger({ sink: (s) => sent.push(s), intervalMs: 100, now: () => (t += 10), later: () => {} });
  rig.runtime.debugger = dbg;
});

describe('GraphDebugger', () => {
  it('a breakpoint holds the run before its node; Continue lets it go on', async () => {
    dbg.setBreakpoints(['b']);
    const run = rig.runGraph([node('start', 'start', {}, { next: 'a' }), set('a', 's1', 'b'), set('b', 's2')])!;
    await flush();
    expect(rig.runtime.flags.getSwitch('s1')).toBe(true);
    expect(rig.runtime.flags.getSwitch('s2')).toBe(false);
    expect(dbg.pausedAt).toEqual({ run: run.interpreter.id, node: 'b' });
    const last = sent[sent.length - 1];
    expect(last.paused).toMatchObject({ node: 'b', owner: { entity: run.entityId, state: 0 } });
    expect(last.runs[0].nodes).toEqual(['b']);
    expect(dbg.continue()).toBe(true);
    expect(await run.done).toBe('completed');
    expect(rig.runtime.flags.getSwitch('s2')).toBe(true);
    expect(dbg.pausedAt).toBeNull();
  });

  it('Step runs one node and stops at the next', async () => {
    dbg.setBreakpoints(['a']);
    const run = rig.runGraph([node('start', 'start', {}, { next: 'a' }), set('a', 's1', 'b'), set('b', 's2', 'c'), set('c', 's3')])!;
    await flush();
    expect(dbg.pausedAt?.node).toBe('a');
    dbg.step();
    await flush();
    expect(dbg.pausedAt?.node).toBe('b');
    expect(rig.runtime.flags.getSwitch('s1')).toBe(true);
    dbg.continue();
    await run.done;
    expect(rig.runtime.flags.getSwitch('s3')).toBe(true);
  });

  it('a run cancelled while held is let go', async () => {
    dbg.setBreakpoints(['a']);
    const run = rig.runGraph([node('start', 'start', {}, { next: 'a' }), set('a', 's1')])!;
    await flush();
    run.interpreter.cancel();
    expect(await run.done).toBe('cancelled');
    expect(dbg.pausedAt).toBeNull();
    expect(dbg.snapshot().runs).toEqual([]);
  });

  it('snapshots name the nodes entered since the last one, and breakpoints inside a common event hold too', async () => {
    rig.common.set('c', { version: 1, id: 'c', name: 'c', graph: { nodes: [node('cs', 'start', {}, { next: 'in' }), set('in', 's9')], frames: [] } });
    dbg.setBreakpoints(['in']);
    const run = rig.runGraph([node('start', 'start', {}, { next: 'call' }), node('call', 'callCommonEvent', { id: 'c' })])!;
    await flush();
    expect(dbg.snapshot().paused).toMatchObject({ node: 'in', common: 'c' });
    dbg.continue();
    await run.done;
    const all = sent.flatMap((s) => s.recent);
    expect(all).toEqual(expect.arrayContaining(['call', 'in']));
  });

  it('commands: breakpoints, toggle, continue', () => {
    dbg.command({ type: 'breakpoints', ids: ['x', '', 'y'] });
    expect(dbg.breakpoints).toEqual(['x', 'y']);
    expect(dbg.toggleBreakpoint('x')).toBe(false);
    expect(dbg.breakpoints).toEqual(['y']);
    expect(dbg.continue()).toBe(false);
  });
});

describe('the link and the relay', () => {
  it('linkDebugger sends snapshots and takes commands over the HMR channel', () => {
    const out: Array<[string, unknown]> = [];
    const handlers = new Map<string, (d: unknown) => void>();
    const d = new GraphDebugger({ later: () => {} });
    expect(linkDebugger(d, { send: (e, data) => out.push([e, data]), on: (e, cb) => handlers.set(e, cb) })).toBe(true);
    expect(out[0]).toEqual([DEBUG_EVENT, { type: 'hello' }]);
    handlers.get(DEBUG_COMMAND_EVENT)!({ type: 'breakpoints', ids: ['n1'] });
    expect(d.breakpoints).toEqual(['n1']);
    expect(out.some(([e, data]) => e === DEBUG_EVENT && (data as DebugSnapshot).breakpoints?.[0] === 'n1')).toBe(true);
    expect(linkDebugger(d, undefined)).toBe(false);
  });

  it('the relay passes snapshots to editors (the last one to a late editor) and keeps breakpoints for a late game', () => {
    const toGame: unknown[] = [];
    const relay = createDebugRelay((c) => toGame.push(c));
    const a: unknown[] = [];
    relay.listen((d) => a.push(d));
    relay.fromGame({ type: 'state', runs: [] });
    expect(a).toEqual([{ type: 'state', runs: [] }]);
    const b: unknown[] = [];
    const stop = relay.listen((d) => b.push(d));
    expect(b).toEqual([{ type: 'state', runs: [] }]);
    stop();
    expect(relay.listeners).toBe(1);
    expect(relay.fromEditor({ type: 'breakpoints', ids: ['n1', 3] })).toBe(true);
    expect(relay.fromEditor({ type: 'rm -rf' })).toBe(false);
    relay.fromGame({ type: 'hello' });
    expect(toGame).toEqual([{ type: 'breakpoints', ids: ['n1'] }, { type: 'breakpoints', ids: ['n1'] }]);
  });
});
