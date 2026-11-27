// Phase 2 of the scenes plan: moving platforms (the Platform movement node): a bridge over water that carries the player,
// opens its tiles while it stands still and waits for someone stepping on or off; an elevator a Move Route moves.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { EVENT_NODE_DEFS, commandsToGraph, tileToAnchor, type Command, type EventState, type GraphNode } from '@shared/engine/index.ts';
import { makeRig, cmd, flush, state, type Rig } from '@/test/rig';
import { SpatialSystem } from './SpatialSystem';
import { MovementSystem } from './MovementSystem';
import { RouteSystem } from './RouteSystem';
import { AIPathSystem } from './AIPathSystem';
import { PlatformSystem } from './PlatformSystem';
import { TriggerSystem } from '@/events/TriggerSystem';
import { TransformComponent } from '../components/TransformComponent';
import { GridMovementComponent } from '../components/GridMovementComponent';
import { CarriedComponent } from '../components/PlatformComponent';
import { settingsStore } from '@/core/SettingsStore';
import { gameState } from '@/core/GameState';
import type { CollisionSystem } from '@/world/CollisionSystem';
import type { Entity } from '../Entity';

let rig: Rig;
let spatial: SpatialSystem;

// A river: columns 3-7 of row 2 are water.
const WATER = new Set(['3,2', '4,2', '5,2', '6,2', '7,2']);

beforeEach(() => {
  rig = makeRig();
  settingsStore.tileBasedMovement = true;
  gameState.setInputLocked(false);
  const collision = {
    isWalkable: (x: number, y: number) => !WATER.has(`${Math.floor(x / 32)},${Math.floor((y - 1) / 32)}`),
    shapesBlockMove: () => false,
    setMap: () => {},
  } as unknown as CollisionSystem;
  spatial = new SpatialSystem(collision);
  rig.world.addSystem(spatial);
  rig.world.addSystem(new AIPathSystem(spatial));
  rig.world.addSystem(new RouteSystem());
  rig.world.addSystem(new MovementSystem(spatial));
  rig.world.addSystem(new PlatformSystem());
  rig.runtime.ops.setStepQuery(spatial);
});

async function frames(n: number) {
  for (let i = 0; i < n; i++) {
    rig.world.update(16);
    rig.runtime.update(16);
    await flush();
  }
}

const tileOf = (e: Entity) => {
  const t = rig.world.getComponent(e, TransformComponent)!;
  return [Math.floor(t.x / 32), Math.floor((t.y - 1) / 32)];
};

/** Taps a direction key for the player (one step), then lets `n` frames go by. */
async function walk(player: Entity, dir: 'left' | 'right' | 'up' | 'down', n: number) {
  const grid = rig.world.getComponent(player, GridMovementComponent)!;
  grid.pendingDirection = dir;
  grid.holdDuration = 500;
  await frames(1);
  grid.pendingDirection = null;
  grid.holdDuration = 0;
  await frames(n);
}

const raft = (o: Record<string, unknown> = {}) =>
  rig.add({ id: 'raft', col: 2, row: 2, sprite: false, collider: false, area: {}, movement: { controller: 'platform', speed: 320, path: [{ x: 5, y: 0 }], pathMode: 'pingpong', pathWait: 400, ...o } });

describe('Platform', () => {
  it('a bridge: the player boards it, it carries them over the water, and they walk off on the far side', async () => {
    const player = rig.addPlayer(1, 2, 'right');
    raft();
    // it waits at its first point (the start) before it leaves: the player steps on meanwhile
    await walk(player, 'right', 12);
    expect(tileOf(player)).toEqual([2, 2]);
    await frames(30);
    expect(rig.world.hasComponent(player, CarriedComponent)).toBe(true);
    // carried to the far bank (7,2) with the raft, never walking itself; let go while it waits there
    for (let i = 0; i < 60 && rig.world.hasComponent(player, CarriedComponent); i++) await frames(1);
    expect(tileOf(player)).toEqual([7, 2]);
    await walk(player, 'right', 12);
    expect(tileOf(player)).toEqual([8, 2]);
    // it goes back without them
    await frames(60);
    expect(tileOf(player)).toEqual([8, 2]);
  });

  it('opens its tiles only while it stands still and where it is: the water elsewhere stays water', async () => {
    const player = rig.addPlayer(2, 1, 'down');
    raft({ platformAuto: false });
    const at = tileToAnchor(2, 2);
    expect(spatial.isWalkable(at.x, at.y, player, rig.world)).toBe(true);
    const water = tileToAnchor(4, 2);
    expect(spatial.isWalkable(water.x, water.y, player, rig.world)).toBe(false);
    await walk(player, 'down', 12);
    expect(tileOf(player)).toEqual([2, 2]);
    // nowhere to go but back: right is water
    await walk(player, 'right', 12);
    expect(tileOf(player)).toEqual([2, 2]);
  });

  it('waits while someone steps onto it, then carries them', async () => {
    const player = rig.addPlayer(1, 2, 'right');
    const raftE = raft({ pathWait: 0 });
    const grid = rig.world.getComponent(player, GridMovementComponent)!;
    // the player starts a step onto the raft in the first frame
    grid.pendingDirection = 'right';
    grid.holdDuration = 500;
    await frames(1);
    expect(grid.isMoving).toBe(true);
    grid.pendingDirection = null;
    await frames(4);
    // the raft did not leave with the player halfway
    expect(tileOf(raftE)).toEqual([2, 2]);
    await frames(80);
    expect(tileOf(player)).toEqual(tileOf(raftE));
  });

  it('an elevator: a Move Route moves it and the rider goes with it', async () => {
    const player = rig.addPlayer(5, 8, 'up');
    const lift = rig.add({
      id: 'lift',
      col: 5,
      row: 8,
      sprite: false,
      collider: false,
      area: {},
      movement: { controller: 'platform', platformAuto: false, speed: 320 },
      states: [state([cmd('moveRoute', { target: 'self', steps: [{ type: 'up' }, { type: 'up' }, { type: 'up' }], wait: true })])],
    });
    const done = rig.runCommands([], lift);
    await frames(60);
    await done;
    expect(tileOf(lift)).toEqual([5, 5]);
    expect(tileOf(player)).toEqual([5, 5]);
    expect(rig.world.hasComponent(player, CarriedComponent)).toBe(false);
  });
});

describe('Platform riders', () => {
  it('a rider who stepped on by a pixel only (walking freely) slides onto the middle of its tile as it rides', async () => {
    const player = rig.addPlayer(5, 8, 'down');
    const pt = rig.world.getComponent(player, TransformComponent)!;
    pt.y -= 31; // the feet 1 px into the lift's tile
    const lift = rig.add({
      id: 'lift',
      col: 5,
      row: 8,
      sprite: false,
      collider: false,
      area: {},
      movement: { controller: 'platform', platformAuto: false, speed: 64 },
      states: [state([cmd('moveRoute', { target: 'self', steps: [{ type: 'down' }, { type: 'down' }], wait: true })])],
    });
    const done = rig.runCommands([], lift);
    await frames(8);
    const lt = rig.world.getComponent(lift, TransformComponent)!;
    const gap = lt.y - pt.y;
    expect(gap).toBeGreaterThan(0); // still sliding: no jump
    expect(gap).toBeLessThan(31);
    await frames(80);
    await done;
    expect(tileOf(lift)).toEqual([5, 10]);
    expect([pt.x, pt.y]).toEqual([lt.x, lt.y]);
  });
});

describe('Platform and its own Areas', () => {
  let n = 0;
  let triggers: TriggerSystem | null = null;
  afterEach(() => {
    triggers?.detach();
    triggers = null;
  });

  function when(type: string, params: Record<string, unknown>, commands: Command[]): GraphNode[] {
    const id = `w${++n}`;
    const graph = commandsToGraph(commands, () => id, { layout: false });
    return graph.nodes.map((node) => (node.type === 'start' ? { ...node, type, params: { ...EVENT_NODE_DEFS[type].defaultParams, ...params } } : node));
  }
  const nodes = (entries: GraphNode[][], extra: Partial<EventState> = {}): EventState => ({ id: `s${++n}`, name: 'S', conditions: [], graph: { nodes: entries.flat(), frames: [] }, solid: null, appearance: {}, ...extra });
  const ride = (dir: 'up' | 'down', on: boolean) => [cmd('moveRoute', { target: 'self', steps: [{ type: dir }, { type: dir }, { type: dir }], wait: true }), cmd('setSelfSwitch', { key: 'A', value: on })];

  it('an elevator ridden by its On Enter: the rider does not step into its Area again at the top, so it stays there', async () => {
    triggers = new TriggerSystem(rig.runtime);
    rig.world.addSystem(triggers);
    const player = rig.addPlayer(5, 9, 'up');
    const lift = rig.add({
      id: 'lift',
      col: 5,
      row: 8,
      sprite: false,
      collider: false,
      area: {},
      movement: { controller: 'platform', platformAuto: false, speed: 320 },
      states: [
        nodes([when('onEnter', { who: 'player', blocks: true }, ride('up', true))]),
        nodes([when('onEnter', { who: 'player', blocks: true }, ride('down', false))], { conditions: [{ kind: 'selfSwitch', key: 'A', value: true }] }),
      ],
    });
    triggers.resetTouchState(rig.world);
    await walk(player, 'up', 12);
    expect(tileOf(player)).toEqual([5, 8]);
    await frames(150);
    expect(tileOf(lift)).toEqual([5, 5]);
    expect(tileOf(player)).toEqual([5, 5]);
    // and it stays up until the player steps off and on again
    await frames(150);
    expect(tileOf(lift)).toEqual([5, 5]);
    await walk(player, 'up', 12);
    await walk(player, 'down', 12);
    await frames(150);
    expect(tileOf(lift)).toEqual([5, 8]);
    expect(tileOf(player)).toEqual([5, 8]);
  });
});
