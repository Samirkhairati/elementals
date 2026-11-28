// The map layers plugins add (`PluginManifest.layers`): `creatures.encounters`. A layer of painted cells, stored as a
// `pluginLayer` node of the scene tree (one per kind per map) and exported as a tile layer with the property `kind`.
// Pure helpers over the manifests.

import { INSTALLED_PLUGINS } from './installed.ts';
import type { PluginLayerDef, PluginManifest } from './types.ts';

/** A plugin map layer with the plugin it comes from. */
export interface PluginLayerInfo extends PluginLayerDef {
  plugin: string;
}

/** Every map layer of the manifests. */
export function pluginLayerTypes(manifests: readonly PluginManifest[] = INSTALLED_PLUGINS): PluginLayerInfo[] {
  return manifests.flatMap((m) => (m.layers ?? []).map((def) => ({ ...def, plugin: m.id })));
}

/** One plugin map layer by kind; undefined when no installed plugin defines it. */
export function pluginLayerType(kind: string, manifests: readonly PluginManifest[] = INSTALLED_PLUGINS): PluginLayerInfo | undefined {
  return pluginLayerTypes(manifests).find((t) => t.kind === kind);
}
