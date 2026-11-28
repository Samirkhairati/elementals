import type { EngineEntity } from "@shared/engine/index.ts";

/**
 * Turns a plugin node's component (`components['creatures.trainerTeam']`, exported from a plugin node type) into the runtime
 * components of its entity. Returns them (or nothing); they are added to the entity next to the engine's own.
 */
export type PluginComponentExpander = (props: Record<string, unknown>, entity: EngineEntity) => unknown[] | void;

/** Kind (`<pluginId>.<name>`) -> expander. The plugin host fills it while a plugin runs; `expandEntity` reads it. */
const EXPANDERS = new Map<string, PluginComponentExpander>();

export function registerPluginComponent(kind: string, expander: PluginComponentExpander): void {
  EXPANDERS.set(kind, expander);
}

/** Removes an expander (a plugin that is torn down); only when it is still the one registered. */
export function unregisterPluginComponent(kind: string, expander: PluginComponentExpander): void {
  if (EXPANDERS.get(kind) === expander) EXPANDERS.delete(kind);
}

export const expanderOfPluginComponent = (kind: string): PluginComponentExpander | undefined => EXPANDERS.get(kind);

/** A component name of a plugin: `<pluginId>.<name>`. */
export const isPluginComponentKind = (type: string): boolean => type.indexOf(".") > 0;
