// The schema 10 event nodes: each kind, the who / Area filters, several event nodes in one state, the Other target and
// the plugin `fire` API. (TriggerSystem.test.ts covers the same behaviours through migrated schema 9 states.)
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { EVENT_NODE_DEFS, commandsToGraph, tileToAnchor, type Command, type EventState, type GraphNode } from '@shared/engine/index.ts';
import { makeRig, cmd, flush, type Rig } from '@/test/rig';
import { TriggerSystem } from './TriggerSystem';
import { MovementSystem } from '@/ecs/systems/MovementSystem';
import { SpatialSystem } from '@/ecs/systems/SpatialSystem';
import { TransformComponent } from '@/ecs/components/TransformComponent';
import { GridMovementComponent } from '@/ecs/components/GridMovementComponent';
import { FreeMovementComponent } from '@/ecs/components/FreeMovementComponent';
import { AnimatorComponent } from '@/ecs/components/AnimatorComponent';
import { ColliderComponent } from '@/ecs/components/ColliderComponent';
import { gameState } from '@/core/GameState';
import { settingsStore } from '@/core/SettingsStore';
import { EventBus, Events } from '@/utils/EventBus';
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

/** An event node of `type` (its defaults, then `params`) leading into `commands`. */
function when(type: string, params: Record<string, unknown>, commands: Command[]): GraphNode[] {
  const id = `w${++n}`;
  const graph = commandsToGraph(commands, () => id, { layout: false });
  return graph.nodes.map((node) => (node.type === 'start' ? { ...node, type, params: { ...EVENT_NODE_DEFS[type].defaultParams, ...params } } : node));
}

/** A current (schema 10) state made of event nodes and what they lead to. */
function nodes(...entries: GraphNode[][]): EventState {
  return { id: `s${++n}`, name: 'S', conditions: [], graph: { nodes: entries.flat(), frames: [] }, solid: null, appearance: {} };
}

const set = (id: string, value = true) => cmd('setSwitch', { id, value });
const sw = (id: string) => rig.runtime.flags.getSwitch(id);
const AREA = { width: 32, height: 32, offsetX: 0, offsetY: 0 };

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

describe('Areas detect, bodies collide', () => {
  it('On Interact needs an Area: a solid body alone cannot be talked to', async () => {
    rig.addPlayer(5, 5, 'down');
    rig.add({ id: 'statue', col: 5, row: 6, sprite: false, states: [nodes(when('onInteract', {}, [set('s1')]))] });
    triggers.resetTouchState(rig.world);
    triggers.requestAction();
    await step();
    expect(sw('s1')).toBe(false);

    rig.add({ id: 'npc', col: 5, row: 6, sprite: false, area: AREA, states: [nodes(when('onInteract', {}, [set('s2')]))] });
    triggers.requestAction();
    await step();
    expect(sw('s2')).toBe(true);
  });

  it('On Enter uses the Area, not the body: a solid rock with a wide Area fires beside it', async () => {
    const player = rig.addPlayer(3, 5);
    rig.add({ id: 'rock', col: 5, row: 5, sprite: false, area: { width: 96, height: 32, offsetX: 0, offsetY: 0 }, states: [nodes(when('onEnter', {}, [set('s1')]))] });
    triggers.resetTouchState(rig.world);
    place(player, 4, 5); // the Area's left tile
    await step();
    expect(sw('s1')).toBe(true);
  });

  it('a state can make an Area-only entity solid (its Area box becomes its body)', () => {
    const e = rig.add({ id: 'gate', col: 5, row: 5, sprite: false, collider: false, area: AREA, states: [{ ...nodes(), solid: true }] });
    expect(rig.world.getComponent(e, ColliderComponent)?.isSolid).toBe(true);
  });
});

describe('On Enter / On Exit: who and which Area', () => {
  it('who = player ignores characters; who = character ignores the player; Other is who stepped in', async () => {
    const player = rig.addPlayer(1, 1);
    const npc = rig.add({ id: 'npc', col: 1, row: 3, sprite: { facing: 'down' }, movement: { controller: 'none' }, collider: false });
    rig.add({
      id: 'pad',
      col: 5,
      row: 5,
      sprite: false,
      collider: false,
      area: AREA,
      states: [nodes(when('onEnter', { who: 'player' }, [set('byPlayer')]), when('onEnter', { who: 'character', blocks: false }, [set('byNpc'), cmd('setFacing', { target: 'other', facing: 'up' })]))],
    });
    triggers.resetTouchState(rig.world);
    place(npc, 5, 5);
    await step();
    await step();
    expect(sw('byNpc')).toBe(true);
    expect(sw('byPlayer')).toBe(false);
    expect(rig.world.getComponent(npc, AnimatorComponent)!.facing).toBe('up'); // target Other = the NPC
    place(npc, 1, 3);
    place(player, 5, 5);
    await step();
    expect(sw('byPlayer')).toBe(true);
  });

  it('who = group counts only bodies in that group', async () => {
    rig.addPlayer(1, 1);
    const boulder = rig.add({ id: 'boulder', col: 1, row: 3, tag: 'pushable', movement: { controller: 'none' }, collider: false });
    const npc = rig.add({ id: 'npc', col: 2, row: 3, movement: { controller: 'none' }, collider: false });
    rig.add({ id: 'plate', col: 5, row: 5, sprite: false, collider: false, area: AREA, states: [nodes(when('onEnter', { who: 'group', group: 'pushable' }, [set('s1')]))] });
    triggers.resetTouchState(rig.world);
    place(npc, 5, 5);
    await step();
    expect(sw('s1')).toBe(false);
    place(npc, 2, 3);
    await step();
    place(boulder, 5, 5);
    await step();
    expect(sw('s1')).toBe(true);
  });

  it('an event node may name one of several Areas; On Exit fires leaving it', async () => {
    const player = rig.addPlayer(1, 1);
    const area = { ...AREA, areas: [{ id: 'west', name: 'West', cells: [[-2, 0]], shapes: [] }, { id: 'east', name: 'East', cells: [[2, 0]], shapes: [] }] };
    rig.add({ id: 'gate', col: 5, row: 5, sprite: false, collider: false, area, states: [nodes(when('onEnter', { area: 'east' }, [set('east')]), when('onExit', { area: 'east' }, [set('left')]))] });
    triggers.resetTouchState(rig.world);
    place(player, 3, 5); // west
    await step();
    expect(sw('east')).toBe(false);
    place(player, 7, 5); // east
    await step();
    expect(sw('east')).toBe(true);
    expect(sw('left')).toBe(false);
    place(player, 7, 6);
    await step();
    expect(sw('left')).toBe(true);
  });
});

describe('While Inside', () => {
  it('runs as someone steps in, then every interval while they stay, and stops when they leave', async () => {
    const player = rig.addPlayer(1, 1);
    rig.add({ id: 'swamp', col: 5, row: 5, sprite: false, collider: false, area: AREA, states: [nodes(when('whileInside', { interval: 0.5 }, [cmd('setVariable', { id: 'v1', op: 'add', operand: 'const', value: 1 })]))] });
    triggers.resetTouchState(rig.world);
    place(player, 5, 5);
    await step();
    expect(rig.runtime.flags.getVariable('v1')).toBe(1);
    for (let i = 0; i < 40; i++) await step(16); // 640 ms
    expect(rig.runtime.flags.getVariable('v1')).toBe(2);
    place(player, 1, 1);
    for (let i = 0; i < 40; i++) await step(16);
    expect(rig.runtime.flags.getVariable('v1')).toBe(2);
  });
});

describe('On Bump', () => {
  it('fires once per push into the solid body, by who; a background one does not repeat while held', async () => {
    const collision = { isWalkable: () => true, shapesBlockMove: () => false, setMap: () => {} } as unknown as CollisionSystem;
    const spatial = new SpatialSystem(collision);
    const movement = new MovementSystem(spatial);
    rig.world.addSystem(spatial);
    rig.world.addSystem(movement);
    const player = rig.addPlayer(5, 5, 'right');
    rig.add({ id: 'boulder', col: 6, row: 5, sprite: false, states: [nodes(when('onBump', { blocks: false }, [cmd('setVariable', { id: 'v1', op: 'add', operand: 'const', value: 1 })]))] });
    triggers.resetTouchState(rig.world);
    const grid = rig.world.getComponent(player, GridMovementComponent)!;
    for (let i = 0; i < 10; i++) {
      grid.pendingDirection = 'right';
      grid.holdDuration = 200;
      await step();
    }
    expect(rig.runtime.flags.getVariable('v1')).toBe(1);
    grid.pendingDirection = null; // let go
    await step();
    grid.pendingDirection = 'right';
    await step();
    await step();
    expect(rig.runtime.flags.getVariable('v1')).toBe(2);
    movement.destroy(rig.world);
  });

  it('free movement: stopped short of the body (still in its own tile), the tile it faces counts', async () => {
    settingsStore.tileBasedMovement = false;
    const player = rig.addPlayer(5, 5, 'up');
    rig.add({ id: 'door', col: 5, row: 4, sprite: false, states: [nodes(when('onBump', { blocks: false }, [cmd('setVariable', { id: 'v1', op: 'add', operand: 'const', value: 1 })]))] });
    triggers.resetTouchState(rig.world);
    // The city door: the body stops the player 12 px below the door's tile, so the spot past its feet is its own tile.
    const t = rig.world.getComponent(player, TransformComponent)!;
    t.y -= 20;
    const free = rig.world.getComponent(player, FreeMovementComponent)!;
    free.direction = 'up';
    free.bumped = { col: 5, row: 5 };
    await step();
    expect(rig.runtime.flags.getVariable('v1')).toBe(1);
    await step(); // still pushing the same body: once per push
    expect(rig.runtime.flags.getVariable('v1')).toBe(1);
  });
});

describe('state-bound event nodes', () => {
  it('On Timer with repeat off runs once per activation', async () => {
    rig.addPlayer(1, 1);
    rig.add({ id: 'bomb', sprite: false, collider: false, states: [nodes(when('onTimer', { interval: 0.1, repeat: false }, [cmd('setVariable', { id: 'v1', op: 'add', operand: 'const', value: 1 })]))] });
    for (let i = 0; i < 30; i++) await step(16);
    expect(rig.runtime.flags.getVariable('v1')).toBe(1);
  });

  it('On Game State fires when its conditions become true, not when they already hold', async () => {
    rig.addPlayer(1, 1);
    rig.runtime.flags.setSwitch('already', true);
    rig.add({
      id: 'quest',
      sprite: false,
      collider: false,
      states: [nodes(when('onGameState', { conditions: [{ kind: 'switch', id: 'already', value: true }] }, [set('wrong')]), when('onGameState', { conditions: [{ kind: 'switch', id: 'done', value: true }] }, [set('cheer')]))],
    });
    await step();
    await step();
    expect(sw('wrong')).toBe(false);
    expect(sw('cheer')).toBe(false);
    rig.runtime.flags.setSwitch('done', true);
    await step();
    await step();
    expect(sw('cheer')).toBe(true);
    expect(sw('wrong')).toBe(false);
  });

  it('several event nodes of one state run at once: a background On Timer keeps ticking while On Interact talks', async () => {
    rig.addPlayer(5, 5, 'down');
    rig.add({
      id: 'clock',
      col: 5,
      row: 6,
      sprite: false,
      area: AREA,
      states: [nodes(when('onInteract', {}, [cmd('showText', { text: 'tick tock' })]), when('onTimer', { interval: 0.05 }, [cmd('setVariable', { id: 'v1', op: 'add', operand: 'const', value: 1 })]))],
    });
    triggers.resetTouchState(rig.world);
    triggers.requestAction();
    await step();
    expect(rig.ui.texts.map((t) => t.text)).toEqual(['tick tock']);
    for (let i = 0; i < 20; i++) await step(16);
    expect(rig.runtime.isBlocking).toBe(true); // still talking
    expect(rig.runtime.flags.getVariable('v1')).toBeGreaterThanOrEqual(3);
  });
});

describe('On Input and On Animation', () => {
  it('On Input fires on its key while the player can move, not during a cutscene', async () => {
    rig.addPlayer(1, 1);
    rig.add({ id: 'switch', sprite: false, collider: false, states: [nodes(when('onInput', { input: 'cancel', blocks: false }, [set('s1')]))] });
    triggers.attach();
    EventBus.emit(Events.INPUT_ACTION);
    await step();
    expect(sw('s1')).toBe(false); // another key
    gameState.setInputLocked(true, 'dialogue');
    EventBus.emit(Events.INPUT_CANCEL);
    gameState.setInputLocked(false, 'dialogue');
    await step();
    expect(sw('s1')).toBe(false); // pressed while locked
    EventBus.emit(Events.INPUT_CANCEL);
    await step();
    expect(sw('s1')).toBe(true);
  });

  it('On Input fires on a custom action of the Input Map, pressed by any of its keys', async () => {
    const was = settingsStore.controls;
    settingsStore.applyControls({ actions: [{ name: 'jump', keys: ['J', 'SPACE'] }] });
    try {
      rig.addPlayer(1, 1);
      rig.add({ id: 'jumper', sprite: false, collider: false, states: [nodes(when('onInput', { input: 'jump', blocks: false }, [cmd('setVariable', { id: 'v1', op: 'add', operand: 'const', value: 1 })]))] });
      triggers.attach();
      EventBus.emit(Events.INPUT_KEY, 'K');
      await step();
      expect(rig.runtime.flags.getVariable('v1')).toBe(0); // not a key of jump
      EventBus.emit(Events.INPUT_KEY, 'J');
      await step();
      EventBus.emit(Events.INPUT_KEY, 'SPACE');
      await step();
      expect(rig.runtime.flags.getVariable('v1')).toBe(2);
      // the built-in actions are there too: its default keys press the plain On Input
      expect(settingsStore.controls.actions.map((a) => a.name)).toContain('action');
    } finally {
      settingsStore.applyControls({ actions: was.actions });
    }
  });

  it('On Animation fires when its clip finishes, or shows its frame', async () => {
    rig.addPlayer(1, 1);
    const door = rig.add({
      id: 'door',
      sprite: { asset: 'objects/chest' },
      collider: false,
      states: [nodes(when('onAnimation', { clip: 'open', when: 'finished' }, [set('opened')]), when('onAnimation', { clip: 'open', when: 'frame', frame: 2 }, [set('frame2')]))],
    });
    const animator = rig.world.getComponent(door, AnimatorComponent)!;
    animator.mark({ clip: 'open', kind: 'frame', frame: 1 });
    animator.mark({ clip: 'other', kind: 'finished', frame: -1 });
    await step();
    expect(sw('frame2')).toBe(false);
    expect(sw('opened')).toBe(false);
    animator.mark({ clip: 'open', kind: 'frame', frame: 2 });
    animator.mark({ clip: 'open', kind: 'finished', frame: -1 });
    await step();
    expect(sw('frame2')).toBe(true);
    expect(sw('opened')).toBe(true);
    expect(animator.marks).toEqual([]);
  });
});

describe('On Signal and the plugin API', () => {
  it('body_entered from an Area starts an On Signal elsewhere, with Other = who stepped in', async () => {
    const player = rig.addPlayer(1, 1, 'down');
    rig.add({ id: 'plate', col: 5, row: 5, sprite: false, collider: false, area: AREA });
    rig.add({ id: 'gate', col: 8, row: 8, sprite: false, collider: false, states: [nodes(when('onSignal', { signal: 'body_entered', from: 'plate' }, [cmd('setFacing', { target: 'other', facing: 'left' }), set('open')]))] });
    triggers.resetTouchState(rig.world);
    place(player, 5, 5);
    await step();
    await step();
    expect(sw('open')).toBe(true);
    expect(rig.world.getComponent(player, AnimatorComponent)!.facing).toBe('left');
  });

  it('fire starts a plugin\'s own event nodes, filtered by entity and params', async () => {
    rig.addPlayer(1, 1);
    const a = rig.add({ id: 'a', sprite: false, collider: false, states: [nodes(when('onActivated', {}, []), [{ id: 'x1', type: 'onMapEnter', params: { blocks: false }, out: { next: 'c-a' }, x: 0, y: 0 }, { id: 'c-a', type: 'setSwitch', params: { id: 'a', value: true }, out: {}, x: 0, y: 0 }])] });
    rig.add({ id: 'b', sprite: false, collider: false, states: [nodes([{ id: 'x2', type: 'onMapEnter', params: { blocks: false }, out: { next: 'c-b' }, x: 0, y: 0 }, { id: 'c-b', type: 'setSwitch', params: { id: 'b', value: true }, out: {}, x: 0, y: 0 }])] });
    await step();
    expect(triggers.fire(rig.world, 'onMapEnter', { entity: a })).toBe(1);
    await flush();
    expect(sw('a')).toBe(true);
    expect(sw('b')).toBe(false);
    expect(triggers.fire(rig.world, 'onMapEnter', { accept: (node) => node.id === 'x2' })).toBe(1);
    await flush();
    expect(sw('b')).toBe(true);
  });
});

describe('only from some sides', () => {
  it('On Interact with From sides = Below starts only when the player stands below it, facing up', async () => {
    const player = rig.addPlayer(5, 6, 'up');
    rig.add({ id: 'sign', col: 5, row: 5, sprite: false, area: AREA, states: [nodes(when('onInteract', { sides: ['down'] }, [set('s1')]))] });
    triggers.resetTouchState(rig.world);
    place(player, 5, 4); // above it, facing down
    rig.world.getComponent(player, GridMovementComponent)!.direction = 'down';
    triggers.requestAction();
    await step();
    expect(sw('s1')).toBe(false);
    place(player, 5, 6);
    rig.world.getComponent(player, GridMovementComponent)!.direction = 'up';
    triggers.requestAction();
    await step();
    expect(sw('s1')).toBe(true);
  });

  it('On Interact reads the old one `side` too', async () => {
    rig.addPlayer(4, 5, 'right');
    rig.add({ id: 'sign', col: 5, row: 5, sprite: false, area: AREA, states: [nodes(when('onInteract', { sides: undefined, side: 'down' }, [set('s1')]))] });
    triggers.resetTouchState(rig.world);
    triggers.requestAction();
    await step();
    expect(sw('s1')).toBe(false);
  });

  it('On Enter "Coming from" Left fires for a step in from the left only; On Exit "Leaving by" Right for a step out to the right', async () => {
    const player = rig.addPlayer(5, 6);
    // two nodes on one tile (the ids of two graphs built apart would clash in one state)
    rig.add({ id: 'gateIn', col: 5, row: 5, sprite: false, area: AREA, states: [nodes(when('onEnter', { sides: ['left'], blocks: false }, [set('in')]))] });
    rig.add({ id: 'gateOut', col: 5, row: 5, sprite: false, area: AREA, states: [nodes(when('onExit', { sides: ['right'], blocks: false }, [set('out')]))] });
    triggers.resetTouchState(rig.world);
    await step();
    place(player, 5, 5); // in from below
    await step();
    place(player, 4, 5); // out to the left
    await step();
    expect([sw('in'), sw('out')]).toEqual([false, false]);
    place(player, 5, 5); // in from the left
    await step();
    expect(sw('in')).toBe(true);
    place(player, 6, 5); // out to the right
    await step();
    expect(sw('out')).toBe(true);
  });

  it('On Bump From sides = Below fires when walked into going up, not going left', async () => {
    settingsStore.tileBasedMovement = false;
    const player = rig.addPlayer(5, 5, 'up');
    rig.add({ id: 'door', col: 5, row: 4, sprite: false, states: [nodes(when('onBump', { sides: ['down'], blocks: false }, [cmd('setVariable', { id: 'v1', op: 'add', operand: 'const', value: 1 })]))] });
    triggers.resetTouchState(rig.world);
    const free = rig.world.getComponent(player, FreeMovementComponent)!;
    free.direction = 'left';
    free.bumped = { col: 5, row: 4 };
    await step();
    expect(rig.runtime.flags.getVariable('v1')).toBe(0);
    free.bumped = null;
    await step();
    free.direction = 'up';
    free.bumped = { col: 5, row: 4 };
    await step();
    expect(rig.runtime.flags.getVariable('v1')).toBe(1);
  });
});
