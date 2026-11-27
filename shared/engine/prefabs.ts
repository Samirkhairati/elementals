// Ready-made entities for the editor's "add entity" menu. Everything here uses real catalog commands
// and passes validateEntity without errors (unset references such as a warp destination are warnings).
//
// Sprite asset ids used (they only render if the project provides them; otherwise the entity is
// simply invisible until the author picks a sprite): characters/player, objects/sign, objects/chest,
// objects/item-ball. The chest asset is expected to have frame 0 = closed and frame 1 = open.

import type { Command, Condition, EngineEntity, EntityComponents, EventState, EventTrigger, StateAppearance, Prefab } from './types.ts';
import { cloneEntity, createDefaultComponent } from './components.ts';
import { createCommand } from './commands.ts';
import { commandsToGraph } from './graph.ts';
import { EVENT_NODE_DEFS, triggerToEventNode } from './eventNodes.ts';
import { newId, deterministicId } from './ids.ts';
import { cloneJson } from './util.ts';
import { selfSwitchRef } from './variables.ts';

function builder(prefabId: string) {
  let n = 0;
  const idFn = () => deterministicId(`prefab/${prefabId}/${++n}`);
  const cmd = (type: string, params?: Record<string, unknown>): Command => createCommand(type, params, idFn);
  const state = (
    name: string,
    commands: Command[],
    extra: { conditions?: Condition[]; trigger?: EventTrigger; solid?: boolean | null; appearance?: StateAppearance; bump?: boolean } = {},
  ): EventState =>
    // Written the old way (one trigger per state) and turned into an event node, as the migration does.
    triggerToEventNode(
      {
        id: idFn(),
        name,
        conditions: extra.conditions ?? [],
        trigger: extra.trigger ?? 'interact',
        blocks: true,
        graph: commandsToGraph(commands, idFn),
        faceOnInteract: true,
        solid: extra.solid ?? null,
        appearance: extra.appearance ?? {},
      },
      // `bump`: a walk-into door also starts On Bump (its StaticBody stops the player before it can step in).
      { solid: extra.bump === true },
    ) as EventState;
  return { cmd, state };
}

function buildNpc(): Prefab {
  const { cmd, state } = builder('npc');
  return {
    id: 'npc',
    name: 'NPC',
    description: 'A character who says something when spoken to. Add wandering in the Movement component.',
    icon: 'user',
    components: {
      Transform: createDefaultComponent('Transform', { depth: 20 }),
      Sprite: createDefaultComponent('Sprite', { asset: 'characters/player', facing: 'down' }),
      Collider: createDefaultComponent('Collider'),
      Area: createDefaultComponent('Area'),
      Movement: createDefaultComponent('Movement', { controller: 'none', speed: 80 }),
      Event: { states: [state('State 1', [cmd('showText', { text: 'Hello traveler!' })])] },
    },
    groups: ['npc'],
  };
}

function buildSign(): Prefab {
  const { cmd, state } = builder('sign');
  return {
    id: 'sign',
    name: 'Sign',
    description: 'A readable sign.',
    icon: 'signpost',
    components: {
      Transform: createDefaultComponent('Transform', { depth: 10 }),
      Sprite: createDefaultComponent('Sprite', { asset: 'objects/sign' }),
      Collider: createDefaultComponent('Collider'),
      Area: createDefaultComponent('Area'),
      Event: { states: [state('State 1', [cmd('showText', { text: 'The ancient sign is faded...' })])] },
    },
    groups: ['sign'],
  };
}

function buildChest(): Prefab {
  const { cmd, state } = builder('chest');
  return {
    id: 'chest',
    name: 'Chest',
    description: 'A chest that can be opened once (state 2 uses self switch A).',
    icon: 'package',
    components: {
      Transform: createDefaultComponent('Transform', { depth: 10 }),
      Sprite: createDefaultComponent('Sprite', { asset: 'objects/chest', frame: 0 }),
      Collider: createDefaultComponent('Collider'),
      Area: createDefaultComponent('Area'),
      Event: {
        states: [
          state('Closed', [cmd('showText', { text: 'You found a potion!' }), cmd('setVar', { ref: selfSwitchRef('A'), op: 'set', operand: 'const', value: true })]),
          state('Open', [cmd('showText', { text: 'The chest is empty.' })], {
            conditions: [{ kind: 'var', ref: selfSwitchRef('A'), op: '==', value: true }],
            appearance: { frame: 1 },
          }),
        ],
      },
    },
    groups: ['chest'],
  };
}

function buildDoor(): Prefab {
  const { cmd, state } = builder('door');
  return {
    id: 'door',
    name: 'Door / Warp',
    description: 'Walk onto it to be taken to another map. Pick the destination in the warp command.',
    icon: 'door-open',
    components: {
      Transform: createDefaultComponent('Transform', { depth: 5 }),
      Area: createDefaultComponent('Area'),
      Event: { states: [state('State 1', [cmd('warp')], { trigger: 'playerEnter' })] },
    },
    groups: ['warp'],
  };
}

function buildBuildingDoor(): Prefab {
  const { cmd, state } = builder('building-door');
  return {
    id: 'building-door',
    name: 'Building Door',
    description: 'A solid door: walking into it plays its "open" animation and takes the player to another map. Pick the destination in the warp command.',
    icon: 'door-closed',
    components: {
      Transform: createDefaultComponent('Transform', { depth: 5 }),
      Sprite: createDefaultComponent('Sprite', { asset: 'objects/door' }),
      Collider: createDefaultComponent('Collider'),
      Area: createDefaultComponent('Area'),
      Event: {
        states: [
          state('State 1', [cmd('playAnimation', { target: 'self', animation: 'open', wait: true, then: 'hold' }), cmd('warp', { fade: true, facing: 'up' })], {
            trigger: 'playerEnter',
            bump: true,
          }),
        ],
      },
    },
    groups: ['warp'],
  };
}

function buildTrigger(): Prefab {
  const { state } = builder('trigger');
  return {
    id: 'trigger',
    name: 'Trigger Zone',
    description: 'An invisible, non-solid area that runs commands when the player walks into it.',
    icon: 'square-dashed',
    components: {
      Transform: createDefaultComponent('Transform', { depth: 5 }),
      Area: createDefaultComponent('Area'),
      Event: { states: [state('State 1', [], { trigger: 'playerEnter' })] },
    },
    groups: ['trigger'],
  };
}

function buildItemBall(): Prefab {
  const { cmd, state } = builder('item-ball');
  return {
    id: 'item-ball',
    name: 'Item Ball',
    description: 'An item lying on the ground; picking it up hides it for good (self switch A).',
    icon: 'circle-dot',
    components: {
      Transform: createDefaultComponent('Transform', { depth: 10 }),
      Sprite: createDefaultComponent('Sprite', { asset: 'objects/item-ball' }),
      Collider: createDefaultComponent('Collider'),
      Area: createDefaultComponent('Area'),
      Event: {
        states: [
          state('Pick up', [
            cmd('giveItem', { item: 'potion', qty: 1 }),
            cmd('showText', { text: 'You found a Potion!' }),
            cmd('setVar', { ref: selfSwitchRef('A'), op: 'set', operand: 'const', value: true }),
          ]),
          state('Taken', [], {
            conditions: [{ kind: 'var', ref: selfSwitchRef('A'), op: '==', value: true }],
            solid: false,
            appearance: { visible: false },
          }),
        ],
      },
    },
    groups: ['item'],
  };
}

/** Adds an event node of `type` that starts the same commands as the state's first event node (wired below it). */
function alsoOn(state: EventState, type: string, id: string): EventState {
  const first = state.graph.nodes[0];
  const node = { id, type, params: cloneJson(EVENT_NODE_DEFS[type]?.defaultParams ?? {}), out: cloneJson(first?.out ?? {}), x: first?.x ?? 0, y: (first?.y ?? 0) + 140 };
  return { ...state, graph: { ...state.graph, nodes: [...state.graph.nodes, node] } };
}

function buildTrainer(): Prefab {
  const { cmd, state } = builder('trainer');
  return {
    id: 'trainer',
    name: 'Trainer',
    description: 'A trainer who spots the player (Sight, 4 tiles ahead): "!", walks up and challenges them to a battle (Creatures plugin); talking to them does the same. Beaten, they only talk.',
    icon: 'swords',
    components: {
      Transform: createDefaultComponent('Transform', { depth: 20 }),
      Sprite: createDefaultComponent('Sprite', { asset: 'characters/player', facing: 'down' }),
      Collider: createDefaultComponent('Collider'),
      Area: createDefaultComponent('Area'),
      Movement: createDefaultComponent('Movement', { controller: 'none', speed: 120 }),
      Sight: createDefaultComponent('Sight', { range: 4 }),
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
    },
    groups: ['trainer'],
  };
}

export const PREFABS: Prefab[] = [buildNpc(), buildSign(), buildChest(), buildDoor(), buildBuildingDoor(), buildTrigger(), buildItemBall(), buildTrainer()];

export function getPrefab(id: string): Prefab | undefined {
  return PREFABS.find((p) => p.id === id);
}

export interface InstantiateOptions {
  /** Anchor position in pixels (see TransformProps). */
  x: number;
  y: number;
  name?: string;
  folder?: string | null;
  /** Entity id; a fresh one when omitted. */
  id?: string;
}

/** Builds an entity from a prefab: deep copy, fresh ids for the entity, event states and commands, Transform set. */
export function instantiatePrefab(prefab: Prefab, options: InstantiateOptions): EngineEntity {
  const entity = cloneEntity(
    {
      id: options.id ?? newId(),
      name: options.name ?? prefab.name,
      x: options.x,
      y: options.y,
      visible: true,
      folder: options.folder ?? null,
      ...(prefab.groups && prefab.groups.length > 0 ? { groups: [...prefab.groups] } : {}),
      components: cloneJson(prefab.components) as EntityComponents,
    } satisfies EngineEntity,
    true,
  );
  if (options.id) entity.id = options.id;
  const transform = entity.components.Transform ?? createDefaultComponent('Transform');
  entity.components.Transform = { ...transform, x: options.x, y: options.y };
  return entity;
}
