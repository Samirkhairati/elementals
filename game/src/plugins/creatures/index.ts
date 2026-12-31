// The game side of the Creatures plugin (manifest: shared/plugins/creatures/manifest.ts): the party, Give Creature, Heal
// Party and the "Party has" condition, battles (Start Battle: the `creatures.battle` hook may decide it, else the battle
// scene `creatures:battle` plays it, else the model simulates it), wild encounters (./encounters.ts: On Wild Encounter or
// the battle), the scripts' API (`game.plugin('creatures')`) and the hooks scripts answer (shared/plugins/creatures/scriptApi.ts).
import { BATTLE_SCENE, CREATURE_COLLECTIONS, CREATURE_COMPONENTS, CREATURE_EVENTS, CREATURE_HOOKS, CREATURES } from "@shared/plugins/creatures/manifest.ts";
import { legacyEncounterCells, WildEncounterSystem, WildEncountersComponent } from "./encounters";
import { autoBattle, battleRandom, makeBattler, startBattle, type BattleData, type BattleOutcome } from "@shared/plugins/creatures/battle.ts";
import { PlayerControlComponent } from "@/ecs/components/PlayerControlComponent";
import { TransformComponent } from "@/ecs/components/TransformComponent";
import { EntityInfoComponent } from "@/ecs/components/EntityInfoComponent";
import { EventComponent } from "@/ecs/components/EventComponent";
import { isRecord } from "@shared/engine/util.ts";
import type { CommandRuntime } from "@/events/types";
import type { BattleSceneData } from "./BattleScene";
import type { CreatureInfo, CreaturesScriptApi } from "@shared/plugins/creatures/scriptApi.ts";
import type { Entity } from "@/ecs/Entity";
import { num, str } from "@/events/commands/params";
import type { GamePlugin } from "../types";
import { Party, type OwnedCreature } from "./party";
import { readTrainerTeam, TrainerTeamComponent, type TrainerTeamMember } from "./TrainerTeamComponent";
import { eventTextScope, textRequest } from "@/text/say";

/** The API other plugins get with `ctx.use("creatures.party")`. */
export type CreaturesPartyApi = Party;

/** Where the player last healed the party (Heal Party): a battle lost without "Game goes on" takes them back there. */
export interface HealSpot {
  map: string;
  col: number;
  row: number;
}

const readHealSpot = (v: unknown): HealSpot | null =>
  isRecord(v) && typeof v.map === "string" && typeof v.col === "number" && typeof v.row === "number" ? { map: v.map, col: v.col, row: v.row } : null;

/** A foe of a battle as Start Battle and the hook see it. */
export interface BattleFoe {
  species: string;
  level: number;
}

/** The API other plugins get with `ctx.use("creatures.battles")`. */
export interface CreaturesBattlesApi {
  /** Plays a battle (the hook, the scene or the model) and writes the party's HP back; null when there is nobody to fight. */
  battle(kind: "trainer" | "wild", foes: readonly BattleFoe[], options?: { trainer?: string; foeName?: string; signal?: AbortSignal }): Promise<BattleOutcome | null>;
}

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

    // ── battles ──
    ctx.scenes.add(BATTLE_SCENE, { load: () => import("./BattleScene").then((m) => m.CreaturesBattleScene) });
    const data: BattleData = {
      species: (id) => ctx.record(CREATURE_COLLECTIONS.species, id),
      move: (id) => ctx.record(CREATURE_COLLECTIONS.moves, id),
      element: (id) => ctx.record(CREATURE_COLLECTIONS.elements, id),
    };
    const colorOf = (element: string): number => {
      const c = data.element(element)?.color;
      return typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c) ? parseInt(c.slice(1), 16) : 0xcccccc;
    };
    let battles = 0;
    let healSpot: HealSpot | null = null;
    const battle: CreaturesBattlesApi["battle"] = async (kind, foes, options = {}) => {
      const known = foes.filter((f) => data.species(f.species));
      for (const f of foes) if (!data.species(f.species)) ctx.warn(`Start Battle: no species "${f.species}"`);
      if (known.length === 0) return null;
      if (!party.canFight()) return "lost";
      const rule = typeof ctx.settings.battleRule === "string" ? ctx.settings.battleRule : "";
      const asked = await ctx.scripts.ask(CREATURE_HOOKS.battle, { kind, trainer: options.trainer ?? "", foes: known.map((f) => ({ ...f })), party: party.party.map(info) }, { script: rule });
      if (asked === "won" || asked === "lost") return asked;
      const mine = party.party.map((c) => makeBattler(c.species, c.level, data, { uid: c.uid, nickname: c.nickname, hp: c.hp }));
      const state = startBattle(kind, options.foeName ?? "", mine, known.map((f) => makeBattler(f.species, f.level, data)), (id, values) => ctx.text(id, values));
      const seed = (Date.now() ^ (++battles * 2654435761)) >>> 0;
      let played: unknown;
      try {
        played = await ctx.scenes.run(BATTLE_SCENE, { state, data, seed, colorOf } satisfies Omit<BattleSceneData, "finish">, options.signal);
      } catch (err) {
        ctx.warn(`the battle scene could not run (${err instanceof Error ? err.message : String(err)}); the battle is simulated`);
      }
      if (options.signal?.aborted) return null;
      const outcome: BattleOutcome = played === "won" || played === "lost" ? played : (state.outcome ?? autoBattle(state, data, battleRandom(seed)));
      for (const b of mine) if (b.uid) party.setHp(b.uid, b.hp);
      return outcome;
    };
    ctx.provide("battles", { battle } satisfies CreaturesBattlesApi);

    const playerTile = (): { col: number; row: number } | null => {
      for (const [entity] of ctx.world.view(PlayerControlComponent)) {
        const t = ctx.world.getComponent(entity, TransformComponent);
        if (t) return { col: Math.floor(t.x / 32), row: Math.floor((t.y - 1) / 32) };
      }
      return null;
    };
    const nameOf = (rt: CommandRuntime): string => ctx.world.getComponent(rt.ctx.entity, EntityInfoComponent)?.name ?? "";

    /** Start Battle: against a trainer (the param, else the Trainer Team of Self) or a wild creature (the params, else the encounter's data). */
    const startBattleCommand = async (params: Record<string, unknown>, rt: CommandRuntime) => {
      const kind = str(params, "kind", "trainer") === "wild" ? "wild" : "trainer";
      let foes: BattleFoe[] = [];
      let trainer = "";
      let foeName = "";
      if (kind === "trainer") {
        trainer = str(params, "trainer");
        if (trainer) {
          const record = ctx.record(CREATURE_COLLECTIONS.trainers, trainer);
          if (!record) ctx.warn(`Start Battle: no trainer "${trainer}"`);
          foes = [...readTrainerTeam({ team: record?.team }).team];
          foeName = String(record?.name ?? trainer);
        } else {
          const team = trainers.teamOf(rt.ctx.entity);
          if (!team) rt.ctx.warn("[Event] Start Battle: no trainer picked and this node has no Trainer Team");
          trainer = team?.trainer ?? "";
          foes = team?.team ?? [];
          foeName = String(ctx.record(CREATURE_COLLECTIONS.trainers, trainer)?.name ?? nameOf(rt));
        }
      } else {
        const fromRun = rt.ctx.signalData ?? {};
        const species = str(params, "species") || (typeof fromRun.species === "string" ? fromRun.species : "");
        const level = str(params, "species") ? num(params, "level", 5) : typeof fromRun.level === "number" ? fromRun.level : num(params, "level", 5);
        if (!species) rt.ctx.warn("[Event] Start Battle: a wild battle without a species (and no encounter started this event)");
        else foes = [{ species, level }];
      }
      if (foes.length === 0) {
        rt.ctx.warn("[Event] Start Battle: nobody to battle; the event goes on along Won");
        return { port: "won" } as const;
      }
      const outcome = await rt.guard(battle(kind, foes, { trainer, foeName, signal: rt.signal }));
      if (outcome === null) return { port: "won" } as const;
      const defeatText = kind === "trainer" ? str(ctx.record(CREATURE_COLLECTIONS.trainers, trainer) ?? {}, "defeatText") : "";
      if (outcome === "won" && defeatText && params.sayDefeat !== false) await rt.guard(rt.ctx.ui.showText(textRequest(eventTextScope(rt.ctx), foeName, defeatText), rt.signal));
      if (outcome === "lost" && params.canLose !== true) {
        party.healAll();
        if (healSpot && rt.ctx.maps.hasMap(healSpot.map)) await rt.guard(rt.ctx.maps.warp({ map: healSpot.map, x: healSpot.col, y: healSpot.row, fade: true }));
        return "end" as const;
      }
      return { port: outcome } as const;
    };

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

    // ── wild encounters ──
    let legacyCells: ReadonlySet<string> = new Set();
    const encounters = new WildEncounterSystem({
      tables: () => ctx.collection("encounter-tables"),
      terrainAt: (col, row) => ctx.terrainAt(col, row),
      legacyCells: () => legacyCells,
      enabled: () => ctx.settings.wildEncounters !== false,
      random: () => Math.random(),
      meet: async (met, source, player) => {
        const data = { species: met.species, level: met.level, ground: source.ground };
        // Met in a node's Areas: that node's On Wild Encounter. On ground: any node's, but those of nodes with their own Wild
        // Encounters (they hear their own Areas only).
        const listeners = source.node !== undefined ? [source.node] : ctx.world.query(EventComponent).filter((e) => !ctx.world.hasComponent(e, WildEncountersComponent));
        let started = 0;
        for (const entity of listeners) started += ctx.fireEventNode(CREATURE_EVENTS.wildEncounter, { entity, other: player, data });
        if (started === 0) await ctx.run("creatures.startBattle", { kind: "wild", species: "", canLose: false }, { other: player, data });
      },
    });

    return {
      components: {
        [CREATURE_COMPONENTS.trainerTeam]: (props) => [readTrainerTeam(props)],
        [CREATURE_COMPONENTS.wildEncounters]: (props) => [new WildEncountersComponent(props)],
      },
      systems: [encounters],
      onMapLoaded: ({ raw }) => {
        legacyCells = legacyEncounterCells(raw);
        encounters.reset();
      },
      commands: {
        "creatures.giveCreature": async (node, rt) => {
          const id = str(node.params, "species");
          const given = await rt.guard(give(id, num(node.params, "level", 5), str(node.params, "nickname")));
          if (!given) rt.ctx.warn(`[Event] Give Creature: no species "${id}"`);
          else if (given.to === "storage") rt.ctx.warn(`[Event] Give Creature: the party is full, ${given.name} went to storage`);
        },
        "creatures.healParty": (_node, rt) => {
          party.healAll();
          const at = playerTile();
          if (at) healSpot = { map: rt.ctx.getMapId(), ...at };
        },
        "creatures.startBattle": (node, rt) => startBattleCommand(node.params, rt),
      },
      conditions: {
        "creatures.partyHas": (condition) => party.count(typeof condition.species === "string" ? condition.species : "") >= Math.max(1, typeof condition.count === "number" ? condition.count : 1),
      },
      scriptApi,
      save: () => ({ ...party.toJSON(), healSpot }),
      load: (state) => {
        party.load(state);
        healSpot = isRecord(state) ? readHealSpot(state.healSpot) : null;
      },
      destroy: unsubscribe,
    };
  },
};
