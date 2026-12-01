import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('phaser', async () => {
  const { EventEmitter } = await import('node:events');
  return { Events: { EventEmitter } };
});

import { MovementSystem } from './MovementSystem';
import { SpatialSystem } from './SpatialSystem';
import { World } from '../World';
import { TransformComponent } from '../components/TransformComponent';
import { GridMovementComponent } from '../components/GridMovementComponent';
import { FreeMovementComponent } from '../components/FreeMovementComponent';
import { PlayerControlComponent } from '../components/PlayerControlComponent';
import { ColliderComponent } from '../components/ColliderComponent';
import { Direction } from '@/utils/Direction';
import { gameState } from '@/core/GameState';
import { settingsStore } from '@/core/SettingsStore';
import { EventBus, Events } from '@/utils/EventBus';
import type { CollisionSystem } from '@/world/CollisionSystem';
import { CollisionSystem as RealCollision } from '@/world/CollisionSystem';

const TS = 32;
// bottom-centre of tile (tx, ty)
const px = (tx: number) => tx * TS + TS / 2;
const py = (ty: number) => (ty + 1) * TS;

const created: Array<{ movement: MovementSystem; world: World }> = [];

function makeSystems(blocked: Array<[number, number]> = []) {
  const blockedSet = new Set(blocked.map(([x, y]) => `${x},${y}`));
  const collision = {
    isWalkable: (x: number, y: number) => !blockedSet.has(`${Math.floor(x / TS)},${Math.floor((y - 1) / TS)}`),
    shapesBlockMove: () => false, setMap: () => {},
  } as unknown as CollisionSystem;
  const spatial = new SpatialSystem(collision);
  const movement = new MovementSystem(spatial);
  const world = new World();
  world.addSystem(spatial);
  world.addSystem(movement);
  created.push({ movement, world });
  return { world, movement, spatial };
}

function addGridEntity(world: World, tx: number, ty: number, opts: { player?: boolean; speed?: number } = {}) {
  const e = world.createEntity();
  world.addComponent(e, new TransformComponent({ x: px(tx), y: py(ty) }));
  const grid = world.addComponent(e, new GridMovementComponent({ speed: opts.speed ?? 320 }));
  if (opts.player) world.addComponent(e, new PlayerControlComponent());
  return { e, grid, t: world.getComponent(e, TransformComponent)! };
}

beforeEach(() => {
  settingsStore.tileBasedMovement = true;
  gameState.setInputLocked(false);
});
afterEach(() => {
  for (const { movement, world } of created.splice(0)) movement.destroy(world);
  settingsStore.tileBasedMovement = true;
  gameState.setInputLocked(false);
});

describe('MovementSystem grid movement', () => {
  it('does nothing without an intent', () => {
    const { world } = makeSystems();
    const { grid, t } = addGridEntity(world, 5, 5);
    world.update(100);
    expect(grid.isMoving).toBe(false);
    expect([t.x, t.y]).toEqual([px(5), py(5)]);
  });

  it('requires the hold threshold before stepping but still turns to face the intent', () => {
    const { world } = makeSystems();
    const { grid } = addGridEntity(world, 5, 5);
    grid.pendingDirection = Direction.RIGHT;
    grid.holdDuration = grid.moveThreshold; // not strictly greater
    world.update(16);
    expect(grid.isMoving).toBe(false);
    expect(grid.direction).toBe(Direction.RIGHT);
    grid.holdDuration = grid.moveThreshold + 1;
    world.update(16);
    expect(grid.isMoving).toBe(true);
  });

  it('walks one tile in the requested direction and stops when the intent is cleared', () => {
    const { world } = makeSystems();
    const { grid, t } = addGridEntity(world, 5, 5, { speed: 320 }); // 320 px/s = 32px per 100ms
    grid.pendingDirection = Direction.RIGHT;
    grid.holdDuration = 100;
    world.update(16); // starts step
    expect(grid.isMoving).toBe(true);
    expect([grid.targetX, grid.targetY]).toEqual([px(6), py(5)]);
    grid.pendingDirection = null;

    world.update(50); // half way
    expect(grid.isMoving).toBe(true);
    expect(t.x).toBeCloseTo(px(5) + 16);

    world.update(60); // overshoot -> snaps to target
    expect(grid.isMoving).toBe(false);
    expect([t.x, t.y]).toEqual([px(6), py(5)]);
    world.update(100);
    expect([t.x, t.y]).toEqual([px(6), py(5)]);
  });

  it('chains into the next step while the intent is held', () => {
    const { world } = makeSystems();
    const { grid, t } = addGridEntity(world, 5, 5);
    grid.pendingDirection = Direction.DOWN;
    grid.holdDuration = 100;
    world.update(16);
    world.update(120); // finish first step and start second
    expect(grid.isMoving).toBe(true);
    expect(grid.targetY).toBe(py(7));
    // the 6.4 px this frame went past the tile edge are walked into the next tile, not thrown away
    expect(t.y).toBeCloseTo(py(6) + 6.4, 5);
    expect(grid.progress).toBeCloseTo(0.2, 5);
  });

  it('holding a key walks at an even pace: tile edges do not cost any distance', () => {
    const { world } = makeSystems();
    const { grid, t } = addGridEntity(world, 5, 5, { speed: 200 });
    grid.pendingDirection = Direction.DOWN;
    grid.holdDuration = 100;
    const frame = 1000 / 60;
    world.update(frame);
    const start = t.y;
    for (let i = 0; i < 60; i++) world.update(frame); // one second
    expect(t.y - start).toBeCloseTo(200, 3);
  });

  it('a very long frame never skips more than one tile', () => {
    const { world } = makeSystems();
    const { grid, t } = addGridEntity(world, 5, 5);
    grid.pendingDirection = Direction.DOWN;
    grid.holdDuration = 100;
    world.update(16);
    world.update(5000);
    expect(t.y).toBeLessThan(py(6) + TS);
    expect(grid.progress).toBeLessThan(1);
  });

  it('does not enter blocked tiles', () => {
    const { world } = makeSystems([[6, 5]]);
    const { grid, t } = addGridEntity(world, 5, 5);
    grid.pendingDirection = Direction.RIGHT;
    grid.holdDuration = 100;
    world.update(16);
    expect(grid.isMoving).toBe(false);
    expect(grid.direction).toBe(Direction.RIGHT);
    expect([t.x, t.y]).toEqual([px(5), py(5)]);
  });

  it('is blocked by solid entities and ignores itself', () => {
    const { world } = makeSystems();
    const { e, grid } = addGridEntity(world, 5, 5);
    const other = addGridEntity(world, 6, 5);
    world.addComponent(e, new ColliderComponent({ width: 16, height: 8 }));
    world.addComponent(other.e, new ColliderComponent({ width: 16, height: 8 }));
    grid.pendingDirection = Direction.RIGHT;
    grid.holdDuration = 100;
    world.update(16);
    expect(grid.isMoving).toBe(false);
    grid.pendingDirection = Direction.LEFT;
    world.update(16);
    expect(grid.isMoving).toBe(true);
  });

  it('does not start a step while input is locked, but finishes an in-flight one', () => {
    const { world } = makeSystems();
    const { grid, t } = addGridEntity(world, 5, 5);
    gameState.setInputLocked(true, 'dialogue');
    grid.pendingDirection = Direction.RIGHT;
    grid.holdDuration = 100;
    world.update(16);
    expect(grid.isMoving).toBe(false);

    gameState.setInputLocked(false);
    world.update(16);
    expect(grid.isMoving).toBe(true);
    gameState.setInputLocked(true);
    world.update(500);
    expect(grid.isMoving).toBe(false);
    expect(t.x).toBe(px(6));
  });

  it('only syncs gameState and emits PLAYER_MOVED for the player', () => {
    const { world } = makeSystems();
    const moved = vi.fn();
    EventBus.on(Events.PLAYER_MOVED, moved);

    const npc = addGridEntity(world, 2, 2);
    npc.grid.pendingDirection = Direction.RIGHT;
    npc.grid.holdDuration = 100;
    world.update(16);
    world.update(200);
    expect(moved).not.toHaveBeenCalled();

    const before = { ...gameState.playerPosition };
    const player = addGridEntity(world, 8, 8, { player: true });
    player.grid.pendingDirection = Direction.UP;
    player.grid.holdDuration = 100;
    world.update(16);
    world.update(200);
    EventBus.off(Events.PLAYER_MOVED, moved);

    expect(moved).toHaveBeenCalled();
    expect(gameState.playerPosition).not.toEqual(before);
    expect(gameState.playerPosition).toMatchObject({ worldX: px(8), worldY: py(7), gridX: 8, gridY: 7, direction: Direction.UP });
  });

  it('skips the grid of entities that also have free movement when tile-based movement is off', () => {
    const { world } = makeSystems();
    settingsStore.tileBasedMovement = false;
    const { grid, e } = addGridEntity(world, 5, 5);
    world.addComponent(e, new FreeMovementComponent());
    grid.pendingDirection = Direction.RIGHT;
    grid.holdDuration = 100;
    world.update(16);
    expect(grid.isMoving).toBe(false);
  });

  it('still steps grid-only entities (NPCs, move routes) when tile-based movement is off', () => {
    const { world } = makeSystems();
    settingsStore.tileBasedMovement = false;
    const { grid } = addGridEntity(world, 5, 5);
    grid.pendingDirection = Direction.RIGHT;
    grid.holdDuration = 100;
    world.update(16);
    expect(grid.isMoving).toBe(true);
  });

  it('run speed is 1.5x', () => {
    const { world } = makeSystems();
    const walk = addGridEntity(world, 1, 1, { speed: 320 });
    const run = addGridEntity(world, 3, 3, { speed: 320 });
    run.grid.movementType = 'run';
    for (const g of [walk.grid, run.grid]) {
      g.pendingDirection = Direction.RIGHT;
      g.holdDuration = 100;
    }
    world.update(16);
    for (const g of [walk.grid, run.grid]) g.pendingDirection = null;
    world.update(50);
    expect(walk.grid.progress).toBeCloseTo(0.5);
    expect(run.grid.progress).toBeCloseTo(0.75);
  });
});

describe('MovementSystem free movement', () => {
  function addFree(world: World, x: number, y: number) {
    const e = world.createEntity();
    const t = world.addComponent(e, new TransformComponent({ x, y }));
    const f = world.addComponent(e, new FreeMovementComponent({ speed: 100 }));
    return { e, f, t };
  }

  it('moves along the velocity vector at speed, normalised', () => {
    const { world } = makeSystems();
    settingsStore.tileBasedMovement = false;
    const { f, t } = addFree(world, 200, 200);
    f.vx = 1;
    f.vy = 0;
    world.update(1000);
    expect(t.x).toBeCloseTo(300);
    expect(f.isMoving).toBe(true);
    f.vx = 3;
    f.vy = 4; // normalised -> (0.6, 0.8)
    world.update(1000);
    expect(t.x).toBeCloseTo(360);
    expect(t.y).toBeCloseTo(280);
  });

  it('stops with zero velocity or when input is locked', () => {
    const { world } = makeSystems();
    settingsStore.tileBasedMovement = false;
    const { f, t } = addFree(world, 200, 200);
    world.update(100);
    expect(f.isMoving).toBe(false);
    f.vx = 1;
    gameState.setInputLocked(true);
    world.update(100);
    expect(f.isMoving).toBe(false);
    expect(t.x).toBe(200);
  });

  it('slides along walls (a blocked axis stops right against the wall, the other axis moves on)', () => {
    // block everything with x >= 300
    const collision = { isWalkable: (x: number) => x < 300, shapesBlockMove: () => false, setMap: () => {} } as unknown as CollisionSystem;
    const spatial = new SpatialSystem(collision);
    const world = new World();
    world.addSystem(new MovementSystem(spatial));
    settingsStore.tileBasedMovement = false;
    const { f, t } = addFree(world, 285, 200);
    f.vx = 1;
    f.vy = 1;
    world.update(1000);
    // The feet reach 8 px to each side: they end just short of x = 300.
    expect(t.x).toBeGreaterThan(291.9);
    expect(t.x).toBeLessThan(292);
    expect(t.y).toBeGreaterThan(200);
  });
});

describe('MovementSystem lifecycle', () => {
  it('snaps the player position when switching to tile-based mode', () => {
    makeSystems();
    gameState.updatePlayerPosition(px(3) + 7, py(4) - 5, 3, 3, Direction.LEFT);
    EventBus.emit(Events.MOVEMENT_MODE_CHANGED, true);
    expect(gameState.playerPosition).toMatchObject({ worldX: px(3), worldY: py(4) });
    EventBus.emit(Events.MOVEMENT_MODE_CHANGED, false);
    expect(gameState.playerPosition.worldX).toBe(px(3));
  });

  it('destroy() removes the event listener', () => {
    const { movement, world } = makeSystems();
    const before = EventBus.listenerCount(Events.MOVEMENT_MODE_CHANGED);
    movement.destroy(world);
    expect(EventBus.listenerCount(Events.MOVEMENT_MODE_CHANGED)).toBe(before - 1);
    created.length = 0;
  });

  it('a free entity is never snapped to the grid: a step starts from its own pixel', () => {
    const { world, movement } = makeSystems();
    const { e, grid, t } = addGridEntity(world, 4, 4);
    t.free = true;
    t.x = px(4) + 5;
    t.y = py(4) - 6;
    movement.snapTransformToGrid(t, e, world);
    expect([t.x, t.y]).toEqual([px(4) + 5, py(4) - 6]);
    grid.pendingDirection = Direction.RIGHT;
    grid.holdDuration = 100;
    world.update(16);
    expect([grid.targetX, grid.targetY]).toEqual([px(5) + 5, py(4) - 6]);
  });

  it('snapTransformToGrid aligns to the nearest walkable tile', () => {
    const { world, movement } = makeSystems();
    const { e, t } = addGridEntity(world, 4, 4);
    t.x = px(4) + 5;
    t.y = py(4) - 6;
    movement.snapTransformToGrid(t, e, world);
    expect([t.x, t.y]).toEqual([px(4), py(4)]);
  });
});

describe('MovementSystem polyline walls', () => {
  const realSpatial = (points: { x: number; y: number }[]) => {
    const collision = new RealCollision();
    collision.setMap({ widthInPixels: 640, heightInPixels: 640, getLayer: () => null } as unknown as Phaser.Tilemaps.Tilemap);
    collision.setShapes([{ id: 'w', closed: false, points }]);
    const spatial = new SpatialSystem(collision);
    const world = new World();
    world.addSystem(spatial);
    const movement = new MovementSystem(spatial);
    world.addSystem(movement);
    created.push({ movement, world });
    return world;
  };

  it('free movement stops at a vertical line', () => {
    const world = realSpatial([{ x: 200, y: 0 }, { x: 200, y: 400 }]);
    settingsStore.tileBasedMovement = false;
    const e = world.createEntity();
    const t = world.addComponent(e, new TransformComponent({ x: 150, y: 200 }));
    const f = world.addComponent(e, new FreeMovementComponent({ speed: 100 }));
    f.vx = 1;
    for (let i = 0; i < 60; i++) world.update(16);
    expect(t.x).toBeGreaterThan(150);
    expect(t.x).toBeLessThan(200);
  });

  it('refuses a grid step across a line between two tiles', () => {
    // line on the border between tile 4 and tile 5 (x = 160)
    const world = realSpatial([{ x: 160, y: 0 }, { x: 160, y: 400 }]);
    const { t, grid } = addGridEntity(world, 4, 4);
    grid.pendingDirection = Direction.RIGHT;
    for (let i = 0; i < 20; i++) world.update(100);
    expect(t.x).toBe(px(4));
    expect(grid.isMoving).toBe(false);
  });
});

describe('characters collide by their bodies (their StaticBody boxes)', () => {
  // The player as spawned (a 16x8 StaticBody at its feet, grid + free movement) and an NPC with a one-tile StaticBody;
  // `walks` false = it has no Movement node (an NPC standing still, a sign): its box stops the player's box all the same.
  function scene(walks = true) {
    const { world, spatial } = makeSystems();
    const npc = addGridEntity(world, 10, 10);
    if (!walks) world.removeComponent(npc.e, GridMovementComponent);
    world.addComponent(npc.e, new ColliderComponent({ width: 32, height: 32 }));
    const player = world.createEntity();
    const t = world.addComponent(player, new TransformComponent({ x: px(10), y: py(10) }));
    const grid = world.addComponent(player, new GridMovementComponent({ speed: 100 }));
    const free = world.addComponent(player, new FreeMovementComponent({ speed: 100 }));
    world.addComponent(player, new PlayerControlComponent());
    world.addComponent(player, new ColliderComponent({ width: 16, height: 8 }));
    return { world, spatial, npc, player, t, grid, free };
  }
  // `gap`: anchors apart when the boxes touch (16x8 against 32x32): 8 below (its top on the NPC's feet), 32 above, 24 beside.
  const SIDES = [
    { name: 'from the front (below)', start: [0, 3], v: [0, -1], dir: Direction.UP, gap: 8 },
    { name: 'from behind (above)', start: [0, -3], v: [0, 1], dir: Direction.DOWN, gap: 32 },
    { name: 'from the left', start: [-3, 0], v: [1, 0], dir: Direction.RIGHT, gap: 24 },
    { name: 'from the right', start: [3, 0], v: [-1, 0], dir: Direction.LEFT, gap: 24 },
  ] as const;

  for (const [walks, what] of [[true, 'an NPC that walks'], [false, 'a body that does not walk']] as const) {
    for (const side of SIDES) {
      it(`continuous movement stops with its box against ${what} ${side.name}, and bumps its tile`, () => {
        const { world, t, free } = scene(walks);
        settingsStore.tileBasedMovement = false;
        t.x = px(10 + side.start[0]);
        t.y = py(10 + side.start[1]);
        free.vx = side.v[0];
        free.vy = side.v[1];
        free.direction = side.dir;
        for (let i = 0; i < 200; i++) world.update(16);
        // Its box right against the other's box on the axis it walked, never overlapping it.
        expect(Math.abs(t.x - px(10)) + Math.abs(t.y - py(10))).toBeCloseTo(side.gap, 0);
        expect(Math.abs(t.x - px(10)) >= side.gap - 0.01 || Math.abs(t.y - py(10)) >= side.gap - 0.01).toBe(true);
        expect(free.bumped).toEqual({ col: 10, row: 10 });
      });

      it(`tile movement stops on the next tile before ${what} ${side.name}`, () => {
        const { world, t, grid } = scene(walks);
        settingsStore.tileBasedMovement = true;
        t.x = px(10 + side.start[0]);
        t.y = py(10 + side.start[1]);
        grid.pendingDirection = side.dir;
        grid.holdDuration = 1000;
        for (let i = 0; i < 200; i++) world.update(16);
        expect([t.x, t.y]).toEqual([px(10 + Math.sign(side.start[0])), py(10 + Math.sign(side.start[1]))]);
        expect(grid.bumped).toEqual({ col: 10, row: 10 });
      });
    }
  }

  for (const off of [3, -3, 7.5, -0.02, 0.02]) {
    it(`continuous movement slides into a one-tile gap between two bodies when ${off} px off its row (corner assist)`, () => {
      // Script Lab 2: a sign above-right and one below-left leave exactly one row to walk along.
      const { world, t, free } = scene(false);
      settingsStore.tileBasedMovement = false;
      const other = world.createEntity();
      world.addComponent(other, new TransformComponent({ x: px(8), y: py(12) }));
      world.addComponent(other, new ColliderComponent({ width: 32, height: 32 }));
      t.x = px(10);
      t.y = py(11) + off;
      free.vx = -1;
      free.direction = Direction.LEFT;
      for (let i = 0; i < 200; i++) world.update(16);
      expect(t.x).toBeLessThan(px(6));
      // Below the row it is slid up into it; above (overlapping the upper body) it walks away from that one as it is.
      if (off > 0) expect(t.y).toBe(py(11));
    });
  }

  it('corner assist does not pull a mover more than a quarter tile into a lane', () => {
    const { world, t, free } = scene(false);
    settingsStore.tileBasedMovement = false;
    t.x = px(13);
    t.y = py(10) - 10;
    free.vx = -1;
    free.direction = Direction.LEFT;
    for (let i = 0; i < 200; i++) world.update(16);
    expect(t.x).toBeCloseTo(px(10) + 24, 0);
    expect(t.y).toBe(py(10) - 10);
  });

  it('a body passes a body its box does not touch, however close the anchors are', () => {
    const { world, t, free } = scene(false);
    settingsStore.tileBasedMovement = false;
    // Its 8 px tall box walks along just below the NPC's 32 px box: nothing in the way.
    t.x = px(13);
    t.y = py(10) + 10;
    free.vx = -1;
    free.direction = Direction.LEFT;
    for (let i = 0; i < 200; i++) world.update(16);
    expect(t.x).toBeLessThan(px(8));
  });

  it('a character off to one side still stops the player and is the one bumped', () => {
    const { world, t, free } = scene();
    settingsStore.tileBasedMovement = false;
    t.x = px(10) + 20;
    t.y = py(13);
    free.vy = -1;
    free.direction = Direction.UP;
    for (let i = 0; i < 200; i++) world.update(16);
    expect(t.y).toBeCloseTo(py(10) + 8, 0);
    expect(free.bumped).toEqual({ col: 10, row: 10 });
  });

  it('a stepping NPC holds the tile it steps to: nobody walks into it', () => {
    const { world, npc, t, grid } = scene();
    settingsStore.tileBasedMovement = true;
    // The NPC starts stepping right, into (11, 10); the player stands below that tile and walks up.
    t.x = px(11);
    t.y = py(11);
    npc.grid.pendingDirection = Direction.RIGHT;
    npc.grid.holdDuration = 1000;
    world.update(16);
    npc.grid.pendingDirection = null;
    expect(npc.grid.isMoving).toBe(true);
    grid.pendingDirection = Direction.UP;
    grid.holdDuration = 1000;
    world.update(16);
    expect(grid.isMoving).toBe(false);
  });

  // `touch`: anchors apart with the boxes touching (24 beside, 8 below).
  for (const [name, start, v, dir, axis, touch] of [
    ['walking away to the right', [-1, 0], [1, 0], Direction.RIGHT, 'x', 24],
    ['walking up, away from the player below it', [0, 1], [0, -1], Direction.UP, 'y', 8],
  ] as const) {
    it(`walking freely right behind an NPC ${name}: the player keeps up smoothly, right behind its body`, () => {
      const { world, npc, t, free } = scene();
      settingsStore.tileBasedMovement = false;
      npc.grid.speed = 64; // slower than the player
      t.x = px(10 + start[0]);
      t.y = py(10 + start[1]);
      free.vx = v[0];
      free.vy = v[1];
      free.direction = dir;
      const at = () => (axis === 'x' ? t.x : t.y);
      const npcAt = () => (axis === 'x' ? npc.t.x : npc.t.y);
      let still = 0;
      let longestStill = 0;
      let last = at();
      for (let i = 0; i < 240; i++) {
        npc.grid.pendingDirection = dir;
        npc.grid.holdDuration = 1000;
        world.update(16);
        const gap = Math.abs(npcAt() - at());
        expect(gap).toBeGreaterThanOrEqual(touch - 0.01); // never into its body
        if (i > 60) {
          still = Math.abs(at() - last) < 0.01 ? still + 1 : 0;
          longestStill = Math.max(longestStill, still);
          expect(gap).toBeLessThan(touch + 2); // right behind it, not a tile further back
        }
        last = at();
      }
      expect(longestStill).toBeLessThanOrEqual(1); // never waits for a step to end
    });
  }

  it('an NPC never steps onto a player standing between tiles', () => {
    const { world, npc, t } = scene();
    settingsStore.tileBasedMovement = false;
    t.x = px(11) - 10;
    t.y = py(10);
    npc.grid.pendingDirection = Direction.RIGHT;
    npc.grid.holdDuration = 1000;
    world.update(16);
    expect(npc.grid.isMoving).toBe(false);
  });

  it('a character placed on another can still walk away from it', () => {
    const { world, t, free } = scene();
    settingsStore.tileBasedMovement = false;
    t.x = px(10) + 4;
    free.vx = 1;
    free.direction = Direction.RIGHT;
    world.update(100);
    expect(t.x).toBeGreaterThan(px(10) + 4);
  });
});
