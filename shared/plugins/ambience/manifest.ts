// The Ambience plugin: an example plugin that uses the extension points the Creatures plugin does not need (docs/plugins.md
// "Ambience"): a day cycle run by a script autoload it ships (`ambience:daycycle`), its event nodes On Nightfall / On Daybreak,
// a condition, a command, a Database table the scripts read as a resource (Moods), a node script (`ambience:lantern`), a
// movement controller (Skittish) and a node type (Fireflies). Its game part is game/src/plugins/ambience. Pure.

import { definePlugin } from '../sdk.ts';

export const AMBIENCE = 'ambience';

export const AMBIENCE_COLLECTIONS = { moods: 'ambience.moods' } as const;
export const AMBIENCE_EVENTS = { nightfall: 'ambience.onNightfall', daybreak: 'ambience.onDaybreak' } as const;

const BLOCKS = { key: 'blocks', label: 'Lock the player', kind: 'boolean', help: 'On: a cutscene: the player cannot move while it runs. Off: it runs in the background.' } as const;
const PRIORITY = { key: 'priority', label: 'Priority', kind: 'number', step: 1, help: 'When several start at once, the highest priority runs first.' } as const;

export const ambienceManifest = definePlugin({
  id: AMBIENCE,
  name: 'Ambience',
  version: '0.1.0',
  description: 'An example plugin: a day cycle with nightfall and daybreak events, moods, glowing lanterns, fireflies and skittish animals. It shows every kind of thing a plugin can add.',
  icon: 'Sparkles',
  categories: [{ id: AMBIENCE, label: 'Ambience' }],

  settings: [
    { key: 'dayLength', kind: 'number', label: 'Day length', info: 'Seconds of a whole day: half of it is day, half night. The Day cycle autoload switches between them.', default: 40, min: 4, max: 3600, step: 1, unit: 's' },
    { key: 'startAtNight', kind: 'toggle', label: 'Start at night', info: 'The game starts in the night half of the day.', default: false },
    {
      key: 'dayLook',
      kind: 'pick',
      pick: 'lookProfile',
      label: 'Day look',
      none: 'Leave the looks alone',
      info: 'The colour profile (Look panel, project/looks.json) every look fades to when day breaks. None = day and night do not change the looks.',
      default: '',
    },
    {
      key: 'nightLook',
      kind: 'pick',
      pick: 'lookProfile',
      label: 'Night look',
      none: 'Leave the looks alone',
      info: 'The colour profile every look fades to when night falls (and at the start, when the game starts at night).',
      default: '',
    },
    { key: 'lookFade', kind: 'number', label: 'Look fade', info: 'How long the looks take to fade from day to night and back.', default: 3000, min: 0, max: 60000, step: 100, unit: 'ms' },
  ],

  collections: [
    {
      id: 'moods',
      label: 'Moods',
      singular: 'Mood',
      icon: 'CloudSun',
      group: 'world',
      info: 'What the day cycle says when night falls or day breaks, one after the other. Scripts read the table as a resource: this.game.resources("ambience.moods").',
      fields: [
        { key: 'time', label: 'When', kind: 'select', options: [{ value: 'night', label: 'At nightfall' }, { value: 'day', label: 'At daybreak' }] },
        { key: 'text', label: 'Says', kind: 'text', placeholder: 'The crickets start up.' },
        { key: 'color', label: 'Colour', kind: 'color', help: 'The colour of the fireflies while this mood lasts (night moods).' },
      ],
      defaults: { time: 'night', text: '', color: '#fde047' },
    },
  ],

  controllers: [
    {
      id: 'ambience.skittish',
      label: 'Skittish',
      description: 'Runs a few tiles away when the player comes near, then rests (a rabbit, a bird)',
      icon: 'rabbit',
      props: [
        { key: 'range', label: 'Notices at', kind: 'number', min: 1, max: 12, step: 1, unit: 'tiles', help: 'It runs when the player is this near (in tiles, diagonals count as one).' },
        { key: 'distance', label: 'Runs', kind: 'number', min: 1, max: 12, step: 1, unit: 'tiles', help: 'How many tiles it runs each time.' },
        { key: 'rest', label: 'Rests', kind: 'number', min: 0, max: 60000, step: 100, unit: 'ms', help: 'How long it waits before it can run again.' },
      ],
      defaults: { range: 2, distance: 3, rest: 600 },
      help: 'Away from the player first, along the longer of the two distances; sideways when that is blocked, never towards the player first. It walks at the Movement speed and stops at walls and bodies.',
    },
  ],

  nodeTypes: [
    {
      kind: 'ambience.fireflies',
      label: 'Fireflies',
      description: 'A swarm of glowing fireflies drifting inside its box',
      icon: 'sparkles',
      accent: '#fde68a',
      props: [
        { key: 'count', label: 'Count', kind: 'number', min: 1, max: 60, step: 1, help: 'How many fireflies drift in the box.' },
        { key: 'color', label: 'Colour', kind: 'color', help: 'The colour of their glow.' },
        { key: 'speed', label: 'Speed', kind: 'number', min: 1, max: 200, step: 1, unit: 'px/s', help: 'How fast they drift.' },
        { key: 'nightOnly', label: 'Only at night', kind: 'boolean', help: 'Shown only while it is night (the day cycle); else always.' },
      ],
      defaults: { count: 10, color: '#fde68a', speed: 18, nightOnly: true },
      size: { width: 4, height: 3 },
      help: 'Its box (in pixels, bottom-centred on its anchor) is where they drift; they draw above the map. Inside an entity it travels with it.',
    },
  ],

  autoloads: [{ name: 'ambience.daycycle', script: 'daycycle', description: 'Switches between day and night every half Day length and says the next mood.' }],

  commands: [
    {
      type: AMBIENCE_EVENTS.nightfall,
      label: 'On Nightfall',
      category: 'when',
      entry: true,
      status: 'implemented',
      description: 'Night falls (the Day cycle, the Set Night command or a script). For lamps that light up, owls that come out.',
      icon: 'moon',
      params: [BLOCKS, PRIORITY],
      defaultParams: { blocks: false, priority: 0 },
      summarize: () => 'Night falls',
    },
    {
      type: AMBIENCE_EVENTS.daybreak,
      label: 'On Daybreak',
      category: 'when',
      entry: true,
      status: 'implemented',
      description: 'Day breaks (the Day cycle, the Set Night command or a script).',
      icon: 'sunrise',
      params: [BLOCKS, PRIORITY],
      defaultParams: { blocks: false, priority: 0 },
      summarize: () => 'Day breaks',
    },
    {
      type: 'ambience.setNight',
      label: 'Set Night',
      category: AMBIENCE,
      description: 'Make it night or day now (On Nightfall / On Daybreak start when it changes).',
      icon: 'moon-star',
      params: [{ key: 'night', label: 'Night', kind: 'boolean', help: 'On: night. Off: day.' }],
      defaultParams: { night: true },
      status: 'implemented',
      summarize: (p) => (p.night === false ? 'Make it day' : 'Make it night'),
    },
  ],

  conditions: [
    {
      kind: 'ambience.isNight',
      label: 'Is night',
      description: 'It is night (the Ambience day cycle)',
      params: [{ key: 'night', label: 'Night', kind: 'boolean', help: 'On: holds at night. Off: holds by day.' }],
      defaultParams: { night: true },
      describe: (p) => (p.night === false ? 'It is day' : 'It is night'),
    },
  ],
});
