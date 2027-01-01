import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { INSTALLED_PLUGINS, buildPluginBundle } from '@shared/plugins/index.ts';
import { EventComponent } from '@/ecs/components/EventComponent';
import { cmd, makeRig, state, type Rig } from '@/test/rig';
import { PluginHost } from '../PluginHost';
import { GAME_PLUGINS } from '../installed';
import { maxHpFor, Party } from './party';
import { expandEntity } from '@/ecs/expand';
import { readTrainerTeam, TrainerTeamComponent } from './TrainerTeamComponent';
import type { CreaturesTrainersApi } from './index';

const SPECIES = { version: 1, records: [{ id: 'sproutle', name: 'Sproutle', hp: 50 }, { id: 'embercub', name: 'Embercub', hp: 40 }] };

let rig: Rig;
let host: PluginHost;

function start(project: unknown = { version: 1, enabled: ['creatures'] }) {
  host = new PluginHost({ manifests: INSTALLED_PLUGINS, plugins: GAME_PLUGINS, bundle: buildPluginBundle(project, { 'creatures.species': SPECIES }, INSTALLED_PLUGINS) });
  host.activate({ world: rig.world, runtime: rig.runtime, bus: { on: () => () => {}, emit: () => {} }, scenes: { add: () => {}, run: () => Promise.resolve(undefined) } });
}

const party = () => host.service<Party>('creatures.party')!;

beforeEach(() => {
  rig = makeRig();
});
afterEach(() => host?.destroy());

describe('Creatures plugin', () => {
  it('Give Creature adds to the party, then to storage once it is full', async () => {
    start({ version: 1, enabled: ['creatures'], settings: { creatures: { partySize: 1 } } });
    await rig.runCommands([cmd('creatures.giveCreature', { species: 'sproutle', level: 5, nickname: ' Sprout ' }), cmd('creatures.giveCreature', { species: 'embercub', level: 3 })])!.done;
    expect(party().party).toEqual([{ uid: 'c1', species: 'sproutle', nickname: 'Sprout', level: 5, hp: maxHpFor(50, 5), maxHp: maxHpFor(50, 5) }]);
    expect(party().storage.map((c) => c.species)).toEqual(['embercub']);
    expect(rig.warnings.some((w) => w.includes('went to storage'))).toBe(true);
  });

  it('an unknown species is reported and nothing is added', async () => {
    start();
    await rig.runCommands([cmd('creatures.giveCreature', { species: 'nope' })])!.done;
    expect(party().party).toEqual([]);
    expect(rig.warnings.some((w) => w.includes('no species "nope"'))).toBe(true);
  });

  it('levels are kept under the level cap', async () => {
    start({ version: 1, enabled: ['creatures'], settings: { creatures: { levelCap: 10 } } });
    await rig.runCommands([cmd('creatures.giveCreature', { species: 'sproutle', level: 50 })])!.done;
    expect(party().party[0].level).toBe(10);
  });

  it('Heal Party restores every member', async () => {
    start();
    await rig.runCommands([cmd('creatures.giveCreature', { species: 'sproutle', level: 5 })])!.done;
    party().party[0].hp = 1;
    await rig.runCommands([cmd('creatures.healParty')])!.done;
    expect(party().party[0].hp).toBe(party().party[0].maxHp);
  });

  it('"Party has" picks the event state as the party changes', async () => {
    start();
    const e = rig.add({ states: [state([], { id: 'none' }), state([], { id: 'has', conditions: [{ kind: 'creatures.partyHas', species: 'sproutle', count: 1 }] })] });
    const active = () => rig.world.getComponent(e, EventComponent)?.state?.id;
    expect(active()).toBe('none');
    await rig.runCommands([cmd('creatures.giveCreature', { species: 'sproutle' })])!.done;
    await rig.advance(16);
    expect(active()).toBe('has');
  });

  it('the conditional branch sees plugin conditions too', async () => {
    start();
    party().give({ id: 'embercub', name: 'Embercub', hp: 40 }, 5);
    await rig.runCommands([cmd('conditional', { conditions: [{ kind: 'creatures.partyHas', species: '', count: 1 }] }, { then: [cmd('setSwitch', { id: 's1', value: true })], else: [] })])!.done;
    expect(rig.runtime.flags.getSwitch('s1')).toBe(true);
  });

  it('with the plugin off its commands are skipped with one warning and its conditions are false', async () => {
    start({ version: 1, enabled: [] });
    expect(host.activeIds).toEqual([]);
    await rig.runCommands([cmd('creatures.healParty'), cmd('creatures.healParty'), cmd('setSwitch', { id: 's1', value: true })])!.done;
    expect(rig.warnings.filter((w) => w.includes('needs the "creatures" plugin'))).toHaveLength(1);
    expect(rig.runtime.flags.getSwitch('s1')).toBe(true);
  });

  it('the party is saved and loaded with the game', () => {
    start();
    party().give({ id: 'sproutle', name: 'Sproutle', hp: 50 }, 7);
    const saved = JSON.parse(JSON.stringify(host.save()));
    host.destroy();
    start();
    host.load(saved);
    expect(party().party.map((c) => [c.uid, c.species, c.level])).toEqual([['c1', 'sproutle', 7]]);
    // uids keep counting after the loaded ones
    expect(party().give({ id: 'embercub', name: 'Embercub' }, 1).creature.uid).toBe('c2');
  });
});

describe('Party.load', () => {
  it('drops what it cannot read and keeps HP within bounds', () => {
    const p = new Party(() => ({ size: 6, levelCap: 100 }));
    p.load({ party: [{ uid: 'c4', species: 'x', level: 3, hp: 999, maxHp: 20 }, { species: 'no-uid' }, 'junk'], storage: 'junk', nextUid: 2 });
    expect(p.party).toEqual([{ uid: 'c4', species: 'x', nickname: '', level: 3, hp: 20, maxHp: 20 }]);
    expect(p.storage).toEqual([]);
    expect(p.give({ id: 'y', name: 'Y' }, 1).creature.uid).toBe('c5');
  });
});

describe('installed game plugins', () => {
  it('every game plugin has a manifest and handles exactly its implemented commands', () => {
    for (const plugin of GAME_PLUGINS) {
      const manifest = INSTALLED_PLUGINS.find((m) => m.id === plugin.id);
      expect(manifest, plugin.id).toBeDefined();
      const instance = plugin.activate({
        manifest: manifest!, settings: {}, collection: () => [], record: () => undefined, world: rig.world, flags: rig.runtime.flags, inventory: rig.runtime.inventory,
        refreshStates: () => {}, fireEventNode: () => 0, run: () => Promise.resolve(false), walkable: () => true, terrainAt: () => "", ui: rig.ui, scenes: { add: () => {}, run: () => Promise.resolve(undefined) }, bus: { on: () => () => {}, emit: () => {} }, scripts: { ask: () => Promise.resolve(undefined), notify: () => Promise.resolve([]) }, provide: () => {}, use: () => undefined, text: (id) => id, warn: () => {},
      });
      const implemented = (manifest!.commands ?? []).filter((c) => !c.entry && c.status === 'implemented').map((c) => c.type).sort();
      expect(Object.keys(instance?.commands ?? {}).sort(), plugin.id).toEqual(implemented);
      expect(Object.keys(instance?.conditions ?? {}).sort(), plugin.id).toEqual((manifest!.conditions ?? []).map((c) => c.kind).sort());
      instance?.destroy?.();
    }
  });
});

describe('Trainer Team component (a plugin component)', () => {
  const entity = (team: unknown) => ({ id: 'ace', name: 'Ace', components: { Transform: { x: 16, y: 32 }, 'creatures.trainerTeam': { trainer: 'ace', team } } }) as never;

  it('reads what the editor stores, and cleans what a hand-edited file may hold', () => {
    expect(readTrainerTeam({ trainer: 'ace', team: [{ species: 'sproutle', level: 7.6 }, { species: '' }, 'junk', { species: 'embercub' }] })).toEqual(
      new TrainerTeamComponent('ace', [{ species: 'sproutle', level: 7 }, { species: 'embercub', level: 5 }]),
    );
    expect(readTrainerTeam({})).toEqual(new TrainerTeamComponent('', []));
  });

  it('becomes a runtime component while the plugin runs, and nothing once it is gone', () => {
    start();
    const made = expandEntity(entity([{ species: 'embercub', level: 4 }]));
    expect(made.find((c) => c instanceof TrainerTeamComponent)).toEqual(new TrainerTeamComponent('ace', [{ species: 'embercub', level: 4 }]));
    host.destroy();
    expect(expandEntity(entity([])).some((c) => c instanceof TrainerTeamComponent)).toBe(false);
  });

  it('teamOf gives the node\'s own team, else the trainer\'s team of the database', () => {
    const trainers = { version: 1, records: [{ id: 'ace', name: 'Ace', team: [{ species: 'sproutle', level: 9 }], reward: 100, defeatText: '' }] };
    host = new PluginHost({ manifests: INSTALLED_PLUGINS, plugins: GAME_PLUGINS, bundle: buildPluginBundle({ version: 1, enabled: ['creatures'] }, { 'creatures.species': SPECIES, 'creatures.trainers': trainers }, INSTALLED_PLUGINS) });
    host.activate({ world: rig.world, runtime: rig.runtime, bus: { on: () => () => {}, emit: () => {} }, scenes: { add: () => {}, run: () => Promise.resolve(undefined) } });
    const api = host.service<CreaturesTrainersApi>('creatures.trainers')!;
    const own = rig.world.createEntity();
    rig.world.addComponent(own, new TrainerTeamComponent('ace', [{ species: 'embercub', level: 3 }]));
    const fromDb = rig.world.createEntity();
    rig.world.addComponent(fromDb, new TrainerTeamComponent('ace', []));
    expect(api.teamOf(own)).toEqual({ trainer: 'ace', team: [{ species: 'embercub', level: 3 }] });
    expect(api.teamOf(fromDb)).toEqual({ trainer: 'ace', team: [{ species: 'sproutle', level: 9 }] });
    expect(api.teamOf(rig.world.createEntity())).toBeUndefined();
  });
});
