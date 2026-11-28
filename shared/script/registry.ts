// The condition kinds of the scripts that are loaded (`script.<scriptId>.<name>`), kept where validation and the editor's
// condition menu can find them, the way commands are kept in COMMAND_CATALOG (the editor registers both from the script
// metadata while it runs; the game does not need the list: its ScriptHost evaluates them). Pure state, no I/O.

import type { ConditionDef } from '../plugins/types.ts';
import { parseScriptNodeType } from './graph.ts';

const byKind = new Map<string, ConditionDef>();

/** Replaces the conditions of one script (an empty list removes them). */
export function setScriptConditions(scriptId: string, defs: readonly ConditionDef[]): void {
  for (const kind of [...byKind.keys()]) if (parseScriptNodeType(kind)?.scriptId === scriptId) byKind.delete(kind);
  for (const d of defs) byKind.set(d.kind, d);
}

/** Forgets every script condition (the editor reloads them all). */
export function clearScriptConditions(): void {
  byKind.clear();
}

/** The definition of a script condition kind, if its script is loaded. */
export function findScriptConditionDef(kind: string): ConditionDef | undefined {
  return byKind.get(kind);
}

/** Every loaded script condition. */
export function scriptConditionList(): ConditionDef[] {
  return [...byKind.values()];
}
