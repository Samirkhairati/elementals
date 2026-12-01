// The game side of the Ambience plugin (manifest: shared/plugins/ambience/manifest.ts): day and night, the scripts it ships
// (`ambience:daycycle`, run as the autoload `ambience.daycycle`, and `ambience:lantern`), its event nodes On Nightfall / On
// Daybreak, the Is night condition, the Set Night command, the Skittish controller and the Fireflies node type; the Day look /
// Night look settings fade every look to a colour profile as the time turns. See docs/plugins.md "Ambience".
import { AMBIENCE, AMBIENCE_EVENTS } from "@shared/plugins/ambience/manifest.ts";
import type { AmbienceScriptApi } from "@shared/plugins/ambience/scriptApi.ts";
import { AMBIENCE_SCRIPTS } from "@shared/plugins/ambience/scripts.ts";
import type { GamePlugin } from "../types";
import { SkittishComponent, SkittishSystem } from "./skittish";
import { makeFireflies } from "./fireflies";
import { lookState } from "@/look/lookState";

/** What other plugins get with `ctx.use("ambience.time")`. */
export interface AmbienceTimeApi {
  readonly night: boolean;
  setNight(night: boolean): void;
  /** Called whenever it turns (after the event nodes started). */
  subscribe(listener: (night: boolean) => void): () => void;
}

export const ambienceGamePlugin: GamePlugin = {
  id: AMBIENCE,
  scripts: AMBIENCE_SCRIPTS,
  activate(ctx) {
    let night = ctx.settings.startAtNight === true;
    const listeners = new Set<(night: boolean) => void>();
    // Day look / Night look: the colour profile every look fades to as the time turns ('' = leave the looks alone).
    const lookOf = (atNight: boolean): string => {
      const v = atNight ? ctx.settings.nightLook : ctx.settings.dayLook;
      return typeof v === "string" ? v.trim() : "";
    };
    const fade = typeof ctx.settings.lookFade === "number" && ctx.settings.lookFade >= 0 ? ctx.settings.lookFade : 3000;
    const showLook = (atNight: boolean, ms: number) => {
      const look = lookOf(atNight);
      if (look) void lookState.setProfile(look, ms);
    };
    showLook(night, 0);
    const setNight = (value: boolean) => {
      if (value === night) return;
      night = value;
      showLook(night, fade);
      ctx.fireEventNode(night ? AMBIENCE_EVENTS.nightfall : AMBIENCE_EVENTS.daybreak);
      ctx.refreshStates();
      for (const l of [...listeners]) l(night);
    };
    const time: AmbienceTimeApi = {
      get night() {
        return night;
      },
      setNight,
      subscribe(listener) {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    };
    ctx.provide("time", time);
    const dayLength = typeof ctx.settings.dayLength === "number" && ctx.settings.dayLength > 0 ? ctx.settings.dayLength : 40;
    const scriptApi: AmbienceScriptApi = { isNight: () => night, setNight, dayLength: () => dayLength };

    return {
      controllers: {
        "ambience.skittish": (props) => [new SkittishComponent(props)],
      },
      nodes: {
        "ambience.fireflies": (node) => makeFireflies(node, ctx.world, (nightOnly) => !nightOnly || night),
      },
      systems: [new SkittishSystem((col, row, mover) => ctx.walkable(col, row, mover))],
      commands: {
        "ambience.setNight": (node) => setNight(node.params.night !== false),
      },
      conditions: {
        "ambience.isNight": (condition) => night === (condition.night !== false),
      },
      scriptApi,
      save: () => ({ night }),
      load: (state) => {
        if (typeof state === "object" && state !== null && typeof (state as { night?: unknown }).night === "boolean") {
          night = (state as { night: boolean }).night;
          showLook(night, 0);
        }
      },
      destroy: () => listeners.clear(),
    };
  },
};
