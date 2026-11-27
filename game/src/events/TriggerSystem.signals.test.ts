// The built-in signals that mirror event nodes: interacted, bumped, animation_finished, near_entered / near_exited.
// Each is sent only while an On Signal node listens to it, with Other = who caused it, and leaves the event node it
// mirrors alone. (body_* / area_* are in TriggerSystem.nodes.test.ts and areaTouch.test.ts, spotted / lost in sight.test.ts.)
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { EVENT_NODE_DEFS, commandsToGraph, tileToAnchor, type Command, type EventState, type GraphNode } from '@shared/engine/index.ts';
import { makeRig, cmd, flush, type Rig } from '@/test/rig';
import { TriggerSystem } from './TriggerSystem';
import { MovementSystem } from '@/ecs/systems/MovementSystem';
import { SpatialSystem } from '@/ecs/systems/SpatialSystem';
import { TransformComponent } from '@/ecs/components/TransformComponent';
import { GridMovementComponent } from '@/ecs/components/GridMovementComponent';
import { AnimatorComponent } from '@/ecs/components/AnimatorComponent';
import { gameState } from '@/core/GameState';
import { settingsStore } from '@/core/SettingsStore';
import type { CollisionSystem } from '@/world/CollisionSystem';
import type { Entity } from '@/ecs/Entity';

let rig: Rig;
let triggers: TriggerSystem;
let n = 0;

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

const set = (id: string) => cmd('setSwitch', { id, value: true });
const sw = (id: string) => rig.runtime.flags.getSwitch(id);
const faceOther = (facing: 'left' | 'up') => cmd('setFacing', { target: 'other', facing });
const facingOf = (e: Entity) => rig.world.getComponent(e, AnimatorComponent)!.facing;
const AREA = { width: 32, height: 32, offsetX: 0, offsetY: 0 };

/** A listener of `signal` from `from` ('' = anyone) that sets the switch and turns Other to face left. */
function listener(id: string, signal: string, from: string, flag: string): Entity {
  return rig.add({ id, col: 0, row: 0, sprite: false, collider: false, states: [nodes(when('onSignal', { signal, from, blocks: false }, [set(flag), faceOther('left')]))] });
}

beforeEach(() => {
  rig = makeRig();
  triggers = new TriggerSystem(rig.runtime);
  rig.world.addSystem(triggers);
  settingsStore.tileBasedMovement = true;
});
afterEach(() => {
  triggers.detach();
  gameState.setInputLocked(false);
  vi.restoreAllMocks();
});

describe('interacted', () => {
  it('is sent from an Area the player presses the action key at, whether or not it has an On Interact; Other = the player', async () => {
    const player = rig.addPlayer(5, 5, 'down');
    rig.add({ id: 'sign', col: 5, row: 6, sprite: false, area: AREA });
    listener('watch', 'interacted', 'sign', 'heard');
    triggers.resetTouchState(rig.world);
    triggers.requestAction();
    await step();
    await step();
    expect(sw('heard')).toBe(true);
    expect(facingOf(player)).toBe('left');
  });

  it('follows On Interact\'s default reach: next to it counts, two tiles away does not', async () => {
    rig.addPlayer(5, 5, 'down');
    rig.add({ id: 'far', col: 5, row: 7, sprite: false, area: AREA });
    rig.add({ id: 'side', col: 4, row: 5, sprite: false, area: AREA });
    listener('w1', 'interacted', 'far', 'far');
    listener('w2', 'interacted', 'side', 'side');
    triggers.resetTouchState(rig.world);
    triggers.requestAction();
    await step();
    await step();
    expect(sw('far')).toBe(false);
    expect(sw('side')).toBe(true);
  });

  it('is sent per Area with its id as via: a listener of one Area does not hear the other', async () => {
    rig.addPlayer(5, 5, 'down');
    const areas = [
      { id: 'front', name: 'Front', cells: [[0, 1]], shapes: [] },
      { id: 'back', name: 'Back', cells: [[0, -3]], shapes: [] },
    ];
    rig.add({ id: 'door', col: 5, row: 5, sprite: false, area: { ...AREA, areas } });
    listener('w1', 'interacted', 'front', 'front');
    listener('w2', 'interacted', 'back', 'back');
    listener('w3', 'interacted', 'door', 'whole');
    triggers.resetTouchState(rig.world);
    triggers.requestAction();
    await step();
    await step();
    expect([sw('front'), sw('back'), sw('whole')]).toEqual([true, false, true]);
  });

  it('is not sent when nobody listens, and leaves On Interact as it was', async () => {
    rig.addPlayer(5, 5, 'down');
    rig.add({ id: 'npc', col: 5, row: 6, sprite: false, area: AREA, states: [nodes(when('onInteract', {}, [set('talked')]))] });
    const send = vi.spyOn(rig.runtime, 'sendSignal');
    triggers.resetTouchState(rig.world);
    triggers.requestAction();
    await step();
    expect(sw('talked')).toBe(true);
    expect(send).not.toHaveBeenCalled();
  });

  it('is sent beside an On Interact that starts (and from the entity that got the press)', async () => {
    rig.addPlayer(5, 5, 'down');
    rig.add({ id: 'npc', col: 5, row: 6, sprite: false, area: AREA, states: [nodes(when('onInteract', {}, [set('talked')]))] });
    listener('w1', 'interacted', 'npc', 'heard');
    triggers.resetTouchState(rig.world);
    triggers.requestAction();
    await step();
    await step();
    expect([sw('talked'), sw('heard')]).toEqual([true, true]);
  });

  it('sends nothing when the key press finds no Area', async () => {
    rig.addPlayer(5, 5, 'down');
    rig.add({ id: 'sign', col: 9, row: 9, sprite: false, area: AREA });
    listener('w1', 'interacted', '', 'heard');
    triggers.resetTouchState(rig.world);
    triggers.requestAction();
    await step();
    await step();
    expect(sw('heard')).toBe(false);
  });
});

describe('bumped', () => {
  async function pushRight() {
    const collision = { isWalkable: () => true, shapesBlockMove: () => false, setMap: () => {} } as unknown as CollisionSystem;
    const spatial = new SpatialSystem(collision);
    const movement = new MovementSystem(spatial);
    rig.world.addSystem(spatial);
    rig.world.addSystem(movement);
    const player = rig.addPlayer(5, 5, 'right');
    const boulder = rig.add({ id: 'boulder', col: 6, row: 5 });
    return { player, boulder, movement, grid: rig.world.getComponent(player, GridMovementComponent)! };
  }

  it('the body walked into sends it with Other = the walker, and the walker sends it with Other = the body', async () => {
    const { player, boulder, movement, grid } = await pushRight();
    listener('w1', 'bumped', 'boulder', 'hit');
    listener('w2', 'bumped', 'player', 'walked');
    triggers.resetTouchState(rig.world);
    for (let i = 0; i < 6; i++) {
      grid.pendingDirection = 'right';
      grid.holdDuration = 200;
      await step();
    }
    expect([sw('hit'), sw('walked')]).toEqual([true, true]);
    // w1 turned Other (the player) to face left, w2 turned Other (the boulder) to face left
    expect(facingOf(player)).toBe('left');
    expect(facingOf(boulder)).toBe('left');
    movement.destroy(rig.world);
  });

  it('is sent once per push', async () => {
    const { movement, grid } = await pushRight();
    rig.add({ id: 'counter', col: 0, row: 0, sprite: false, collider: false, states: [nodes(when('onSignal', { signal: 'bumped', from: 'boulder', blocks: false }, [cmd('setVariable', { id: 'v1', op: 'add', operand: 'const', value: 1 })]))] });
    triggers.resetTouchState(rig.world);
    for (let i = 0; i < 10; i++) {
      grid.pendingDirection = 'right';
      grid.holdDuration = 200;
      await step();
    }
    expect(rig.runtime.flags.getVariable('v1')).toBe(1);
    movement.destroy(rig.world);
  });

  it('is not sent when nobody listens, and On Bump is unchanged', async () => {
    const { movement, grid } = await pushRight();
    rig.add({ id: 'door', col: 6, row: 5, sprite: false, states: [nodes(when('onBump', { blocks: false }, [set('bumped')]))] });
    const send = vi.spyOn(rig.runtime, 'sendSignal');
    triggers.resetTouchState(rig.world);
    for (let i = 0; i < 6; i++) {
      grid.pendingDirection = 'right';
      grid.holdDuration = 200;
      await step();
    }
    expect(sw('bumped')).toBe(true);
    expect(send).not.toHaveBeenCalled();
    movement.destroy(rig.world);
  });
});

describe('animation_finished', () => {
  it('is sent when a clip finishes, with Other = the entity itself; from filters; looping marks (frames) send nothing', async () => {
    const player = rig.addPlayer(1, 1);
    const door = rig.add({ id: 'door', col: 6, row: 6, collider: false, sprite: { asset: 'objects/chest' } });
    rig.add({ id: 'other', col: 8, row: 8, collider: false, sprite: { asset: 'objects/chest' } });
    listener('w1', 'animation_finished', 'door', 'doorDone');
    listener('w2', 'animation_finished', 'other', 'otherDone');
    const animator = rig.world.getComponent(door, AnimatorComponent)!;
    animator.mark({ clip: 'open', kind: 'frame', frame: 1 });
    await step();
    await step();
    expect(sw('doorDone')).toBe(false);
    animator.mark({ clip: 'open', kind: 'finished', frame: -1 });
    await step();
    await step();
    expect([sw('doorDone'), sw('otherDone')]).toEqual([true, false]);
    expect(facingOf(door)).toBe('left'); // Other = the door itself
    expect(facingOf(player)).not.toBe('left');
  });

  it('is not sent when nobody listens, and On Animation still starts', async () => {
    rig.addPlayer(1, 1);
    const door = rig.add({ id: 'door', col: 6, row: 6, collider: false, sprite: { asset: 'objects/chest' }, states: [nodes(when('onAnimation', { clip: 'open', when: 'finished' }, [set('opened')]))] });
    const send = vi.spyOn(rig.runtime, 'sendSignal');
    rig.world.getComponent(door, AnimatorComponent)!.mark({ clip: 'open', kind: 'finished', frame: -1 });
    await step();
    expect(sw('opened')).toBe(true);
    expect(send).not.toHaveBeenCalled();
  });
});

describe('near_entered / near_exited', () => {
  it('are sent as the player comes within 4 tiles of an Area and goes away again, Other = the player', async () => {
    const player = rig.addPlayer(1, 5);
    rig.add({ id: 'guard', col: 10, row: 5, sprite: false, collider: false, area: AREA });
    listener('w1', 'near_entered', 'guard', 'in');
    listener('w2', 'near_exited', 'guard', 'out');
    triggers.resetTouchState(rig.world);
    await step();
    await step();
    expect([sw('in'), sw('out')]).toEqual([false, false]);
    place(player, 6, 5); // 4 tiles from the guard's tile
    await step();
    await step();
    expect([sw('in'), sw('out')]).toEqual([true, false]);
    expect(facingOf(player)).toBe('left');
    place(player, 2, 5);
    await step();
    await step();
    expect(sw('out')).toBe(true);
  });

  it('send nothing while nobody listens', async () => {
    const player = rig.addPlayer(1, 5);
    rig.add({ id: 'guard', col: 10, row: 5, sprite: false, collider: false, area: AREA });
    const send = vi.spyOn(rig.runtime, 'sendSignal');
    triggers.resetTouchState(rig.world);
    place(player, 8, 5);
    await step();
    await step();
    expect(send).not.toHaveBeenCalled();
  });
});
