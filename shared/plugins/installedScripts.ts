// The scripts of the installed plugins, by plugin id then name (shared/plugins/scripts.ts). Kept apart from the manifests
// (installed.ts): the command catalog loads those, and must not load script code. The game registers the enabled plugins'
// scripts; the editor reads their metadata. A plugin that ships scripts adds its record here.

import type { ScriptDef } from '../script/types.ts';
import { AMBIENCE_SCRIPTS } from './ambience/scripts.ts';

export const PLUGIN_SCRIPTS: Readonly<Record<string, Readonly<Record<string, ScriptDef>>>> = {
  ambience: AMBIENCE_SCRIPTS as unknown as Record<string, ScriptDef>,
};
