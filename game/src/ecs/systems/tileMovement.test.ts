import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('phaser', async () => {
  const { EventEmitter } = await import('node:events');
  return { Events: { EventEmitter } };
});

import { World } from '../World';
import { MovementSystem } from './MovementSystem';
import { RouteSystem } from './RouteSystem';
import { SpatialSystem } from './SpatialSystem';
import { AnimatorComponent } from '../components/AnimatorComponent';
import { ColliderComponent } from '../components/ColliderComponent';
import { FreeMovementComponent } from '../components/FreeMovementComponent';
import { GridMovementComponent } from '../components/GridMovementComponent';
import { HopComponent } from '../components/HopComponent';
import { MoveRouteComponent } from '../components/MoveRouteComponent';
import { PlayerControlComponent } from '../components/PlayerControlComponent';
import { SpriteComponent } from '../components/SpriteComponent';
import { TransformComponent } from '../components/TransformComponent';
import { readTileMoves } from '@/world/tileMoves';
import { settingsStore } from '@/core/SettingsStore';
import { gameState } from '@/core/GameState';
import { Direction } from '@/utils/Direction';
import type { CollisionSystem } from '@/world/CollisionSystem';
import type { TileMovement } from '@shared/tileMovement.ts';
import { pointInShape, shapeBlocksMove, type CollisionShape } from '@shared/collisionShapes.ts';

const movements: { movement: MovementSystem; world: World }[] = [];

/** A 12 x 12 map: `tiles` = the movement of cells by "col,row"; ledges, `walls` and `shapes` block. */
function makeMap(tiles: Record<string, TileMovement>, walls: string[] = [], freeWalk = true, shapes: CollisionShape[] = []) {
  settingsStore.tileBasedMovement = !freeWalk;
  const width = 12;
  const kinds = Object.values(tiles);
  const cells = Object.fromEntries(Object.keys(tiles).map((k, i) => { const [c, r] = k.split(',').map(Number); return [r * width + c, i]; }));
  const blocked = new Set([...walls, ...Object.keys(tiles).filter((k) => tiles[k].kind === 'ledge')]);
  const collision = {
    isWalkable: (x: number, y: number) => !shapes.some((s) => pointInShape(s, x, y - 1)) && !blocked.has(`${Math.floor(x / 32)},${Math.floor((y - 1) / 32)}`),
    shapesBlockMove: (fx: number, fy: number, tx: number, ty: number, halfW: number, feetH: number) => shapes.some((s) => shapeBlocksMove(s, fx, fy, tx, ty, halfW, feetH)),
    setMap: () => {},
  } as unknown as CollisionSystem;
  const spatial = new SpatialSystem(collision);
  spatial.tileMoves = readTileMoves({ layers: [{ type: 'tilelayer', name: 'g', width, properties: [{ name: 'moves', value: JSON.stringify({ kinds, cells }) }] }] });
  const world = new World();
  const movement = new MovementSystem(spatial);
  world.addSystem(spatial);
  world.addSystem(new RouteSystem());
  world.addSystem(movement);
  movements.push({ movement, world });
  const walker = (col: number, row: number, player = true) => {
    const e = world.createEntity();
    const t = world.addComponent(e, new TransformComponent({ x: col * 32 + 16, y: (row + 1) * 32 }));
    const grid = world.addComponent(e, new GridMovementComponent({ speed: 160 }));
    const sprite = world.addComponent(e, new SpriteComponent({ texture: 'x' }));
    const animator = world.addComponent(e, new AnimatorComponent({ characterId: 'c', def: null }));
    world.addComponent(e, new ColliderComponent({ width: 20, height: 12 } as never));
    const free = player ? world.addComponent(e, new FreeMovementComponent({ speed: 160 })) : undefined;
    if (player) world.addComponent(e, new PlayerControlComponent());
    const go = (d: Direction | null, frames: number) => {
      const v = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] } as const;
      if (free) {
        [free.vx, free.vy] = d ? v[d] : [0, 0];
        if (d) free.direction = d;
      }
      grid.pendingDirection = freeWalk ? null : d;
      grid.holdDuration = 1000;
      for (let i = 0; i < frames; i++) world.update(16);
    };
    return { world, e, t, grid, free, sprite, animator, go };
  };
  return { world, walker };
}

const LEFT_HIGH: TileMovement = { kind: 'slope', up: 'left', rise: 32 };
const STAIRS = { '3,3': LEFT_HIGH, '4,4': LEFT_HIGH };
const LEDGE: TileMovement = { kind: 'ledge', hop: 'down' };

beforeEach(() => gameState.setInputLocked(false));
afterEach(() => {
  for (const { movement, world } of movements.splice(0)) movement.destroy(world);
  settingsStore.tileBasedMovement = true;
});

describe('sideways stairs', () => {
  it('take a freely walking player down, and back up to exactly the same row', () => {
    const p = makeMap(STAIRS).walker(1, 2);
    p.go(Direction.RIGHT, 100);
    expect(p.t.x).toBeGreaterThan(170);
    expect(p.t.y).toBeCloseTo(160, 2);
    p.go(Direction.LEFT, 100);
    expect(p.t.x).toBeLessThan(90);
    expect(p.t.y).toBeCloseTo(96, 2);
  });

  describe('with a wall along them that goes down in steps', () => {
    const cells = Object.fromEntries([3, 4, 5, 6].flatMap((c) => [[`${c},${c}`, LEFT_HIGH], [`${c},${c - 1}`, LEFT_HIGH]]));
    // 16 px steps whose corners stick out `into` px past the line from (96, 96)
    const steps = (into: number): CollisionShape[] =>
      Array.from({ length: 8 }, (_, i) => {
        const [x, y] = [96 + i * 16, 118 + i * 16 - into];
        return { id: `step ${i}`, points: [{ x, y }, { x: x + 16, y }, { x: x + 16, y: y + 60 }, { x, y: y + 60 }], closed: true };
      });
    const walk = (into: number, x: number, y: number, d: Direction) => {
      const p = makeMap(cells, [], true, steps(into)).walker(1, 2);
      p.world.getComponent(p.e, ColliderComponent)!.width = 16;
      p.t.x = x;
      p.t.y = y;
      const dy: number[] = [];
      for (let i = 0; i < 90; i++) {
        const was = p.t.y;
        p.go(d, 1);
        dy.push(p.t.y - was);
      }
      return { ...p.t, dy };
    };

    it('a walker a few pixels too low is not caught at a corner', () => {
      for (const into of [2, 5, 8, 12]) {
        expect(walk(into, 70, 96, Direction.RIGHT).x, `down, ${into} px in`).toBeGreaterThan(224);
      }
    });

    it('nor one that climbs to where a wall ends at the top', () => {
      const end = { id: 'end', points: [{ x: 32, y: 60 }, { x: 96, y: 60 }, { x: 96, y: 97 }, { x: 32, y: 97 }], closed: true };
      const p = makeMap(cells, [], true, [end]).walker(1, 2);
      p.world.getComponent(p.e, ColliderComponent)!.width = 16;
      p.t.x = 200;
      p.t.y = 200;
      p.go(Direction.LEFT, 120);
      expect(p.t.x).toBeLessThan(90);
    });

    it('and goes along it in one line, without a zigzag', () => {
      const { dy } = walk(12, 70, 96, Direction.RIGHT);
      // at most a slide where it first meets the wall, never up and down by turns
      const turns = dy.filter((d, i) => i > 0 && Math.sign(d) * Math.sign(dy[i - 1]) < 0).length;
      expect(turns).toBeLessThanOrEqual(4);
    });
  });

  describe('with up or down held as well', () => {
    const CELLS = Object.fromEntries([3, 4, 5, 6].flatMap((c) => [0, 1, 2].map((r) => [`${c},${c + r}`, LEFT_HIGH])));
    const solid = (id: string, points: [number, number][]): CollisionShape => ({ id, points: points.map(([x, y]) => ({ x, y })), closed: true });
    const rail = solid('the landing\'s rail', [[0, 60], [96, 60], [96, 97], [0, 97]]);
    /** The flight goes down from (96, 96) to (224, 224): solid behind it and below it, along the slope or in 16 px steps. */
    const straight = [rail, solid('behind', [[97, 96], [224, 96], [224, 223]]), solid('below', [[96, 150], [224, 278], [224, 340], [96, 340]])];
    const stepped = [rail, ...[0, 1, 2, 3, 4, 5, 6, 7].flatMap((i) => [
      solid(`behind ${i}`, [[96 + i * 16, 60], [112 + i * 16, 60], [112 + i * 16, 97 + i * 16], [96 + i * 16, 97 + i * 16]]),
      solid(`below ${i}`, [[96 + i * 16, 154 + i * 16], [112 + i * 16, 154 + i * 16], [112 + i * 16, 340], [96 + i * 16, 340]]),
    ])];
    const walk = (shapes: CollisionShape[], from: [number, number], vx: number, vy: number) => {
      const p = makeMap(CELLS, [], true, shapes).walker(1, 2);
      p.world.getComponent(p.e, ColliderComponent)!.width = 16;
      [p.t.x, p.t.y] = from;
      [p.free!.vx, p.free!.vy] = [vx, vy];
      p.free!.direction = vx > 0 ? Direction.RIGHT : Direction.LEFT;
      let stopped = 0;
      let turns = 0;
      let last = 0;
      const line: number[] = []; // how far off the slope's line, along the flight
      const done = () => (vx > 0 ? p.t.x >= 224 : p.t.x <= 96);
      for (let i = 0; i < 200 && !done(); i++) {
        const [x, y] = [p.t.x, p.t.y];
        p.world.update(16);
        if (Math.abs(p.t.x - x) < 0.01) stopped++;
        if (p.t.x > 104 && p.t.x < 216) line.push(p.t.y - p.t.x);
        const aside = p.t.y - y - (p.t.x - x); // off the line of the slope
        if (x > 96 && p.t.x > 96 && x < 224 && p.t.x < 224 && Math.abs(aside) > 0.1) {
          if (Math.sign(aside) === -last) turns++;
          last = Math.sign(aside);
        }
      }
      return { done: done(), stopped, turns, line };
    };

    const walks = [['straight', straight], ['stepped', stepped]].flatMap(([name, shapes]) =>
      [[80, 120], [240, 265]].flatMap((from) => [-1, 0, 1].map((vy) => ({ name, shapes, from, vy })))) as { name: string; shapes: CollisionShape[]; from: [number, number]; vy: number }[];
    it.each(walks)('goes along $name walls from $from, vy $vy, without stopping, a zigzag or a way out at the side', ({ shapes, from, vy }) => {
      const { done, stopped, turns, line } = walk(shapes, from, from[0] < 100 ? 1 : -1, vy);
      expect({ done, stopped, turns: turns <= 2 }).toEqual({ done: true, stopped: 0, turns: true });
      expect(Math.min(...line)).toBeGreaterThan(4);
      expect(Math.max(...line)).toBeLessThan(62);
    });
  });

  describe('with the walls of a staircase in the way of a diagonal walk', () => {
    const solid = (id: string, points: [number, number][]): CollisionShape => ({ id, points: points.map(([x, y]) => ({ x, y })), closed: true });
    // the stairs of Tile Valley: a platform with a rail on the left, a triangle per tile along the upper side
    const cells = Object.fromEntries([2, 3, 4, 5].flatMap((c) => [[`${c},${c}`, LEFT_HIGH], [`${c},${c + 1}`, LEFT_HIGH], [`${c},${c + 2}`, LEFT_HIGH]]));
    const shapes = [
      solid('rail', [[0, 64], [64, 64], [64, 71], [0, 71]]),
      ...[0, 1, 2, 3].map((i) => solid(`upper ${i}`, [[65 + i * 32, 64 + i * 32], [96 + i * 32, 64 + i * 32], [96 + i * 32, 95 + i * 32]])),
      solid('front', [[0, 120], [64, 120], [74, 128], [0, 128]]),
      ...[0, 1, 2, 3].map((i) => solid(`lower ${i}`, [[64 + i * 32, 128 + i * 32], [74 + i * 32, 128 + i * 32], [96 + i * 32, 150 + i * 32], [96 + i * 32, 160 + i * 32], [64 + i * 32, 160 + i * 32]])),
    ];
    const starts: { at: string; from: [number, number]; vx: number; vy: number }[] = [
      { at: 'from the platform, up against its rail', from: [19, 93], vx: 1, vy: -1 },
      { at: 'from the platform, down against its front', from: [19, 93], vx: 1, vy: 1 },
      { at: 'from outside, into the upper wall', from: [147, 29], vx: -1, vy: 1 },
      { at: 'from outside, over the top of the upper wall', from: [51, 61], vx: 1, vy: 1 },
      { at: 'up from the foot', from: [230, 262], vx: -1, vy: -1 },
    ];
    it.each(starts)('does not shake ($at)', ({ from, vx, vy }) => {
      const p = makeMap(cells, [], true, shapes).walker(1, 2);
      const body = p.world.getComponent(p.e, ColliderComponent)!;
      [body.width, body.height, body.offsetY] = [16, 8, -2];
      [p.t.x, p.t.y] = from;
      [p.free!.vx, p.free!.vy] = [vx, vy];
      p.free!.direction = vx > 0 ? Direction.RIGHT : Direction.LEFT;
      const last = { x: 0, y: 0 };
      const turns = { x: 0, y: 0 };
      for (let i = 0; i < 90; i++) {
        const was = { x: p.t.x, y: p.t.y };
        p.world.update(11);
        for (const axis of ['x', 'y'] as const) {
          const way = p.t[axis] - was[axis];
          if (Math.abs(way) < 0.3) continue; // less than shows
          if (Math.sign(way) === -last[axis]) turns[axis]++;
          last[axis] = Math.sign(way);
        }
      }
      // at most off a wall's corner once and then the way of the stairs, never to and fro
      expect(turns.x).toBe(0);
      expect(turns.y).toBeLessThanOrEqual(3);
    });
  });

  it('are walked at the speed of flat ground, along the slope; the tile\'s speed slows it', () => {
    const along = (speed?: number) => {
      const p = makeMap({ '3,3': { ...LEFT_HIGH, ...(speed ? { speed } : {}) }, '4,4': LEFT_HIGH }).walker(1, 2);
      p.t.x = 100;
      p.t.y = 100;
      p.go(Direction.RIGHT, 5);
      return Math.hypot(p.t.x - 100, p.t.y - 100);
    };
    expect(along()).toBeCloseTo(160 * 0.08, 1);
    expect(along(0.5)).toBeCloseTo(160 * 0.04, 1);
  });

  it('take a tile-by-tile walker along, ending on whole tiles', () => {
    const p = makeMap(STAIRS, [], false).walker(1, 2, false);
    p.go(Direction.RIGHT, 60);
    p.go(null, 20);
    expect(p.t.y).toBe(160);
    expect((p.t.x - 16) % 32).toBe(0);
    p.go(Direction.LEFT, 80);
    p.go(null, 20);
    expect(p.t.y).toBe(96);
  });
});

describe('ledges', () => {
  it('are hopped off by walking into them, landing on the tile past them', () => {
    const p = makeMap({ '2,3': LEDGE }).walker(2, 1);
    p.go(Direction.DOWN, 200 / 16);
    let lift = 0;
    for (let i = 0; i < 60 && p.grid.isMoving === false; i++) p.go(Direction.DOWN, 1);
    expect(p.animator.groundMode).toBe('jump');
    for (let i = 0; i < 60 && p.grid.isMoving; i++) {
      p.go(null, 1);
      lift = Math.max(lift, p.sprite.lift);
    }
    expect(lift).toBeGreaterThan(10);
    expect(p.sprite.lift).toBe(0);
    expect(p.t.y).toBe(160);
    expect(p.animator.groundMode).toBeNull();
  });

  it('are solid from every other side', () => {
    const { walker } = makeMap({ '2,3': LEDGE });
    const below = walker(2, 5);
    below.go(Direction.UP, 100);
    expect(below.t.y).toBeGreaterThan(128);
    const beside = walker(0, 3);
    beside.go(Direction.RIGHT, 100);
    expect(beside.t.x).toBeLessThan(64);
  });

  it('two tiles high are one hop; a blocked landing refuses it', () => {
    const p = makeMap({ '2,3': LEDGE, '2,4': LEDGE }).walker(2, 2);
    p.go(Direction.DOWN, 3);
    p.go(null, 60);
    expect(p.t.y).toBe(192);
    const q = makeMap({ '2,3': LEDGE }, ['2,4']).walker(2, 2);
    q.go(Direction.DOWN, 30);
    expect(q.t.y).toBeLessThanOrEqual(97);
    expect(q.free!.bumped).not.toBeNull();
  });

  it('a Move Route hops and goes on', async () => {
    const { world, walker } = makeMap({ '2,3': LEDGE });
    const npc = walker(2, 2, false);
    const route = world.addComponent(npc.e, new MoveRouteComponent());
    const done = new Promise<{ completed: boolean; blocked: number }>((resolve) => route.queue.push({ steps: [{ type: 'down' }, { type: 'down' }], index: 0, phase: 'idle', timer: 0, blocked: 0, resolve } as never));
    for (let i = 0; i < 80; i++) world.update(16);
    expect(await done).toEqual({ completed: true, blocked: 0 });
    expect(npc.t.y).toBe(192);
  });

  it('a warp in the air ends the hop there', () => {
    const { world, walker } = makeMap({ '2,3': LEDGE });
    const p = walker(2, 2);
    p.go(Direction.DOWN, 5);
    expect(world.hasComponent(p.e, HopComponent)).toBe(true);
    p.t.x = 300;
    p.t.y = 320;
    p.go(null, 2);
    expect(world.hasComponent(p.e, HopComponent)).toBe(false);
    expect([p.t.x, p.t.y, p.sprite.lift]).toEqual([300, 320, 0]);
  });
});

describe('ladders', () => {
  it('are walked facing up with the climb animations, at their speed', () => {
    const p = makeMap({ '2,3': { kind: 'climb', speed: 0.5 }, '2,4': { kind: 'climb', speed: 0.5 } }).walker(2, 4);
    p.go(Direction.UP, 5);
    expect(p.t.y).toBeCloseTo(160 - 160 * 0.08 * 0.5, 3);
    expect(p.animator).toMatchObject({ groundMode: 'climb', groundFacing: 'up' });
    p.go(Direction.UP, 80);
    expect(p.animator).toMatchObject({ groundMode: null, groundFacing: null });
  });
});
