// Where a sound is named (docs/audio.md): the music of maps, Sound and Sound Zone components, commands, animations, script
// properties; and the pure rewrite behind renaming one. Everything that names a sound does it under one of a few keys (`sound`,
// `track`, `music`, `ambience`, and what the catalog's commands call a field of the kind `sound`), so both work on any stored data.

import { COMMAND_CATALOG, getCommandDef } from './commands.ts';
import { mapRecords, treesOf, type Reference, type RefMap, type RefSource } from './references.ts';
import { walk } from '../sceneTree.ts';
import { isRecord } from './util.ts';

let keys: ReadonlySet<string> | null = null;
/** The keys a sound's id is stored under. */
export function soundKeys(): ReadonlySet<string> {
  keys ??= new Set(['sound', 'track', 'music', 'ambience', ...Object.values(COMMAND_CATALOG).flatMap((def) => def.params.filter((f) => f.kind === 'sound').map((f) => f.key))]);
  return keys;
}

/**
 * Whether a script's property holds a sound (`prop.sound()`): only the script's own declaration can tell, a stored one is a
 * plain text. A script nobody could read: a text with a folder in it counts, so its sound is not forgotten.
 */
export type IsSoundProp = (script: string, prop: string) => boolean | undefined;

const soundProps = (record: Record<string, unknown>, isSound: IsSoundProp | undefined): [string, string][] =>
  typeof record.script === 'string' && isRecord(record.props)
    ? Object.entries(record.props).filter((e): e is [string, string] => typeof e[1] === 'string' && (isSound?.(record.script as string, e[0]) ?? e[1].includes('/')))
    : [];

/** Every sound named anywhere in `value`. */
export function soundsIn(value: unknown, isSound?: IsSoundProp, out = new Set<string>()): Set<string> {
  if (Array.isArray(value)) for (const v of value) soundsIn(v, isSound, out);
  else if (isRecord(value)) {
    for (const k of soundKeys()) if (typeof value[k] === 'string' && value[k] !== '') out.add(value[k] as string);
    for (const [, id] of soundProps(value, isSound)) if (id !== '') out.add(id);
    for (const v of Object.values(value)) soundsIn(v, isSound, out);
  }
  return out;
}

/** `value` with the sound `from` called `to` wherever it is named; the same value when it is not. */
export function rewriteSounds<T>(value: T, from: string, to: string, isSound?: IsSoundProp): T {
  return mapRecords(value, (record) => {
    const hit = [...soundKeys()].filter((k) => record[k] === from);
    let next = hit.length ? { ...record, ...Object.fromEntries(hit.map((k) => [k, to])) } : record;
    const props = soundProps(record, isSound).filter(([, v]) => v === from);
    if (props.length) next = { ...next, props: { ...(record.props as Record<string, unknown>), ...Object.fromEntries(props.map(([k]) => [k, to])) } };
    return next;
  });
}

type MapSource = Extract<RefSource, { table: 'map' }>;

/** Every place of a map that names a sound. */
export function soundReferencesOfMap(map: RefMap & { settings?: unknown }, isSound?: IsSoundProp): Reference[] {
  const out: Reference[] = [];
  const mapName = map.name || map.fileName;
  const base: MapSource = { table: 'map', mapFile: map.fileName, mapName, entityId: '', entityName: '' };
  const add = (value: unknown, source: MapSource, label: string) => {
    for (const id of soundsIn(value, isSound)) out.push({ target: { table: 'sound', id }, source, where: 'sound', label });
  };
  add(isRecord(map.settings) ? map.settings.audio : undefined, { ...base, entityName: 'Level' }, `${mapName} › music and ambience`);
  for (const { node } of treesOf(map).flatMap((nodes) => walk(nodes))) {
    const source = { ...base, entityId: node.id, entityName: node.name };
    const label = `${mapName} › ${node.name}`;
    if (node.type === 'instance') add(node.overrides, source, `${label} › changed on the instance`);
    const components = (node as { components?: unknown }).components;
    if (!isRecord(components)) continue;
    for (const [type, props] of Object.entries(components)) {
      const states = type === 'Event' && isRecord(props) && Array.isArray(props.states) ? props.states.filter(isRecord) : null;
      if (!states) {
        // As the component itself, so a Script's properties are seen.
        add(props, source, `${label} › ${type === 'SoundZone' ? 'Sound Zone' : type}`);
        continue;
      }
      states.forEach((state, stateIndex) => {
        const stateName = typeof state.name === 'string' && state.name ? state.name : `State ${stateIndex + 1}`;
        const nodes = isRecord(state.graph) && Array.isArray(state.graph.nodes) ? state.graph.nodes.filter(isRecord) : [];
        for (const n of nodes) {
          const nodeType = String(n.type ?? '');
          add(n.params, { ...source, stateIndex, stateName, nodeId: String(n.id ?? ''), nodeType }, `${label} › ${stateName} › ${getCommandDef(nodeType)?.label ?? nodeType} node`);
        }
      });
    }
  }
  return out;
}
