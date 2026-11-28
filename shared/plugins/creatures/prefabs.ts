// The ready-made entities the Creatures plugin adds to the built-in prefabs (`prefabs` in its manifest). Built when asked
// for with the helpers of `kit`, never when the module loads: the command catalog imports the manifest.

import type { Prefab } from '../../engine/types.ts';
import type { PrefabKit } from '../types.ts';

/** A trainer who spots the player, walks up and battles; beaten (self switch A) they only talk. */
export function trainerPrefab({ builder, alsoOn, defaultComponent, selfSwitchRef, deterministicId }: PrefabKit): Prefab {
  const { cmd, state } = builder('trainer');
  return {
    id: 'creatures.trainer',
    name: 'Trainer',
    description: 'A trainer who spots the player (Sight, 4 tiles ahead): "!", walks up and challenges them to a battle; talking to them does the same. Beaten, they only talk.',
    icon: 'swords',
    components: {
      Transform: defaultComponent('Transform', { depth: 20 }),
      Sprite: defaultComponent('Sprite', { asset: 'characters/player', facing: 'down' }),
      Collider: defaultComponent('Collider'),
      Area: defaultComponent('Area'),
      Movement: defaultComponent('Movement', { controller: 'none', speed: 120 }),
      Sight: defaultComponent('Sight', { range: 4 }),
      Event: {
        states: [
          alsoOn(state('Challenge', [
            cmd('emote', { target: 'self', emote: '!', ms: 800, wait: true }),
            cmd('approach', { target: 'self', other: 'other' }),
            cmd('showText', { text: 'Let\'s battle!' }),
            cmd('creatures.startBattle', { kind: 'trainer', trainer: '' }),
            cmd('setVar', { ref: selfSwitchRef('A'), op: 'set', operand: 'const', value: true }),
          ]), 'onSpotted', deterministicId('prefab/trainer/spotted')),
          state('Defeated', [cmd('showText', { text: 'You beat me fair and square.' })], {
            conditions: [{ kind: 'var', ref: selfSwitchRef('A'), op: '==', value: true }],
          }),
        ],
      },
      // The team it battles with (the plugin's component): a trainer of the database, or a team listed here.
      ...({ 'creatures.trainerTeam': { trainer: '', team: [] } } as Prefab['components']),
    },
    groups: ['trainer'],
  };
}
