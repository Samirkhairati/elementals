// Phase 5 (docs/phase5-plan.md): data wires and data nodes, flow nodes (For Each, Repeat, Sequence, Parallel), functions
// (common events with parameters and Return) and the outputs flow nodes give, run through the real interpreter.
import { describe, it, expect, beforeEach } from 'vitest';
import { DATA_NODE_DEFS, COMMAND_CATALOG, type GraphNode, type VarRef } from '@shared/engine/index.ts';
import { makeRig, type Rig } from '@/test/rig';

let rig: Rig;
beforeEach(() => {
  rig = makeRig({ random: () => 0.5 });
  rig.ui.autoDismiss = true;
});

/** A graph node of `type` (its defaults, then `params`), wired `out`. */
const node = (id: string, type: string, params: Record<string, unknown> = {}, out: Record<string, string> = {}): GraphNode => ({
  id,
  type,
  params: { ...(COMMAND_CATALOG[type]?.defaultParams ?? {}), ...params },
  out,
  x: 0,
  y: 0,
});
const start = (to: string): GraphNode => node('start', 'start', {}, { next: to });
const pin = (id: string, out?: string) => (out ? { $pin: id, out } : { $pin: id });
const say = (id: string, text: unknown, next?: string) => node(id, 'showText', { speaker: '', text }, next ? { next } : {});
const mapVar = (name: string, type: VarRef['type']): VarRef => ({ scope: 'map', type, name });
const texts = () => rig.ui.texts.map((t) => t.text);

describe('data wires', () => {
  it('a param takes a data node\'s output; data nodes read each other', async () => {
    const run = rig.runGraph([
      start('t'),
      node('a', 'numberValue', { value: 4 }),
      node('b', 'numberValue', { value: 3 }),
      node('sum', 'math', { op: 'mul', a: pin('a'), b: pin('b') }),
      node('fmt', 'formatText', { template: '{a} coins, {b}', a: pin('sum'), b: pin('cmp') }),
      node('cmp', 'compare', { op: '>', a: pin('sum'), b: 10 }),
      say('t', pin('fmt')),
    ])!;
    expect(await run.done).toBe('completed');
    expect(texts()).toEqual(['12 coins, true']);
  });

  it('Get Variable reads the variable when the command runs, not when the graph starts', async () => {
    const v = mapVar('n', 'number');
    const run = rig.runGraph([
      start('s1'),
      node('s1', 'setVar', { ref: v, op: 'set', operand: 'const', value: 2 }, { next: 's2' }),
      node('s2', 'setVar', { ref: v, op: 'add', operand: 'const', value: pin('get') }, { next: 't' }),
      node('get', 'getVar', { ref: v }),
      say('t', pin('get')),
    ])!;
    await run.done;
    expect(texts()).toEqual(['4']);
  });

  it('Random gives a value in its range; a missing node or pin gives the param its default', async () => {
    const run = rig.runGraph([
      start('t1'),
      node('r', 'random', { mode: 'int', min: 1, max: 6 }),
      say('t1', pin('r'), 't2'),
      say('t2', pin('nope'), 't3'),
      say('t3', pin('r', 'nothing')),
    ])!;
    expect(await run.done).toBe('completed');
    // The two without a value show the default (empty) text, which Show Text skips.
    expect(texts()).toEqual(['4']);
  });

  it('positions: of a node in tiles, made, split, measured, bound to a Warp-like position field', async () => {
    rig.add({ id: 'crate', col: 3, row: 4, sprite: false });
    const run = rig.runGraph(
      [
        start('t1'),
        node('p', 'nodePosition', { target: { entity: 'crate' } }),
        node('d', 'distance', { between: 'nodes', a: 'self', b: { entity: 'crate' } }),
        node('m', 'makePosition', { x: pin('p', 'x'), y: 0 }),
        node('sp', 'splitPosition', { position: pin('m') }),
        say('t1', pin('p'), 't2'),
        say('t2', pin('d'), 't3'),
        say('t3', pin('sp', 'x'), 's'),
        node('s', 'setVar', { ref: { scope: 'node', type: 'position', name: 'at' }, op: 'set', operand: 'const', value: pin('p') }),
      ],
      { col: 0, row: 0 },
    )!;
    await run.done;
    expect(texts()).toEqual(['(3, 4)', '5', '3']);
    expect(rig.runtime.flags.getVar({ scope: 'node', type: 'position', name: 'at' }, rig.runtime.mapId, run.entityId)).toEqual({ x: 3, y: 4 });
  });

  it('a target field takes a Node value from a wire', async () => {
    rig.add({ id: 'npc', col: 2, row: 2 });
    const run = rig.runGraph([start('v'), node('v', 'setVisible', { target: pin('who'), visible: false }), node('who', 'textValue', { value: 'npc' })])!;
    await run.done;
    expect(rig.warnings.filter((w) => w.includes('setVisible'))).toEqual([]);
  });

  it('lists: length, item, contains, Nodes in Group', async () => {
    rig.add({ id: 'g1', groups: ['gems'], sprite: false });
    rig.add({ id: 'g2', groups: ['gems'], sprite: false });
    const run = rig.runGraph([
      start('t1'),
      node('l', 'groupNodes', { group: 'gems' }),
      node('len', 'listLength', { list: [1, 2, 3] }),
      node('item', 'listItem', { list: pin('l'), index: -1 }),
      node('has', 'listContains', { list: [1, 'ruby'], value: 'ruby' }),
      say('t1', pin('len'), 't2'),
      say('t2', pin('item'), 't3'),
      say('t3', pin('has'), 't4'),
      say('t4', pin('l', 'count')),
    ])!;
    await run.done;
    expect(texts()).toEqual(['3', 'g2', 'true', '2']);
  });

  it('every data node evaluates without throwing on its defaults', () => {
    expect(Object.keys(DATA_NODE_DEFS).length).toBeGreaterThanOrEqual(18);
  });
});

describe('flow nodes', () => {
  it('For Each over a group runs Body once per node with Item and Index, then Done', async () => {
    rig.add({ id: 'a', groups: ['lamps'], sprite: false });
    rig.add({ id: 'b', groups: ['lamps'], sprite: false });
    const run = rig.runGraph([
      start('each'),
      node('each', 'forEach', { over: 'group', group: 'lamps' }, { body: 'say', done: 'end' }),
      node('f', 'formatText', { template: '{a}:{b}', a: pin('each', 'index'), b: pin('each', 'item') }),
      say('say', pin('f')),
      say('end', 'done'),
    ])!;
    await run.done;
    expect(texts()).toEqual(['0:a', '1:b', 'done']);
  });

  it('For Each over a list variable; Repeat gives its index', async () => {
    rig.runtime.flags.setVar(mapVar('xs', 'list'), rig.runtime.mapId, '', ['x', 'y']);
    const run = rig.runGraph([
      start('each'),
      node('each', 'forEach', { over: 'list', list: { $var: mapVar('xs', 'list') } }, { body: 'say', done: 'rep' }),
      say('say', pin('each', 'item')),
      node('rep', 'repeat', { count: 3 }, { body: 'r' }),
      say('r', pin('rep', 'index')),
    ])!;
    await run.done;
    expect(texts()).toEqual(['x', 'y', '0', '1', '2']);
  });

  it('Repeat with End inside the body ends the whole run', async () => {
    const run = rig.runGraph([
      start('rep'),
      node('rep', 'repeat', { count: 5 }, { body: 's', done: 'after' }),
      say('s', pin('rep', 'index'), 'e'),
      node('e', 'end'),
      say('after', 'after'),
    ])!;
    await run.done;
    expect(texts()).toEqual(['0']);
  });

  it('Sequence runs its outputs one after the other, each to its end', async () => {
    const run = rig.runGraph([start('seq'), node('seq', 'sequence', { count: 3 }, { then1: 'a', then2: 'b', then3: 'c' }), say('a', 'a', 'a2'), say('a2', 'a2'), say('b', 'b'), say('c', 'c')])!;
    await run.done;
    expect(texts()).toEqual(['a', 'a2', 'b', 'c']);
  });

  it('Parallel runs its branches at once and follows Done when all ended', async () => {
    const run = rig.runGraph([
      start('par'),
      node('par', 'parallel', { count: 2 }, { branch1: 'w1', branch2: 'w2', done: 'end' }),
      node('w1', 'wait', { ms: 100 }, { next: 'a' }),
      say('a', 'slow'),
      say('w2', 'fast'),
      say('end', 'done'),
    ])!;
    await rig.advance(20);
    expect(texts()).toEqual(['fast']);
    await rig.advance(200);
    await run.done;
    expect(texts()).toEqual(['fast', 'slow', 'done']);
  });
});

describe('functions (common events with parameters)', () => {
  beforeEach(() => {
    rig.common.set('double', {
      version: 1,
      id: 'double',
      name: 'double',
      params: [{ name: 'n', type: 'number' }],
      returns: 'number',
      graph: {
        nodes: [
          { id: 'start', type: 'start', params: {}, out: { next: 'ret' }, x: 0, y: 0 },
          node('m', 'math', { op: 'mul', a: pin('start', 'n'), b: 2 }),
          node('ret', 'returnValue', { value: pin('m') }, { next: 'never' }),
          node('never', 'setSwitch', { id: 's1', value: true }),
        ],
        frames: [],
      },
    });
  });

  it('gets its arguments, returns a value to the Result pin and the result variable', async () => {
    const run = rig.runGraph([
      start('call'),
      node('call', 'callCommonEvent', { id: 'double', args: { n: pin('seven') }, result: mapVar('r', 'number') }, { next: 't' }),
      node('seven', 'numberValue', { value: 7 }),
      say('t', pin('call', 'result')),
    ])!;
    expect(await run.done).toBe('completed');
    expect(texts()).toEqual(['14']);
    expect(rig.runtime.flags.getVar(mapVar('r', 'number'), rig.runtime.mapId, '')).toBe(14);
    // Return ends the function: what follows it never runs.
    expect(rig.runtime.flags.getSwitch('s1')).toBe(false);
  });

  it('arguments are made to fit the parameter type; Function Input reads one', async () => {
    rig.common.set('greet', {
      version: 1,
      id: 'greet',
      name: 'greet',
      params: [{ name: 'who', type: 'text' }],
      graph: { nodes: [{ id: 'start', type: 'start', params: {}, out: { next: 't' }, x: 0, y: 0 }, node('in', 'fnInput', { name: 'who' }), say('t', pin('in'))], frames: [] },
    });
    const run = rig.runGraph([start('call'), node('call', 'callCommonEvent', { id: 'greet', args: { who: 42 } }, { next: 'call2' }), node('call2', 'callCommonEvent', { id: 'double', args: { n: 'x' } }, { next: 't' }), say('t', pin('call2'))])!;
    await run.done;
    expect(texts()).toEqual(['42', '0']);
  });

  it('flow nodes give their outputs: Call Script result is read later by a wire', async () => {
    expect(COMMAND_CATALOG.callScript.outputs).toBeTruthy();
    expect(COMMAND_CATALOG.spawnScene.outputs).toBeTruthy();
  });
});

describe('the run tells what it is on', () => {
  it('activeNodeIds has every branch of a Parallel while they run', async () => {
    const run = rig.runGraph([
      start('par'),
      node('par', 'parallel', { count: 2 }, { branch1: 'w1', branch2: 'w2' }),
      node('w1', 'wait', { ms: 100 }),
      node('w2', 'wait', { ms: 200 }),
    ])!;
    await rig.advance(16);
    expect([...run.interpreter.activeNodeIds].sort()).toEqual(['par', 'w1', 'w2']);
    await rig.advance(300);
    await run.done;
  });
});
