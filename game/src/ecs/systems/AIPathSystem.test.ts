import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('phaser', async () => {
  const { EventEmitter } = await import('node:events');
  return { Events: { EventEmitter } };
});

import { AIPathSystem, WAIT_FOR_CHARACTER_MS } from './AIPathSystem';
import { MovementSystem } from './MovementSystem';
import { SpatialSystem } from './SpatialSystem';
import { World } from '../World';
import { TransformComponent } from '../components/TransformComponent';
import { GridMovementComponent } from '../components/GridMovementComponent';
import { ColliderComponent } from '../components/ColliderComponent';
import { PlayerControlComponent } from '../components/PlayerControlComponent';
import { EntityInfoComponent } from '../components/EntityInfoComponent';
import { AIPatrolComponent } from '../components/AIPatrolComponent';
import { AIFollowComponent } from '../components/AIFollowComponent';
import { gameState } from '@/core/GameState';
import { settingsStore } from '@/core/SettingsStore';
import type { CollisionSystem } from '@/world/CollisionSystem';

const TS = 32;
const px = (col: number) => col * TS + TS / 2;
const py = (row: number) => (row + 1) * TS;
const tile = (w: World, e: number) => {
  const t = w.getComponent(e, TransformComponent)!;
  return [Math.floor(t.x / TS), Math.floor((t.y - 1) / TS)];
};

/** A world with the real collision, movement and path AI; `walls` are blocked tiles. */
function setup(walls: Array<[number, number]> = []) {
  const blocked = new Set(walls.map(([c, r]) => `${c},${r}`));
  const collision = {
    isWalkable: (x: number, y: number) => !blocked.has(`${Math.floor(x / TS)},${Math.floor((y - 1) / TS)}`),
    shapesBlockMove: () => false,
    setMap: () => {},
  } as unknown as CollisionSystem;
  const world = new World();
  const spatial = new SpatialSystem(collision);
  world.addSystem(spatial);
  world.addSystem(new AIPathSystem(spatial));
  const movement = new MovementSystem(spatial);
  world.addSystem(movement);
  return { world, movement };
}

function character(world: World, col: number, row: number, name = '') {
  const e = world.createEntity();
  world.addComponent(e, new TransformComponent({ x: px(col), y: py(row) }));
  world.addComponent(e, new GridMovementComponent({ speed: 320 }));
  world.addComponent(e, new ColliderComponent({ width: 32, height: 32, isSolid: true }));
  world.addComponent(e, new EntityInfoComponent(name, name));
  return e;
}

const run = (world: World, ms: number) => {
  for (let t = 0; t < ms; t += 16) world.update(16);
};

beforeEach(() => {
  settingsStore.tileBasedMovement = true;
  gameState.setInputLocked(false);
});
afterEach(() => {
  settingsStore.tileBasedMovement = true;
  gameState.setInputLocked(false);
});

describe('Patrol', () => {
  it('walks its points in turn and loops back to the start', () => {
    const { world, movement } = setup();
    const e = character(world, 2, 2);
    world.addComponent(e, new AIPatrolComponent({ path: [{ x: 2, y: 0 }, { x: 2, y: 2 }], mode: 'loop', wait: 0, speed: 320 }));
    const seen = new Set<string>();
    for (let t = 0; t < 4000; t += 16) {
      world.update(16);
      seen.add(tile(world, e).join(','));
    }
    expect(seen).toContain('4,2');
    expect(seen).toContain('4,4');
    // back to the start on the way round
    expect(seen).toContain('2,2');
    movement.destroy(world);
  });

  it('there and back: walks the points backwards after the last one, waiting at each', () => {
    const { world, movement } = setup();
    const e = character(world, 1, 1);
    const patrol = world.addComponent(e, new AIPatrolComponent({ path: [{ x: 3, y: 0 }], mode: 'pingpong', wait: 500, speed: 320 }));
    run(world, 600);
    expect(tile(world, e)).toEqual([4, 1]);
    expect(patrol.timer).toBeGreaterThan(0); // waiting at the point
    run(world, 700); // waits, then walks back to the start
    expect(tile(world, e)).toEqual([1, 1]);
    expect(patrol.index).toBe(1); // and out again next
    movement.destroy(world);
  });

  it('goes around a wall, and does not move while input is locked', () => {
    const { world, movement } = setup([[3, 1]]);
    const e = character(world, 1, 1);
    world.addComponent(e, new AIPatrolComponent({ path: [{ x: 4, y: 0 }], wait: 10000, speed: 320 }));
    gameState.setInputLocked(true);
    run(world, 500);
    expect(tile(world, e)).toEqual([1, 1]);
    gameState.setInputLocked(false);
    run(world, 1500);
    expect(tile(world, e)).toEqual([5, 1]);
    movement.destroy(world);
  });

  it('with Moves during events it keeps walking while input is locked', () => {
    const { world, movement } = setup();
    const e = character(world, 1, 1);
    world.getComponent(e, GridMovementComponent)!.duringEvents = true;
    world.addComponent(e, new AIPatrolComponent({ path: [{ x: 3, y: 0 }], wait: 10000, speed: 320 }));
    gameState.setInputLocked(true);
    run(world, 800);
    expect(tile(world, e)).toEqual([4, 1]);
    movement.destroy(world);
  });

  it('walks into a character in its way and waits (a bump), then goes around them', () => {
    const { world, movement } = setup();
    const e = character(world, 1, 1);
    character(world, 3, 1); // someone standing on its path
    world.addComponent(e, new AIPatrolComponent({ path: [{ x: 4, y: 0 }], wait: 10000, speed: 320 }));
    const grid = world.getComponent(e, GridMovementComponent)!;
    let bumped = 0;
    for (let t = 0; t < 1000; t += 16) {
      world.update(16);
      if (grid.bumped?.col === 3 && grid.bumped.row === 1) bumped++;
    }
    expect(tile(world, e)).toEqual([2, 1]); // waits beside them, pushing
    expect(bumped).toBeGreaterThan(10);
    run(world, WAIT_FOR_CHARACTER_MS + 1500);
    expect(tile(world, e)).toEqual([5, 1]); // went around
    movement.destroy(world);
  });

  it('runs in free movement mode too (characters step by tiles)', () => {
    settingsStore.tileBasedMovement = false;
    const { world, movement } = setup();
    const e = character(world, 1, 1);
    world.addComponent(e, new AIPatrolComponent({ path: [{ x: 0, y: 2 }], wait: 10000, speed: 320 }));
    run(world, 800);
    expect(tile(world, e)).toEqual([1, 3]);
    movement.destroy(world);
  });
});

describe('Follow', () => {
  it('walks after the player and stops `distance` tiles away, facing it', () => {
    const { world, movement } = setup();
    const player = character(world, 8, 2);
    world.addComponent(player, new PlayerControlComponent());
    const e = character(world, 2, 2);
    world.addComponent(e, new AIFollowComponent({ distance: 2, speed: 320 }));
    run(world, 1500);
    expect(tile(world, e)).toEqual([6, 2]);
    expect(world.getComponent(e, GridMovementComponent)!.direction).toBe('right');
    movement.destroy(world);
  });

  it('follows a node by name, and keeps a tile away at distance 1', () => {
    const { world, movement } = setup();
    character(world, 2, 6, 'Leader');
    const e = character(world, 2, 1);
    world.addComponent(e, new AIFollowComponent({ target: 'Leader', distance: 1, speed: 320 }));
    run(world, 1500);
    expect(tile(world, e)).toEqual([2, 5]);
    movement.destroy(world);
  });
});
