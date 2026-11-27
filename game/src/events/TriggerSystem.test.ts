import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { tileToAnchor } from '@shared/engine/index.ts';
import { makeRig, makeEntityDef, cmd, state, flush, type Rig } from '@/test/rig';
import { TriggerSystem } from './TriggerSystem';
import { MovementSystem } from '@/ecs/systems/MovementSystem';
import { SpatialSystem } from '@/ecs/systems/SpatialSystem';
import { TransformComponent } from '@/ecs/components/TransformComponent';
import { GridMovementComponent } from '@/ecs/components/GridMovementComponent';
import { AnimatorComponent } from '@/ecs/components/AnimatorComponent';
import { ColliderComponent } from '@/ecs/components/ColliderComponent';
import { AreaComponent } from '@/ecs/components/AreaComponent';
import { gameState } from '@/core/GameState';
import { settingsStore } from '@/core/SettingsStore';
import { legacyInteractableEntities } from '@/ecs/legacyInteractables';
import { hydrateMapEntities } from '@/ecs/spawner';
import type { CollisionSystem } from '@/world/CollisionSystem';
import type { Entity } from '@/ecs/Entity';

let rig: Rig;
let triggers: TriggerSystem;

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

function setup() {
  rig = makeRig();
  triggers = new TriggerSystem(rig.runtime);
  rig.world.addSystem(triggers);
  settingsStore.tileBasedMovement = true;
}

const say = (text: string) => cmd('showText', { text });

beforeEach(setup);
afterEach(() => {
  triggers.detach();
  gameState.setInputLocked(false);
});

describe('action trigger', () => {
  it('triggers on the tile in front of the player and turns the NPC towards the player', async () => {
    const player = rig.addPlayer(5, 5, 'down');
    const npc = rig.add({ id: 'npc', col: 5, row: 6, movement: { controller: 'none' }, sprite: { facing: 'left' }, states: [state([say('hi')])] });
    triggers.resetTouchState(rig.world);
    triggers.requestAction();
    await step();
    expect(rig.ui.texts).toEqual([{ speaker: '', text: 'hi' }]);
    expect(rig.world.getComponent(npc, AnimatorComponent)!.facing).toBe('up');
    expect(gameState.isInputLocked).toBe(true);
    expect(gameState.isLockedBy('event')).toBe(true);
    expect(player).toBeDefined();
  });

  it('does not trigger on events that are not adjacent or not facing... (fallback only covers the 4 neighbours)', async () => {
    rig.addPlayer(5, 5, 'down');
    rig.add({ id: 'far', col: 5, row: 8, states: [state([say('far')])] });
    rig.add({ id: 'diag', col: 6, row: 6, states: [state([say('diag')])] });
    triggers.resetTouchState(rig.world);
    triggers.requestAction();
    await step();
    expect(rig.ui.texts).toEqual([]);
  });

  it('falls back to any of the four neighbours, front first', async () => {
    rig.addPlayer(5, 5, 'up');
    rig.add({ id: 'right', col: 6, row: 5, states: [state([say('right')])] });
    triggers.resetTouchState(rig.world);
    triggers.requestAction();
    await step();
    expect(rig.ui.texts[0].text).toBe('right');
    rig.runtime.cancelAll();
    await flush();
    rig.ui.texts.length = 0;

    rig.add({ id: 'front', col: 5, row: 4, states: [state([say('front')])] });
    triggers.requestAction();
    await step();
    expect(rig.ui.texts[0].text).toBe('front');
  });

  it('triggers an event the player stands on (walkable zone) before looking ahead', async () => {
    rig.addPlayer(5, 5, 'down');
    rig.add({ id: 'zone', col: 5, row: 5, sprite: false, collider: { isSolid: false }, states: [state([say('under')])] });
    rig.add({ id: 'ahead', col: 5, row: 6, states: [state([say('ahead')])] });
    triggers.resetTouchState(rig.world);
    triggers.requestAction();
    await step();
    expect(rig.ui.texts[0].text).toBe('under');
  });

  it('non-solid zones and faceOnInteract:false do not turn to the player', async () => {
    rig.addPlayer(5, 5, 'down');
    const zone = rig.add({ id: 'zone', col: 5, row: 6, movement: { controller: 'none' }, sprite: { facing: 'left' }, collider: { isSolid: false }, states: [state([say('z')])] });
    triggers.resetTouchState(rig.world);
    triggers.requestAction();
    await step();
    expect(rig.world.getComponent(zone, AnimatorComponent)!.facing).toBe('left');

    rig.runtime.cancelAll();
    await flush();
    const proud = rig.add({ id: 'proud', col: 4, row: 5, movement: { controller: 'none' }, sprite: { facing: 'left' }, states: [state([say('p')], { faceOnInteract: false })] });
    rig.world.getComponent(zone, AreaComponent)!.offsetX = 500; // move the zone out of the way
    rig.world.getComponent(rig.world.query(GridMovementComponent)[0], GridMovementComponent)!.direction = 'left';
    triggers.requestAction();
    await step();
    expect(rig.world.getComponent(proud, AnimatorComponent)!.facing).toBe('left');
  });

  it('an NPC caught mid-step finishes the step before it turns and the text opens', async () => {
    rig.addPlayer(5, 5, 'down');
    const npc = rig.add({ id: 'walker', col: 5, row: 6, movement: { controller: 'none' }, sprite: { facing: 'left' }, states: [state([say('hello')])] });
    const grid = rig.world.getComponent(npc, GridMovementComponent)!;
    grid.isMoving = true;
    grid.progress = 0.5;
    triggers.resetTouchState(rig.world);
    triggers.requestAction();
    await step();
    await step();
    expect(rig.ui.texts).toEqual([]); // still walking: nothing shown, input already locked
    expect(gameState.isInputLocked).toBe(true);
    expect(rig.world.getComponent(npc, AnimatorComponent)!.facing).toBe('left');

    grid.isMoving = false;
    await step();
    await step();
    expect(rig.ui.texts.map((t) => t.text)).toEqual(['hello']);
    expect(rig.world.getComponent(npc, AnimatorComponent)!.facing).toBe('up'); // towards the player
  });

  it('an NPC that was only about to step stays on its tile and the text opens at once', async () => {
    rig.addPlayer(5, 5, 'down');
    const npc = rig.add({ id: 'walker', col: 5, row: 6, movement: { controller: 'none' }, sprite: { facing: 'left' }, states: [state([say('hello')])] });
    const grid = rig.world.getComponent(npc, GridMovementComponent)!;
    const t = rig.world.getComponent(npc, TransformComponent)!;
    const home = { x: t.x, y: t.y };
    // the wander AI and the MovementSystem ran earlier in the same frame: the step began a hair ago
    Object.assign(grid, { isMoving: true, progress: 0.02, startX: home.x, startY: home.y, targetX: home.x + 32, targetY: home.y, pendingDirection: 'right' });
    t.x = home.x + 0.64;
    triggers.resetTouchState(rig.world);
    triggers.requestAction();
    await step();
    expect(grid.isMoving).toBe(false);
    expect(grid.pendingDirection).toBeNull();
    expect({ x: t.x, y: t.y }).toEqual(home);
    expect(rig.ui.texts.map((x) => x.text)).toEqual(['hello']);
    expect(rig.world.getComponent(npc, AnimatorComponent)!.facing).toBe('up');
  });

  it('cancelling the event while the NPC still walks never opens the text', async () => {
    rig.addPlayer(5, 5, 'down');
    const npc = rig.add({ id: 'walker', col: 5, row: 6, movement: { controller: 'none' }, states: [state([say('hello')])] });
    const grid = rig.world.getComponent(npc, GridMovementComponent)!;
    grid.isMoving = true;
    grid.progress = 0.5;
    triggers.resetTouchState(rig.world);
    triggers.requestAction();
    await step();
    rig.runtime.cancelAll();
    grid.isMoving = false;
    await step();
    await step();
    expect(rig.ui.texts).toEqual([]);
    expect(gameState.isInputLocked).toBe(false);
  });

  it('an Area next to a solid body is where the events trigger', async () => {
    rig.addPlayer(5, 5, 'down');
    const def = makeEntityDef({ id: 'sign', col: 5, row: 8, states: [state([say('read me')])] });
    def.components.Area = { width: 32, height: 96, offsetX: 0, offsetY: 0 }; // rows 6..8; the body is row 8 only
    const { entities } = hydrateMapEntities(rig.world, [def], rig.expandCtx);
    rig.runtime.states.refresh(entities[0]);
    triggers.resetTouchState(rig.world);
    triggers.requestAction();
    await step();
    expect(rig.ui.texts[0]?.text).toBe('read me');
    expect(rig.world.getComponent(entities[0], ColliderComponent)!.height).toBe(32);
  });

  it('only triggers action states; other triggers are ignored by the action key', async () => {
    rig.addPlayer(5, 5, 'down');
    rig.add({ id: 'touchy', col: 5, row: 6, states: [state([say('t')], { trigger: 'playerEnter' })] });
    triggers.resetTouchState(rig.world);
    triggers.requestAction();
    await step();
    expect(rig.ui.texts).toEqual([]);
  });

  it('uses the active state: a conditional second state replaces the first', async () => {
    rig.addPlayer(5, 5, 'down');
    rig.add({ id: 'npc', col: 5, row: 6, states: [state([say('one')]), state([say('two')], { conditions: [{ kind: 'switch', id: 's1', value: true }] })] });
    triggers.resetTouchState(rig.world);
    rig.runtime.flags.setSwitch('s1', true);
    triggers.requestAction();
    await step();
    expect(rig.ui.texts[0].text).toBe('two');
  });

  it('is ignored while input is locked (a dismissing key press must not re-open the dialogue) and during an event', async () => {
    rig.addPlayer(5, 5, 'down');
    rig.add({ id: 'npc', col: 5, row: 6, states: [state([say('hi')])] });
    triggers.resetTouchState(rig.world);

    gameState.setInputLocked(true, 'menu');
    triggers.requestAction();
    await step();
    expect(rig.ui.texts).toEqual([]);
    gameState.setInputLocked(false, 'menu');

    triggers.requestAction();
    await step();
    expect(rig.ui.texts).toHaveLength(1);
    triggers.requestAction(); // second press while the dialogue is up
    await step();
    expect(rig.ui.texts).toHaveLength(1);
  });

  it('a wandering NPC keeps its dialogue: the live footprint follows it', async () => {
    rig.addPlayer(5, 5, 'down');
    const npc = rig.add({ id: 'wanderer', col: 5, row: 6, movement: { controller: 'wander' }, states: [state([say('still me')])] });
    triggers.resetTouchState(rig.world);
    place(npc, 8, 6); // wandered away
    triggers.requestAction();
    await step();
    expect(rig.ui.texts).toEqual([]);
    place(npc, 6, 5); // now next to the player (east)
    triggers.requestAction();
    await step();
    expect(rig.ui.texts[0].text).toBe('still me');
  });

  it('a mid-step NPC covers both tiles', async () => {
    rig.addPlayer(5, 5, 'down');
    const npc = rig.add({ id: 'walker', col: 5, row: 6, states: [state([say('hey')])] });
    triggers.resetTouchState(rig.world);
    const t = rig.world.getComponent(npc, TransformComponent)!;
    t.y += 16; // half way down to row 7: still overlaps row 6
    triggers.requestAction();
    await step();
    expect(rig.ui.texts[0].text).toBe('hey');
  });

  it('tap on an event within 3 tiles turns the player and triggers it', async () => {
    const player = rig.addPlayer(5, 5, 'down');
    rig.add({ id: 'npc', col: 7, row: 5, states: [state([say('tapped')])] });
    triggers.resetTouchState(rig.world);
    expect(triggers.tryActionAt(rig.world, player, { col: 7, row: 5 })).toBe(true);
    expect(rig.world.getComponent(player, GridMovementComponent)!.direction).toBe('right');
    await step();
    expect(rig.ui.texts[0].text).toBe('tapped');
    expect(triggers.tryActionAt(rig.world, player, { col: 12, row: 5 })).toBe(false);
  });
});

describe('only one blocking event at a time', () => {
  it('a second blocking event cannot start while one runs; parallel ones can', async () => {
    rig.addPlayer(5, 5, 'down');
    const a = rig.add({ id: 'a', col: 5, row: 6, states: [state([say('a')])] });
    const b = rig.add({ id: 'b', col: 4, row: 5, states: [state([say('b')])] });
    const par = rig.add({ id: 'par', col: 0, row: 0, sprite: false, collider: false, states: [state([cmd('wait', { ms: 1000 })], { trigger: 'onActive', blocks: false, repeat: true })] });
    triggers.resetTouchState(rig.world);
    await step();
    expect(rig.runtime.isRunning(par)).toBe(true);
    expect(rig.runtime.isBlocking).toBe(false);

    expect(rig.runtime.start(a, 0)).not.toBeNull();
    expect(rig.runtime.start(b, 0)).toBeNull();
    expect(rig.runtime.start(a, 0)).toBeNull(); // the same event cannot restart itself
  });
});

describe('playerEnter', () => {
  it('fires when the player arrives on the tile, not while standing there, again after leaving and re-entering', async () => {
    const player = rig.addPlayer(5, 5);
    rig.add({ id: 'door', col: 6, row: 5, sprite: false, collider: { isSolid: false }, states: [state([cmd('setVariable', { id: 'v1', op: 'add', operand: 'const', value: 1 })], { trigger: 'playerEnter' })] });
    triggers.resetTouchState(rig.world);
    await step();
    expect(rig.runtime.flags.getVariable('v1')).toBe(0);

    place(player, 6, 5);
    await step();
    await step();
    expect(rig.runtime.flags.getVariable('v1')).toBe(1);
    await step();
    await step();
    expect(rig.runtime.flags.getVariable('v1')).toBe(1); // standing still does not re-fire

    place(player, 7, 5);
    await step();
    place(player, 6, 5);
    await step();
    await step();
    expect(rig.runtime.flags.getVariable('v1')).toBe(2);
  });

  it('does not fire for the tile the player spawned / was warped onto', async () => {
    rig.addPlayer(6, 5);
    rig.add({ id: 'door', col: 6, row: 5, sprite: false, collider: { isSolid: false }, states: [state([cmd('setSwitch', { id: 's1', value: true })], { trigger: 'playerEnter' })] });
    triggers.resetTouchState(rig.world);
    await step();
    await step();
    expect(rig.runtime.flags.getSwitch('s1')).toBe(false);
  });

  it('fires when a step ends on the trigger even if the player chains straight into the next step', async () => {
    const collision = { isWalkable: () => true, shapesBlockMove: () => false, setMap: () => {} } as unknown as CollisionSystem;
    const spatial = new SpatialSystem(collision);
    const movement = new MovementSystem(spatial);
    rig.world.addSystem(spatial);
    rig.world.addSystem(movement);
    const player = rig.addPlayer(5, 5, 'right');
    rig.add({ id: 'door', col: 6, row: 5, sprite: false, collider: { isSolid: false }, states: [state([cmd('setSwitch', { id: 's1', value: true })], { trigger: 'playerEnter' })] });
    triggers.resetTouchState(rig.world);

    const grid = rig.world.getComponent(player, GridMovementComponent)!;
    grid.pendingDirection = 'right'; // key held the whole way
    grid.holdDuration = 100;
    for (let i = 0; i < 40 && !rig.runtime.flags.getSwitch('s1'); i++) {
      // the lock only starts once the event runs, so keep the intent while unlocked
      if (!gameState.isInputLocked) {
        grid.pendingDirection = 'right';
        grid.holdDuration = 100;
      }
      await step(16);
    }
    expect(rig.runtime.flags.getSwitch('s1')).toBe(true);
    // fired when the first step ended on column 6 (the player was already walking on to column 7)
    const t = rig.world.getComponent(player, TransformComponent)!;
    expect(t.x).toBeGreaterThanOrEqual(6 * 32 + 16);
    expect(t.x).toBeLessThan(7 * 32 + 16 + 1);
    movement.destroy(rig.world);
  });

  it('bumping into a SOLID playerEnter event triggers it (migrated to On Enter + On Bump); walkable ones wait for arrival', async () => {
    const collision = { isWalkable: () => true, shapesBlockMove: () => false, setMap: () => {} } as unknown as CollisionSystem;
    const spatial = new SpatialSystem(collision);
    const movement = new MovementSystem(spatial);
    rig.world.addSystem(spatial);
    rig.world.addSystem(movement);
    const player = rig.addPlayer(5, 5, 'right');
    rig.add({ id: 'guard', col: 6, row: 5, states: [state([cmd('setSwitch', { id: 's1', value: true })], { trigger: 'playerEnter' })] });
    triggers.resetTouchState(rig.world);
    const grid = rig.world.getComponent(player, GridMovementComponent)!;
    grid.pendingDirection = 'right';
    grid.holdDuration = 10;
    await step();
    expect(rig.runtime.flags.getSwitch('s1')).toBe(false); // hold threshold not reached: only turning
    grid.holdDuration = 100;
    await step();
    await step();
    expect(grid.bumped).toEqual({ col: 6, row: 5 });
    expect(rig.runtime.flags.getSwitch('s1')).toBe(true);
    movement.destroy(rig.world);
  });
});

describe('eventEnter', () => {
  it('fires when another entity ends a step on the event', async () => {
    rig.addPlayer(1, 1);
    rig.add({ id: 'pad', col: 8, row: 8, sprite: false, collider: { isSolid: false }, states: [state([cmd('setSwitch', { id: 's1', value: true })], { trigger: 'eventEnter' })] });
    const walker = rig.add({ id: 'walker', col: 7, row: 8, movement: { controller: 'none' } });
    triggers.resetTouchState(rig.world);
    await step();
    await step();
    expect(rig.runtime.flags.getSwitch('s1')).toBe(false);
    place(walker, 8, 8);
    await step();
    await step();
    expect(rig.runtime.flags.getSwitch('s1')).toBe(true);
  });
});

describe('onActive + repeat (migrated autorun)', () => {
  it('blocks input, runs, and restarts while its state stays active until it switches itself off', async () => {
    rig.addPlayer(5, 5);
    rig.add({
      id: 'cutscene',
      col: 0,
      row: 0,
      sprite: false,
      collider: false,
      states: [
        state([cmd('showText', { text: 'intro' }), cmd('setVariable', { id: 'v1', op: 'add', operand: 'const', value: 1 })], { trigger: 'onActive', repeat: true }),
        state([], { conditions: [{ kind: 'selfSwitch', key: 'A', value: true }], trigger: 'interact' }),
      ],
    });
    triggers.resetTouchState(rig.world);
    await step();
    expect(rig.ui.texts).toHaveLength(1);
    expect(gameState.isInputLocked).toBe(true); // player is locked out while it runs
    rig.ui.dismiss();
    await flush();
    await step();
    expect(rig.runtime.flags.getVariable('v1')).toBe(1);
    expect(rig.ui.texts).toHaveLength(2); // restarted: the state is still active
    rig.runtime.flags.setSelfSwitch('test', 'cutscene', 'A', true); // switch it off
    rig.ui.dismiss();
    await flush();
    await step();
    await step();
    expect(rig.ui.texts).toHaveLength(2);
    expect(gameState.isInputLocked).toBe(false);
  });

  it('does not start while another blocking event is running, then runs after it', async () => {
    rig.addPlayer(5, 5, 'down');
    rig.add({ id: 'npc', col: 5, row: 6, states: [state([say('npc')])] });
    triggers.resetTouchState(rig.world);
    triggers.requestAction();
    await step();
    rig.add({ id: 'auto', col: 0, row: 0, sprite: false, collider: false, states: [state([cmd('setSwitch', { id: 's1', value: true })], { trigger: 'onActive', repeat: true })] });
    await step();
    expect(rig.runtime.flags.getSwitch('s1')).toBe(false);
    rig.ui.dismiss();
    await flush();
    await step();
    expect(rig.runtime.flags.getSwitch('s1')).toBe(true);
  });
});

describe('onActive in the background + repeat (migrated parallel)', () => {
  it('runs in the background without locking input and restarts when finished', async () => {
    rig.addPlayer(5, 5);
    rig.add({ id: 'par', col: 0, row: 0, sprite: false, collider: false, states: [state([cmd('setVariable', { id: 'v1', op: 'add', operand: 'const', value: 1 }), cmd('wait', { ms: 32 })], { trigger: 'onActive', blocks: false, repeat: true })] });
    triggers.resetTouchState(rig.world);
    for (let i = 0; i < 10; i++) await step(16);
    expect(rig.runtime.flags.getVariable('v1')).toBeGreaterThanOrEqual(3);
    expect(gameState.isInputLocked).toBe(false);
  });

  it('is cancelled when its state is no longer active', async () => {
    rig.addPlayer(5, 5);
    const par = rig.add({
      id: 'par', col: 0, row: 0, sprite: false, collider: false,
      states: [state([cmd('wait', { ms: 100000 })], { trigger: 'onActive', blocks: false, repeat: true, conditions: [{ kind: 'switch', id: 's1', value: false }] })],
    });
    triggers.resetTouchState(rig.world);
    await step();
    expect(rig.runtime.isRunning(par)).toBe(true);
    rig.runtime.flags.setSwitch('s1', true);
    await step();
    await step();
    expect(rig.runtime.isRunning(par)).toBe(false);
  });
});


const setSwitch = (id = 's1') => cmd('setSwitch', { id, value: true });
const addOne = (id = 'v1') => cmd('setVariable', { id, op: 'add', operand: 'const', value: 1 });
const zone = { sprite: false as const, collider: { isSolid: false } };

describe('playerLeave', () => {
  it('fires when the player steps off the tile, not on arriving there', async () => {
    const player = rig.addPlayer(5, 5);
    rig.add({ id: 'door', col: 6, row: 5, ...zone, states: [state([addOne()], { trigger: 'playerLeave' })] });
    triggers.resetTouchState(rig.world);
    place(player, 6, 5);
    await step();
    await step();
    expect(rig.runtime.flags.getVariable('v1')).toBe(0);
    place(player, 7, 5);
    await step();
    await step();
    expect(rig.runtime.flags.getVariable('v1')).toBe(1);
  });

  it('a leave event that blocks holds back the enter event of the next tile until it ends', async () => {
    const player = rig.addPlayer(5, 5);
    rig.add({ id: 'from', col: 6, row: 5, ...zone, states: [state([say('bye')], { trigger: 'playerLeave' })] });
    rig.add({ id: 'to', col: 7, row: 5, ...zone, states: [state([setSwitch()], { trigger: 'playerEnter' })] });
    triggers.resetTouchState(rig.world);
    place(player, 6, 5);
    await step();
    place(player, 7, 5);
    await step();
    await step();
    expect(rig.ui.texts.map((t) => t.text)).toEqual(['bye']);
    expect(rig.runtime.flags.getSwitch('s1')).toBe(false);
    rig.ui.dismiss();
    await flush();
    await step();
    await step();
    expect(rig.runtime.flags.getSwitch('s1')).toBe(true);
  });

  it('a multi-tile zone is only left when the player steps off all of it', async () => {
    const player = rig.addPlayer(5, 5);
    // two tiles wide: columns 6 and 7
    rig.add({ id: 'wide', col: 6, row: 5, sprite: false, collider: { isSolid: false, width: 64, height: 32, offsetX: 16 }, states: [state([addOne()], { trigger: 'playerLeave' })] });
    triggers.resetTouchState(rig.world);
    place(player, 6, 5);
    await step();
    place(player, 7, 5); // still on the zone
    await step();
    await step();
    expect(rig.runtime.flags.getVariable('v1')).toBe(0);
    place(player, 8, 5);
    await step();
    await step();
    expect(rig.runtime.flags.getVariable('v1')).toBe(1);
  });
});

describe('eventLeave', () => {
  it('fires when another entity steps off the event', async () => {
    rig.addPlayer(1, 1);
    rig.add({ id: 'pad', col: 8, row: 8, ...zone, states: [state([setSwitch()], { trigger: 'eventLeave' })] });
    const walker = rig.add({ id: 'walker', col: 8, row: 8, movement: { controller: 'none' } });
    triggers.resetTouchState(rig.world);
    await step();
    await step();
    expect(rig.runtime.flags.getSwitch('s1')).toBe(false);
    place(walker, 9, 8);
    await step();
    await step();
    expect(rig.runtime.flags.getSwitch('s1')).toBe(true);
  });
});

describe('playerNear', () => {
  const near = (extra: Record<string, unknown> = {}) => state([addOne()], { trigger: 'playerNear', range: 3, blocks: false, ...extra });

  it('fires once when the player comes within range, and again after leaving and returning', async () => {
    const player = rig.addPlayer(0, 5);
    rig.add({ id: 'guard', col: 8, row: 5, states: [near()] });
    triggers.resetTouchState(rig.world);
    await step();
    expect(rig.runtime.flags.getVariable('v1')).toBe(0); // 8 tiles away
    place(player, 4, 5); // 4 tiles away: still outside
    await step();
    expect(rig.runtime.flags.getVariable('v1')).toBe(0);
    place(player, 5, 5);
    await step();
    await step();
    expect(rig.runtime.flags.getVariable('v1')).toBe(1);
    place(player, 6, 5);
    await step();
    await step();
    expect(rig.runtime.flags.getVariable('v1')).toBe(1); // staying near does not repeat it
    place(player, 0, 5);
    await step();
    place(player, 6, 5);
    await step();
    await step();
    expect(rig.runtime.flags.getVariable('v1')).toBe(2);
  });

  it('a background reaction does not lock the player', async () => {
    rig.addPlayer(5, 5);
    rig.add({ id: 'guard', col: 6, row: 5, states: [state([say('hey')], { trigger: 'playerNear', blocks: false })] });
    triggers.resetTouchState(rig.world);
    await step();
    expect(rig.ui.texts.map((t) => t.text)).toEqual(['hey']);
    expect(gameState.isInputLocked).toBe(false);
  });

  it('with a line of sight, something solid in between hides the player', async () => {
    const player = rig.addPlayer(0, 5);
    rig.add({ id: 'guard', col: 4, row: 5, states: [near({ lineOfSight: true })] });
    triggers.resetTouchState(rig.world);
    triggers.setSightBlocker((col) => col === 2); // a wall in column 2
    place(player, 1, 5);
    await step();
    await step();
    expect(rig.runtime.flags.getVariable('v1')).toBe(0);
    place(player, 3, 5); // past the wall, nothing in between
    await step();
    await step();
    expect(rig.runtime.flags.getVariable('v1')).toBe(1);
  });
});

describe('onActive (runs once)', () => {
  it('runs once when the state becomes active, not again while it stays active, and again when it re-activates', async () => {
    rig.addPlayer(5, 5);
    rig.add({
      id: 'once', col: 0, row: 0, sprite: false, collider: false,
      states: [state([addOne()], { trigger: 'onActive', conditions: [{ kind: 'switch', id: 's1', value: true }] })],
    });
    triggers.resetTouchState(rig.world);
    await step();
    await step();
    expect(rig.runtime.flags.getVariable('v1')).toBe(0);
    rig.runtime.flags.setSwitch('s1', true);
    for (let i = 0; i < 5; i++) await step();
    expect(rig.runtime.flags.getVariable('v1')).toBe(1);
    rig.runtime.flags.setSwitch('s1', false);
    await step();
    rig.runtime.flags.setSwitch('s1', true);
    for (let i = 0; i < 5; i++) await step();
    expect(rig.runtime.flags.getVariable('v1')).toBe(2);
  });

  it('a graph that loops back keeps repeating by itself', async () => {
    rig.addPlayer(5, 5);
    const loop = state([], { trigger: 'onActive', blocks: false });
    const start = loop.graph.nodes.find((n) => n.type === 'start')!;
    loop.graph.nodes.push(
      { id: 'a', type: 'setVariable', params: { id: 'v1', op: 'add', operand: 'const', value: 1 }, out: { next: 'w' }, x: 0, y: 0 },
      { id: 'w', type: 'wait', params: { ms: 32 }, out: { next: 'a' }, x: 0, y: 0 },
    );
    start.out = { next: 'a' };
    rig.add({ id: 'looper', col: 0, row: 0, sprite: false, collider: false, states: [loop] });
    triggers.resetTouchState(rig.world);
    for (let i = 0; i < 12; i++) await step(16);
    expect(rig.runtime.flags.getVariable('v1')).toBeGreaterThanOrEqual(3);
  });
});

describe('timer', () => {
  it('runs every interval while its state is active, not before', async () => {
    rig.addPlayer(5, 5);
    rig.add({ id: 'clock', col: 0, row: 0, sprite: false, collider: false, states: [state([addOne()], { trigger: 'timer', interval: 2, blocks: false })] });
    triggers.resetTouchState(rig.world);
    await step(1000);
    expect(rig.runtime.flags.getVariable('v1')).toBe(0);
    await step(1000);
    await step(16);
    expect(rig.runtime.flags.getVariable('v1')).toBe(1);
    await step(1000);
    expect(rig.runtime.flags.getVariable('v1')).toBe(1);
    await step(1000);
    await step(16);
    expect(rig.runtime.flags.getVariable('v1')).toBe(2);
  });

  it('starts counting again from zero when its state changes', async () => {
    rig.addPlayer(5, 5);
    rig.add({
      id: 'clock', col: 0, row: 0, sprite: false, collider: false,
      states: [state([addOne()], { trigger: 'timer', interval: 2, blocks: false, conditions: [{ kind: 'switch', id: 's1', value: true }] })],
    });
    triggers.resetTouchState(rig.world);
    rig.runtime.flags.setSwitch('s1', true);
    await step(1500);
    rig.runtime.flags.setSwitch('s1', false);
    await step(16);
    rig.runtime.flags.setSwitch('s1', true);
    await step(16);
    await step(1500);
    expect(rig.runtime.flags.getVariable('v1')).toBe(0);
  });
});

describe('mapEnter / mapLeave', () => {
  it('mapEnter runs once after the map was entered, and waits for a running cutscene', async () => {
    rig.addPlayer(5, 5);
    rig.add({ id: 'other', col: 1, row: 0, sprite: false, collider: false, states: [state([say('first')], { trigger: 'mapEnter' })] });
    rig.add({ id: 'intro', col: 0, row: 0, sprite: false, collider: false, states: [state([addOne()], { trigger: 'mapEnter' })] });
    triggers.resetTouchState(rig.world);
    await step();
    await step();
    expect(rig.runtime.flags.getVariable('v1')).toBe(0); // the map has not been "entered" yet
    triggers.onMapEntered(rig.world);
    await step();
    await step();
    expect(rig.ui.texts.map((t) => t.text)).toEqual(['first']);
    expect(rig.runtime.flags.getVariable('v1')).toBe(0); // blocked behind the dialogue
    rig.ui.dismiss();
    await flush();
    for (let i = 0; i < 4; i++) await step();
    expect(rig.runtime.flags.getVariable('v1')).toBe(1);
    for (let i = 0; i < 4; i++) await step();
    expect(rig.runtime.flags.getVariable('v1')).toBe(1); // only once
  });

  it('runMapLeave runs the mapLeave states and resolves when they ended, input locked meanwhile', async () => {
    rig.addPlayer(5, 5);
    rig.add({ id: 'goodbye', col: 0, row: 0, sprite: false, collider: false, states: [state([say('bye')], { trigger: 'mapLeave' })] });
    rig.add({ id: 'quiet', col: 1, row: 0, sprite: false, collider: false, states: [state([addOne()], { trigger: 'playerEnter' })] });
    let done = false;
    const p = rig.runtime.runMapLeave().then(() => {
      done = true;
    });
    await flush();
    expect(rig.ui.texts.map((t) => t.text)).toEqual(['bye']);
    expect(done).toBe(false);
    expect(gameState.isInputLocked).toBe(true);
    rig.ui.dismiss();
    await p;
    expect(done).toBe(true);
    expect(gameState.isInputLocked).toBe(false);
    expect(rig.runtime.flags.getVariable('v1')).toBe(0);
  });

  it('runMapLeave resolves at once when nothing is waiting', async () => {
    rig.addPlayer(5, 5);
    await expect(rig.runtime.runMapLeave()).resolves.toBeUndefined();
  });
});

describe('interact options', () => {
  it('range reaches further along the facing line, and a plain event does not', async () => {
    rig.addPlayer(5, 5, 'right');
    rig.add({ id: 'far', col: 7, row: 5, states: [state([say('far')], { range: 3 })] });
    triggers.resetTouchState(rig.world);
    triggers.requestAction();
    await step();
    expect(rig.ui.texts.map((t) => t.text)).toEqual(['far']);
  });

  it('an event with range 1 two tiles away does not start', async () => {
    rig.addPlayer(5, 5, 'right');
    rig.add({ id: 'far', col: 7, row: 5, states: [state([say('far')])] });
    triggers.resetTouchState(rig.world);
    triggers.requestAction();
    await step();
    expect(rig.ui.texts).toEqual([]);
  });

  it('range only counts in the direction the player faces', async () => {
    rig.addPlayer(5, 5, 'up');
    rig.add({ id: 'side', col: 7, row: 5, states: [state([say('side')], { range: 3 })] });
    triggers.resetTouchState(rig.world);
    triggers.requestAction();
    await step();
    expect(rig.ui.texts).toEqual([]);
  });

  it('mustFace ignores the neighbours the player is not facing', async () => {
    rig.addPlayer(5, 5, 'up');
    rig.add({ id: 'right', col: 6, row: 5, states: [state([say('right')], { mustFace: true })] });
    triggers.resetTouchState(rig.world);
    triggers.requestAction();
    await step();
    expect(rig.ui.texts).toEqual([]);

    rig.world.getComponent(rig.world.query(GridMovementComponent)[0], GridMovementComponent)!.direction = 'right';
    triggers.requestAction();
    await step();
    expect(rig.ui.texts.map((t) => t.text)).toEqual(['right']);
  });

  it('a state that does not block starts without locking input', async () => {
    rig.addPlayer(5, 5, 'down');
    rig.add({ id: 'lever', col: 5, row: 6, states: [state([say('click')], { blocks: false })] });
    triggers.resetTouchState(rig.world);
    triggers.requestAction();
    await step();
    expect(rig.ui.texts.map((t) => t.text)).toEqual(['click']);
    expect(gameState.isInputLocked).toBe(false);
  });
});

describe('priority', () => {
  it('the higher priority wins when two events cover the same tile', async () => {
    rig.addPlayer(5, 5, 'down');
    rig.add({ id: 'low', col: 5, row: 6, states: [state([say('low')])] });
    rig.add({ id: 'high', col: 5, row: 6, states: [state([say('high')], { priority: 5 })] });
    triggers.resetTouchState(rig.world);
    triggers.requestAction();
    await step();
    expect(rig.ui.texts.map((t) => t.text)).toEqual(['high']);
  });

  it('at equal priority the nearer event wins over one further along the line', async () => {
    rig.addPlayer(5, 5, 'down');
    rig.add({ id: 'far', col: 5, row: 7, states: [state([say('far')], { range: 3 })] });
    rig.add({ id: 'near', col: 5, row: 6, states: [state([say('near')], { range: 3 })] });
    triggers.resetTouchState(rig.world);
    triggers.requestAction();
    await step();
    expect(rig.ui.texts.map((t) => t.text)).toEqual(['near']);
  });

  it('without priority entity order decides, as before', async () => {
    rig.addPlayer(5, 5, 'down');
    rig.add({ id: 'first', col: 5, row: 6, states: [state([say('first')])] });
    rig.add({ id: 'second', col: 5, row: 6, states: [state([say('second')])] });
    triggers.resetTouchState(rig.world);
    triggers.requestAction();
    await step();
    expect(rig.ui.texts.map((t) => t.text)).toEqual(['first']);
  });
});

describe('lifecycle', () => {
  it('destroying an entity cancels its interpreter', async () => {
    rig.addPlayer(5, 5, 'down');
    const npc = rig.add({ id: 'npc', col: 5, row: 6, states: [state([say('hi')])] });
    triggers.resetTouchState(rig.world);
    triggers.requestAction();
    await step();
    expect(rig.runtime.isRunning(npc)).toBe(true);
    rig.world.destroyEntity(npc);
    expect(rig.runtime.isRunning(npc)).toBe(false);
    expect(gameState.isInputLocked).toBe(false);
  });

  it('onMapLoaded cancels running events and re-selects states for the new map (self switches are per map)', async () => {
    rig.addPlayer(5, 5, 'down');
    const npc = rig.add({ id: 'npc', col: 5, row: 6, states: [state([say('hi')])] });
    triggers.resetTouchState(rig.world);
    triggers.requestAction();
    await step();
    expect(rig.runtime.isBlocking).toBe(true);
    rig.runtime.onMapLoaded('market');
    expect(rig.runtime.isBlocking).toBe(false);
    expect(rig.runtime.mapId).toBe('market');
    expect(rig.runtime.isRunning(npc)).toBe(false);
  });

  it('the action key listener only attaches once and ignores presses while locked', async () => {
    const { EventBus, Events } = await import('@/utils/EventBus');
    rig.addPlayer(5, 5, 'down');
    rig.add({ id: 'npc', col: 5, row: 6, states: [state([say('hi')])] });
    triggers.resetTouchState(rig.world);
    triggers.attach();
    triggers.attach();
    gameState.setInputLocked(true, 'menu');
    EventBus.emit(Events.INPUT_ACTION);
    gameState.setInputLocked(false, 'menu');
    await step();
    expect(rig.ui.texts).toEqual([]);
    EventBus.emit(Events.INPUT_ACTION);
    await step();
    expect(rig.ui.texts).toHaveLength(1);
  });
});

describe('legacy Tiled interactables and legacy entities run identically', () => {
  it('on_interact message / on_step emit objects become action / playerTouch events', async () => {
    const raw = {
      layers: [
        { type: 'tilelayer', name: 'ground' },
        {
          type: 'objectgroup',
          name: 'interactables',
          objects: [
            { id: 1, name: 'Old Sign', x: 6 * 32, y: 5 * 32, properties: [{ name: 'message', value: 'Welcome!' }] },
            { id: 2, name: 'Trap', x: 5 * 32, y: 7 * 32, properties: { type: 'on_step', eventKey: 'TRAP' } },
            { id: 3, name: 'Just a name', x: 4 * 32, y: 5 * 32 },
          ],
        },
      ],
    };
    const defs = legacyInteractableEntities(raw);
    expect(defs).toHaveLength(3);
    hydrateMapEntities(rig.world, defs, rig.expandCtx);
    rig.runtime.states.refreshAll();
    const player = rig.addPlayer(5, 5, 'right');
    triggers.resetTouchState(rig.world);

    triggers.requestAction(); // facing right: the sign at (6,5)
    await step();
    expect(rig.ui.texts[0].text).toBe('Welcome!');
    rig.ui.dismiss();
    await flush();
    await step();

    rig.world.getComponent(player, GridMovementComponent)!.direction = 'left';
    triggers.requestAction(); // name fallback at (4,5)
    await step();
    expect(rig.ui.texts[1].text).toBe('Just a name');
    rig.ui.dismiss();
    await flush();
    await step();

    place(player, 5, 7); // step onto the trap
    await step();
    await step();
    expect(rig.emitted.map((e) => e.event)).toEqual(['TRAP']);
  });

  it('a legacy Interactable with a targetMap warps', async () => {
    hydrateMapEntities(rig.world, [{
      id: 'door', name: 'Door', x: 176, y: 224,
      components: { Transform: { x: 176, y: 224, depth: 5 }, Collider: { width: 32, height: 32, offsetX: 0, offsetY: 0, isSolid: false }, Interactable: { type: 'on_step', targetMap: 'market.json', targetX: 3, targetY: 4 } },
    }], rig.expandCtx);
    rig.runtime.states.refreshAll();
    const player = rig.addPlayer(4, 5);
    triggers.resetTouchState(rig.world);
    place(player, 5, 6);
    await step();
    await step();
    expect(rig.maps.warps).toEqual([{ map: 'market', x: 3, y: 4, facing: undefined, fade: true }]);
  });
});

describe('signals', () => {
  const hear = (signal: string, from: string | undefined, commands = [cmd('setVariable', { id: 'v1', op: 'add', operand: 'const', value: 1 })], extra = {}) =>
    state(commands, { trigger: 'signal', signal, signalFrom: from, blocks: false, ...extra });

  it("an Area sends body_entered / body_exited when the player steps in and out; a listener elsewhere starts", async () => {
    const player = rig.addPlayer(5, 5);
    rig.add({ id: 'pad', col: 6, row: 5, sprite: false, collider: false, area: { width: 32, height: 32 } });
    rig.add({ id: 'lamp', col: 1, row: 1, states: [hear('body_entered', 'pad')] });
    rig.add({ id: 'bell', col: 2, row: 1, states: [hear('body_exited', 'pad', [cmd('setSwitch', { id: 's1', value: true })])] });
    triggers.resetTouchState(rig.world);
    await step();
    expect(rig.runtime.flags.getVariable('v1')).toBe(0);

    place(player, 6, 5);
    await step();
    await step();
    expect(rig.runtime.flags.getVariable('v1')).toBe(1);
    expect(rig.runtime.flags.getSwitch('s1')).toBe(false);

    place(player, 7, 5);
    await step();
    await step();
    expect(rig.runtime.flags.getSwitch('s1')).toBe(true);
    expect(rig.runtime.flags.getVariable('v1')).toBe(1);
  });

  it('an entity with Areas of tiles sends each Area\'s signals, saying which Area; a listener can pick one Area', async () => {
    const player = rig.addPlayer(5, 5);
    // the pad stands on (8, 5): its Area "left" is the tile two to its left, "right" the tile to its right
    const areas = [
      { id: 'aL', name: 'left', cells: [[-2, 0]], shapes: [] },
      { id: 'aR', name: 'right', cells: [[1, 0]], shapes: [] },
    ];
    rig.add({ id: 'pad', col: 8, row: 5, sprite: false, collider: false, area: { width: 128, height: 32, areas } });
    rig.add({ id: 'onlyRight', col: 1, row: 1, states: [hear('body_entered', 'aR')] });
    rig.add({ id: 'anyArea', col: 2, row: 1, states: [hear('body_entered', 'pad', [cmd('setSwitch', { id: 's1', value: true })])] });
    triggers.resetTouchState(rig.world);
    place(player, 7, 5); // inside the box around them, but on no tile of an Area
    await step();
    await step();
    expect(rig.runtime.flags.getSwitch('s1')).toBe(false);
    place(player, 6, 5);
    await step();
    await step();
    expect(rig.runtime.flags.getSwitch('s1')).toBe(true);
    expect(rig.runtime.flags.getVariable('v1')).toBe(0);
    place(player, 9, 5);
    await step();
    await step();
    expect(rig.runtime.flags.getVariable('v1')).toBe(1);
  });

  it('events of an entity with Areas of tiles trigger on those tiles only', async () => {
    const player = rig.addPlayer(5, 5);
    rig.add({ id: 'mat', col: 8, row: 5, sprite: false, collider: false, area: { width: 96, height: 32, areas: [{ id: 'a', name: 'Area', cells: [[-2, 0], [0, 0]], shapes: [] }] }, states: [state([addOne()], { trigger: 'playerEnter' })] });
    triggers.resetTouchState(rig.world);
    place(player, 7, 5);
    await step();
    await step();
    expect(rig.runtime.flags.getVariable('v1')).toBe(0);
    place(player, 6, 5);
    await step();
    await step();
    expect(rig.runtime.flags.getVariable('v1')).toBe(1);
  });

  it('a listener can ask for one sender only, or for itself ("self")', async () => {
    const player = rig.addPlayer(5, 5);
    rig.add({ id: 'padA', col: 6, row: 5, sprite: false, collider: { isSolid: false } }); // an Area node alone exports as this
    rig.add({ id: 'padB', col: 8, row: 5, sprite: false, collider: false, area: {}, states: [hear('body_entered', 'self', [cmd('setSwitch', { id: 's1', value: true })])] });
    rig.add({ id: 'onlyB', col: 1, row: 1, states: [hear('body_entered', 'padB')] });
    triggers.resetTouchState(rig.world);
    place(player, 6, 5);
    await step();
    await step();
    expect(rig.runtime.flags.getVariable('v1')).toBe(0);
    expect(rig.runtime.flags.getSwitch('s1')).toBe(false);
    expect(rig.world.query(ColliderComponent).length).toBeGreaterThan(0);
    place(player, 8, 5);
    await step();
    await step();
    expect(rig.runtime.flags.getVariable('v1')).toBe(1);
    expect(rig.runtime.flags.getSwitch('s1')).toBe(true);
  });

  it('Emit Signal starts the states listening to that name, from anyone or from that entity', async () => {
    rig.addPlayer(5, 5, 'down');
    rig.add({ id: 'lever', col: 5, row: 6, states: [state([cmd('emitSignal', { name: 'gate_open' })], { blocks: false })] });
    rig.add({ id: 'gate', col: 1, row: 1, states: [hear('gate_open', 'lever')] });
    rig.add({ id: 'crowd', col: 2, row: 1, states: [hear('gate_open', undefined, [cmd('setSwitch', { id: 's1', value: true })])] });
    rig.add({ id: 'deaf', col: 3, row: 1, states: [hear('gate_open', 'someoneElse', [cmd('setVariable', { id: 'v1', op: 'add', operand: 'const', value: 100 })])] });
    triggers.resetTouchState(rig.world);
    triggers.requestAction();
    await step();
    await step();
    await step();
    expect(rig.runtime.flags.getVariable('v1')).toBe(1);
    expect(rig.runtime.flags.getSwitch('s1')).toBe(true);
  });

  it('a blocking listener waits for the running cutscene to end, then starts', async () => {
    rig.addPlayer(5, 5, 'down');
    rig.add({ id: 'lever', col: 5, row: 6, states: [state([cmd('emitSignal', { name: 'boom' }), say('pulled')])] });
    rig.add({ id: 'gate', col: 1, row: 1, states: [hear('boom', undefined, [say('gate opens')], { blocks: true })] });
    triggers.resetTouchState(rig.world);
    triggers.requestAction();
    await step();
    await step();
    expect(rig.ui.texts.map((t) => t.text)).toEqual(['pulled']);
    rig.ui.dismiss();
    await step();
    await step();
    await step();
    expect(rig.ui.texts.map((t) => t.text)).toEqual(['pulled', 'gate opens']);
  });

  it('a solid body sends no body signals (only Areas do)', async () => {
    const player = rig.addPlayer(5, 5);
    rig.add({ id: 'rock', col: 6, row: 5, sprite: false, collider: { isSolid: true } });
    rig.add({ id: 'ear', col: 1, row: 1, states: [hear('body_entered', undefined)] });
    triggers.resetTouchState(rig.world);
    place(player, 6, 5);
    await step();
    await step();
    expect(rig.runtime.flags.getVariable('v1')).toBe(0);
  });

  it('nothing is looked at while nobody listens, and an unnamed Emit Signal only warns', async () => {
    rig.addPlayer(5, 5, 'down');
    rig.add({ id: 'lever', col: 5, row: 6, states: [state([cmd('emitSignal', { name: '' })], { blocks: false })] });
    triggers.resetTouchState(rig.world);
    triggers.requestAction();
    await step();
    expect(rig.warnings.some((w) => /Emit Signal has no signal name/.test(w))).toBe(true);
  });
});
