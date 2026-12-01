// The movement controllers plugins add (`PluginManifest.controllers`): one more choice of the Movement component's Controller,
// stored as `controller: '<pluginId>.<name>'` with its own values in Movement's `controllerProps`. Pure helpers over the
// manifests; the game part's `controllers` hook makes their runtime components (game/src/ecs/pluginControllers.ts).

import { INSTALLED_PLUGINS } from './installed.ts';
import type { PluginControllerDef, PluginManifest } from './types.ts';

/** A plugin controller with the plugin it comes from; its fields carry the defaults as their `default`. */
export interface PluginControllerInfo extends PluginControllerDef {
  plugin: string;
}

/** Whether a controller name is a plugin's (`<pluginId>.<name>`; the core controllers have no dot). */
export const isPluginController = (id: unknown): id is `${string}.${string}` => typeof id === 'string' && /^[a-z][a-z0-9-]*\.[A-Za-z0-9_-]+$/.test(id);

/** Every plugin controller of the manifests. */
export function pluginControllerTypes(manifests: readonly PluginManifest[] = INSTALLED_PLUGINS): PluginControllerInfo[] {
  return manifests.flatMap((m) =>
    (m.controllers ?? []).map((def) => ({
      ...def,
      plugin: m.id,
      props: def.props.map((p) => (p.default === undefined && Object.hasOwn(def.defaults, p.key) ? { ...p, default: def.defaults[p.key] } : p)),
    })),
  );
}

/** One plugin controller by id; undefined when no installed plugin defines it. */
export function pluginControllerType(id: string, manifests: readonly PluginManifest[] = INSTALLED_PLUGINS): PluginControllerInfo | undefined {
  return isPluginController(id) ? pluginControllerTypes(manifests).find((t) => t.id === id) : undefined;
}

/** A controller's values: its defaults with the stored ones over them (a fresh object). */
export function controllerValues(id: string, stored: unknown, manifests: readonly PluginManifest[] = INSTALLED_PLUGINS): Record<string, unknown> {
  const defaults = pluginControllerType(id, manifests)?.defaults ?? {};
  const own = typeof stored === 'object' && stored !== null && !Array.isArray(stored) ? (stored as Record<string, unknown>) : {};
  return JSON.parse(JSON.stringify({ ...defaults, ...own })) as Record<string, unknown>;
}
