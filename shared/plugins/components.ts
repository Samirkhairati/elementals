// The components plugins add to entities (`PluginManifest.components`): `creatures.trainerTeam`. Like Movement or Sight they
// draw nothing, so they are not scene tree nodes: they sit in the entity's own `components` under their kind and are exported
// as they are; the plugin's game part turns them into runtime components. Pure helpers over the manifests.

import { INSTALLED_PLUGINS } from './installed.ts';
import type { PluginComponentDef, PluginManifest } from './types.ts';

/** A plugin component with the plugin it comes from; its fields carry the defaults as their `default`. */
export interface PluginComponentInfo extends PluginComponentDef {
  plugin: string;
}

/** Whether a component name is a plugin's (`<pluginId>.<name>`; core component names have no dot). */
export const isPluginComponent = (name: string): boolean => name.indexOf('.') > 0;

/** The plugin a component kind belongs to (`creatures` for `creatures.trainerTeam`). */
export function pluginOfComponent(kind: string): string | undefined {
  const dot = kind.indexOf('.');
  return dot > 0 ? kind.slice(0, dot) : undefined;
}

/** Every plugin component of the manifests. */
export function pluginComponentTypes(manifests: readonly PluginManifest[] = INSTALLED_PLUGINS): PluginComponentInfo[] {
  return manifests.flatMap((m) =>
    (m.components ?? []).map((def) => ({
      ...def,
      plugin: m.id,
      props: def.props.map((p) => (p.default === undefined && Object.hasOwn(def.defaults, p.key) ? { ...p, default: def.defaults[p.key] } : p)),
    })),
  );
}

/** One plugin component by kind; undefined when no installed plugin defines it. */
export function pluginComponentType(kind: string, manifests: readonly PluginManifest[] = INSTALLED_PLUGINS): PluginComponentInfo | undefined {
  return isPluginComponent(kind) ? pluginComponentTypes(manifests).find((t) => t.kind === kind) : undefined;
}

/** A new component's props: its defaults (a fresh copy). */
export function pluginComponentDefaults(kind: string, manifests: readonly PluginManifest[] = INSTALLED_PLUGINS): Record<string, unknown> {
  return JSON.parse(JSON.stringify(pluginComponentType(kind, manifests)?.defaults ?? {})) as Record<string, unknown>;
}
