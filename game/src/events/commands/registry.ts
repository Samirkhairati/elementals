import type { CommandHandler } from "../types";

/**
 * Type -> handler. Built-in handlers register themselves from `commands/index.ts`; add your own with
 * `registerCommandHandler` (see docs/game-runtime.md, "Adding a command").
 */
export const COMMAND_HANDLERS: Map<string, CommandHandler> = new Map();

export function registerCommandHandler(type: string, handler: CommandHandler): void {
  COMMAND_HANDLERS.set(type, handler);
}

/** Removes a handler (a plugin that is torn down); only when it is still the one registered. */
export function unregisterCommandHandler(type: string, handler: CommandHandler): void {
  if (COMMAND_HANDLERS.get(type) === handler) COMMAND_HANDLERS.delete(type);
}
