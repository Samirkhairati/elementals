// What installed plugins give scripts, as types the script SDK reads (shared/script/types.ts): `game.plugin(id)` returns the
// plugin's entry of PluginScriptApis, and a script's `hooks` may implement the hooks of PluginHooks. A plugin that adds a
// script API or hooks lists its types here (and declares its hooks in its manifest, `hooks`). Types only. Pure.

import type { AmbienceScriptApi } from './ambience/scriptApi.ts';
import type { CreaturesHooks, CreaturesScriptApi } from './creatures/scriptApi.ts';

/** By plugin id: what `game.plugin(id)` returns while that plugin is on. */
export interface PluginScriptApis {
  creatures: CreaturesScriptApi;
  ambience: AmbienceScriptApi;
}

/** Every hook of the installed plugins by id (`<pluginId>.<name>`): `{ input; output }`. */
export type PluginHooks = CreaturesHooks;

/** What a script's `hooks` may hold: for each hook, a function that gets its input and returns its output (or a promise of it). */
export type ScriptHookImpls = {
  [K in keyof PluginHooks]?: (input: PluginHooks[K]['input']) => PluginHooks[K]['output'] | Promise<PluginHooks[K]['output']>;
};
