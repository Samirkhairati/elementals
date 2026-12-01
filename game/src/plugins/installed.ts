// The game side of the installed plugins (their manifests are shared/plugins/installed.ts). A plugin without a game
// part (data only, or editor only) is simply not listed here.
import { ambienceGamePlugin } from "./ambience";
import { creaturesGamePlugin } from "./creatures";
import type { GamePlugin } from "./types";

export const GAME_PLUGINS: readonly GamePlugin[] = [creaturesGamePlugin, ambienceGamePlugin];
