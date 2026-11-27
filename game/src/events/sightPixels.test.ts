// A general Sight (shared/engine/sight.ts): map pixels, an eye, directions, a fixed facing, what blocks it and who it sees.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { EVENT_NODE_DEFS, commandsToGraph, tileToAnchor, type Command, type EventState, type GraphNode } from '@shared/engine/index.ts';
import { makeRig, cmd, flush, type Rig } from '@/test/rig';
import { TriggerSystem } from './TriggerSystem';
import { SpatialSystem } from '@/ecs/systems/SpatialSystem';
import { TransformComponent } from '@/ecs/components/TransformComponent';
import { SightComponent } from '@/ecs/components/SightComponent';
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

function placePx(entity: Entity, x: number, y: number) {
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
const sees = (e: Entity) => [...rig.world.getComponent(e, SightComponent)!.seen].sort();
/** Where a player stands for the middle of tile (col, row), shifted by (dx, dy) pixels (the anchor is the tile's bottom centre). */
const stand = (col: number, row: number, dx = 0, dy = 0): [number, number] => [col * 32 + 16 + dx, (row + 1) * 32 + dy];

/** The real collision over open ground (`walls`: blocked tiles) for the Sight's wall test. */
function withWalls(walls: Array<[number, number]> = []) {
  const blocked = new Set(walls.map(([c, r]) => `${c},${r}`));
  const collision = {
    isWalkable: (x: number, y: number) => !blocked.has(`${Math.floor(x / 32)},${Math.floor((y - 1) / 32)}`),
    shapesBlockMove: () => false,
    setMap: () => {},
  } as unknown as CollisionSystem;
  const spatial = new SpatialSystem(collision);
  rig.world.addSystem(spatial);
  triggers.setSightWalls((x, y) => spatial.isWall(x, y));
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
});

describe('Sight in pixels', () => {
  it('a player standing between tiles in free movement is seen only while the middle of it is inside the cone', async () => {
    settingsStore.tileBasedMovement = false;
    const player = rig.addPlayer(1, 1);
    // a point eye opening 90 degrees: the cone is as wide on each side as it is far
    const guard = rig.add({ id: 'guard', col: 5, row: 2, sprite: { facing: 'down' }, sight: { range: 4, width: 0, spread: 90 } });
    triggers.resetTouchState(rig.world);
    // eye = (176, 80); the middle of a player on row 4 is at y = 144, 64 px ahead: the edge is x = 176 +- 64
    placePx(player, ...stand(5, 4, 63)); // middle x = 239
    await step();
    expect(sees(guard)).toEqual([player]);
    placePx(player, ...stand(5, 4, 65)); // 241: just outside
    await step();
    expect(sees(guard)).toEqual([]);
    placePx(player, ...stand(5, 4, -63));
    await step();
    expect(sees(guard)).toEqual([player]);
  });

  it('a one tile wide beam sees half a tile either side of the eye, and the range counts decimals', async () => {
    settingsStore.tileBasedMovement = false;
    const player = rig.addPlayer(1, 1);
    const guard = rig.add({ id: 'guard', col: 5, row: 2, sprite: { facing: 'down' }, sight: { range: 2.5 } });
    triggers.resetTouchState(rig.world);
    placePx(player, ...stand(5, 4, 15));
    await step();
    expect(sees(guard)).toEqual([player]);
    placePx(player, ...stand(5, 4, 17));
    await step();
    expect(sees(guard)).toEqual([]);
    placePx(player, ...stand(5, 4)); // 2 tiles ahead: inside 2.5
    await step();
    expect(sees(guard)).toEqual([player]);
    placePx(player, ...stand(5, 5, 0, -8)); // 2.75 tiles ahead: out
    await step();
    expect(sees(guard)).toEqual([]);
  });

  it('the eye offset moves where it looks from', async () => {
    const player = rig.addPlayer(1, 1);
    const guard = rig.add({ id: 'guard', col: 5, row: 2, sprite: { facing: 'down' }, sight: { range: 3, offsetX: 64 } });
    triggers.resetTouchState(rig.world);
    place(player, 5, 4); // straight below the guard, but the eye is two tiles to the right
    await step();
    expect(sees(guard)).toEqual([]);
    place(player, 7, 4);
    await step();
    expect(sees(guard)).toEqual([player]);
  });

  it('looks back, left and right relative to the way it faces', async () => {
    const player = rig.addPlayer(1, 1);
    const guard = rig.add({ id: 'guard', col: 5, row: 5, sprite: { facing: 'up' }, sight: { range: 2, directions: ['back', 'left'] } });
    triggers.resetTouchState(rig.world);
    place(player, 5, 3); // ahead: not a direction
    await step();
    expect(sees(guard)).toEqual([]);
    place(player, 5, 6); // behind
    await step();
    expect(sees(guard)).toEqual([player]);
    place(player, 6, 5); // its right
    await step();
    expect(sees(guard)).toEqual([]);
    place(player, 4, 5); // its left (facing up: the screen's left)
    await step();
    expect(sees(guard)).toEqual([player]);
    rig.runtime.ops.setFacing(guard, 'down'); // facing down: its left is the screen's right
    await step();
    expect(sees(guard)).toEqual([]);
    place(player, 6, 5);
    await step();
    expect(sees(guard)).toEqual([player]);
  });

  it('a fixed facing does not turn with the entity', async () => {
    const player = rig.addPlayer(1, 1);
    const cam = rig.add({ id: 'cam', col: 5, row: 2, sprite: { facing: 'up' }, sight: { range: 3, facing: 'down' } });
    triggers.resetTouchState(rig.world);
    place(player, 5, 4);
    await step();
    expect(sees(cam)).toEqual([player]);
    rig.runtime.ops.setFacing(cam, 'left');
    await step();
    expect(sees(cam)).toEqual([player]);
  });

  it('walls hide the player, unless it is blocked by nothing', async () => {
    withWalls([[5, 4], [6, 4]]);
    const player = rig.addPlayer(1, 1);
    const walled = rig.add({ id: 'w', col: 5, row: 2, sprite: { facing: 'down' }, sight: { range: 5 } });
    const blind = rig.add({ id: 'n', col: 6, row: 2, sprite: { facing: 'down' }, sight: { range: 5, blockedBy: 'nothing' } });
    triggers.resetTouchState(rig.world);
    place(player, 5, 6);
    await step();
    expect(sees(walled)).toEqual([]);
    place(player, 6, 6);
    await step();
    expect(sees(blind)).toEqual([player]);
    // a wall on the tile the player stands on does not hide them (never the two ends)
    withWalls([[5, 3]]);
    place(player, 5, 3);
    await step();
    expect(sees(walled)).toEqual([player]);
  });

  it('a solid body in between hides the player, but not with walls only or nothing', async () => {
    withWalls();
    const player = rig.addPlayer(1, 1);
    const a = rig.add({ id: 'a', col: 5, row: 2, sprite: { facing: 'down' }, sight: { range: 5 } });
    const b = rig.add({ id: 'b', col: 8, row: 2, sprite: { facing: 'down' }, sight: { range: 5, blockedBy: 'walls' } });
    const c = rig.add({ id: 'c', col: 11, row: 2, sprite: { facing: 'down' }, sight: { range: 5, blockedBy: 'nothing' } });
    rig.add({ id: 'crate-a', col: 5, row: 4, sprite: false });
    rig.add({ id: 'crate-b', col: 8, row: 4, sprite: false });
    rig.add({ id: 'crate-c', col: 11, row: 4, sprite: false });
    triggers.resetTouchState(rig.world);
    place(player, 5, 6);
    await step();
    expect(sees(a)).toEqual([]);
    place(player, 8, 6);
    await step();
    expect(sees(b)).toEqual([player]);
    place(player, 11, 6);
    await step();
    expect(sees(c)).toEqual([player]);
    // the body next to the player is the target's neighbour, not in between
    place(player, 5, 3);
    await step();
    expect(sees(a)).toEqual([player]);
  });

  it('who: a character sees other characters, not the player; a group narrows it; spotted and lost come per target', async () => {
    const player = rig.addPlayer(1, 1);
    const watcher = rig.add({
      id: 'watcher',
      col: 5,
      row: 2,
      sprite: { facing: 'down' },
      sight: { range: 5, who: 'character', width: 3, blockedBy: 'nothing' },
      states: [nodes(when('onSpotted', { blocks: false }, [add('v1')]), when('onSpotted', { when: 'lost', blocks: false }, [add('v3')]))],
    });
    const npc = rig.add({ id: "npc", col: 1, row: 1, sprite: { facing: "down" }, movement: { controller: "none" } });
    const guest = rig.add({ id: "guest", col: 1, row: 3, sprite: { facing: 'down' }, movement: { controller: 'none' }, tag: 'guests' });
    triggers.resetTouchState(rig.world);
    place(player, 5, 3); // right there, but the watcher wants characters
    await step();
    await step();
    expect(sees(watcher)).toEqual([]);
    place(npc, 5, 4);
    await step();
    await step();
    expect(sees(watcher)).toEqual([npc]);
    expect(v('v1')).toBe(1);
    place(guest, 6, 5); // a second target, seen on its own
    await step();
    await step();
    expect(sees(watcher)).toEqual([npc, guest].sort());
    expect(v('v1')).toBe(2); // once per target
    place(npc, 1, 1);
    await step();
    await step();
    expect(sees(watcher)).toEqual([guest]);
    expect(v('v3')).toBe(1);
    expect(v('v1')).toBe(2);
    const keeper = rig.add({ id: 'keeper', col: 5, row: 8, sprite: { facing: 'down' }, sight: { range: 5, who: 'character', width: 3, group: 'guests', blockedBy: 'nothing' } });
    place(guest, 5, 10);
    place(npc, 5, 9);
    await step();
    expect(sees(keeper)).toEqual([guest]);
  });

  it('far away from every target sees nothing', async () => {
    rig.addPlayer(1, 1);
    const guard = rig.add({ id: 'guard', col: 25, row: 20, sprite: { facing: 'down' }, sight: { range: 4 } });
    await step();
    expect(sees(guard)).toEqual([]);
  });
});
