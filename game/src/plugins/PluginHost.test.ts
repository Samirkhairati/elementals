import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { PluginManifest } from '@shared/plugins/index.ts';
import { System } from '@/ecs/System';
import { EventComponent } from '@/ecs/components/EventComponent';
import { COMMAND_HANDLERS } from '@/events/commands';
import { cmd, makeRig, state, type Rig } from '@/test/rig';
import { MenuRegistry } from '@/menu/registry';
import { PluginHost, type PluginHostPorts } from './PluginHost';
import type { GamePlugin, GamePluginContext, PluginBus } from './types';

// Test plugins use their own names; the catalog only knows the installed ones, so their commands are unknown to it
// and the tests call the handlers through the registry directly.
const base: PluginManifest = { id: 'base', name: 'Base', version: '1.0.0', description: '', hooks: [{ id: 'base.ask', label: 'Ask', mode: 'first' }], commands: [], conditions: [{ kind: 'base.always', label: 'Always', description: '', params: [], defaultParams: {}, describe: () => 'always' }] };
const extra: PluginManifest = { id: 'extra', name: 'Extra', version: '2.0.0', description: '', dependsOn: ['base'], hooks: [{ id: 'extra.told', label: 'Told', mode: 'all' }], settings: [{ key: 'power', kind: 'number', label: 'Power', info: '', default: 3, min: 0, max: 9, step: 1 }] };
const lonely: PluginManifest = { id: 'lonely', name: 'Lonely', version: '1.0.0', description: '', dependsOn: ['missing'] };
const manifests = [base, extra, lonely];

function bundle(ids: string[], settings: Record<string, Record<string, unknown>> = {}) {
  return { version: 1, plugins: ids.map((id) => ({ id, settings: settings[id] ?? {}, collections: {} })) };
}

class FakeBus implements PluginBus {
  listeners = new Map<string, Set<(...args: unknown[]) => void>>();
  on(event: string, listener: (...args: unknown[]) => void) {
    const set = this.listeners.get(event) ?? new Set();
    set.add(listener);
    this.listeners.set(event, set);
    return () => void set.delete(listener);
  }
  emit(event: string, ...args: unknown[]) {
    for (const l of this.listeners.get(event) ?? []) l(...args);
  }
  count() {
    return [...this.listeners.values()].reduce((n, s) => n + s.size, 0);
  }
}

class CountingSystem extends System {
  ticks = 0;
  update() {
    this.ticks++;
  }
}

let rig: Rig;
let bus: FakeBus;
let ports: PluginHostPorts;
const warnings: string[] = [];

beforeEach(() => {
  rig = makeRig();
  bus = new FakeBus();
  warnings.length = 0;
  ports = { world: rig.world, runtime: rig.runtime, bus, scenes: { add: () => {}, run: () => Promise.resolve(undefined) } };
});

let host: PluginHost | null = null;
afterEach(() => host?.destroy());

function start(ids: string[], plugins: GamePlugin[], settings?: Record<string, Record<string, unknown>>): PluginHost {
  host = new PluginHost({ manifests, plugins, bundle: bundle(ids, settings), warn: (m) => warnings.push(m) });
  host.activate(ports);
  return host;
}

describe('PluginHost', () => {
  it('starts the enabled plugins, dependencies first, with their cleaned settings', () => {
    const seen: Array<{ id: string; settings: unknown }> = [];
    const plugin = (id: string): GamePlugin => ({ id, activate: (ctx) => void seen.push({ id, settings: ctx.settings }) });
    const h = start(['extra', 'base'], [plugin('base'), plugin('extra')], { extra: { power: 99 } });
    expect(h.activeIds).toEqual(['base', 'extra']);
    expect(seen).toEqual([
      { id: 'base', settings: {} },
      { id: 'extra', settings: { power: 9 } },
    ]);
  });

  it('leaves out a plugin whose dependency is not there, and one whose activate throws', () => {
    const h = start(['lonely', 'base'], [{ id: 'base', activate: () => { throw new Error('boom'); } }, { id: 'lonely', activate: () => ({}) }]);
    expect(h.activeIds).toEqual([]);
    expect(warnings.some((w) => w.includes('"base" failed to start: boom'))).toBe(true);
  });

  it('a plugin without a game part still counts as running (data only)', () => {
    expect(start(['base'], []).activeIds).toEqual(['base']);
  });

  it('an unreadable bundle means the plugins that are on by default', () => {
    host = new PluginHost({ manifests: [{ ...base, enabledByDefault: true }, extra], plugins: [], bundle: 'nonsense' });
    host.activate(ports);
    expect(host.activeIds).toEqual(['base']);
  });

  it('registers only the commands and conditions its manifest declares, and removes them on destroy', () => {
    const own = { ...base, commands: [{ type: 'base.ping', label: 'Ping', category: 'base', description: '', icon: '', params: [], defaultParams: {}, status: 'implemented' as const, summarize: () => 'ping' }] };
    const handler = () => {};
    host = new PluginHost({
      manifests: [own],
      plugins: [{ id: 'base', activate: () => ({ commands: { 'base.ping': handler, showText: () => {} }, conditions: { 'base.always': () => true, 'base.never': () => false } }) }],
      bundle: bundle(['base']),
      warn: (m) => warnings.push(m),
    });
    host.activate(ports);
    expect(COMMAND_HANDLERS.get('base.ping')).toBe(handler);
    expect(COMMAND_HANDLERS.get('showText')).not.toBe(handler);
    expect(warnings.filter((w) => w.includes('does not declare'))).toHaveLength(2);
    host.destroy();
    expect(COMMAND_HANDLERS.has('base.ping')).toBe(false);
    expect(COMMAND_HANDLERS.has('showText')).toBe(true);
  });

  it('plugin conditions pick event states, and are false once the plugin is gone', () => {
    let open = false;
    start(['base'], [{ id: 'base', activate: () => ({ conditions: { 'base.always': () => open } }) }]);
    const e = rig.add({ states: [state([cmd('wait', { ms: 1 })], { id: 'closed' }), state([cmd('wait', { ms: 1 })], { id: 'open', conditions: [{ kind: 'base.always' }] })] });
    const stateId = () => {
      rig.runtime.states.refresh(e);
      return rig.world.getComponent(e, EventComponent)?.state?.id;
    };
    expect(stateId()).toBe('closed');
    open = true;
    expect(stateId()).toBe('open');
    host!.destroy();
    expect(stateId()).toBe('closed');
  });

  it('adds systems to the world and calls the hooks', () => {
    const system = new CountingSystem();
    const calls: string[] = [];
    start(['base'], [{ id: 'base', activate: () => ({ systems: [system], onMapLoaded: (m) => void calls.push(`map:${m.id}`), update: (d) => void calls.push(`update:${d}`) }) }]);
    rig.world.update(16);
    host!.onMapLoaded('city', {});
    host!.update(16);
    expect(system.ticks).toBe(1);
    expect(calls).toEqual(['map:city', 'update:16']);
    host!.destroy();
    rig.world.update(16);
    expect(system.ticks).toBe(1);
  });

  it('a hook that throws is reported once and the others still run', () => {
    let ran = 0;
    start(['base', 'extra'], [{ id: 'base', activate: () => ({ update: () => { throw new Error('bad'); } }) }, { id: 'extra', activate: () => ({ update: () => void ran++ }) }]);
    host!.update(1);
    host!.update(1);
    expect(ran).toBe(2);
    expect(warnings.filter((w) => w.includes('update failed'))).toHaveLength(1);
  });

  it('shares services between plugins and removes bus listeners on destroy', () => {
    let got: unknown;
    let heard = 0;
    start(['base', 'extra'], [
      { id: 'base', activate: (ctx) => void ctx.provide('clock', { now: 7 }) },
      { id: 'extra', activate: (ctx) => { got = ctx.use('base.clock'); ctx.bus.on('tick', () => void heard++); } },
    ]);
    expect(got).toEqual({ now: 7 });
    expect(host!.service('base.clock')).toEqual({ now: 7 });
    bus.emit('tick');
    expect(heard).toBe(1);
    host!.destroy();
    expect(bus.count()).toBe(0);
  });

  it('fireEventNode hands the type and options to the trigger system (0 without one)', () => {
    let fired = -1;
    start(['base'], [{ id: 'base', activate: (ctx) => void (fired = ctx.fireEventNode('base.onRing')) }]);
    expect(fired).toBe(0);
    host!.destroy();
    const calls: unknown[] = [];
    ports = { ...ports, triggers: { fire: (_world, type, options) => (calls.push([type, options]), 2) } };
    start(['base'], [{ id: 'base', activate: (ctx) => void (fired = ctx.fireEventNode('base.onRing', { accept: () => true })) }]);
    expect(fired).toBe(2);
    expect(calls).toEqual([['base.onRing', { accept: expect.any(Function) }]]);
  });

  it('saves and loads each plugin\'s state', () => {
    let value = 1;
    start(['base', 'extra'], [{ id: 'base', activate: () => ({ save: () => ({ value }), load: (s) => void (value = (s as { value: number }).value) }) }, { id: 'extra', activate: () => ({}) }]);
    const saved = host!.save();
    expect(saved).toEqual({ base: { version: '1.0.0', state: { value: 1 } } });
    value = 5;
    host!.load(JSON.parse(JSON.stringify(saved)));
    expect(value).toBe(1);
    host!.load(null); // nothing saved: left alone
    expect(value).toBe(1);
  });

  it('keeps the saved state of plugins that are not running and writes it back, until another game is loaded', () => {
    let value = 1;
    const base: GamePlugin = { id: 'base', activate: () => ({ save: () => ({ value }), load: (s) => void (value = (s as { value: number }).value) }) };
    const extra = { version: '1.9.0', state: { party: ['a'] } };
    start(['base'], [base]);
    host!.load({ base: { version: '1.0.0', state: { value: 2 } }, extra });
    value = 3;
    expect(host!.save()).toEqual({ base: { version: '1.0.0', state: { value: 3 } }, extra });
    const saved = JSON.parse(JSON.stringify(host!.save()));
    host!.load(null); // a saved game without plugin parts: nothing of the last one goes into it
    expect(host!.save()).toEqual({ base: { version: '1.0.0', state: { value: 3 } } });
    host!.destroy();

    // switched on again: the plugin gets its state back
    let party: unknown = null;
    start(['base', 'extra'], [base, { id: 'extra', activate: () => ({ save: () => ({ party }), load: (s) => void (party = (s as { party: unknown }).party) }) }]);
    host!.load(saved);
    expect(party).toEqual(['a']);
    expect(host!.save().extra).toEqual({ version: '2.0.0', state: { party: ['a'] } });
  });

  it('reaches the scripts only through its own declared hooks, once they are connected; gives scripts its scriptApi', async () => {
    let ctx: GamePluginContext | null = null;
    const api = { hello: () => 'hi' };
    start(['base'], [{ id: 'base', activate: (c) => ((ctx = c), { scriptApi: api }) }]);
    const scripts = ctx!.scripts as unknown as { ask(id: string, input: unknown, o?: object): Promise<unknown>; notify(id: string, input: unknown, o?: object): Promise<unknown[]> };
    expect(await scripts.ask('base.ask', 1)).toBeUndefined();
    const calls: unknown[] = [];
    host!.connectScripts({ runHook: (id, input, options) => (calls.push([id, input, options]), Promise.resolve(options.first ? ['one'] : ['one', 'two'])) });
    expect(await scripts.ask('base.ask', 1, { script: 'x' })).toBe('one');
    expect(await scripts.notify('base.ask', 2, { script: '' })).toEqual(['one', 'two']);
    expect(calls).toEqual([['base.ask', 1, { script: 'x', first: true }], ['base.ask', 2, { first: false }]]);
    expect(await scripts.ask('extra.told', {})).toBeUndefined();
    expect(await scripts.ask('base.nope', {})).toBeUndefined();
    expect(warnings.filter((w) => w.includes(`calls another plugin's hook "extra.told"`))).toHaveLength(1);
    expect(warnings.filter((w) => w.includes('calls an unknown hook "base.nope"'))).toHaveLength(1);
    expect(calls).toHaveLength(2);
    expect(host!.scriptApi('base')).toBe(api);
    expect(host!.scriptApi('extra')).toBeNull();
    host!.connectScripts({ runHook: () => Promise.reject(new Error('down')) });
    expect(await scripts.notify('base.ask', 3)).toEqual([]);
    expect(warnings.some((w) => w.includes('hook "base.ask" failed: down'))).toBe(true);
  });

  it("adds a plugin's menu pages, refuses ids of others and takes them away again", () => {
    const menu = new MenuRegistry();
    ports.menu = menu;
    const page = (id: string) => ({ id, label: id, items: () => [] });
    const h = start(['base'], [{ id: 'base', activate: () => ({ menu: [page('base.bag'), page('maps')] }) }]);
    expect(menu.pages().map((p) => p.id)).toEqual(['base.bag']);
    expect(warnings.some((w) => w.includes('"maps"'))).toBe(true);
    h.destroy();
    expect(menu.pages()).toEqual([]);
  });
});
