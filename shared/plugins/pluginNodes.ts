// The node types plugins add to the scene tree (`PluginManifest.nodeTypes`): a `pluginNode` of a `kind` (`ambience.fireflies`),
// a box on the map with props of its own. Pure helpers over the manifests; the tree type is `PluginNodeNode` in
// shared/sceneTree.ts, the game part's `nodes` hook makes it in the game (docs/plugins.md "Node types").

import { INSTALLED_PLUGINS } from './installed.ts';
import type { PluginManifest, PluginNodeDef } from './types.ts';

/** A plugin node type with the plugin it comes from; its fields carry the defaults as their `default`. */
export interface PluginNodeInfo extends PluginNodeDef {
  plugin: string;
}

/** Every plugin node type of the manifests. */
export function pluginNodeTypes(manifests: readonly PluginManifest[] = INSTALLED_PLUGINS): PluginNodeInfo[] {
  return manifests.flatMap((m) =>
    (m.nodeTypes ?? []).map((def) => ({
      ...def,
      plugin: m.id,
      props: def.props.map((p) => (p.default === undefined && Object.hasOwn(def.defaults, p.key) ? { ...p, default: def.defaults[p.key] } : p)),
    })),
  );
}

/** One plugin node type by kind; undefined when no installed plugin defines it. */
export function pluginNodeType(kind: string, manifests: readonly PluginManifest[] = INSTALLED_PLUGINS): PluginNodeInfo | undefined {
  return pluginNodeTypes(manifests).find((t) => t.kind === kind);
}

/** A plugin node's values: its type's defaults with the stored ones over them (a fresh object). */
export function pluginNodeValues(kind: string, stored: unknown, manifests: readonly PluginManifest[] = INSTALLED_PLUGINS): Record<string, unknown> {
  const defaults = pluginNodeType(kind, manifests)?.defaults ?? {};
  const own = typeof stored === 'object' && stored !== null && !Array.isArray(stored) ? (stored as Record<string, unknown>) : {};
  return JSON.parse(JSON.stringify({ ...defaults, ...own })) as Record<string, unknown>;
}

/** The plugin a node kind belongs to (`ambience` for `ambience.fireflies`). */
export function pluginOfNodeKind(kind: string): string | undefined {
  const dot = kind.indexOf('.');
  return dot > 0 ? kind.slice(0, dot) : undefined;
}

/** What the export writes for a plugin node into the map's `pluginNodes` and the game reads (map pixels). */
export interface ExportedPluginNode {
  /** The node's id in the map. */
  id: string;
  name: string;
  kind: string;
  plugin: string;
  /** Its anchor: the bottom-centre of its box. */
  x: number;
  y: number;
  /** Its box in pixels, bottom-centred on the anchor. */
  width: number;
  height: number;
  /** Its values (the type's defaults with the stored ones over them). */
  props: Record<string, unknown>;
  /** The editor id of the entity it sits in (it travels with it), when it does. */
  parent?: string;
  /** False while it (or a Node above it) is hidden. */
  visible: boolean;
}
