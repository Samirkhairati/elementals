// The plugins compiled into this build: the one list the editor, the game and the asset sync read. Installing a plugin
// = its manifest here and its runtime in game/src/plugins/installed.ts; the editor builds its parts from the manifest.
// Whether a project uses it is `project/plugins.json` (see docs/plugins.md).

import { ambienceManifest } from './ambience/manifest.ts';
import { creaturesManifest } from './creatures/manifest.ts';
import type { PluginManifest } from './types.ts';

export const INSTALLED_PLUGINS: readonly PluginManifest[] = [creaturesManifest, ambienceManifest];
