// Graph nodes a script adds: its `commands`, `conditions` and `events` become catalog entries `script.<scriptId>.<name>`
// (an event node is a command with `entry: true`), the way plugin commands do. The game registers them while a script is
// loaded; the editor builds its palette from the script metadata with the same functions. Pure.

import type { CommandDef, FieldDef } from '../engine/types.ts';
import type { ConditionDef } from '../plugins/types.ts';
import type { GraphNodeMeta, ScriptMeta } from './types.ts';

export const SCRIPT_NODE_PREFIX = 'script.';

/** The command / condition / event node type of a script's entry: `script.demo/elevator.goToFloor`. */
export const scriptNodeType = (scriptId: string, name: string): string => `${SCRIPT_NODE_PREFIX}${scriptId}.${name}`;

/** The script id and entry name of a node type made by `scriptNodeType` (null for any other type). */
export function parseScriptNodeType(type: string): { scriptId: string; name: string } | null {
  if (!type.startsWith(SCRIPT_NODE_PREFIX)) return null;
  const rest = type.slice(SCRIPT_NODE_PREFIX.length);
  const dot = rest.lastIndexOf('.');
  if (dot <= 0 || dot === rest.length - 1) return null;
  return { scriptId: rest.slice(0, dot), name: rest.slice(dot + 1) };
}

const defaultOf = (f: FieldDef): unknown => {
  switch (f.kind) {
    case 'number':
      return f.min !== undefined ? Math.max(0, f.min) : 0;
    case 'boolean':
      return false;
    case 'select':
      return f.options?.[0]?.value ?? '';
    default:
      return f.multiple ? [] : '';
  }
};

const defaultParams = (params: readonly FieldDef[]): Record<string, unknown> => Object.fromEntries(params.map((f) => [f.key, defaultOf(f)]));

const summary = (label: string, params: readonly FieldDef[]) => (p: Record<string, unknown>): string => {
  const shown = params
    .map((f) => p[f.key])
    .filter((v) => typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean')
    .map(String)
    .filter((v) => v !== '')
    .slice(0, 3);
  return shown.length > 0 ? `${label}: ${shown.join(', ')}` : label;
};

function commandDef(scriptId: string, node: GraphNodeMeta, entry: boolean): CommandDef {
  return {
    type: scriptNodeType(scriptId, node.name),
    label: node.label,
    category: 'script',
    description: node.description,
    icon: node.icon ?? (entry ? 'zap' : 'file-code'),
    ...(entry ? { entry: true } : { yields: true }),
    params: node.params,
    defaultParams: defaultParams(node.params),
    status: 'implemented',
    summarize: summary(node.label, node.params),
  };
}

/** The catalog entries of a script's commands and event nodes (`script.<id>.<name>`). */
export function scriptCommandDefs(scriptId: string, meta: Pick<ScriptMeta, 'commands' | 'events'>): CommandDef[] {
  return [...meta.events.map((e) => commandDef(scriptId, e, true)), ...meta.commands.map((c) => commandDef(scriptId, c, false))];
}

/** The condition kinds of a script's conditions (`script.<id>.<name>`), shaped like a plugin's. */
export function scriptConditionDefs(scriptId: string, meta: Pick<ScriptMeta, 'conditions'>): ConditionDef[] {
  return meta.conditions.map((c) => ({
    kind: scriptNodeType(scriptId, c.name),
    label: c.label,
    description: c.description,
    params: c.params,
    defaultParams: defaultParams(c.params),
    describe: summary(c.label, c.params),
  }));
}
