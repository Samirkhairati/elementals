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
| Manifest | `shared/plugins/<id>/manifest.ts` | Pure data and functions: id, version, settings, collections (database tables), commands and event nodes, condition kinds, entity components, map layers, node types, movement controllers, autoloads, hooks, prefabs. Built with `definePlugin` and the helpers in `shared/plugins/sdk.ts`. |
| Scripts | `shared/plugins/<id>/scripts.ts` | `defineScript` modules the plugin ships (ids `<pluginId>:<name>`), listed in `PLUGIN_SCRIPTS` (`shared/plugins/installedScripts.ts`). Optional. |
| Game part | `game/src/plugins/<id>/` | A `GamePlugin` (`game/src/plugins/types.ts`): command handlers, condition evaluators, component / controller / node makers, systems, scenes, save/load. Optional (a data-only plugin has none). |
| Editor part | `editor/src/plugins/` | Nothing per plugin yet: the editor builds everything from the manifest (tables, forms, palette, conditions, settings). |

Installed lists: `shared/plugins/installed.ts` (`INSTALLED_PLUGINS`, every manifest) and `game/src/plugins/installed.ts`
(`GAME_PLUGINS`). Add a plugin to both.

## Names

Everything a plugin adds is namespaced by its id (lower-case, `[a-z][a-z0-9-]*`):

* commands `creatures.giveCreature`, condition kinds `creatures.partyHas` (stored `{ kind, ...params }`, `PluginCondition`);
* entity components `creatures.trainerTeam` (see "Components" below), node types `ambience.fireflies`, movement controllers
  `ambience.skittish`, event nodes `creatures.onWildEncounter`;
* scripts `ambience:lantern` (a colon: a script id is a path in the project, `<pluginId>:<name>` cannot clash with one), autoloads
  `ambience.daycycle`;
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

## Switching a plugin off

Nothing a project made with a plugin is deleted when it is switched off: graphs keep its commands, entities its components,
maps its layers and nodes, `project/plugins/<id>/` its records. The editor flags them (`plugin-off`), the export leaves the
layers, components and nodes out and the game skips the rest (the tables below); switching it back on brings everything back.
Before the Plugins page switches off a plugin the project uses, it looks for the plugin's ids in the scenes and levels, any
`project/maps` file, the common events, `prefabs.json` and `autoloads.json` (`editor/src/plugins/pluginUsage.ts`: values and
keys that equal one of its namespaced ids, so a plain word never matches) and asks first, listing each place and what of
the plugin it uses ("Map market: Encounters layer"); nothing found switches it off at once.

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

**Event nodes.** A command with `entry: true` and `category: 'when'` is an event node ("When" in the palette, like On Interact),
with its own `blocks` / `priority` params by convention. The game part starts it with `ctx.fireEventNode(type, { entity?, other?,
data?, accept? })`: every listening node (or only `entity`'s), Other = `other`, and `data` is what the run's params read with
`{ $signal: key }` (the same source a signal's data uses); it returns how many runs started, so a plugin can do something itself
when nobody listens. Ambience fires On Nightfall / On Daybreak when the time changes; Creatures fires On Wild Encounter with
`{ species, level, ground }` and starts the battle itself when it returns 0.

**Running commands.** `ctx.run(type, params, { self?, other?, data?, blocking?, signal? })` runs any command of the catalog (core,
its own or another plugin's) as a one-node event, the way a script's `game.run` does, and resolves true when it ran to the end.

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

## Node types

A plugin may add **node types** that have a box and props but no picture of their own (`nodeTypes` in the manifest,
`PluginNodeDef`: `kind` `<pluginId>.<name>`, label, description, `help`, lucide icon, accent colour, `props`, `defaults`, `size`
in tiles). `shared/plugins/pluginNodes.ts` has `pluginNodeTypes` / `pluginNodeType` / `pluginNodeValues`.

* **Tree**: one node type for all of them, `pluginNode` (`{ type: 'pluginNode', kind, x, y, width, height, props }`: the anchor in
  map pixels, the box bottom-centred on it like an Area's), a leaf the map root, a Node or an entity can hold. Moving or turning
  its parent carries it.
* **Editor**: Add Child Node lists the enabled plugins' types (with their help); the Properties panel shows its size and a form
  built from `props` (testid `plugin-node-<kind>`; an off plugin's is flagged); the canvas draws a dashed box in the accent colour
  with its label and anchor, picked and dragged like a body (`KonvaPluginNodes`).
* **Export**: the map's top-level `pluginNodes` array (`ExportedPluginNode`: kind, plugin, name, x, y, width, height, props,
  `parent` = the owning entity's id, `visible`); left out while the plugin is off.
* **Game**: after the map loads, the plugin's `nodes` hook (by kind) gets a `PluginNodeContext` (the node, its parent entity, and
  `graphics()` for a Phaser Graphics) and returns `{ update?, destroy? }`; they are destroyed with the map. Ambience's
  **Fireflies** is one.

## Movement controllers

A plugin may add **behaviours**: choices of the Movement component's `controller` beside wander / patrol / follow (`controllers` in
the manifest, `PluginControllerDef`: id `<pluginId>.<name>`, label, description, `help`, icon, `props`, `defaults`). The entity
keeps `controller: '<pluginId>.<name>'` and its values in Movement's `controllerProps`; the Movement card lists the enabled
plugins' controllers and builds the form from `props`. In the game the plugin's `controllers` hook turns them into runtime
components (`ecs/pluginControllers.ts`, the entity gets grid movement as with any controller) that the plugin's own systems
drive; `ctx.walkable(col, row, mover)` says whether a tile is free. Off plugin = the entity stands still (`plugin-off` warning).
Ambience's **Skittish** is one.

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
5. adds the plugin's `menu` pages to the game menu (a bag, a party, a quest log; ids `<pluginId>.<name>`, docs/game-runtime.md "The
   game menu");
6. `save()` / `load()` give each plugin its own slot `{ <id>: { version, state } }`;
7. `destroy()` takes all of it down again (handlers, systems, bus listeners, menu pages, scenes).

`ctx` (see `GamePluginContext`) gives the settings, the plugin's records, the world, flags, inventory, `refreshStates()` (call it
when something a condition reads changed), the event bus, services, `fireEventNode` and `run` (see "Events"), `walkable(col, row,
mover?)`, `terrainAt(col, row)` (the loaded map's terrain kind, `''` = none), `scripts` (hooks, see below), and **scenes**:
`ctx.scenes.add(key, SceneClass)` or `ctx.scenes.add(key, { load: () => import('./MyScene').then((m) => m.MyScene) })` (loaded
the first time it runs, so the plugin's module does not import Phaser and its tests run in Node), then `await ctx.scenes.run(key,
data, signal)` pauses the map, locks input, runs the scene and resolves with what it passes to `data.finish(result)`. That is how
`creatures.startBattle` runs a battle and takes its `won` / `lost` branch.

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

Creatures has `creatures.giveLevel` (`first`, `{ species, level }` -> a level; the **Level rule** setting picks the script),
`creatures.creatureGiven` (`all`, `{ creature, to }`), both run by Give Creature and the script API's `give`, and
`creatures.battle` (`first`, `{ kind, trainer, foes, party }` -> `'won'` / `'lost'`, or nothing to play the battle; the **Battle
rule** setting picks the script). The **Plugin hooks** script template answers the first two.

### Plugin scripts, autoloads and resources

* **Scripts**: a plugin ships `defineScript` modules (`shared/plugins/<id>/scripts.ts`, a record by name, listed in
  `PLUGIN_SCRIPTS`; the game part also lists them as `GamePlugin.scripts`). Their ids are `<pluginId>:<name>`. While the plugin is
  on the game puts them into the script registry, so the Script component, Call Script and the graph nodes a script registers
  (`script.<id>.<name>`) use them like the project's; the editor lists them in the Script component's picker (metadata from
  `moduleMetadata`, no child Node needed), their graph nodes in the palette's plugin section, and the Scripts page shows them
  below the project's, read-only (`scripts/PluginScripts.tsx`: the plugin's `scripts.ts`, read as text with `import.meta.glob`,
  scrolled to the script, and what it declares). A Script naming one of an off plugin is flagged
  `plugin-off` and does not run. They reach their plugin through `this.game.plugin('<id>')`.
* **Autoloads**: `autoloads: [{ name, script, description? }]` in the manifest (`script` is one of its own); the game starts them
  with the project's autoloads while the plugin is on, as `game.autoload('<pluginId>.<name>')` (Call Script's autoload too). The
  Plugins page lists them.
* **Resources**: the enabled plugins' collections are resource tables: `this.game.resources('<pluginId>.<collection>')` gives
  their records (the `ResourceRecord` shape, cleaned), nothing while the plugin is off.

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

`shared/plugins/creatures/manifest.ts`, `game/src/plugins/creatures/`:

* settings: party size, level cap, wild encounters on/off, Level rule (a script with `creatures.giveLevel`), Battle rule (a script
  with `creatures.battle`);
* collections: Elements (colour, strong / weak against), Species (stats, elements, sprite, learnset, evolution), Moves, Trainers
  (team, reward, what they say when beaten), **Encounter tables** (`creatures.encounter-tables`: Ground, chance per step, creatures
  with a level range and a weight);
* commands: Give Creature, Heal Party (also remembers where the player stands: a lost battle comes back there), **Start Battle**
  (trainer: the param or the Trainer Team of Self; wild: the species and level, or with no species the encounter that started the
  run; `won` / `lost` branches; Say the defeat text; Game goes on when lost, else losing heals the party, takes the player to the
  last Heal Party spot and ends the event);
* event node: **On Wild Encounter** (`creatures.onWildEncounter`, data `species`, `level`, `ground`);
* map layer: **Encounters** (`creatures.encounters`, one per map; its cells are the ground `encounters`);
* built-in scene: **Trainer** (`creatures.trainer`: Sight 4 tiles, On Spotted / On Interact: "!", walks up, Start Battle; Won sets
  self switch A, then it only talks; Lost has its own line);
* components: **Trainer Team** (`creatures.trainerTeam`: a trainer of the database and/or the team listed on the character) and
  **Wild Encounters** (`creatures.wildEncounters`: a table or its own list and a chance, for the node's Areas);
* condition: Party has (a species, or any creature, at least N);
* game: the `Party` (party + storage + the heal spot, saved with the game, the `creatures.party` service), the battles
  (`creatures.battles` service);
* scripts: `game.plugin('creatures')` and the hooks `creatures.giveLevel` / `creatures.creatureGiven` / `creatures.battle`.

**Battles.** `shared/plugins/creatures/battle.ts` is the pure model: battlers from species and level (HP and stats from the base
stats, the last four learned moves with power, Struggle when none), damage with the element chart (x2 strong, x0.5 weak), turns
by speed (the player wins ties), a seeded random, `autoBattle` for a whole fight. Start Battle asks the `creatures.battle` hook
first; else it runs the scene `creatures:battle` (`BattleScene.ts`, loaded lazily: HP panels, the move menu with arrows / 1-4 /
Enter / a click, a line per event) and falls back to `autoBattle` where no scene can run (tests). The party's HP is written back.

**Wild encounters.** `encounters.ts`: the `WildEncounterSystem` counts a step whenever the player moves onto a neighbouring tile
(tile-based or free movement; warps, Set Position and a new map do not count) while input is free. Where: the Areas of a node with
Wild Encounters (its list, else its table's; its chance, else the table's, else 10%), else encounter ground (the terrain kind an
Encounter table names as its Ground, `ctx.terrainAt`), else a cell of the old Encounters layer (ground `encounters`). Met: On Wild
Encounter starts on that node (for ground: on every node that has no Wild Encounters of its own); when none started, the plugin
runs Start Battle (wild, the met creature) itself. Nothing in the map data is rewritten.

Not there yet: catching, experience and evolution, prize money, creature sprites in battle (coloured discs with the initial).

## Ambience (the example plugin)

`shared/plugins/ambience/`, `game/src/plugins/ambience/`: a small plugin that uses the extension points Creatures does not need.

* settings: Day length (seconds of a whole day), Start at night, Day look / Night look (a look profile, `pick: 'lookProfile'`: every
  look fades to it as the time turns, at once at the start and after a load; none = the looks are left alone) and Look fade (ms);
* collection: Moods (`ambience.moods`: when, what it says, a colour), read by the day cycle as a resource;
* scripts: `ambience:daycycle` (run as the autoload `ambience.daycycle`: switches day and night every half day, toasts the next
  mood; methods `untilChange()`, `skip()`) and `ambience:lantern` (a node script: pulses at night; props period and low);
* event nodes: On Nightfall / On Daybreak; condition: Is night; command: Set Night;
* controller: **Skittish** (runs a few tiles away from the player, then rests; props range, distance, rest);
* node type: **Fireflies** (a swarm drifting in its box above the map; count, colour, speed, only at night);
* game: `ctx.provide('time', ...)` for other plugins, `scriptApi` `{ isNight, setNight, dayLength }`, night saved with the game.

The **Plugin Grove** demo (`demo-plugins`, `npm run demo:plugins`, the Pokécentre pad at (0, 8)) has a station per piece of both
plugins; `docs/node-reference.md` (`npm run docs:nodes`) lists what every installed plugin adds.

## Not there yet

See docs/future-issues.md "Plugins": a preload hook for a plugin's own assets (pictures for plugin nodes and battle sprites),
plugin node types with a picture of their own, and plugins that are loaded rather than compiled in.
