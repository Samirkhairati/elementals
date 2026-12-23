// A plugin for tests only (no project can switch it on: it is not in INSTALLED_PLUGINS). It has one small piece of each
// extension point the Creatures plugin does not use: a script autoload, a node script, a movement controller, a node type,
// plain event nodes, a condition and a setting. Tests swap the registries for the ones in ./installed.ts. Pure.

import type { CommandDef } from '../../engine/types.ts';
import { definePlugin } from '../sdk.ts';

export const TESTING = 'testing';

const BLOCKS = { key: 'blocks', label: 'Lock the player', kind: 'boolean' } as const;
const PRIORITY = { key: 'priority', label: 'Priority', kind: 'number', step: 1 } as const;
const entry = (type: string, label: string): CommandDef => ({ type, label, category: 'when', entry: true, status: 'implemented', description: label, icon: 'zap', params: [BLOCKS, PRIORITY], defaultParams: { blocks: false, priority: 0 }, summarize: () => label });

export const testingManifest = definePlugin({
  id: TESTING,
  name: 'Testing',
  version: '1.0.0',
  description: 'For tests only.',
  icon: 'Sparkles',
  categories: [{ id: TESTING, label: 'Testing' }],
  settings: [{ key: 'startOn', kind: 'toggle', label: 'Start on', info: 'Whether it starts switched on.', default: false }],
  collections: [
    {
      id: 'notes',
      label: 'Notes',
      singular: 'Note',
      icon: 'CloudSun',
      group: 'world',
      info: 'Records the scripts read as a resource.',
      fields: [{ key: 'text', label: 'Says', kind: 'text' }],
      defaults: { text: '' },
    },
  ],
  controllers: [
    {
      id: 'testing.runner',
      label: 'Runner',
      description: 'Runs to the right',
      icon: 'rabbit',
      props: [
        { key: 'range', label: 'Notices at', kind: 'number', min: 1, max: 12, step: 1 },
        { key: 'distance', label: 'Runs', kind: 'number', min: 1, max: 12, step: 1 },
        { key: 'rest', label: 'Rests', kind: 'number', min: 0, max: 60000, step: 100 },
      ],
      defaults: { range: 2, distance: 3, rest: 600 },
    },
  ],
  nodeTypes: [
    {
      kind: 'testing.sparks',
      label: 'Sparks',
      description: 'A row of dots',
      icon: 'sparkles',
      accent: '#fde68a',
      props: [
        { key: 'count', label: 'Count', kind: 'number', min: 1, max: 60, step: 1 },
        { key: 'color', label: 'Colour', kind: 'color' },
        { key: 'speed', label: 'Speed', kind: 'number', min: 1, max: 200, step: 1 },
        { key: 'always', label: 'Always', kind: 'boolean' },
      ],
      defaults: { count: 10, color: '#fde68a', speed: 18, always: true },
      size: { width: 4, height: 3 },
      help: 'Its box is where they are drawn.',
    },
  ],
  autoloads: [{ name: 'testing.ticker', script: 'ticker', description: 'Counts.' }],
  commands: [
    entry('testing.onStart', 'On Start'),
    entry('testing.onStop', 'On Stop'),
    {
      type: 'testing.setOn',
      label: 'Set On',
      category: TESTING,
      description: 'Switches it on or off.',
      icon: 'zap',
      params: [{ key: 'on', label: 'On', kind: 'boolean' }],
      defaultParams: { on: true },
      status: 'implemented',
      summarize: (p) => (p.on === false ? 'Off' : 'On'),
    },
  ],
  conditions: [
    {
      kind: 'testing.isOn',
      label: 'Is on',
      description: 'It is switched on',
      params: [{ key: 'on', label: 'On', kind: 'boolean' }],
      defaultParams: { on: true },
      describe: (p) => (p.on === false ? 'It is off' : 'It is on'),
    },
  ],
});
