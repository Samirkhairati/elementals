// The plugin contract: what a plugin declares about itself (its manifest) and the data a project keeps for it.
// A plugin is compiled into the editor and the game (there is no loading of code at run time); a project turns the
// installed plugins on or off in `project/plugins.json`. See docs/plugins.md.
// Pure: no DOM or Node imports, no enums (Node strips the types of this file when the scripts import it).

import type { CommandDef, FieldDef, SummaryContext } from '../engine/types.ts';
import type { SettingField } from '../gameSettings.ts';
import type { SceneNodeType } from '../sceneTree.ts';

/**
 * A condition kind a plugin adds (state conditions and the Conditional Branch). The condition is stored as
 * `{ kind, ...params }` (see `PluginCondition` in shared/engine/types.ts).
 */
export interface ConditionDef {
  /** `<pluginId>.<name>`, e.g. `creatures.hasCreature`. */
  kind: string;
  label: string;
  /** One line for the "Add condition" menu. */
  description: string;
  params: FieldDef[];
  defaultParams: Record<string, unknown>;
  /** Short human summary ("Party has Sproutle"). */
  describe: (params: Record<string, unknown>, ctx?: SummaryContext) => string;
  /** Whether it holds in a brand-new game (the editor's "state that runs at the start" hint). Default false. */
  holdsAtStart?: boolean;
}

/** Where a plugin's table sits on the Database page (the same groups as the core tables). */
export type CollectionGroup = 'visual' | 'design' | 'world' | 'text' | 'game';

/**
 * A table of records a plugin keeps in the project database (creature species, moves, trainers ...). The editor builds
 * the Database page table and its form from `fields`; the asset sync cleans the records with them and hands them to
 * the game. Stored in `project/plugins/<pluginId>/<collectionId>.json`.
 */
export interface CollectionDef {
  /** Lower-case id, unique inside the plugin (`species`). Other data points at a record as `<pluginId>.<collectionId>`. */
  id: string;
  /** Plural, as the table is named (`Species`). */
  label: string;
  /** One record (`Species`, `Move`); default: the label. */
  singular?: string;
  /** Lucide icon name in PascalCase (`Bug`, `Zap`). */
  icon: string;
  group?: CollectionGroup;
  /** Shown in the (i) of the table. */
  info: string;
  /**
   * The fields of a record besides its `id`, `name` and `folder`. Kinds that work here: text, textarea, number,
   * boolean, select (with `multiple`), color, character, sprite, record (with `multiple`) and list.
   */
  fields: FieldDef[];
  /** Values a new record starts with. */
  defaults: Record<string, unknown>;
}

/** One record of a collection: the fields of its CollectionDef beside the three every record has. */
export interface PluginRecord {
  id: string;
  name: string;
  folder?: string;
  [field: string]: unknown;
}

/** `project/plugins/<pluginId>/<collectionId>.json`. */
export interface CollectionFile {
  version: 1;
  records: PluginRecord[];
}

/**
 * A node type a plugin adds to the scene tree (the Add Child Node menu offers it while the plugin is on). It is stored as
 * one generic node (`{ type: 'plugin', kind, props }`, a leaf) and exports as a component of the entity it sits in named
 * after its kind (`components['creatures.trainerTeam'] = props`); the plugin's game part turns that component into its
 * own runtime component (`GamePluginInstance.components`). The inspector builds its fields from `props`.
 */
export interface PluginNodeTypeDef {
  /** `<pluginId>.<name>`, e.g. `creatures.trainerTeam`. */
  kind: string;
  label: string;
  /** One line for the Add Child Node menu. */
  description: string;
  /** Lucide icon name in kebab-case (`users`). */
  icon: string;
  /** Hex colour of the icon. */
  accent: string;
  /** The node's fields, edited in the Properties panel (any kind a collection record uses, `record` and `list` too). */
  props: FieldDef[];
  /** Values a new node starts with (and the ones an unset field shows). */
  defaults: Record<string, unknown>;
  /** Which node types may hold it. Default: a Node or an entity. */
  parents?: SceneNodeType[];
}

export interface PluginManifest {
  /** Lower-case id (`creatures`). Everything the plugin adds is namespaced with it (`creatures.giveCreature`). */
  id: string;
  name: string;
  /** Semver of the plugin's data and behaviour. */
  version: string;
  description: string;
  /** Lucide icon name in PascalCase for the Plugins page. */
  icon?: string;
  /** On in a project that has no `plugins.json` yet. Default false. */
  enabledByDefault?: boolean;
  /** Plugins this one needs (they are switched on with it, and set up before it). */
  dependsOn?: string[];
  /** Command palette categories it adds (an id of its own or `<pluginId>.<name>`). */
  categories?: { id: string; label: string }[];
  /** Event commands; each `type` is `<pluginId>.<name>`. Their `plugin` field is filled in by the catalog. */
  commands?: CommandDef[];
  conditions?: ConditionDef[];
  collections?: CollectionDef[];
  /** Node types the plugin adds to the scene tree (see PluginNodeTypeDef). */
  nodeTypes?: PluginNodeTypeDef[];
  /** The plugin's settings (Plugins page), the same kinds of fields as the Game Settings. */
  settings?: SettingField[];
}

/** A setting value as it is stored. */
export type PluginSettingValue = number | boolean;

/** `project/plugins.json`: which installed plugins this project uses, and their settings. */
export interface PluginProject {
  version: 1;
  /** Ids of the enabled plugins. */
  enabled: string[];
  /** Settings by plugin id (only plugins that have settings; cleaned against their schema). */
  settings: Record<string, Record<string, PluginSettingValue>>;
}

/** One enabled plugin in the game's `data/plugins.json`. */
export interface PluginBundleEntry {
  id: string;
  version: string;
  settings: Record<string, PluginSettingValue>;
  /** Cleaned records by collection id. */
  collections: Record<string, PluginRecord[]>;
}

/** The game's `data/plugins.json`: the enabled plugins, dependencies first, with their settings and records. */
export interface PluginBundle {
  version: 1;
  plugins: PluginBundleEntry[];
}
