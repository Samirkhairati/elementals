// The game side of the Creatures plugin (manifest: shared/plugins/creatures/manifest.ts). Today: the party, Give
// Creature, Heal Party and the "Party has" condition, the scripts' API (`game.plugin('creatures')`) and two hooks scripts
// answer (`creatures.giveLevel`, `creatures.creatureGiven`; shared/plugins/creatures/scriptApi.ts). Battles, catching and wild encounters come next and plug in
// here: a battle is a scene added with `ctx.scenes.add` and run by the Start Battle handler (`ctx.scenes.run`), wild
// encounters a system reading the map's encounter layer in `onMapLoaded`.
import { CREATURE_COLLECTIONS, CREATURE_COMPONENTS, CREATURE_HOOKS, CREATURES } from "@shared/plugins/creatures/manifest.ts";
import type { CreatureInfo, CreaturesScriptApi } from "@shared/plugins/creatures/scriptApi.ts";
import type { Entity } from "@/ecs/Entity";
import { num, str } from "@/events/commands/params";
import type { GamePlugin } from "../types";
import { Party, type OwnedCreature } from "./party";
import { readTrainerTeam, TrainerTeamComponent, type TrainerTeamMember } from "./TrainerTeamComponent";

/** The API other plugins get with `ctx.use("creatures.party")`. */
export type CreaturesPartyApi = Party;

/** The API other plugins get with `ctx.use("creatures.trainers")`. */
export interface CreaturesTrainersApi {
  /** The team an entity battles with: its Trainer Team component's own list, else its trainer's team from the database. */
  teamOf(entity: Entity): { trainer: string; team: TrainerTeamMember[] } | undefined;
}

export const creaturesGamePlugin: GamePlugin = {
  id: CREATURES,
  activate(ctx) {
    const setting = (key: string, fallback: number) => (typeof ctx.settings[key] === "number" ? (ctx.settings[key] as number) : fallback);
    const party = new Party(() => ({ size: setting("partySize", 6), levelCap: setting("levelCap", 100) }));
    // Conditions on the party are evaluated again whenever it changes.
    const unsubscribe = party.subscribe(() => ctx.refreshStates());
    ctx.provide("party", party);
    const trainers: CreaturesTrainersApi = {
      teamOf(entity) {
        const node = ctx.world.getComponent(entity, TrainerTeamComponent);
        if (!node) return undefined;
        if (node.team.length > 0) return { trainer: node.trainer, team: [...node.team] };
        const record = ctx.record(CREATURE_COLLECTIONS.trainers, node.trainer);
        if (node.trainer !== "" && !record) ctx.warn(`Trainer Team: no trainer "${node.trainer}"`);
        return { trainer: node.trainer, team: [...readTrainerTeam({ team: record?.team }).team] };
      },
    };
    ctx.provide("trainers", trainers);

    const info = (c: OwnedCreature): CreatureInfo => ({ ...c });
    /**
     * Gives a creature as Give Creature and scripts do: the Level rule script (or any script with the hook) may change the
     * level, then the scripts hear `creatures.creatureGiven`. Null when there is no such species.
     */
    const give = async (speciesId: string, level: number, nickname: string) => {
      const species = ctx.record(CREATURE_COLLECTIONS.species, speciesId);
      if (!species) return null;
      const rule = typeof ctx.settings.levelRule === "string" ? ctx.settings.levelRule : "";
      const asked = await ctx.scripts.ask(CREATURE_HOOKS.giveLevel, { species: species.id, level }, { script: rule });
      const given = party.give(species, typeof asked === "number" && Number.isFinite(asked) ? asked : level, nickname);
      await ctx.scripts.notify(CREATURE_HOOKS.creatureGiven, { creature: info(given.creature), to: given.to });
      return { ...given, name: String(species.name ?? species.id) };
    };
    const scriptApi: CreaturesScriptApi = {
      party: () => party.party.map(info),
      storage: () => party.storage.map(info),
      give: async (species, level = 5, nickname = "") => (await give(species, level, nickname))?.creature ?? null,
      heal: () => party.healAll(),
      count: (species) => party.count(species ?? ""),
    };

    return {
      components: {
        [CREATURE_COMPONENTS.trainerTeam]: (props) => [readTrainerTeam(props)],
      },
      commands: {
        "creatures.giveCreature": async (node, rt) => {
          const id = str(node.params, "species");
          const given = await rt.guard(give(id, num(node.params, "level", 5), str(node.params, "nickname")));
          if (!given) rt.ctx.warn(`[Event] Give Creature: no species "${id}"`);
          else if (given.to === "storage") rt.ctx.warn(`[Event] Give Creature: the party is full, ${given.name} went to storage`);
        },
        "creatures.healParty": () => {
          party.healAll();
        },
      },
      conditions: {
        "creatures.partyHas": (condition) => party.count(typeof condition.species === "string" ? condition.species : "") >= Math.max(1, typeof condition.count === "number" ? condition.count : 1),
      },
      scriptApi,
      save: () => party.toJSON(),
      load: (state) => party.load(state),
      destroy: unsubscribe,
    };
  },
};
