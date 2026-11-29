// What the Creatures plugin gives scripts: `this.game.plugin('creatures')` (CreaturesScriptApi) and the hooks a script can
// implement (CreaturesHooks, in a script's `hooks`). Types only; the game side is game/src/plugins/creatures. Pure.

/** A creature the player owns, as scripts see it (a copy: change it through the API). */
export interface CreatureInfo {
  readonly uid: string;
  /** Species id (a record of `creatures.species`). */
  readonly species: string;
  /** '' = called by its species name. */
  readonly nickname: string;
  readonly level: number;
  readonly hp: number;
  readonly maxHp: number;
}

/** `this.game.plugin('creatures')`. */
export interface CreaturesScriptApi {
  /** The party, in order. */
  party(): CreatureInfo[];
  /** The creatures in storage (given while the party was full). */
  storage(): CreatureInfo[];
  /**
   * Gives the player a creature (as the Give Creature command does: the `creatures.giveLevel` hook may change the level, then
   * `creatures.creatureGiven` is sent). Resolves with it, or null when there is no such species.
   */
  give(species: string, level?: number, nickname?: string): Promise<CreatureInfo | null>;
  /** Every party member back to full HP. */
  heal(): void;
  /** Party members of a species ('' or nothing = any). */
  count(species?: string): number;
}

/** The hooks of the Creatures plugin, by id: what a script's hook gets and returns. */
export interface CreaturesHooks {
  /**
   * The level a creature is given at (Give Creature, `give`): return a level, or nothing to keep `level`. Only the script
   * picked in the plugin's Level rule setting is asked when one is picked.
   */
  'creatures.giveLevel': { input: { species: string; level: number }; output: number | undefined };
  /** A creature was given: it went to the party or (full) to storage. Every script that has it hears it. */
  'creatures.creatureGiven': { input: { creature: CreatureInfo; to: 'party' | 'storage' }; output: void };
  /**
   * A battle is about to start (Start Battle): return 'won' or 'lost' to decide it without the battle scene, or nothing to
   * play it. Only the script picked in the plugin's Battle rule setting is asked when one is picked.
   */
  'creatures.battle': {
    input: { kind: 'trainer' | 'wild'; trainer: string; foes: Array<{ species: string; level: number }>; party: CreatureInfo[] };
    output: 'won' | 'lost' | undefined;
  };
}
