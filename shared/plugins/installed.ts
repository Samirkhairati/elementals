// The plugins compiled into this build: the one list the editor, the game and the asset sync read. Installing a plugin
// = its manifest here, its runtime in game/src/plugins/installed.ts and (optionally) its editor parts in
// editor/src/plugins/installed.ts. Whether a project uses it is `project/plugins.json` (see docs/plugins.md).

import { creaturesManifest } from './creatures/manifest.ts';
import type { PluginManifest } from './types.ts';

export const INSTALLED_PLUGINS: readonly PluginManifest[] = [creaturesManifest];
