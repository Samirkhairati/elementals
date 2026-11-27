// Phase 2 of the scenes plan in the events: a Sight's spotted / lost signals, On Bump both ways and the Approach
// command (the Trainer prefab's walk up to the player).
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { EVENT_NODE_DEFS, commandsToGraph, tileToAnchor, type Command, type EventState, type GraphNode } from '@shared/engine/index.ts';
import { makeRig, cmd, flush, state, type Rig } from '@/test/rig';
import { TriggerSystem } from './TriggerSystem';
import { MovementSystem } from '@/ecs/systems/MovementSystem';
import { SpatialSystem } from '@/ecs/systems/SpatialSystem';
import { RouteSystem } from '@/ecs/systems/RouteSystem';
import { TransformComponent } from '@/ecs/components/TransformComponent';
import { GridMovementComponent } from '@/ecs/components/GridMovementComponent';
import { SightComponent } from '@/ecs/components/SightComponent';
import { EmoteComponent } from '@/ecs/components/EmoteComponent';
import { PlayerControlComponent } from '@/ecs/components/PlayerControlComponent';
import { EmoteSystem } from '@/ecs/systems/EmoteSystem';
import { AnimatorComponent } from '@/ecs/components/AnimatorComponent';
import { gameState } from '@/core/GameState';
import { settingsStore } from '@/core/SettingsStore';
import type { CollisionSystem } from '@/world/CollisionSystem';
import type { Entity } from '@/ecs/Entity';

let rig: Rig;
let triggers: TriggerSystem;
let movement: MovementSystem | null = null;
let n = 0;

async function step(ms = 16) {
  rig.world.update(ms);
  await flush();
}

async function run(ms: number) {
  for (let t = 0; t < ms; t += 16) await step();
}

function place(entity: Entity, col: number, row: number) {
  const t = rig.world.getComponent(entity, TransformComponent)!;
  const a = tileToAnchor(col, row);
  t.x = a.x;
  t.y = a.y;
}

const tileOf = (e: Entity) => {
  const t = rig.world.getComponent(e, TransformComponent)!;
  return [Math.floor(t.x / 32), Math.floor((t.y - 1) / 32)];
};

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

/** The real collision, movement and routes over open ground (`walls`: blocked tiles). */
function withMovement(walls: Array<[number, number]> = []) {
  const blocked = new Set(walls.map(([c, r]) => `${c},${r}`));
  const collision = {
    isWalkable: (x: number, y: number) => !blocked.has(`${Math.floor(x / 32)},${Math.floor((y - 1) / 32)}`),
    shapesBlockMove: () => false,
    setMap: () => {},
  } as unknown as CollisionSystem;
  const spatial = new SpatialSystem(collision);
  rig.world.addSystem(spatial);
  rig.world.addSystem(new RouteSystem());
  movement = new MovementSystem(spatial);
  rig.world.addSystem(movement);
  rig.runtime.ops.setStepQuery(spatial);
  triggers.setSightBlocker((col, row, ignore) => !spatial.isWalkable((col + 0.5) * 32, (row + 1) * 32, ignore));
  triggers.setSightWalls((x, y) => !collision.isWalkable(x, Math.max(y, 32)));
  return spatial;
}

beforeEach(() => {
  rig = makeRig();
  triggers = new TriggerSystem(rig.runtime);
  rig.world.addSystem(triggers);
  settingsStore.tileBasedMovement = true;
});
afterEach(() => {
  triggers.detach();
  movement?.destroy(rig.world);
  movement = null;
  gameState.setInputLocked(false);
});

describe('Sight', () => {
  it('sends spotted when the player comes into view ahead, lost when it leaves; Other is the player', async () => {
    const player = rig.addPlayer(1, 1);
    rig.add({
      id: 'guard',
      col: 5,
      row: 2,
      sprite: { facing: 'down' },
      sight: { range: 3 },
      states: [nodes(when('onSignal', { signal: 'spotted', from: 'self', blocks: false }, [add('v1'), cmd('setFacing', { target: 'other', facing: 'left' })]), when('onSignal', { signal: 'lost', from: 'self', blocks: false }, [add('v3')]))],
    });
    triggers.resetTouchState(rig.world);
    await step();
    expect(v('v1')).toBe(0);
    place(player, 5, 6); // 4 tiles ahead: out of range
    await step();
    await step();
    expect(v('v1')).toBe(0);
    place(player, 5, 5); // 3 tiles ahead
    await step();
    await step();
    expect(v('v1')).toBe(1);
    expect(rig.world.getComponent(player, AnimatorComponent)!.facing).toBe('left');
    await step();
    expect(v('v1')).toBe(1); // once per sighting
    place(player, 6, 5); // beside the line
    await step();
    await step();
    expect(v('v3')).toBe(1);
  });

  it('only sees the way it faces, and walls and other characters block it', async () => {
    withMovement([[5, 4]]);
    const player = rig.addPlayer(1, 1);
    const guard = rig.add({ id: 'guard', col: 5, row: 2, sprite: { facing: 'up' }, sight: { range: 4 } });
    triggers.resetTouchState(rig.world);
    const sight = rig.world.getComponent(guard, SightComponent)!;
    place(player, 5, 3); // right below, but it faces up
    await step();
    expect(sight.seeing).toBe(false);
    rig.runtime.ops.setFacing(guard, 'down');
    await step();
    expect(sight.seeing).toBe(true);
    place(player, 5, 5); // behind the wall at (5,4)
    await step();
    expect(sight.seeing).toBe(false);
    rig.runtime.ops.setFacing(guard, 'right');
    place(player, 8, 2);
    rig.add({ id: 'npc', col: 7, row: 2, sprite: { facing: 'down' }, movement: { controller: 'none' } });
    await step();
    expect(sight.seeing).toBe(false); // a character stands in between
  });
});

describe('On Bump both ways', () => {
  it('a character that walks into the player starts its own On Bump, with Other = the player', async () => {
    withMovement();
    const player = rig.addPlayer(6, 5, 'down');
    const npc = rig.add({
      id: 'npc',
      col: 4,
      row: 5,
      sprite: { facing: 'right' },
      movement: { controller: 'none', speed: 320 },
      states: [nodes(when('onBump', { blocks: false }, [add('v1'), cmd('faceTowards', { target: 'other', other: 'self' })]))],
    });
    triggers.resetTouchState(rig.world);
    const grid = rig.world.getComponent(npc, GridMovementComponent)!;
    for (let i = 0; i < 30; i++) {
      grid.pendingDirection = 'right';
      grid.holdDuration = 200;
      await step();
    }
    // it stopped a tile away from the player (5,5) and bumped once
    expect(tileOf(npc)).toEqual([5, 5]);
    expect(v('v1')).toBe(1);
    expect(rig.world.getComponent(player, AnimatorComponent)!.facing).toBe('left');
  });
});

describe('Approach', () => {
  it('walks up to the player around a wall and they face each other', async () => {
    withMovement([[3, 4]]);
    const player = rig.addPlayer(3, 6, 'left');
    const trainer = rig.add({ id: 'trainer', col: 3, row: 2, sprite: { facing: 'down' }, movement: { controller: 'none', speed: 320 }, states: [state([cmd('approach', { target: 'self', other: 'player' })])] });
    triggers.resetTouchState(rig.world);
    const done = rig.runCommands([], trainer);
    await run(1500);
    await done;
    // a shortest walk round the wall ends beside the player: (2,6), left of it
    expect(tileOf(trainer)).toEqual([2, 6]);
    expect(rig.world.getComponent(trainer, AnimatorComponent)!.facing).toBe('right');
    expect(rig.world.getComponent(player, AnimatorComponent)!.facing).toBe('left');
  });

  it('beside it already: only turns', async () => {
    withMovement();
    rig.addPlayer(4, 2, 'down');
    const trainer = rig.add({ id: 'trainer', col: 3, row: 2, sprite: { facing: 'down' }, movement: { controller: 'none' }, states: [state([cmd('approach', { target: 'self', other: 'player' })])] });
    await rig.runCommands([], trainer);
    expect(tileOf(trainer)).toEqual([3, 2]);
    expect(rig.world.getComponent(trainer, AnimatorComponent)!.facing).toBe('right');
  });
});

describe('Sight cone and On Spotted', () => {
  it('a cone sees one tile wider on each side per tile further away; a line only straight ahead', async () => {
    rig.addPlayer(1, 1);
    const player = rig.world.query(PlayerControlComponent)[0];
    const cone = rig.add({ id: 'cone', col: 5, row: 2, sprite: { facing: 'down' }, sight: { range: 3, shape: 'cone' } });
    const line = rig.add({ id: 'line', col: 10, row: 2, sprite: { facing: 'down' }, sight: { range: 3 } });
    triggers.resetTouchState(rig.world);
    const seeing = (e: Entity) => rig.world.getComponent(e, SightComponent)!.seeing;
    place(player, 6, 3); // 1 ahead, 1 aside: outside the cone's first row
    await step();
    expect(seeing(cone)).toBe(false);
    place(player, 6, 4); // 2 ahead, 1 aside
    await step();
    expect(seeing(cone)).toBe(true);
    place(player, 7, 5); // 3 ahead, 2 aside
    await step();
    expect(seeing(cone)).toBe(true);
    place(player, 11, 4); // the line: 2 ahead, 1 aside
    await step();
    expect(seeing(line)).toBe(false);
    place(player, 10, 4);
    await step();
    expect(seeing(line)).toBe(true);
  });

  it('On Spotted starts when the player comes into sight and (when lost) when they go; Other is the player', async () => {
    const player = rig.addPlayer(1, 1);
    rig.add({
      id: 'guard',
      col: 5,
      row: 2,
      sprite: { facing: 'down' },
      sight: { range: 3 },
      states: [nodes(when('onSpotted', { blocks: false }, [add('v1'), cmd('setFacing', { target: 'other', facing: 'up' })]), when('onSpotted', { when: 'lost', blocks: false }, [add('v3')]))],
    });
    triggers.resetTouchState(rig.world);
    place(player, 5, 4);
    await step();
    await step();
    expect(v('v1')).toBe(1);
    expect(rig.world.getComponent(player, AnimatorComponent)!.facing).toBe('up');
    expect(v('v3')).toBe(0);
    place(player, 1, 1);
    await step();
    await step();
    expect(v('v3')).toBe(1);
    expect(v('v1')).toBe(1);
  });
});

describe('Emote', () => {
  it('shows a bubble for its time, waits for it, then the bubble is gone', async () => {
    rig.world.addSystem(new EmoteSystem());
    const npc = rig.add({ id: 'npc', col: 3, row: 3, states: [state([cmd('emote', { target: 'self', emote: 'custom', text: 'Hey!', ms: 300, wait: true }), add('v1')])] });
    const done = rig.runCommands([], npc);
    await step();
    expect(rig.world.getComponent(npc, EmoteComponent)?.text).toBe('Hey!');
    expect(v('v1')).toBe(0);
    await run(400);
    await done;
    expect(v('v1')).toBe(1);
    expect(rig.world.hasComponent(npc, EmoteComponent)).toBe(false);
  });

  it('without waiting the event goes on at once', async () => {
    const npc = rig.add({ id: 'npc', col: 3, row: 3, states: [state([cmd('emote', { target: 'self', emote: '?', wait: false }), add('v1')])] });
    rig.runCommands([], npc);
    await rig.advance(32);
    expect(v('v1')).toBe(1);
    expect(rig.world.getComponent(npc, EmoteComponent)?.text).toBe('?');
  });
});
