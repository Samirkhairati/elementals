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
| Manifest | `shared/plugins/<id>/manifest.ts` | Pure data and functions: id, version, settings, collections (database tables), commands, condition kinds. Built with `definePlugin` and the helpers in `shared/plugins/sdk.ts`. |
| Game part | `game/src/plugins/<id>/` | A `GamePlugin` (`game/src/plugins/types.ts`): command handlers, condition evaluators, systems, scenes, save/load. Optional (a data-only plugin has none). |
| Editor part | `editor/src/plugins/` | Nothing per plugin yet: the editor builds everything from the manifest (tables, forms, palette, conditions, settings). |

Installed lists: `shared/plugins/installed.ts` (`INSTALLED_PLUGINS`, every manifest) and `game/src/plugins/installed.ts`
(`GAME_PLUGINS`). Add a plugin to both.

## Names

Everything a plugin adds is namespaced by its id (lower-case, `[a-z][a-z0-9-]*`):

* commands `creatures.giveCreature`, condition kinds `creatures.partyHas` (stored `{ kind, ...params }`, `PluginCondition`);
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

## Adding a plugin

1. `shared/plugins/<id>/manifest.ts` with `definePlugin({...})`; add it to `INSTALLED_PLUGINS`.
2. `game/src/plugins/<id>/index.ts` exporting a `GamePlugin`; add it to `GAME_PLUGINS`. One handler per `implemented` command
   (the test in `creatures.test.ts` checks this for every plugin), one evaluator per condition kind.
3. Tests: game handlers with `makeRig()` and a `PluginHost` built from `buildPluginBundle(...)` (see `creatures.test.ts`);
   manifest checks are in `editor/src/lib/plugins.shared.test.ts`.
4. `npm run assets:sync` to refresh `game/public/data/plugins.json`.

## Creatures (the monster-taming plugin)

A skeleton for now (`shared/plugins/creatures/manifest.ts`, `game/src/plugins/creatures/`):

* settings: party size, level cap, wild encounters on/off;
* collections: Elements, Species (stats, elements, sprite, learnset, evolution), Moves, Trainers (team, reward);
* commands: Give Creature and Heal Party (implemented), Start Battle (planned, yields, `won` / `lost` branches);
* condition: Party has (a species, or any creature, at least N);
* game: the `Party` (party + storage, saved with the game), provided as the `creatures.party` service.

Battles, catching, wild encounters, experience and evolution are to come, inside this plugin.

## Not there yet

See docs/future-issues.md "Plugins": plugin map node types and entity components, plugin prefabs, a preload hook for a plugin's
own assets, and moving the `encounters` map layer (core data today, creature-specific) into the Creatures plugin.
