// Helpers that build the events of ready-made entities (shared/engine/prefabs.ts, and the prefabs plugins add). Nothing
// here runs when the module loads, so a plugin manifest may import it (the command catalog imports the manifests).

import type { Command, Condition, EventState, EventTrigger, StateAppearance } from './types.ts';
import { createCommand } from './commands.ts';
import { commandsToGraph } from './graph.ts';
import { EVENT_NODE_DEFS, triggerToEventNode } from './eventNodes.ts';
import { deterministicId } from './ids.ts';
import { cloneJson } from './util.ts';

/** Commands and states for a ready-made entity, with ids made from `prefabId` (stable between runs). */
export function prefabBuilder(prefabId: string) {
  let n = 0;
  const idFn = () => deterministicId(`prefab/${prefabId}/${++n}`);
  const cmd = (type: string, params?: Record<string, unknown>): Command => createCommand(type, params, idFn);
  const state = (
    name: string,
    commands: Command[],
    extra: { conditions?: Condition[]; trigger?: EventTrigger; solid?: boolean | null; appearance?: StateAppearance; bump?: boolean } = {},
  ): EventState =>
    // Written the old way (one trigger per state) and turned into an event node, as the migration does.
    triggerToEventNode(
      {
        id: idFn(),
        name,
        conditions: extra.conditions ?? [],
        trigger: extra.trigger ?? 'interact',
        blocks: true,
        graph: commandsToGraph(commands, idFn),
        faceOnInteract: true,
        solid: extra.solid ?? null,
        appearance: extra.appearance ?? {},
      },
      // `bump`: a walk-into door also starts On Bump (its StaticBody stops the player before it can step in).
      { solid: extra.bump === true },
    ) as EventState;
  return { cmd, state };
}

/** Adds an event node of `type` that starts the same commands as the state's first event node (wired below it). */
export function alsoOn(state: EventState, type: string, id: string): EventState {
  const first = state.graph.nodes[0];
  const node = { id, type, params: cloneJson(EVENT_NODE_DEFS[type]?.defaultParams ?? {}), out: cloneJson(first?.out ?? {}), x: first?.x ?? 0, y: (first?.y ?? 0) + 140 };
  return { ...state, graph: { ...state.graph, nodes: [...state.graph.nodes, node] } };
}
