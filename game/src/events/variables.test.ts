import { describe, it, expect, beforeEach } from 'vitest';
import { makeRig, cmd, state, TEST_DB, type Rig } from '@/test/rig';
import { GameFlags } from './GameFlags';
import { evaluateCondition } from './conditions';
import { Inventory } from './Inventory';
import type { VarRef } from '@shared/engine/index.ts';
import { EventComponent } from '@/ecs/components/EventComponent';

const self = (name: string, type: VarRef['type'] = 'bool'): VarRef => ({ scope: 'node', type, name });
const game = (name: string, type: VarRef['type']): VarRef => ({ scope: 'game', type, name });
const mapVar = (name: string, type: VarRef['type']): VarRef => ({ scope: 'map', type, name });

describe('typed variables in GameFlags', () => {
  it('game scope reads and writes the database switches, variables and stages', () => {
    const f = new GameFlags(TEST_DB);
    f.setVar(game('s1', 'bool'), 'm', 'e', true);
    f.setVar(game('v1', 'number'), 'm', 'e', 7);
    expect(f.getSwitch('s1')).toBe(true);
    expect(f.getVariable('v1')).toBe(7);
    expect(f.getVar(game('v2', 'number'), 'm', 'e')).toBe(5);
    expect(f.setVar(game('quest', 'stage'), 'm', 'e', 'nope')).toBe(false);
  });

  it('a node bool is the self switch of that name; other nodes are reached by id', () => {
    const f = new GameFlags(TEST_DB);
    f.setVar(self('A'), 'm', 'chest', true);
    expect(f.getSelfSwitch('m', 'chest', 'A')).toBe(true);
    expect(f.getVar({ ...self('A'), node: 'chest' }, 'm', 'other')).toBe(true);
    expect(f.getVar(self('A'), 'm', 'other')).toBe(false);
  });

  it('declared initial values are used until something sets them, and a value back at its initial is forgotten', () => {
    const f = new GameFlags(TEST_DB);
    f.declare('m', 'guard', [{ name: 'awake', type: 'bool', initial: true }, { name: 'hp', type: 'number', initial: 3 }]);
    f.declare('m', null, [{ name: 'visits', type: 'number', initial: 1 }]);
    expect(f.getVar(self('awake'), 'm', 'guard')).toBe(true);
    expect(f.getVar(self('hp', 'number'), 'm', 'guard')).toBe(3);
    expect(f.getVar(mapVar('visits', 'number'), 'm', 'x')).toBe(1);
    expect(f.getVar(mapVar('visits', 'number'), 'other', 'x')).toBe(0);
    f.setVar(self('awake'), 'm', 'guard', false);
    expect(f.getVar(self('awake'), 'm', 'guard')).toBe(false);
    expect(f.toJSON().selfSwitches).toEqual({ 'm/guard/awake': false });
    f.setVar(self('awake'), 'm', 'guard', true);
    expect(f.toJSON().selfSwitches).toEqual({});
  });

  it('values are made to fit the type, and a snapshot round-trips', () => {
    const f = new GameFlags(TEST_DB);
    f.setVar(self('name', 'text'), 'm', 'e', 42);
    expect(f.getVar(self('name', 'text'), 'm', 'e')).toBe('');
    f.setVar(self('name', 'text'), 'm', 'e', 'Bo');
    f.setVar(mapVar('count', 'number'), 'm', 'e', 4);
    f.setVar(game('motto', 'text'), 'm', 'e', 'hi');
    const g = new GameFlags(TEST_DB);
    g.load(JSON.parse(JSON.stringify(f.toJSON())));
    expect(g.getVar(self('name', 'text'), 'm', 'e')).toBe('Bo');
    expect(g.getVar(mapVar('count', 'number'), 'm', 'e')).toBe(4);
    expect(g.getVar(game('motto', 'text'), 'm', 'e')).toBe('hi');
  });

  it('the Variable condition compares by type (stages by their order)', () => {
    const flags = new GameFlags(TEST_DB);
    const ctx = { flags, inventory: new Inventory(), mapId: 'm', entityId: 'e' };
    flags.setVar(self('n', 'number'), 'm', 'e', 3);
    expect(evaluateCondition({ kind: 'var', ref: self('n', 'number'), op: '>=', value: 3 }, ctx)).toBe(true);
    expect(evaluateCondition({ kind: 'var', ref: self('n', 'number'), op: '<', value: 3 }, ctx)).toBe(false);
    expect(evaluateCondition({ kind: 'var', ref: self('A'), op: '==', value: false }, ctx)).toBe(true);
    expect(evaluateCondition({ kind: 'var', ref: self('A'), op: '!=', value: false }, ctx)).toBe(false);
    const stage = TEST_DB.stages[0];
    expect(evaluateCondition({ kind: 'var', ref: game(stage.id, 'stage'), op: '==', value: stage.values[0].id }, ctx)).toBe(true);
    expect(evaluateCondition({ kind: 'var', ref: game(stage.id, 'stage'), op: '>', value: stage.values[0].id }, ctx)).toBe(false);
  });
});

describe('Set Variable', () => {
  let rig: Rig;
  beforeEach(() => {
    rig = makeRig();
  });

  it('toggles a self switch and turns the state that waits for it on', async () => {
    const e = rig.add({
      id: 'chest',
      states: [
        state([cmd('setVar', { ref: self('A'), op: 'toggle' })]),
        state([], { conditions: [{ kind: 'var', ref: self('A'), op: '==', value: true }] }),
      ],
    });
    await rig.runtime.start(e, 0)!.done;
    expect(rig.runtime.flags.getSelfSwitch(rig.runtime.mapId, 'chest', 'A')).toBe(true);
    rig.runtime.update(16);
    expect(rig.world.getComponent(e, EventComponent)!.activeState).toBe(1);
  });

  it('does maths on numbers, from a value, another variable or a random number', async () => {
    const n = self('n', 'number');
    const run = rig.runCommands([
      cmd('setVar', { ref: n, op: 'set', operand: 'const', value: 10 }),
      cmd('setVar', { ref: n, op: 'add', operand: 'var', source: game('v2', 'number') }),
      cmd('setVar', { ref: n, op: 'div', operand: 'const', value: 2 }),
      cmd('setVar', { ref: n, op: 'mod', operand: 'const', value: 0 }),
      cmd('setVar', { ref: game('v1', 'number'), op: 'set', operand: 'random', min: 4, max: 4 }),
    ])!;
    await run.done;
    expect(rig.runtime.flags.getVar(n, rig.runtime.mapId, run.entityId)).toBe(7);
    expect(rig.runtime.flags.getVariable('v1')).toBe(4);
    expect(rig.warnings.some((w) => w.includes('modulo by zero'))).toBe(true);
  });

  it('appends text and advances a stage', async () => {
    const stage = TEST_DB.stages[0];
    const run = rig.runCommands([
      cmd('setVar', { ref: mapVar('log', 'text'), op: 'set', operand: 'const', value: 'a' }),
      cmd('setVar', { ref: mapVar('log', 'text'), op: 'append', operand: 'const', value: 'b' }),
      cmd('setVar', { ref: game(stage.id, 'stage'), op: 'advance' }),
    ])!;
    await run.done;
    expect(rig.runtime.flags.getVar(mapVar('log', 'text'), rig.runtime.mapId, 'x')).toBe('ab');
    expect(rig.runtime.flags.getStage(stage.id)).toBe(stage.values[1].id);
  });
});
