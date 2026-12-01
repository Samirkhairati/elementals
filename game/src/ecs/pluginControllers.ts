import type { EngineEntity, MovementProps } from "@shared/engine/index.ts";

/**
 * Turns a plugin's movement controller (`controller: 'ambience.skittish'`, shared/plugins/controllers.ts) into the runtime
 * components its systems drive: it gets the controller's values (its defaults with the stored `controllerProps` over them),
 * the whole Movement and the entity. The grid movement every Movement has is added by `expandMovement` already.
 */
export type PluginControllerExpander = (props: Record<string, unknown>, movement: MovementProps, entity: EngineEntity) => unknown[] | void;

/** Controller id -> expander. The plugin host fills it while a plugin runs; `expandMovement` reads it. */
const EXPANDERS = new Map<string, PluginControllerExpander>();

export function registerPluginController(id: string, expander: PluginControllerExpander): void {
  EXPANDERS.set(id, expander);
}

/** Removes an expander (a plugin that is torn down); only when it is still the one registered. */
export function unregisterPluginController(id: string, expander: PluginControllerExpander): void {
  if (EXPANDERS.get(id) === expander) EXPANDERS.delete(id);
}

export const expanderOfPluginController = (id: string): PluginControllerExpander | undefined => EXPANDERS.get(id);
