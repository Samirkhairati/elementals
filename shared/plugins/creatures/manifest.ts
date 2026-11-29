// The Creatures plugin: monster taming. This is the data side the editor and the game share (its runtime is
// game/src/plugins/creatures): the database tables (elements, species, moves, trainers), the player's party with Give
// Creature / Heal Party and the Party has condition, battles (Start Battle, the battle model in ./battle.ts, a hook a
// script can decide them with) and the Trainer prefab. Pure.

import { definePlugin, num, opts, recordLabel, str } from '../sdk.ts';
import { trainerPrefab } from './prefabs.ts';

export const CREATURES = 'creatures';

/** Collection keys (`<pluginId>.<collectionId>`), what `record` fields point at. */
export const CREATURE_COLLECTIONS = {
  elements: 'creatures.elements',
  species: 'creatures.species',
  moves: 'creatures.moves',
  trainers: 'creatures.trainers',
} as const;

/** Node type kinds the plugin adds to the scene tree. */
export const CREATURE_COMPONENTS = { trainerTeam: 'creatures.trainerTeam' } as const;
/** The hooks scripts can implement (types: ./scriptApi.ts). */
export const CREATURE_HOOKS = { giveLevel: 'creatures.giveLevel', creatureGiven: 'creatures.creatureGiven', battle: 'creatures.battle' } as const;
/** The scene the plugin plays a battle in. */
export const BATTLE_SCENE = 'creatures:battle';
/** The map layers the plugin adds. */
export const CREATURE_LAYERS = { encounters: 'creatures.encounters' } as const;

const LEVEL = { kind: 'number', min: 1, max: 100, step: 1 } as const;

export const creaturesManifest = definePlugin({
  id: CREATURES,
  name: 'Creatures',
  version: '0.1.0',
  description: 'Monster taming: creature species, elements and moves in the database, the player\'s party, battles with trainers and wild creatures.',
  icon: 'Bug',
  enabledByDefault: true,
  categories: [{ id: CREATURES, label: 'Creatures' }],

  settings: [
    { key: 'partySize', kind: 'number', label: 'Party size', info: 'How many creatures the player can carry. A creature given while the party is full is sent to storage.', default: 6, min: 1, max: 12, step: 1, unit: 'creatures' },
    { key: 'levelCap', kind: 'number', label: 'Highest level', info: 'The level creatures stop growing at.', default: 100, min: 1, max: 100, step: 1 },
    { key: 'wildEncounters', kind: 'toggle', label: 'Wild encounters', info: 'Walking through an encounter area can start a battle with a wild creature (planned: needs battles).', default: true },
    {
      key: 'levelRule',
      kind: 'pick',
      pick: 'script',
      hook: CREATURE_HOOKS.giveLevel,
      label: 'Level rule',
      info: 'A script that decides the level of every creature given (its hook "creatures.giveLevel"). None = every running script with that hook is asked, and the level of the command is kept when none answers.',
      default: '',
    },
    {
      key: 'battleRule',
      kind: 'pick',
      pick: 'script',
      hook: CREATURE_HOOKS.battle,
      label: 'Battle rule',
      info: 'A script that decides battles instead of the battle scene (its hook "creatures.battle", answering "won" or "lost"). None = every running script with that hook is asked; when none answers, the battle is played.',
      default: '',
    },
  ],

  hooks: [
    { id: CREATURE_HOOKS.giveLevel, label: 'Level of a given creature', description: 'Gets { species, level } and returns the level to give it at (or nothing to keep it).', mode: 'first' },
    { id: CREATURE_HOOKS.creatureGiven, label: 'A creature was given', description: 'Gets { creature, to }: the creature and where it went (party or storage).', mode: 'all' },
    { id: CREATURE_HOOKS.battle, label: 'Decide a battle', description: 'Gets { kind, trainer, foes, party } before a battle and returns "won" or "lost" to decide it (or nothing to play it).', mode: 'first' },
  ],

  collections: [
    {
      id: 'elements',
      label: 'Elements',
      singular: 'Element',
      icon: 'Flame',
      info: 'The elemental types of creatures and moves (fire, water ...). A move is strong or weak against a creature by its element.',
      fields: [
        { key: 'color', label: 'Colour', kind: 'color', help: 'Badge colour in menus.' },
        { key: 'strongAgainst', label: 'Strong against', kind: 'record', collection: CREATURE_COLLECTIONS.elements, multiple: true, help: 'Moves of this element do double damage to creatures of these.' },
        { key: 'weakAgainst', label: 'Weak against', kind: 'record', collection: CREATURE_COLLECTIONS.elements, multiple: true, help: 'Moves of this element do half damage to creatures of these.' },
      ],
      defaults: { color: '#888888', strongAgainst: [], weakAgainst: [] },
    },
    {
      id: 'species',
      label: 'Species',
      icon: 'Bug',
      info: 'Every kind of creature: its elements, base stats, sprite and the moves it learns.',
      fields: [
        { key: 'description', label: 'Description', kind: 'textarea', placeholder: 'Shown in the creature index' },
        { key: 'elements', label: 'Elements', kind: 'record', collection: CREATURE_COLLECTIONS.elements, multiple: true },
        { key: 'sprite', label: 'Sprite', kind: 'character', help: 'How it looks in battle and when it follows the player.' },
        { key: 'hp', label: 'Base HP', kind: 'number', min: 1, max: 255, step: 1 },
        { key: 'attack', label: 'Base attack', kind: 'number', min: 1, max: 255, step: 1 },
        { key: 'defense', label: 'Base defense', kind: 'number', min: 1, max: 255, step: 1 },
        { key: 'speed', label: 'Base speed', kind: 'number', min: 1, max: 255, step: 1 },
        { key: 'catchRate', label: 'Catch rate', kind: 'number', min: 1, max: 255, step: 1, help: 'Higher is easier to catch (1-255).' },
        {
          key: 'learnset',
          label: 'Learns',
          kind: 'list',
          help: 'The moves it learns and at which level.',
          fields: [
            { key: 'move', label: 'Move', kind: 'record', collection: CREATURE_COLLECTIONS.moves },
            { key: 'level', label: 'Level', ...LEVEL },
          ],
        },
        { key: 'evolvesInto', label: 'Evolves into', kind: 'record', collection: CREATURE_COLLECTIONS.species },
        { key: 'evolveLevel', label: 'Evolves at level', ...LEVEL },
      ],
      defaults: { description: '', elements: [], sprite: '', hp: 45, attack: 45, defense: 45, speed: 45, catchRate: 120, learnset: [], evolvesInto: '', evolveLevel: 16 },
    },
    {
      id: 'moves',
      label: 'Moves',
      singular: 'Move',
      icon: 'Zap',
      info: 'What creatures do in battle.',
      fields: [
        { key: 'element', label: 'Element', kind: 'record', collection: CREATURE_COLLECTIONS.elements },
        { key: 'category', label: 'Category', kind: 'select', options: opts(['physical', 'Physical'], ['special', 'Special'], ['status', 'Status']) },
        { key: 'power', label: 'Power', kind: 'number', min: 0, max: 250, step: 1, help: '0 for moves that do no damage.' },
        { key: 'accuracy', label: 'Accuracy', kind: 'number', min: 1, max: 100, step: 1, unit: '%' },
        { key: 'uses', label: 'Uses', kind: 'number', min: 1, max: 64, step: 1, help: 'How many times it can be used before resting.' },
        { key: 'description', label: 'Description', kind: 'textarea' },
      ],
      defaults: { element: '', category: 'physical', power: 40, accuracy: 100, uses: 20, description: '' },
    },
    {
      id: 'trainers',
      label: 'Trainers',
      singular: 'Trainer',
      icon: 'Swords',
      info: 'People the player battles: their sprite, their team and what they say.',
      fields: [
        { key: 'sprite', label: 'Sprite', kind: 'character' },
        {
          key: 'team',
          label: 'Team',
          kind: 'list',
          fields: [
            { key: 'species', label: 'Species', kind: 'record', collection: CREATURE_COLLECTIONS.species },
            { key: 'level', label: 'Level', ...LEVEL },
          ],
        },
        { key: 'reward', label: 'Prize money', kind: 'number', min: 0, max: 99999, step: 1 },
        { key: 'defeatText', label: 'Says when beaten', kind: 'textarea' },
      ],
      defaults: { sprite: '', team: [], reward: 100, defeatText: '' },
    },
  ],

  components: [
    {
      kind: CREATURE_COMPONENTS.trainerTeam,
      label: 'Trainer Team',
      description: 'The creatures this character battles with: pick a trainer of the database, or list the team here',
      icon: 'swords',
      accent: '#f59e0b',
      props: [
        { key: 'trainer', label: 'Trainer', kind: 'record', collection: CREATURE_COLLECTIONS.trainers, help: 'A trainer of the database: its team, prize money and what it says when beaten.' },
        {
          key: 'team',
          label: 'Team',
          kind: 'list',
          help: 'Leave empty to battle with the trainer\'s own team; a list here replaces it (a different team for this one character).',
          fields: [
            { key: 'species', label: 'Species', kind: 'record', collection: CREATURE_COLLECTIONS.species },
            { key: 'level', label: 'Level', ...LEVEL },
          ],
        },
      ],
      defaults: { trainer: '', team: [] },
    },
  ],

  layers: [
    {
      kind: CREATURE_LAYERS.encounters,
      label: 'Encounters',
      description: 'Where wild creatures can appear: paint the tiles (one per map)',
      icon: 'leaf',
      accent: '#4ade80',
    },
  ],

  prefabs: (kit) => [trainerPrefab(kit)],

  commands: [
    {
      type: 'creatures.giveCreature',
      label: 'Give Creature',
      category: CREATURES,
      description: 'Add a creature to the player\'s party (to storage when the party is full).',
      icon: 'bug',
      params: [
        { key: 'species', label: 'Species', kind: 'record', collection: CREATURE_COLLECTIONS.species, required: true },
        { key: 'level', label: 'Level', ...LEVEL },
        { key: 'nickname', label: 'Nickname', kind: 'text', placeholder: 'Optional; the species name otherwise' },
      ],
      defaultParams: { species: '', level: 5, nickname: '' },
      status: 'implemented',
      summarize: (p, ctx) => `Give ${recordLabel(ctx, CREATURE_COLLECTIONS.species, p.species)} Lv.${num(p.level, 5)}${str(p.nickname) ? ` "${str(p.nickname)}"` : ''}`,
    },
    {
      type: 'creatures.healParty',
      label: 'Heal Party',
      category: CREATURES,
      description: 'Fully restore the player\'s party.',
      icon: 'heart-pulse',
      params: [],
      defaultParams: {},
      status: 'implemented',
      summarize: () => 'Heal party',
    },
    {
      type: 'creatures.startBattle',
      label: 'Start Battle',
      category: CREATURES,
      description: 'Battle a trainer or a wild creature; the event goes on along Won or Lost.',
      icon: 'swords',
      params: [
        { key: 'kind', label: 'Against', kind: 'select', options: opts(['trainer', 'A trainer'], ['wild', 'A wild creature']) },
        { key: 'trainer', label: 'Trainer', kind: 'record', collection: CREATURE_COLLECTIONS.trainers, visibleWhen: { key: 'kind', in: ['trainer'] }, help: 'Empty: the Trainer Team component of the character that runs this event.' },
        { key: 'species', label: 'Species', kind: 'record', collection: CREATURE_COLLECTIONS.species, visibleWhen: { key: 'kind', in: ['wild'] }, help: 'Empty: the wild creature of the encounter that started this event (On Wild Encounter).' },
        { key: 'level', label: 'Level', ...LEVEL, visibleWhen: { key: 'kind', in: ['wild'] }, help: 'With an empty species, the level of the encounter.' },
        { key: 'sayDefeat', label: 'Say the defeat text', kind: 'boolean', visibleWhen: { key: 'kind', in: ['trainer'] }, help: 'Won: the trainer says its "Says when beaten" text (from the database) before the Won path.' },
        { key: 'canLose', label: 'Game goes on when lost', kind: 'boolean', help: 'Off: losing heals the party and takes the player back to the last Heal Party spot (the event ends). On: the event takes its Lost path.' },
      ],
      defaultParams: { kind: 'trainer', trainer: '', species: '', level: 5, sayDefeat: true, canLose: false },
      branches: [
        { id: 'won', label: 'Won' },
        { id: 'lost', label: 'Lost' },
      ],
      yields: true,
      status: 'implemented',
      summarize: (p, ctx) =>
        p.kind === 'wild'
          ? str(p.species)
            ? `Battle wild ${recordLabel(ctx, CREATURE_COLLECTIONS.species, p.species)} Lv.${num(p.level, 5)}`
            : 'Battle the wild creature of the encounter'
          : str(p.trainer)
            ? `Battle trainer ${recordLabel(ctx, CREATURE_COLLECTIONS.trainers, p.trainer)}`
            : 'Battle this trainer (its Trainer Team)',
    },
  ],

  conditions: [
    {
      kind: 'creatures.partyHas',
      label: 'Party has',
      description: 'The player\'s party holds a creature of a species (any species when none is picked)',
      params: [
        { key: 'species', label: 'Species', kind: 'record', collection: CREATURE_COLLECTIONS.species },
        { key: 'count', label: 'At least', kind: 'number', min: 1, max: 12, step: 1 },
      ],
      defaultParams: { species: '', count: 1 },
      describe: (p, ctx) => `Party has ${num(p.count, 1)}× ${str(p.species) ? recordLabel(ctx, CREATURE_COLLECTIONS.species, p.species) : 'any creature'}`,
    },
  ],
});
