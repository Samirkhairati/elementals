// Phase 2 of the scenes plan: Area against Area (On Area Entered / Exited and the area_entered / area_exited signals),
// for a spell that hits an enemy or a boulder rolled onto a switch.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { EVENT_NODE_DEFS, commandsToGraph, tileToAnchor, type Command, type EventState, type GraphNode } from '@shared/engine/index.ts';
import { makeRig, cmd, flush, type Rig } from '@/test/rig';
import { TriggerSystem } from './TriggerSystem';
import { TransformComponent } from '@/ecs/components/TransformComponent';
import { gameState } from '@/core/GameState';
import type { Entity } from '@/ecs/Entity';

let rig: Rig;
let triggers: TriggerSystem;
let n = 0;

async function step(ms = 16) {
  rig.world.update(ms);
  await flush();
}

function moveTo(entity: Entity, x: number, y: number) {
  const t = rig.world.getComponent(entity, TransformComponent)!;
  t.x = x;
  t.y = y;
}

function when(type: string, params: Record<string, unknown>, commands: Command[]): GraphNode[] {
  const id = `w${++n}`;
  const graph = commandsToGraph(commands, () => id, { layout: false });
  return graph.nodes.map((node) => (node.type === 'start' ? { ...node, type, params: { ...EVENT_NODE_DEFS[type].defaultParams, ...params } } : node));
}

function nodes(...entries: GraphNode[][]): EventState {
  return { id: `s${++n}`, name: 'S', conditions: [], graph: { nodes: entries.flat(), frames: [] }, solid: null, appearance: {} };
}

const add = (id: string) => cmd('setVariable', { id, op: 'add', operand: 'const', value: 1 });
const v = (id: string) => rig.runtime.flags.getVariable(id);

beforeEach(() => {
  rig = makeRig();
  triggers = new TriggerSystem(rig.runtime);
  rig.world.addSystem(triggers);
});
afterEach(() => {
  triggers.detach();
  gameState.setInputLocked(false);
});

describe('Area against Area', () => {
  it('a moving Area that touches another starts On Area Entered on both sides, and On Area Exited when it leaves', async () => {
    rig.addPlayer(1, 1);
    const target = rig.add({
      id: 'enemy',
      col: 8,
      row: 4,
      collider: false,
      area: {},
      states: [nodes(when('onAreaEntered', {}, [add('v1')]), when('onAreaExited', {}, [add('v2')]))],
    });
    const spell = rig.add({ id: 'spell', col: 4, row: 4, collider: false, area: { width: 16, height: 16 }, tag: 'spell', states: [nodes(when('onAreaEntered', {}, [add('v3')]))] });
    await step();
    expect(v('v1')).toBe(0);
    const at = tileToAnchor(8, 4);
    moveTo(spell, at.x - 20, at.y); // 4 px into the enemy's box
    await step();
    expect([v('v1'), v('v3')]).toEqual([1, 1]);
    moveTo(spell, at.x - 10, at.y); // still touching: once per touch
    await step();
    expect([v('v1'), v('v3')]).toEqual([1, 1]);
    moveTo(spell, at.x - 40, at.y);
    await step();
    expect(v('v2')).toBe(6); // V2 starts at 5
    expect(target).toBeDefined();
  });

  it('edges that only meet do not touch; the who / group filter picks whose Area counts', async () => {
    rig.addPlayer(1, 1);
    rig.add({ id: 'plate', col: 8, row: 4, collider: false, area: {}, states: [nodes(when('onAreaEntered', { who: 'group', group: 'boulder' }, [add('v1')]))] });
    const ball = rig.add({ id: 'ball', col: 4, row: 4, collider: false, area: {}, tag: 'ball' });
    const boulder = rig.add({ id: 'boulder', col: 4, row: 6, collider: false, area: {}, tag: 'boulder' });
    await step();
    const at = tileToAnchor(8, 4);
    moveTo(ball, at.x - 32, at.y); // edge to edge
    await step();
    moveTo(ball, at.x, at.y); // right on it, but not in the group
    await step();
    expect(v('v1')).toBe(0);
    moveTo(boulder, at.x, at.y);
    await step();
    expect(v('v1')).toBe(1);
  });

  it('sends area_entered / area_exited from the Area, with Other = the other node', async () => {
    rig.addPlayer(1, 1);
    rig.add({ id: 'switch', col: 8, row: 4, collider: false, area: {}, states: [nodes(when('onSignal', { signal: 'area_entered', from: 'self', blocks: false }, [add('v1')]), when('onSignal', { signal: 'area_exited', from: 'self', blocks: false }, [add('v2')]))] });
    const rock = rig.add({ id: 'rock', col: 4, row: 4, collider: false, area: {} });
    await step();
    const at = tileToAnchor(8, 4);
    moveTo(rock, at.x, at.y);
    await step();
    await step();
    expect(v('v1')).toBe(1);
    moveTo(rock, at.x + 64, at.y);
    await step();
    await step();
    expect(v('v2')).toBe(6); // V2 starts at 5
  });
});
