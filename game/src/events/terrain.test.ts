// Phase 2 of the scenes plan: On Terrain (every tile of a terrain kind: tall grass, ice) and the map's terrain reader.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { EVENT_NODE_DEFS, commandsToGraph, tileToAnchor, type Command, type EventState, type GraphNode } from '@shared/engine/index.ts';
import { makeRig, cmd, flush, type Rig } from '@/test/rig';
import { TriggerSystem } from './TriggerSystem';
import { TransformComponent } from '@/ecs/components/TransformComponent';
import { gameState } from '@/core/GameState';
import { readTerrain } from '@/world/terrain';
import type { Entity } from '@/ecs/Entity';

let rig: Rig;
let triggers: TriggerSystem;
let n = 0;

// Tall grass in columns 3-4 of row 2, ice at (6, 2).
const GROUND: Record<string, string> = { '3,2': 'tall grass', '4,2': 'tall grass', '6,2': 'ice' };

async function step(ms = 16) {
  rig.world.update(ms);
  await flush();
}

function place(entity: Entity, col: number, row: number) {
  const t = rig.world.getComponent(entity, TransformComponent)!;
  const a = tileToAnchor(col, row);
  t.x = a.x;
  t.y = a.y;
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
  triggers.setTerrain((col, row) => GROUND[`${col},${row}`] ?? '');
  rig.world.addSystem(triggers);
});
afterEach(() => {
  triggers.detach();
  gameState.setInputLocked(false);
});

describe('On Terrain', () => {
  it('every step onto a kind, onto it from other ground, and off it; held by a node anywhere on the map', async () => {
    const player = rig.addPlayer(1, 2);
    rig.add({
      id: 'controller',
      col: 10,
      row: 10,
      sprite: false,
      collider: false,
      states: [nodes(when('onTerrain', { terrain: 'tall grass', when: 'step' }, [add('v1')]), when('onTerrain', { terrain: 'tall grass', when: 'enter' }, [add('v3')]), when('onTerrain', { terrain: 'tall grass', when: 'exit' }, [add('v2')]))],
    });
    triggers.resetTouchState(rig.world);
    for (const col of [2, 3, 4, 5]) {
      place(player, col, 2);
      await step();
      await step();
    }
    expect(v('v1')).toBe(2); // (3,2) and (4,2)
    expect(v('v3')).toBe(1); // onto it once
    expect(v('v2')).toBe(6); // off it once (V2 starts at 5)
  });

  it('who: characters do not set off a node for the player; an unnamed kind never fires', async () => {
    rig.addPlayer(1, 1);
    const npc = rig.add({ id: 'npc', col: 5, row: 2, movement: { controller: 'none' } });
    rig.add({ id: 'controller', col: 10, row: 10, sprite: false, collider: false, states: [nodes(when('onTerrain', { terrain: 'ice' }, [add('v1')]), when('onTerrain', { terrain: '' }, [add('v3')]))] });
    triggers.resetTouchState(rig.world);
    place(npc, 6, 2);
    await step();
    await step();
    expect([v('v1'), v('v3')]).toEqual([0, 0]);
  });
});

describe('readTerrain', () => {
  it('reads the terrain layer (kind=terrain) and its gid -> name table; a map without one knows no kinds', () => {
    const raw = {
      layers: [
        { type: 'tilelayer', name: 'ground', width: 3, data: [1, 1, 1] },
        {
          type: 'tilelayer',
          name: 'terrain',
          width: 3,
          data: [0, 7, 9, 7, 0, 0],
          properties: [
            { name: 'kind', type: 'string', value: 'terrain' },
            { name: 'terrainKinds', type: 'string', value: JSON.stringify({ 7: 'tall grass', 9: 'ice' }) },
          ],
        },
      ],
    };
    const t = readTerrain(raw);
    expect([t.kindAt(0, 0), t.kindAt(1, 0), t.kindAt(2, 0), t.kindAt(0, 1), t.kindAt(5, 5), t.kindAt(-1, 0)]).toEqual(['', 'tall grass', 'ice', 'tall grass', '', '']);
    expect(readTerrain({ layers: [{ type: 'tilelayer', width: 2, data: [7, 7] }] }).kindAt(0, 0)).toBe('');
    expect(readTerrain({ layers: [{ type: 'tilelayer', width: 2, data: [7], properties: [{ name: 'kind', value: 'terrain' }, { name: 'terrainKinds', value: '{bad' }] }] }).kindAt(0, 0)).toBe('');
  });
});
