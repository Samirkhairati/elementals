# Phase 6: plugins everywhere and polish

> Later: the Ambience plugin described here was removed (docs/plugins.md "The test-only plugin").

The work asked for on 2026-11-29: phase 6 of `docs/scenes-and-scripting-plan.md` (GitHub issue #57), on the branch
`claude/phase6-plugins-polish-d22532`, cut from the phase 5 branch. This file is the checklist; items are ticked as they land
(commit hash after the item).

Status legend: `[ ]` open, `[x]` done, `[~]` partly (what is missing is said).

## Where plugins stood

A plugin (`shared/plugins/<id>/manifest.ts` + `game/src/plugins/<id>/`, docs/plugins.md) could already add commands,
condition kinds, collections (Database tables), components, painted map layers, prefabs, hooks, a script API and event nodes
(`entry: true` commands started with `ctx.fireEventNode`, though no plugin had one). Core only: **node types** that draw or
have a shape, **movement controllers**, **scripts** and **autoloads**, and scripts could not read a plugin's records the way
they read the project's resources. The Creatures plugin had no battles (Start Battle `planned`) and nothing read its Encounters
layer.

## The model in one paragraph

Each core-only thing gets one extension point that works like its core twin: a plugin **node type** is a node of the tree with
a box and props (like an Area or a Sprite, built from a `FieldDef` schema), a plugin **controller** is one more choice of the
Movement component, plugin **scripts** are `defineScript` modules shipped with the plugin (ids `<pluginId>:<name>`) that the
Script component, Call Script and autoloads use like the project's, plugin **autoloads** are declared in the manifest, and a
plugin's **collections are resources** to scripts (`game.resources('creatures.species')`). Everything stays namespaced, is hidden
in the editor while the plugin is off (and flagged where it is used), and is left out by the export and the game. A small
second plugin, **Ambience** (fireflies, a day cycle), uses the points Creatures does not need. Creatures gets its battles
(Start Battle implemented, a battle scene, a hook scripts can take over) and wild encounters from **terrain kinds** and the
**Areas** of nodes with a Wild Encounters component, with an event node On Wild Encounter; the old Encounters layer is still
read.

## A. Extension points

* [x] A1 **Resources**: a plugin's collections are resource tables to scripts: `game.resources('<pluginId>.<collection>')` gives
  the enabled plugin's records (the same `ResourceRecord` shape), nothing while it is off. Test: ScriptHost with a PluginHost. (6cec8e9)
* [x] A2 **Scripts**: a plugin ships scripts (`shared/plugins/<id>/scripts.ts`, a record of `defineScript` definitions, listed in
  `PLUGIN_SCRIPTS`, `shared/plugins/installedScripts.ts`); their ids are `<pluginId>:<name>`. The game puts the enabled plugins'
  scripts into the script registry; the editor lists them in the Script component's picker (metadata from `moduleMetadata`, no
  child Node) and their graph nodes (commands, conditions, events) in the palette. A Script naming a script of an off plugin is
  flagged (`plugin-off`). (6cec8e9)
* [x] A3 **Autoloads**: `autoloads: [{ name, script }]` in the manifest (`script` = one of its own scripts); the game starts them
  with the project's autoloads while the plugin is on, as `game.autoload('<pluginId>.<name>')`. The Plugins page lists them. (6cec8e9)
* [x] A4 **Behaviours (movement controllers)**: `controllers` in the manifest (`PluginControllerDef`: id `<pluginId>.<name>`,
  label, description, icon, `props`, `defaults`); Movement keeps `controller: '<pluginId>.<name>'` and its values in
  `controllerProps`; the Movement card lists the enabled plugins' controllers and builds the form from `props`; the game's
  `controllers` hook turns them into runtime components (with grid movement) that the plugin's systems drive; a plugin system may
  ask the map what is walkable (`ctx.walkable`). Off plugin = the entity stands still, `plugin-off` warning. (6cec8e9)
* [x] A5 **Node types**: `nodeTypes` in the manifest (`PluginNodeDef`: kind, label, description, icon, accent, `props`,
  `defaults`, `box` size in tiles); one tree type `pluginNode` (`{ type: 'pluginNode', kind, x, y, width, height, props }`, a
  leaf in the map root, a Node or an entity); Add Child Node lists the enabled plugins' types; the Properties panel edits its props
  and box; the canvas draws its box and icon; the export writes `pluginNodes` (map pixels, the parent entity's id); the game's
  `nodes` hook gets each one after the map loads and returns its cleanup. Off plugin = hidden in the menus, left out of the export. (e48dc55)
* [x] A6 **Event nodes**: already possible (`entry: true` + `ctx.fireEventNode`); now used (Creatures On Wild Encounter, Ambience
  On Nightfall / On Daybreak), documented, and `fireEventNode` passes `data` the run reads with `{ $signal: key }`. Plus
  `ctx.run(type, params, options)`: a plugin runs a command the way a script's `game.run` does. (6cec8e9; On Wild Encounter d4af0fc)
* [x] A7 The **Ambience** example plugin (`shared/plugins/ambience`, `game/src/plugins/ambience`): node type Fireflies, controller
  Skittish, script `ambience:lantern`, autoload Day cycle (`ambience:daycycle`), event nodes On Nightfall / On Daybreak, condition
  Is night, collection Moods (read by the day cycle as a resource), settings (day length, fireflies only at night). (6cec8e9, Fireflies e48dc55; "only at night" is the Fireflies node's own prop, the settings are Day length and Start at night)

## B. Creatures

* [x] B1 **Battles**: a pure battle model (`shared/plugins/creatures/battle.ts`: stats from species and level, damage with
  elements, turn order by speed, a seeded random); **Start Battle** implemented (trainer: the param or the Trainer Team of Self;
  wild: the species and level, or the encounter the run was started by); a battle scene (`creatures:battle`, turn by turn); the
  hook `creatures.battle` lets a script decide a battle instead; Won / Lost branches; lost without "Game goes on" heals the party
  and takes the player back to the last Heal Party spot. (ef537fa; the battle background for the canvas renderer 44b5158)
* [x] B2 **Wild encounters** from **terrain kinds** (setting Encounter ground, default `grass`) and from the **Areas** of a node
  with the **Wild Encounters** component (`creatures.wildEncounters`: a table of the new collection Encounter tables, or its own
  list, and a rate per step); the event node **On Wild Encounter** (`creatures.onWildEncounter`, data species / level) starts on
  that node (or on any node for terrain), else the plugin starts the battle itself. The old Encounters layer's cells still count
  (as ground kind `encounters`); no data is rewritten. (d4af0fc; a step is a move onto a neighbouring tile, so free movement counts, and ground encounters skip nodes with their own Wild Encounters: 44b5158). Deviation: there is no text plugin setting, so the encounter ground is each Encounter table's **Ground** field (default `grass`), not one plugin setting.
* [x] B3 **Trainer prefab** battles with its team: Won sets its self switch and says the trainer's defeat text, Lost has its own
  line; spotting and talking both lead there. (ef537fa)

## C. Help and docs

* [x] C1 Help for every node type and event node in the editor: a `help` text on each `NODE_TYPES` entry, component, event node
  and plugin type, shown in an `InfoTip` in the Properties panel's header, the Add Child Node menu and the event node form. (552ae8e; event nodes, plugin controllers and components already had their InfoTip)
* [x] C2 `docs/node-reference.md`, generated (`npm run docs:nodes`) from the node types, components, event nodes and the installed
  plugins' types; a test fails when it is stale. (f50b498)

## D. Starter project

* [x] D1 `npm run starter -- --out <dir>`: a clean copy of `project/` with the start map and every map reachable from it by warps
  (the Pokécentre, every demo and its pad), the data they need, nothing else (no test maps, no backups); a README in it on how to
  open it. Tests with `node --test`. (4799f68; map scenes 49b2212)

## E. Demo

* [x] E1 The **Plugin Grove** (`demo-plugins`, `npm run demo:plugins`, a Pokécentre pad): a station per item with a sign. (09587e9: nine stations, the Pokécentre pad at (0, 8), played in the game, see docs/phase6-report.md)

## F. Wrap-up

* [x] F1 Docs: docs/plugins.md, docs/game-runtime.md, docs/engine-design.md, CLAUDE.md, the scenes plan's Phase 6 status,
  docs/future-issues.md. (8f52daf)
* [x] F2 `docs/phase6-report.md`. (8f52daf)
