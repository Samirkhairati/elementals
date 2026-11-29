# Plugins

Game systems that not every game needs are **plugins**, not core engine code. The engine stays a general 2D tile RPG engine
(maps, entities, events, dialogue, switches, items); a monster-taming game is the engine plus the **Creatures** plugin
(species, moves, party, battles, catching). From now on any system of that kind (battles, catching, crafting, quests with
their own data, shops with their own UI, day/night, fishing ...) is built as a plugin. Core code may only grow extension
points that a plugin needs.

## Shape

A plugin is compiled in (there is no loading of code at run time) and split the same way the repo is:

| Part | Where | What |
|---|---|---|
| Manifest | `shared/plugins/<id>/manifest.ts` | Pure data and functions: id, version, settings, collections (database tables), commands, condition kinds, entity components. Built with `definePlugin` and the helpers in `shared/plugins/sdk.ts`. |
| Game part | `game/src/plugins/<id>/` | A `GamePlugin` (`game/src/plugins/types.ts`): command handlers, condition evaluators, systems, scenes, save/load. Optional (a data-only plugin has none). |
| Editor part | `editor/src/plugins/` | Nothing per plugin yet: the editor builds everything from the manifest (tables, forms, palette, conditions, settings). |

Installed lists: `shared/plugins/installed.ts` (`INSTALLED_PLUGINS`, every manifest) and `game/src/plugins/installed.ts`
(`GAME_PLUGINS`). Add a plugin to both.

## Names

Everything a plugin adds is namespaced by its id (lower-case, `[a-z][a-z0-9-]*`):

* commands `creatures.giveCreature`, condition kinds `creatures.partyHas` (stored `{ kind, ...params }`, `PluginCondition`);
* entity components `creatures.trainerTeam` (see "Components" below);
* collections `creatures.species` (a record field of kind `record` points at one with `collection: 'creatures.species'`);
* services between plugins `creatures.party` (`ctx.provide('party', api)` / `ctx.use('creatures.party')`);
* scene keys `creatures:battle`;
* the palette category is the plugin id (drawn with `PLUGIN_STYLE` unless the manifest declares a category).

`checkPlugins` (run by the asset sync and the tests) refuses ids, commands, conditions and collections outside their namespace,
duplicates, and dependencies on plugins that are not installed.

## Project data

* `project/plugins.json`: `{ version: 1, enabled: [ids], settings: { <id>: { key: value } } }`. Missing file = the plugins with
  `enabledByDefault`. Edited on the editor's **Plugins** page (sidebar). Turning a plugin off is refused while an enabled plugin
  depends on it (`withPluginEnabled` returns `blockedBy`).
* `project/plugins/<id>/<collection>.json`: `{ version: 1, records: [{ id, name, folder?, ...fields }] }`. Edited as Database
  page tables (the plugin's tables show while it is on). Record ids come from the name and never change.
* Settings and record fields are cleaned against their schema everywhere they are read (`cleanSettingsBag`, `normalizeRecords`):
  the game never trusts the files.

The asset sync (`npm run assets:sync`, and the editor whenever it saves plugin data) writes **`game/public/data/plugins.json`**,
a `PluginBundle`: the enabled plugins only, dependencies first, each with its cleaned settings and records. It reports
dangling record references and unknown plugins as warnings. The game loads it in `Boot`.

## Events

`COMMAND_CATALOG` is the core commands plus every installed plugin's (`plugin` set on each). So the editor and validation
know a plugin command even while the plugin is off:

| Plugin state | Palette | Validation | Game |
|---|---|---|---|
| on | listed under its category | normal | runs its handler |
| off | hidden | warning `plugin-off` | skipped with one warning |
| not installed (data from elsewhere) | hidden | error `plugin-missing` | skipped with one warning |

Condition kinds work the same way (an off plugin's condition is false in the game and flagged in the editor, and stays
selectable as it is). Commands use the usual `CommandDef` (fields, `yields`, `branches`, `status: 'planned'` for ones not
written yet); the field kinds `record` (`collection`, `multiple`) and `list` (`fields`, a list of sub-records such as a
learnset) exist for plugin data.

## Components

A plugin may give entities **components** of its own (`components` in the manifest, `PluginComponentDef`: `kind`
`<pluginId>.<name>`, label, description, lucide icon, accent colour, `props` (the usual `FieldDef`s) and `defaults`). Like
Movement or Sight they draw nothing, so they are **not scene tree nodes**: they sit in the entity's own `components` under their
kind (`components['creatures.trainerTeam'] = { trainer, team }`) and export with it as they are. `shared/plugins/components.ts`
has the pure helpers (`pluginComponentTypes`, `pluginComponentType`, `pluginComponentDefaults`, `isPluginComponent`).

* **Editor**: the Properties panel's **Add component** lists the components of the enabled plugins next to the core ones; each
  shows as a collapsible card built from its `props`, with a remove button and the revert arrows of an instance override. A
  component of a plugin that is off is flagged on its card (and `plugin-off` in validation); one no installed plugin defines
  can only be removed (warning `unknown-component`).
* **Export**: left out while its plugin is off in `project/plugins.json` (`mapExport` `enabledPlugins`).
* **Game**: the plugin's `components` hook (`GamePluginInstance.components`, by kind) turns the props into runtime ECS
  components when the entity is made (`game/src/ecs/pluginComponents.ts`, called from `expand.ts`); only kinds its manifest
  declares are registered, and none while the plugin is off.
* Maps saved by the short-lived editor that stored them as `plugin` child nodes are read back as components (`typedNodes`).

## Map layers

A plugin may add **map layers** of painted cells (`layers` in the manifest, `PluginLayerDef`: `kind` `<pluginId>.<name>`,
label, description, lucide icon, accent colour). Creatures adds **Encounters** (`creatures.encounters`: where wild creatures can
appear). `shared/plugins/layers.ts` has `pluginLayerTypes` / `pluginLayerType`.

* **Tree**: one node type for all of them, `pluginLayer` (`{ type: 'pluginLayer', kind, data?, z? }`), at the map root like
  Terrain, **one per kind per map** (`singletonKey`, `canHold(..., kind)`). Its row shows the plugin's label, icon and colour
  (`nodeInfoOf({ type, kind })`). Map-only: a scene has none.
* **Editor**: Add Child Node on the map lists the layers of the enabled plugins (disabled once the map has one); painting works
  like Terrain. The map check warns about a second layer of a kind and about a kind no installed plugin defines.
* **Export**: a hidden tile layer (data, never drawn) with the properties `kind` and `plugin`; left out while its plugin is off.
  The game plugin reads it in `onMapLoaded` by its `kind`.
* Old maps: the core `encounters` layer is read back as the `creatures.encounters` layer (`typedNodes`, cells kept). New maps no
  longer start with an Encounters layer.

## Prefabs

A plugin may ship **built-in scenes** (`prefabs: (kit) => Prefab[]` in the manifest, ids `<pluginId>.<name>`). The function gets
a `PrefabKit` (`builder`, `alsoOn`, `defaultComponent`, `selfSwitchRef`, `deterministicId`) instead of importing the engine's
prefab helpers, because a manifest is loaded by `shared/engine/commands.ts` and must not import back into it. `builtInPrefabs()`
(`shared/prefabs.ts`) adds them after the core ones with `plugin` set; they stay resolvable while the plugin is off (a placed one
keeps working) but the scene menus hide them. Creatures ships the **Trainer** (`creatures.trainer`: a Sight, a Trainer Team, and
an event that walks up, talks and starts the battle when it spots the player or is talked to).

## Game runtime

`PluginHost` (`game/src/plugins/PluginHost.ts`), made by the `Game` scene:

1. reads the bundle (unreadable = the plugins on by default), orders it by dependencies, drops a plugin whose dependency is missing;
2. calls each `activate(ctx)` (a throw leaves that plugin out with a warning);
3. registers its command handlers and condition evaluators (only the ones its manifest declares), adds its systems to the world;
4. calls `onMapLoaded` after each map is placed and `update` every frame (a throwing hook is reported once and the others run);
5. `save()` / `load()` give each plugin its own slot `{ <id>: { version, state } }`;
6. `destroy()` takes all of it down again (handlers, systems, bus listeners, scenes).

`ctx` (see `GamePluginContext`) gives the settings, the plugin's records, the world, flags, inventory, `refreshStates()` (call it
when something a condition reads changed), the event bus, services, and **scenes**: `ctx.scenes.add(key, SceneClass)` then
`await ctx.scenes.run(key, data, signal)` pauses the map, locks input, runs the scene and resolves with what it passes to
`data.finish(result)`. That is how a yielding command such as `creatures.startBattle` will run a battle and take its `won` /
`lost` branch.

## Scripts: script API and hooks

A plugin meets the project's scripts (docs/game-runtime.md "Scripts") two ways, both typed in `shared/plugins/scriptApis.ts`:

* **Script API**: the `GamePluginInstance` returns `scriptApi` (an object), which scripts get with `this.game.plugin('<id>')`
  (null while the plugin is off). Its type is the plugin's entry of `PluginScriptApis`. Hand out copies and change things through
  methods. Creatures: `party()`, `storage()`, `give(species, level?, nickname?)`, `heal()`, `count(species?)`.
* **Hooks**: questions and notices the plugin puts to the scripts. Declared in the manifest (`hooks: [{ id, label, description,
  mode }]`, ids `<pluginId>.<name>`), typed in `PluginHooks` (`{ input; output }` per id), answered by scripts in `hooks:
  { '<id>'(input) {...} }` (`this` is the instance) and called by the plugin with `ctx.scripts.ask(id, input, { script? })` (mode
  `first`: the running scripts with the hook are asked in turn, autoloads first, until one returns something) or
  `ctx.scripts.notify(...)` (mode `all`: every one runs, one after the other). Only the plugin's own declared hooks reach the
  scripts; a hook that throws is reported in the debug HUD and answers nothing; with no script answering the plugin keeps its own
  value. `PluginHost.connectScripts(scriptHost)` links them once the ScriptHost exists (before that nobody answers).
* A **pick setting** (`kind: 'pick'`, `pick: 'script'` with `hook`) lets the author choose the one script asked: the Plugins
  page lists the scripts whose metadata has the hook (`ScriptMeta.hooks`); its value goes to `ask` / `notify` as `script`. A picked
  script that is not running (not an autoload, not on a node of the map) is reported once. `pick: 'scene'` picks a scene the same way.

Creatures has `creatures.giveLevel` (`first`, `{ species, level }` -> a level; the **Level rule** setting picks the script) and
`creatures.creatureGiven` (`all`, `{ creature, to }`), both run by Give Creature and the script API's `give`. The **Plugin hooks**
script template answers both.

## Adding a plugin

1. `shared/plugins/<id>/manifest.ts` with `definePlugin({...})`; add it to `INSTALLED_PLUGINS`.
2. `game/src/plugins/<id>/index.ts` exporting a `GamePlugin`; add it to `GAME_PLUGINS`. One handler per `implemented` command
   (the test in `creatures.test.ts` checks this for every plugin), one evaluator per condition kind.
3. Tests: game handlers with `makeRig()` and a `PluginHost` built from `buildPluginBundle(...)` (see `creatures.test.ts`);
   manifest checks are in `editor/src/lib/plugins.shared.test.ts`.
4. `npm run assets:sync` to refresh `game/public/data/plugins.json`.
5. For scripts: a `scriptApi` and its type in `PluginScriptApis`, hooks in the manifest and in `PluginHooks`, and the file of
   those types in `PLUGIN_API_FILES` (`scripts/lib/script-docs.mjs`) so docs/script-api.md documents them.

## Creatures (the monster-taming plugin)

A skeleton for now (`shared/plugins/creatures/manifest.ts`, `game/src/plugins/creatures/`):

* settings: party size, level cap, wild encounters on/off, Level rule (a script with the `creatures.giveLevel` hook);
* collections: Elements, Species (stats, elements, sprite, learnset, evolution), Moves, Trainers (team, reward);
* commands: Give Creature and Heal Party (implemented), Start Battle (planned, yields, `won` / `lost` branches);
* map layer: **Encounters** (`creatures.encounters`, one per map);
* built-in scene: **Trainer** (`creatures.trainer`);
* component: **Trainer Team** (`creatures.trainerTeam`: a trainer of the database and/or the team listed on the character); the game
  makes a `TrainerTeamComponent` and the `creatures.trainers` service's `teamOf(entity)` gives the team Start Battle will use;
* condition: Party has (a species, or any creature, at least N);
* game: the `Party` (party + storage, saved with the game), provided as the `creatures.party` service;
* scripts: `game.plugin('creatures')` and the hooks `creatures.giveLevel` / `creatures.creatureGiven` (see "Scripts" above).

Battles, catching, wild encounters, experience and evolution are to come, inside this plugin.

## Not there yet

See docs/future-issues.md "Plugins": plugin node types that draw or have a shape (beyond painted map layers), a preload hook for a
plugin's own assets, and the game side of Encounters (nothing reads the layer yet).
