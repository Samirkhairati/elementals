import { describe, it, expect, vi } from 'vitest';
import { SpatialSystem } from './SpatialSystem';
import { World } from '../World';
import { TransformComponent } from '../components/TransformComponent';
import { ColliderComponent } from '../components/ColliderComponent';
import type { CollisionSystem } from '@/world/CollisionSystem';
import { CollisionSystem as CollisionSystemImpl } from '@/world/CollisionSystem';

function stubCollision(walkable: (x: number, y: number) => boolean = () => true) {
  const stub = { isWalkable: vi.fn(walkable), shapesBlockMove: vi.fn(() => false), setMap: vi.fn() };
  return { stub, collision: stub as unknown as CollisionSystem };
}

function addBox(world: World, x: number, y: number, init: { width?: number; height?: number; isSolid?: boolean } = {}) {
  const e = world.createEntity();
  world.addComponent(e, new TransformComponent({ x, y }));
  world.addComponent(e, new ColliderComponent(init));
  return e;
}

describe('SpatialSystem.isWalkable', () => {
  it('defers to static tile collision first', () => {
    const { collision, stub } = stubCollision((x) => x < 100);
    const s = new SpatialSystem(collision);
    expect(s.isWalkable(50, 50)).toBe(true);
    expect(s.isWalkable(150, 50)).toBe(false);
    expect(stub.isWalkable).toHaveBeenCalledWith(150, 50);
  });

  it('is walkable when there is no world to check dynamic colliders against', () => {
    const s = new SpatialSystem(stubCollision().collision);
    expect(s.isWalkable(10, 10)).toBe(true);
  });

  it('blocks points inside a solid collider box (bottom-centre anchored)', () => {
    const w = new World();
    // collider 16x8 at (100,100): x in [92,108], y in [92,100]
    addBox(w, 100, 100, { width: 16, height: 8 });
    const s = new SpatialSystem(stubCollision().collision);
    expect(s.isWalkable(100, 100, undefined, w)).toBe(false);
    expect(s.isWalkable(92, 93, undefined, w)).toBe(false); // left/right/bottom edges are inclusive
    expect(s.isWalkable(92, 92, undefined, w)).toBe(true); // the top edge is exclusive
    expect(s.isWalkable(108, 100, undefined, w)).toBe(false);
    expect(s.isWalkable(109, 100, undefined, w)).toBe(true);
    expect(s.isWalkable(100, 101, undefined, w)).toBe(true);
    expect(s.isWalkable(100, 91, undefined, w)).toBe(true);
  });

  it('applies collider offsets', () => {
    const w = new World();
    const e = addBox(w, 100, 100, { width: 16, height: 8 });
    const c = w.getComponent(e, ColliderComponent)!;
    c.offsetX = 32;
    const s = new SpatialSystem(stubCollision().collision);
    expect(s.isWalkable(100, 100, undefined, w)).toBe(true);
    expect(s.isWalkable(132, 100, undefined, w)).toBe(false);
  });

  it('ignores non-solid colliders and the ignored entity', () => {
    const w = new World();
    const solid = addBox(w, 100, 100);
    addBox(w, 200, 100, { isSolid: false });
    const s = new SpatialSystem(stubCollision().collision);
    expect(s.isWalkable(100, 100, solid, w)).toBe(true);
    expect(s.isWalkable(100, 100, undefined, w)).toBe(false);
    expect(s.isWalkable(200, 100, undefined, w)).toBe(true);
  });

  it('uses the world seen in update() when no override is given', () => {
    const w = new World();
    addBox(w, 100, 100);
    const s = new SpatialSystem(stubCollision().collision);
    expect(s.isWalkable(100, 100)).toBe(true);
    s.update(w, 16);
    expect(s.isWalkable(100, 100)).toBe(false);
  });

  it('static collision short-circuits the dynamic check', () => {
    const w = new World();
    const { collision } = stubCollision(() => false);
    const s = new SpatialSystem(collision);
    expect(s.isWalkable(1, 1, undefined, w)).toBe(false);
  });
});

describe('SpatialSystem one-tile colliders', () => {
  it('a 32x32 solid does not block the bottom-centre of the tile above it, but blocks its own tile', () => {
    const w = new World();
    addBox(w, 48, 64, { width: 32, height: 32 }); // tile (1,1): x 32..64, y 32..64
    const s = new SpatialSystem(stubCollision().collision);
    expect(s.isWalkable(48, 64, undefined, w)).toBe(false); // own tile
    expect(s.isWalkable(48, 32, undefined, w)).toBe(true); // tile above (0 + bottom-centre)
    expect(s.isWalkable(48, 96, undefined, w)).toBe(true); // tile below
    expect(s.isWalkable(16, 64, undefined, w)).toBe(true); // tile left
    expect(s.isWalkable(80, 64, undefined, w)).toBe(true); // tile right
  });
});

describe('SpatialSystem.canMoveTo', () => {
  it('requires all five sample points to be walkable', () => {
    const { collision, stub } = stubCollision();
    const s = new SpatialSystem(collision);
    expect(s.canMoveTo(100, 100, 8, 4)).toBe(true);
    expect(stub.isWalkable).toHaveBeenCalledTimes(5);
    const sampled = stub.isWalkable.mock.calls.map(([x, y]) => `${x},${y}`).sort();
    expect(sampled).toEqual(['100,100', '92,100', '108,100', '92,96', '108,96'].sort());
  });

  it('fails if any corner is blocked', () => {
    const { collision } = stubCollision((x, y) => !(x === 92 && y === 96));
    expect(new SpatialSystem(collision).canMoveTo(100, 100, 8, 4)).toBe(false);
  });
});

describe('SpatialSystem.setMap', () => {
  it('forwards a map to collision but ignores null', () => {
    const { collision, stub } = stubCollision();
    const s = new SpatialSystem(collision);
    s.setMap(null);
    expect(stub.setMap).not.toHaveBeenCalled();
    const map = {} as never;
    s.setMap(map);
    expect(stub.setMap).toHaveBeenCalledWith(map);
  });
});

describe('SpatialSystem polygon colliders', () => {
  function addPoly(world: World, x: number, y: number, points: { x: number; y: number }[], closed: boolean) {
    const e = world.createEntity();
    world.addComponent(e, new TransformComponent({ x, y }));
    world.addComponent(e, new ColliderComponent({ shape: 'polygon', points, closed, width: 999, height: 999 }));
    return e;
  }
  const tri = [{ x: -20, y: 0 }, { x: 20, y: 0 }, { x: 0, y: -40 }];

  it('a closed polygon blocks the point inside it and ignores its bounding box', () => {
    const w = new World();
    addPoly(w, 100, 100, tri, true);
    const s = new SpatialSystem(stubCollision().collision);
    expect(s.isWalkable(100, 90, undefined, w)).toBe(false);
    expect(s.isWalkable(100 + 18, 70, undefined, w)).toBe(true); // inside the box, outside the triangle
  });

  it('an open line blocks crossing via canMove, not walking alongside', () => {
    const w = new World();
    addPoly(w, 100, 100, [{ x: 0, y: -50 }, { x: 0, y: 50 }], false);
    const s = new SpatialSystem(stubCollision().collision);
    expect(s.isWalkable(100, 100, undefined, w)).toBe(true);
    expect(s.canMove(80, 100, 95, 100, 8, 4, undefined, w)).toBe(false);
    expect(s.canMove(60, 100, 60, 120, 8, 4, undefined, w)).toBe(true);
    expect(s.stepBlocked(80, 100, 120, 100, undefined, w)).toBe(true);
  });

  it('ignores the entity itself and non-solid polygons', () => {
    const w = new World();
    const e = addPoly(w, 100, 100, [{ x: 0, y: -50 }, { x: 0, y: 50 }], false);
    const s = new SpatialSystem(stubCollision().collision);
    expect(s.canMove(80, 100, 120, 100, 8, 4, e, w)).toBe(true);
    w.getComponent(e, ColliderComponent)!.isSolid = false;
    expect(s.canMove(80, 100, 120, 100, 8, 4, undefined, w)).toBe(true);
  });
});

describe('SpatialSystem.setMap', () => {
  it('keeps the pixel size the loader gave the collision system', () => {
    const collision = new CollisionSystemImpl();
    const map = { widthInPixels: 640, heightInPixels: 640, getLayer: () => null } as unknown as Phaser.Tilemaps.Tilemap;
    collision.setMap(map, { width: 100, height: 100 });
    new SpatialSystem(collision).setMap(map);
    expect(collision.isWalkable(150, 50)).toBe(false);
  });
});

describe('SpatialSystem.near', () => {
  it('answers every move as without it, also one that reaches out of the area', () => {
    const w = new World();
    const mover = addBox(w, 200, 200, { width: 16, height: 8 });
    for (let i = 0; i < 40; i++) addBox(w, 20 + ((i * 97) % 360), 20 + ((i * 61) % 360), { width: 10 + (i % 5) * 12, height: 8 + (i % 3) * 12, isSolid: i % 7 !== 0 });
    const wedge = w.getComponent(addBox(w, 230, 230, { width: 16, height: 8 }), ColliderComponent)!;
    wedge.shape = 'polygon';
    wedge.points = [{ x: -40, y: -40 }, { x: 40, y: 0 }, { x: -40, y: 0 }];
    const s = new SpatialSystem(stubCollision().collision);
    const all = () => {
      const answers: boolean[] = [];
      for (let y = 10; y < 400; y += 9) for (let x = 10; x < 400; x += 9) answers.push(s.canMoveBody(mover, x, y, x + 3, y - 2, w), s.isWalkable(x, y, mover, w), s.characterBlocks(mover, x, y, w, x, y));
      return answers;
    };
    const plain = all();
    expect(plain.filter((a) => !a).length).toBeGreaterThan(100);
    expect(s.near(w, { left: 120, right: 280, top: 120, bottom: 280 }, all)).toEqual(plain);
  });

  it('looks at the bodies once for all the moves tested in it, and afresh after it', () => {
    const w = new World();
    const mover = addBox(w, 100, 100, { width: 16, height: 8 });
    const wall = addBox(w, 140, 100, { width: 16, height: 16 });
    const s = new SpatialSystem(stubCollision().collision);
    const view = vi.spyOn(w, 'view');
    s.near(w, { left: 0, right: 300, top: 0, bottom: 300 }, () => {
      for (let i = 0; i < 50; i++) expect(s.canMoveBody(mover, 120, 100, 126, 100, w)).toBe(false);
    });
    expect(view.mock.calls.length).toBeLessThan(5);
    w.getComponent(wall, TransformComponent)!.x = 250;
    expect(s.canMoveBody(mover, 120, 100, 126, 100, w)).toBe(true);
  });
});
