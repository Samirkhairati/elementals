// The game side of the Creatures plugin (manifest: shared/plugins/creatures/manifest.ts). Today: the party, Give
// Creature, Heal Party and the "Party has" condition. Battles, catching and wild encounters come next and plug in
// here: a battle is a scene added with `ctx.scenes.add` and run by the Start Battle handler (`ctx.scenes.run`), wild
// encounters a system reading the map's encounter layer in `onMapLoaded`.
import { CREATURE_COLLECTIONS, CREATURES } from "@shared/plugins/creatures/manifest.ts";
import { num, str } from "@/events/commands/params";
import type { GamePlugin } from "../types";
import { Party } from "./party";

/** The API other plugins get with `ctx.use("creatures.party")`. */
export type CreaturesPartyApi = Party;

export const creaturesGamePlugin: GamePlugin = {
  id: CREATURES,
  activate(ctx) {
    const setting = (key: string, fallback: number) => (typeof ctx.settings[key] === "number" ? (ctx.settings[key] as number) : fallback);
    const party = new Party(() => ({ size: setting("partySize", 6), levelCap: setting("levelCap", 100) }));
    // Conditions on the party are evaluated again whenever it changes.
    const unsubscribe = party.subscribe(() => ctx.refreshStates());
    ctx.provide("party", party);

    return {
      commands: {
        "creatures.giveCreature": (node, rt) => {
          const id = str(node.params, "species");
          const species = ctx.record(CREATURE_COLLECTIONS.species, id);
          if (!species) {
            rt.ctx.warn(`[Event] Give Creature: no species "${id}"`);
            return;
          }
          const { to } = party.give(species, num(node.params, "level", 5), str(node.params, "nickname"));
          if (to === "storage") rt.ctx.warn(`[Event] Give Creature: the party is full, ${species.name} went to storage`);
        },
        "creatures.healParty": () => {
          party.healAll();
        },
      },
      conditions: {
        "creatures.partyHas": (condition) => party.count(typeof condition.species === "string" ? condition.species : "") >= Math.max(1, typeof condition.count === "number" ? condition.count : 1),
      },
      save: () => party.toJSON(),
      load: (state) => party.load(state),
      destroy: unsubscribe,
    };
  },
};
