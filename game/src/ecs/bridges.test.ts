import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('phaser', async () => {
  const { EventEmitter } = await import('node:events');
  return { Events: { EventEmitter } };
});

import type { BridgeProps, ClimbWallProps } from '@shared/engine/types.ts';
import { DEFAULT_BRIDGE, DEFAULT_CLIMB_WALL } from '@shared/engine/traversal.ts';
import type { CollisionSystem } from '@/world/CollisionSystem';
import { settingsStore } from '@/core/SettingsStore';
import { gameState } from '@/core/GameState';
import { Direction } from '@/utils/Direction';
import { World } from './World';
import { bridgeOf, canMeet, decksOf, depthUnderBridges, shadowCutOf } from './bridges';
import { layBridges } from '@/world/bridgeDecks';
import { BridgeComponent, ClimbWallComponent, LevelComponent } from './components/BridgeComponent';
import { AnimatorComponent } from './components/AnimatorComponent';
import { ColliderComponent } from './components/ColliderComponent';
import { EntityInfoComponent } from './components/EntityInfoComponent';
import { FreeMovementComponent } from './components/FreeMovementComponent';
import { GridMovementComponent } from './components/GridMovementComponent';
import { HopComponent } from './components/HopComponent';
import { ParentComponent } from './components/ParentComponent';
import { PlayerControlComponent } from './components/PlayerControlComponent';
import { TransformComponent } from './components/TransformComponent';
import { BridgeSystem } from './systems/BridgeSystem';
import { MovementSystem } from './systems/MovementSystem';
import { SpatialSystem } from './systems/SpatialSystem';

const made: { movement: MovementSystem; world: World }[] = [];

/** A 14 x 14 map: `walls` = the blocked tiles as "col,row". */
function makeMap(walls: string[] = [], freeWalk = true) {
  settingsStore.tileBasedMovement = !freeWalk;
  const blocked = new Set(walls);
  const spatial = new SpatialSystem({
    isWalkable: (x: number, y: number) => !blocked.has(`${Math.floor(x / 32)},${Math.floor((y - 1) / 32)}`),
    shapesBlockMove: () => false,
    setMap: () => {},
  } as unknown as CollisionSystem);
  const world = new World();
  const movement = new MovementSystem(spatial);
  world.addSystem(spatial).addSystem(movement).addSystem(new BridgeSystem());
  made.push({ movement, world });
  const at = (col: number, row: number) => new TransformComponent({ x: col * 32 + 16, y: (row + 1) * 32 });
  /** A bridge over the tiles from (col, row), `cols` x `rows`. */
  const bridge = (col: number, row: number, cols: number, rows: number, props: Partial<BridgeProps> = {}, id = 'bridge') => {
    const e = world.createEntity();
    world.addComponent(e, at(col, row));
    world.addComponent(e, new EntityInfoComponent(id, id));
    world.addComponent(e, new BridgeComponent({ ...DEFAULT_BRIDGE, width: cols * 32, height: rows * 32, offsetX: (cols - 1) * 16, offsetY: (rows - 1) * 32, ...props }));
    return e;
  };
  const wall = (col: number, row: number, rows: number, props: Partial<ClimbWallProps> = {}) => {
    const e = world.createEntity();
    world.addComponent(e, at(col, row + rows - 1));
    world.addComponent(e, new ClimbWallComponent({ ...DEFAULT_CLIMB_WALL, height: rows * 32, ...props }));
    return e;
  };
  const body = (col: number, row: number, parent?: string) => {
    const e = world.createEntity();
    world.addComponent(e, at(col, row));
    world.addComponent(e, new ColliderComponent({ width: 32, height: 32 } as never));
    if (parent) world.addComponent(e, new ParentComponent(parent));
    return e;
  };
  const walker = (col: number, row: number, player = true, parent?: string) => {
    const e = world.createEntity();
    const t = world.addComponent(e, at(col, row));
    const grid = world.addComponent(e, new GridMovementComponent({ speed: 160 }));
    const animator = world.addComponent(e, new AnimatorComponent({ characterId: 'c', def: null }));
    world.addComponent(e, new ColliderComponent({ width: 16, height: 8, offsetY: -2 } as never));
    const free = player ? world.addComponent(e, new FreeMovementComponent({ speed: 160 })) : undefined;
    if (player) world.addComponent(e, new PlayerControlComponent());
    if (parent) world.addComponent(e, new ParentComponent(parent));
    const go = (d: Direction | null, frames: number) => {
      const v = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] } as const;
      if (free) {
        [free.vx, free.vy] = d ? v[d] : [0, 0];
        if (d) free.direction = d;
      }
      grid.pendingDirection = freeWalk && free ? null : d;
      grid.holdDuration = 1000;
      for (let i = 0; i < frames; i++) world.update(16);
    };
    return { e, t, grid, free, animator, go, on: () => bridgeOf(world, e), tile: () => [Math.floor(t.x / 32), Math.floor((t.y - 3) / 32)] /* where its feet are: 2 px above the anchor */ };
  };
  return { world, movement, spatial, bridge, wall, body, walker };
}

/** Water under a bridge over columns 4..8 of row 5, and beside it. */
const WATER = [4, 5, 6, 7, 8].flatMap((c) => [4, 5, 6].map((r) => `${c},${r}`));

beforeEach(() => gameState.setInputLocked(false));
afterEach(() => {
  for (const { movement, world } of made.splice(0)) movement.destroy(world);
  settingsStore.tileBasedMovement = true;
});

for (const free of [true, false]) {
  describe(`a bridge, ${free ? 'walking freely' : 'tile by tile'}`, () => {
    it('is walked over, whatever is under it, and left at the other end', () => {
      const map = makeMap(WATER, free);
      const deck = map.bridge(4, 5, 5, 1);
      const p = map.walker(2, 5);
      p.go(Direction.RIGHT, 40);
      expect(p.on()).toBe(deck);
      p.go(Direction.RIGHT, 80);
      expect(p.t.x).toBeGreaterThan(9 * 32);
      expect(p.on()).toBeNull();
    });

    it('has rails that stop who is on it, and only them', () => {
      const map = makeMap([], free);
      const deck = map.bridge(4, 5, 5, 1);
      const p = map.walker(2, 5);
      p.go(Direction.RIGHT, 60);
      expect(p.on()).toBe(deck);
      for (const d of [Direction.DOWN, Direction.UP]) {
        p.go(d, 60);
        expect(p.tile()[1]).toBe(5);
        expect(p.on()).toBe(deck);
      }
    });

    it('is walked under from the sides, and its ends stop who is under it', () => {
      const map = makeMap([], free);
      map.bridge(4, 5, 5, 1);
      const p = map.walker(5, 3);
      p.go(Direction.DOWN, 20);
      p.go(null, 10);
      expect(p.tile()).toEqual([5, 5]);
      expect(p.on()).toBeNull();
      p.go(Direction.LEFT, 60);
      expect(p.tile()).toEqual([4, 5]);
      p.go(Direction.DOWN, 40);
      expect(p.tile()[1]).toBeGreaterThan(6);
      expect(p.on()).toBeNull();
    });

    it('is jumped off over a drop, landing past it', () => {
      const map = makeMap([], free);
      const deck = map.bridge(4, 5, 5, 1, { bottom: 'drop' });
      const p = map.walker(2, 5);
      p.go(Direction.RIGHT, 40);
      p.go(null, 15);
      expect(p.on()).toBe(deck);
      p.go(Direction.DOWN, 6);
      expect(map.world.hasComponent(p.e, HopComponent)).toBe(true);
      p.go(null, 40);
      expect(p.t.y).toBe(7 * 32);
      expect(p.on()).toBeNull();
    });

    it('keeps apart who is on it and who is under it', () => {
      const map = makeMap([], free);
      map.bridge(4, 5, 5, 1);
      const guard = map.body(6, 5, 'bridge');
      const under = map.body(7, 5);
      const p = map.walker(2, 5);
      const below = map.walker(6, 3);
      p.go(Direction.RIGHT, 90);
      expect(p.tile()).toEqual([5, 5]); // stopped by the guard on the bridge
      below.go(Direction.DOWN, 60);
      expect(below.tile()[1]).toBeGreaterThan(5); // walks right through under the guard
      expect(canMeet(map.world, p.e, guard)).toBe(true);
      expect(canMeet(map.world, p.e, under)).toBe(false);
    });
  });
}

describe('bridges over bridges', () => {
  it('are told apart by their height, and one stays on the lower one under the higher', () => {
    const map = makeMap();
    const low = map.bridge(3, 5, 7, 1, {}, 'low');
    const high = map.bridge(6, 2, 1, 7, { left: 'rail', right: 'rail', top: 'end', bottom: 'end', level: 2 }, 'high');
    const p = map.walker(1, 5);
    p.go(Direction.RIGHT, 100);
    expect(p.tile()[0]).toBeGreaterThan(5);
    expect(p.on()).toBe(low);
    const q = map.walker(6, 0);
    q.go(Direction.DOWN, 60);
    expect(q.on()).toBe(high);
    q.go(Direction.DOWN, 100);
    expect(q.t.y).toBeGreaterThan(9 * 32);
    expect(q.on()).toBeNull();
  });
});

describe('who starts where', () => {
  it('the player that arrives on a bridge is on it, others only when they are inside its node', () => {
    const map = makeMap();
    const deck = map.bridge(4, 5, 5, 1);
    const [p, inside, under] = [map.walker(6, 5), map.walker(5, 5, false, 'bridge'), map.walker(7, 5, false)];
    map.world.update(0);
    expect([p.on(), inside.on(), under.on()]).toEqual([deck, deck, null]);
    under.t.x = 16;
    map.world.update(16);
    under.t.x = 7 * 32 + 16; // put down there
    map.world.update(16);
    expect(under.on()).toBe(deck);
  });
});

describe('the deck', () => {
  it('blocks where its own tiles do', () => {
    const map = makeMap();
    const post = [{ x: 64, y: -32 }, { x: 96, y: -32 }, { x: 96, y: 0 }, { x: 64, y: 0 }]; // tile (6, 5), from the anchor's middle of (4, 5)
    map.bridge(4, 5, 5, 1, { solids: [post.map((q) => ({ x: q.x - 16, y: q.y }))] });
    const p = map.walker(2, 5);
    p.go(Direction.RIGHT, 100);
    expect(p.tile()).toEqual([5, 5]);
  });

  it('is drawn over who is under it and below who is on it', () => {
    const map = makeMap();
    const low = map.bridge(4, 5, 5, 1);
    const high = map.bridge(4, 5, 5, 1, { level: 3 }, 'high');
    const layer = (depth: number) => ({ depth, setDepth(d: number) { this.depth = d; } });
    const [a, b, picture] = [layer(0), layer(0), layer(2)];
    const raw = { layers: [{ type: 'tilelayer', name: 'a', properties: [{ name: 'bridge', value: 'bridge' }] }, { type: 'tilelayer', name: 'b', properties: [{ name: 'bridge', value: 'high' }] }] };
    layBridges(map.world, raw, { tileLayers: new Map([['a', a], ['b', b]]), pictures: [{ image: picture, def: { bridge: 'bridge', ySort: false } }] });
    expect(b.depth).toBeGreaterThan(a.depth);
    expect(map.world.getComponent(low, BridgeComponent)!.deckDepth).toBe(0);
    const [under, above] = [map.walker(5, 5, false), map.walker(6, 5, false, 'bridge')];
    map.world.update(0);
    const depth = (w: typeof under) => depthUnderBridges(map.world, decksOf(map.world), w.e, w.t, 20);
    expect(depth(under)).toBeLessThan(0);
    expect(depth(under)).toBeGreaterThan(-1e-6); // but over the layer below the deck
    expect(depth(above)).toBeGreaterThan(a.depth);
    expect(depth(above)).toBeLessThan(b.depth);
    expect(bridgeOf(map.world, high)).toBe(high);
  });

  it('cuts shadows to the level of who throws them', () => {
    const map = makeMap();
    const low = map.bridge(4, 5, 8, 2); // y 160 to 224, x 128 to 384, Ends left and right
    const high = map.bridge(7, 3, 2, 6, { level: 2, left: 'rail', right: 'rail', top: 'end', bottom: 'end' }, 'high'); // x 224 to 288
    for (const e of [low, high]) map.world.getComponent(e, BridgeComponent)!.deckDepth = 0;
    const w = map.walker(1, 1);
    map.world.update(0);
    const decks = decksOf(map.world);
    const [hi, lo] = [map.world.getComponent(high, BridgeComponent)!, map.world.getComponent(low, BridgeComponent)!].map((_, i) => {
      const d = decks[i];
      return [d.left, d.top, d.right, d.bottom];
    });
    const level = map.world.getComponent(w.e, LevelComponent)!;
    const cut = (x: number, y: number, e = w.e) => shadowCutOf(map.world, decks, e, { x, y });
    const middle = (hi[0] + hi[2]) / 2;
    // on the ground beside or under both: on neither deck, and free everywhere else
    expect(cut(hi[0] - 20, lo[3] + 20)).toEqual({ out: expect.arrayContaining([hi, lo]), in: null });
    expect(cut(middle, lo[3] + 10)!.out).toHaveLength(2);
    // about to step on through an End the deck is ground like any other
    expect(cut(lo[0] - 4, lo[3] - 10)?.out ?? []).not.toContainEqual(lo);
    // far from every bridge nothing is cut; a sign beside one keeps its shadow too
    expect(cut(5000, 5000)).toBeUndefined();
    expect(cut(hi[0] - 20, lo[3] + 20, map.body(1, 1))).toBeUndefined();
    // on the high one: not past its rails, over its Ends
    level.bridge = high;
    expect(cut(middle, lo[3])).toEqual({ out: [], in: [hi[0], -1e6, hi[2], 1e6] });
    // on the low one: not past its rails, nor on the one that crosses above it
    level.bridge = low;
    expect(cut(hi[0] - 10, lo[3] - 10)).toEqual({ out: [hi], in: [-1e6, lo[1], 1e6, lo[3]] });
  });

  it('is drawn over a character as soon as any of it reaches under, but not at an End, nor over what stands beside it', () => {
    const map = makeMap();
    const deck = map.bridge(4, 5, 5, 2); // y 160 to 224, x 128 to 288, Ends left and right
    map.world.getComponent(deck, BridgeComponent)!.deckDepth = 0;
    const w = map.walker(1, 1);
    map.world.update(0);
    const level = map.world.getComponent(w.e, LevelComponent)!;
    const depthAt = (x: number, y: number, e = w.e) => depthUnderBridges(map.world, decksOf(map.world), e, { x, y }, 20, { left: x - 16, right: x + 16, top: y - 48, bottom: y });
    expect(depthAt(200, 280)).toBe(20); // the hat is not there yet
    for (let y = 271; y > 165; y -= 7) expect(depthAt(200, y)).toBeLessThan(0);
    expect(depthAt(200, 160)).toBe(20); // behind it
    expect(depthAt(120, 200)).toBe(20); // about to step on from the left
    expect(depthAt(296, 200)).toBe(20);
    expect(depthAt(200, 250, map.body(6, 7))).toBe(20); // a sign in front of it
    map.world.addComponent(w.e, new HopComponent(200, 220, 200, 256, 200, 12, 'jump'));
    expect(depthAt(200, 250)).toBe(20); // jumping off it
    map.world.removeComponent(w.e, HopComponent);
    level.bridge = deck;
    expect(depthAt(200, 223)).toBe(20);
  });
});

for (const free of [true, false]) {
  describe(`a climbable wall, ${free ? 'walking freely' : 'tile by tile'}`, () => {
    it('is climbed up and down by walking into it, facing the wall', () => {
      const map = makeMap(['5,4', '5,5'], free);
      map.wall(5, 4, 2);
      const p = map.walker(5, 7);
      p.go(Direction.UP, 40);
      expect(map.world.getComponent(p.e, HopComponent)?.mode).toBe('climb');
      expect([p.animator.groundMode, p.animator.groundFacing]).toEqual(['climb', 'up']);
      p.go(null, 120);
      expect([p.t.x, p.t.y]).toEqual([5 * 32 + 16, 4 * 32]);
      p.go(Direction.DOWN, 5);
      p.go(null, 120);
      expect(p.t.y).toBe(7 * 32);
    });

    it('is a wall from the sides, against its direction, and while something stands at the other end', () => {
      const map = makeMap([], free);
      map.wall(5, 4, 2, { way: 'up' });
      const side = map.walker(3, 5);
      side.go(Direction.RIGHT, 60);
      expect(side.tile()).toEqual([4, 5]);
      const above = map.walker(5, 2);
      above.go(Direction.DOWN, 60);
      expect(above.tile()).toEqual([5, 3]);
      const p = map.walker(5, 7);
      p.go(Direction.UP, 60);
      expect(p.tile()).toEqual([5, 6]); // `above` stands where it would get off
    });

    it('waits for the action key when it is set to, and for its switch', () => {
      const map = makeMap([], free);
      const wall = map.wall(5, 4, 2, { start: 'action', needs: 'shoes', otherwise: 'Too steep.' });
      let on = false;
      const told: string[] = [];
      map.movement.climbRules = { allowed: () => on, refused: (w, _p, props) => void told.push(`${w === wall}:${props.otherwise}`) };
      const p = map.walker(5, 6);
      p.go(Direction.UP, 30);
      p.go(null, 5);
      expect([p.tile()[1], told.length]).toEqual([6, 0]);
      expect(map.movement.climbByAction(map.world, p.e)).toBe(false);
      expect(told).toEqual(['true:Too steep.']);
      on = true;
      expect(map.movement.climbByAction(map.world, p.e)).toBe(true);
      p.go(null, 120);
      expect(p.t.y).toBe(4 * 32);
    });
  });
}

it('a wall that is refused says so once per push', () => {
  const map = makeMap();
  map.wall(5, 4, 2, { needs: 'shoes', otherwise: 'No.' });
  let told = 0;
  map.movement.climbRules = { allowed: () => false, refused: () => void told++ };
  const p = map.walker(5, 6);
  p.go(Direction.UP, 60);
  expect(told).toBe(1);
  p.go(null, 3);
  p.go(Direction.UP, 10);
  expect(told).toBe(2);
});
