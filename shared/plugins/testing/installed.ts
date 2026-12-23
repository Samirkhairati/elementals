// The registries of installed.ts and installedScripts.ts with the test-only plugin in them. A test uses them with
//   vi.mock('<shared>/plugins/installed', () => import('<shared>/plugins/testing/installed'))
//   vi.mock('<shared>/plugins/installedScripts', () => import('<shared>/plugins/testing/installed'))

import type { ScriptDef } from '../../script/types.ts';
import { creaturesManifest } from '../creatures/manifest.ts';
import type { PluginManifest } from '../types.ts';
import { testingManifest } from './manifest.ts';
import { TESTING_SCRIPTS } from './scripts.ts';

export const INSTALLED_PLUGINS: readonly PluginManifest[] = [creaturesManifest, testingManifest];
export const PLUGIN_SCRIPTS: Readonly<Record<string, Readonly<Record<string, ScriptDef>>>> = {
  testing: TESTING_SCRIPTS as unknown as Record<string, ScriptDef>,
};
