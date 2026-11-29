// Scripts a plugin ships (docs/plugins.md "Scripts a plugin ships"): `defineScript` modules in `shared/plugins/<id>/scripts.ts`,
// used like the project's own scripts (the Script component, Call Script, their graph nodes, autoloads). Their ids are
// `<pluginId>:<name>` so they never meet a path of `project/scripts`. Pure; the script definitions themselves are listed in
// installedScripts.ts (the command catalog loads the manifests and must not load script code).

import type { ScriptDef } from '../script/types.ts';
import type { PluginManifest } from './types.ts';

/** The id of a plugin's script: `ambience:lantern`. */
export const pluginScriptId = (pluginId: string, name: string): string => `${pluginId}:${name}`;

/** The plugin a script id belongs to (`ambience:lantern` -> `ambience`); null for a project script. */
export function pluginOfScript(scriptId: string): string | null {
  const colon = scriptId.indexOf(':');
  return colon > 0 ? scriptId.slice(0, colon) : null;
}

/** Every script of the given plugins by full id (`<pluginId>:<name>`). */
export function pluginScriptsOf(scripts: Readonly<Record<string, Readonly<Record<string, ScriptDef>>>>, pluginIds: readonly string[]): Map<string, ScriptDef> {
  const out = new Map<string, ScriptDef>();
  for (const id of pluginIds) for (const [name, def] of Object.entries(scripts[id] ?? {})) out.set(pluginScriptId(id, name), def);
  return out;
}

/** The autoloads of the given plugins as the game starts them (`{ name: '<pluginId>.<name>', script: '<pluginId>:<script>' }`). */
export function pluginAutoloadsOf(manifests: readonly PluginManifest[], pluginIds: readonly string[]): Array<{ name: string; script: string }> {
  const out: Array<{ name: string; script: string }> = [];
  for (const id of pluginIds) {
    const m = manifests.find((x) => x.id === id);
    for (const a of m?.autoloads ?? []) out.push({ name: a.name, script: pluginScriptId(id, a.script) });
  }
  return out;
}

/** Problems with the installed plugins' scripts: an autoload naming a script the plugin does not ship. */
export function checkPluginScripts(manifests: readonly PluginManifest[], scripts: Readonly<Record<string, Readonly<Record<string, ScriptDef>>>>): string[] {
  const problems: string[] = [];
  for (const m of manifests) {
    for (const a of m.autoloads ?? []) if (!scripts[m.id]?.[a.script]) problems.push(`plugin "${m.id}": autoload "${a.name}" names script "${a.script}", which the plugin does not ship`);
  }
  for (const id of Object.keys(scripts)) if (!manifests.some((m) => m.id === id)) problems.push(`scripts are listed for "${id}", which is not installed`);
  return problems;
}
