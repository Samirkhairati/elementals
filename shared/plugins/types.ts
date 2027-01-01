// The plugin contract: what a plugin declares about itself (its manifest) and the data a project keeps for it.
// A plugin is compiled into the editor and the game (there is no loading of code at run time); a project turns the
// installed plugins on or off in `project/plugins.json`. See docs/plugins.md.
// Pure: no DOM or Node imports, no enums (Node strips the types of this file when the scripts import it).

import type { Command, CommandDef, ComponentPropsMap, ComponentType, Condition, EventState, EventTrigger, FieldDef, Prefab, StateAppearance, SummaryContext } from '../engine/types.ts';
import type { VarRef } from '../engine/variables.ts';
import type { SettingField } from '../gameSettings.ts';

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
  /** false: a record's name is for the author only (it gets no row on the Translations page). */
  namesShown?: boolean;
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
 * A component a plugin adds (Properties panel › Add component offers it while the plugin is on). Like Movement or Sight it
 * draws nothing, so it is not a node of the scene tree: it is stored in the entity's own components under its kind
 * (`components['creatures.trainerTeam'] = props`) and exported as it is; the plugin's game part turns it into its own
 * runtime component (`GamePluginInstance.components`). The Properties panel builds its card from `props`.
 */
export interface PluginComponentDef {
  /** `<pluginId>.<name>`, e.g. `creatures.trainerTeam`. */
  kind: string;
  label: string;
  /** One line for the Add component menu. */
  description: string;
  /** Lucide icon name in kebab-case (`users`). */
  icon: string;
  /** Hex colour of the icon. */
  accent: string;
  /** The component's fields, edited in the Properties panel (any kind a collection record uses, `record` and `list` too). */
  props: FieldDef[];
  /** Values a new component starts with (and the ones an unset field shows). */
  defaults: Record<string, unknown>;
  /** How it works, for the (i) of its card and docs/node-reference.md. */
  help?: string;
}

/**
 * A map layer the plugin adds (`PluginLayerNode` in shared/sceneTree.ts): painted cells the plugin reads, one per map (the
 * Creatures plugin's Encounters: where wild creatures can appear). Painted with any tileset tile; exported as a tile layer
 * with the property `kind` = this kind, left out while the plugin is off.
 */
export interface PluginLayerDef {
  /** `<pluginId>.<name>`, e.g. `creatures.encounters`. */
  kind: string;
  label: string;
  /** One line for the Add Child Node menu. */
  description: string;
  /** Lucide icon name in kebab-case (`leaf`). */
  icon: string;
  /** Hex colour of the icon. */
  accent: string;
  /** How it works, for the (i) of its row and docs/node-reference.md. */
  help?: string;
}

/**
 * A movement controller a plugin adds: one more choice of the Movement component's Controller (`controller` =
 * `<pluginId>.<name>`), its own values kept in Movement's `controllerProps`. The game part's `controllers` hook turns them
 * into the runtime components its systems drive (GamePluginInstance.controllers).
 */
export interface PluginControllerDef {
  /** `<pluginId>.<name>`, e.g. `weather.windblown`. */
  id: string;
  label: string;
  /** One line for the Controller picker. */
  description: string;
  /** Lucide icon name in kebab-case (`rabbit`). */
  icon: string;
  /** Its settings (the Movement card shows them under the controller). */
  props: FieldDef[];
  defaults: Record<string, unknown>;
  /** How it works, for the (i) of the Controller field and docs/node-reference.md. */
  help?: string;
}

/**
 * A node type a plugin adds to the scene tree: a box on the map with props of its own (`PluginNodeNode` in
 * shared/sceneTree.ts, `{ type: 'pluginNode', kind, x, y, width, height, props }`), placed in the map, in a Node or in an
 * entity. The editor draws its box and icon; the export writes it to the map's `pluginNodes`; the game part's `nodes` hook
 * makes what it is in the game (GamePluginInstance.nodes).
 */
export interface PluginNodeDef {
  /** `<pluginId>.<name>`, e.g. `weather.rain`. */
  kind: string;
  label: string;
  /** One line for the Add Child Node menu. */
  description: string;
  /** Lucide icon name in kebab-case (`sparkles`). */
  icon: string;
  /** Hex colour of the icon and the box. */
  accent: string;
  /** Its fields (the Properties panel builds a card from them). */
  props: FieldDef[];
  defaults: Record<string, unknown>;
  /** The box a new one gets, in tiles. */
  size: { width: number; height: number };
  /** How it works, for the (i) of its row and docs/node-reference.md. */
  help?: string;
}

/**
 * A script of the plugin that runs for the whole game while the plugin is on, like the project's autoloads
 * (`game.autoload('<pluginId>.<name>')`).
 */
export interface PluginAutoloadDef {
  /** `<pluginId>.<name>`, e.g. `weather.clock`. */
  name: string;
  /** One of the plugin's own scripts, by its name (`daycycle` = the script `<pluginId>:daycycle`). */
  script: string;
  description?: string;
}

/** What a plugin's `prefabs` builds ready-made entities with (shared/engine/prefabBuilder.ts and friends). */
export interface PrefabKit {
  /** `cmd(type, params)` and `state(name, commands, extra)` with ids made from `prefabId`. */
  builder(prefabId: string): {
    cmd(type: string, params?: Record<string, unknown>): Command;
    state(name: string, commands: Command[], extra?: { conditions?: Condition[]; trigger?: EventTrigger; solid?: boolean | null; appearance?: StateAppearance; bump?: boolean }): EventState;
  };
  /** Adds an event node of `type` that starts the same commands as the state's first event node. */
  alsoOn(state: EventState, type: string, id: string): EventState;
  defaultComponent<T extends ComponentType>(type: T, overrides?: Partial<ComponentPropsMap[T]>): ComponentPropsMap[T];
  selfSwitchRef(key?: string): VarRef;
  deterministicId(seed: string): string;
}

/**
 * A hook: a question or a notice the plugin puts to the project's scripts, which answer it in their `hooks`
 * (`hooks: { 'creatures.giveLevel'(input) { return input.level + 5 } }`). Its input and output types are in
 * shared/plugins/scriptApis.ts (`PluginHooks`). `first`: the scripts are asked in turn (autoloads first) until one returns
 * something, which is the answer; `all`: every script that has it runs (a notice; the answers are a list).
 */
export interface PluginHookDef {
  /** `<pluginId>.<name>`. */
  id: string;
  label: string;
  description?: string;
  mode: 'first' | 'all';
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
  /** Components the plugin adds to entities (see PluginComponentDef). */
  components?: PluginComponentDef[];
  /** Map layers the plugin adds (see PluginLayerDef). */
  layers?: PluginLayerDef[];
  /**
   * Ready-made prefabs the plugin adds to the built-in ones (ids `<pluginId>.<name>`), offered while it is on in a project that
   * has no prefabs file of its own (shared/prefabs.ts `builtInPrefabs`). A function: they are built when asked for, since the
   * command catalog imports the manifests and a prefab is made of commands: the helpers come in `kit`, so a manifest imports
   * nothing of the engine's that loads the catalog.
   */
  prefabs?: (kit: PrefabKit) => Prefab[];
  /** The plugin's settings (Plugins page), the same kinds of fields as the Game Settings. */
  settings?: SettingField[];
  /**
   * Texts of its own the player reads (battle messages), by id, in English and with `{name}` for the values it fills in. They get rows
   * on the Translations page; the game part shows one with `ctx.text(id, values)`.
   */
  texts?: Record<string, string>;
  /** Hooks scripts can implement (see PluginHookDef). */
  hooks?: PluginHookDef[];
  /** Movement controllers it adds (see PluginControllerDef). */
  controllers?: PluginControllerDef[];
  /** Node types it adds to the scene tree (see PluginNodeDef). */
  nodeTypes?: PluginNodeDef[];
  /**
   * Its scripts that run as autoloads while it is on (see PluginAutoloadDef). The scripts themselves are
   * `shared/plugins/<id>/scripts.ts`, listed in `PLUGIN_SCRIPTS` (shared/plugins/installedScripts.ts), not in the manifest: the
   * command catalog loads the manifests and must not load script code.
   */
  autoloads?: PluginAutoloadDef[];
}

/** A setting value as it is stored. */
export type PluginSettingValue = number | boolean | string;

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
