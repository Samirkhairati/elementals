# Scripting v2, scenes as maps, camera and player scene

> The demo maps named here were merged into one map per kind of feature later: docs/demo-maps.md says where each part is now.

The work asked for on 2026-11-29: close the gaps of phase 4 (scripts), make the scripting system scalable, let maps and scenes meet,
add a Camera node and make the player a scene. Every item has tests and a demo. This file is the checklist; tick items as they land
(commit hash after the item).

Status legend: `[ ]` open, `[x]` done, `[~]` partly (what is missing is said).

## A. Fixes

* [x] A1 Built-in signals reach scripts: a script's `connect('body_entered', ...)` counts as listening (TriggerSystem
  `listenedSignals` also asks the runtime for the names scripts listen to).
* [x] A2 A save system: `game/src/core/saveGame.ts` collects the map, the player, game flags, appearance, plugins and scripts into one
  JSON snapshot (slots in localStorage); commands **Save Game** / **Load Game**; scripts get `save()` / `load(data)` (node scripts by
  node id, autoloads by name) and `game.save(slot)` / `game.load(slot)`.
* [x] A3 Typed, named Call Script arguments: a method may declare `params` (FieldDefs) next to its function
  (`methods: { goTo: { params: [...], run(p) {...} } }`); Call Script shows a field per param and stores `values: { floor: 2 }`; the game
  cleans values by the declaration; the positional `args` list stays for plain functions and old graphs.
* [x] A4 Validation: Call Script names a method the target's script has (`missing-method`), argument count / required params.
* [x] A5 Node props survive renames: the Script card shows the node's current name, warns when the node is gone (`missing-node`).
* [x] A6 `tween` with `{ collide: true }` stops at walls/bodies; x/y tweens carry Platform riders.

## B. Authoring

* [x] B1 Monaco on the Scripts page with the TypeScript worker and the SDK types (autocomplete, hover, red underlines).
* [x] B2 `npm run scripts:check` (tsc + guard-rail lint over `project/scripts`), part of `verify`.
* [x] B3 Errors with file:line (scripts are type-stripped position-preserving so stack lines are the source's), `game.log`
  to a log list in the debug HUD (`this.log` was left out: it would take the name `log` from the script's methods).
* [x] B4 `docs/script-api.md` generated from `shared/script/types.ts` (`npm run scripts:docs`, a test checks it is current).
* [x] B5 New Script from a template (NPC behaviour, puzzle piece, autoload, command pack, plugin hooks, helper module).

## C. API

* [x] C1 `game.run(type, params, { self?, other? })`: any catalog command (core, plugin, script) from a script, awaited.
* [x] C2 Plugins and scripts: `game.plugin(id)` (what the GamePlugin's `scriptApi` gives, typed by `PluginScriptApis` in
  shared/plugins/scriptApis.ts); **hooks** declared in a manifest (`hooks: [{ id, label, mode: 'first' | 'all' }]`, typed by
  `PluginHooks`), implemented by scripts (`hooks: { 'creatures.giveLevel'(input) {...} }`), called by the plugin
  (`ctx.scripts.ask` / `notify`); a `pick` setting kind (`pick: 'script'` with a `hook`, or `'scene'`) picks one. Creatures: Level rule,
  `creatures.giveLevel`, `creatures.creatureGiven`, `game.plugin('creatures')` (party, storage, give, heal, count). Chain mode was
  left out: `first` plus a picked script covers "one rule decides", `all` covers notices.
* [x] C3 Signals with data: `signals: { arrived: { floor: 'number' } }` (array form kept), `emit(name, data)`, listeners get `data`,
  `await node.signal('arrived')`.
* [x] C4 Declared vars: `vars: { visits: prop.number(0) }` (bool, number, text) become node variables: declared with the instance
  (`GameFlags.declare(..., { keep: true })`, so the node's own declaration keeps its initial value), typed as `this.vars.visits`,
  listed by the editor's variable pickers (`lib/scriptVars.ts`) and on the Script card; `vars` is no method name any more.
* [x] C5 Runtime scenes: `game.spawn(sceneId, at)`, `node.destroy()`; commands Spawn Scene (store the root in a Node variable) and
  Destroy Node; `assets:sync` writes `data/scenes/<id>.json` + `data/scenes.json`, the Preloader loads them (`world/sceneSpawner.ts`).
* [x] C6 More game: `game.camera`, `game.input.held(dir)` / `on(key)` for every key, `game.findPath`, `node.canSee`, `game.random`
  (seedable), `game.ui` (toast / custom text).
* [x] C7 Typed autoload handles: `game.autoload<typeof Clock>('clock')`.

## D. Scale

* [x] D1 Shared modules: plain `.ts` helpers imported by scripts (not scripts themselves) work everywhere and are documented.
* [x] D2 Per-script timing (ms per frame) in the debug HUD: own time per script, averaged, with a peak and the instance count (`scripting/timings.ts`).
* [x] D3 Project script tests: `project/scripts/**/*.test.ts` run with a rig (`npm run scripts:test`, part of `verify`):
  `elementals/testing` (`scriptTest`, `describe` / `it` / `expect`; contract shared/script/testing.ts, bodies
  game/src/test/projectTesting.ts), the Script test template, tests kept out of the game.
* [x] D4 Guard rails: no DOM / network globals in project scripts (lint in `scripts:check`).
* [x] D5 Script packs: a folder with `pack.ts` (`definePack`: name, description, settings, autoloads) shown on the Scripts page
  (Enabled, settings in project/packs.json); `data/packs.json`, the enabled packs' autoloads join the game's; `game.pack(id)`;
  the Script pack template; demo `stepcounter`.

## E. Graph data (phase 5, first part)

* [x] E1 A param takes a value from a variable or a signal's data (`{ $var: ref }` / `{ $signal: 'floor' }`), shown in the editor:
  `shared/engine/paramSources.ts`, resolved by the interpreter before the handler, the `{}` menu of `ParamFields`
  (`events/ParamSource.tsx`), validation and summaries; docs/event-graph-spec.md "Param sources".
* [x] E2 Call Script can store its result in a variable.

## Maps, scenes, camera, player

* [x] S1 Camera (a component, not a node: it draws nothing; `current`, offset, own lag, zoom, limits of the map or a box), the game's
  camera driven by it (`CameraController`); commands Camera Follow / Pan / Zoom / Reset; `game.camera`. The game settings are the defaults.
* [x] S2 The player is a scene (`scenes/player.json`, built in, editable); Game Settings › Player scene; `spawnPlayer` places it:
  `shared/playerScene.ts`, `game/src/world/playerScene.ts`; docs/game-runtime.md "The player scene".
* [x] S3 Tiles in scenes: TileMap / collision tiles in a scene keyed by col,row from the origin; instances stamp them into the map:
  `shared/sceneCells.ts` (`cellAnchor`, `bakeCells`), the export, canvas and minimap; docs/maps.md "Tiles in scenes".
* [x] S4 Map scenes: a scene file with `map` is a whole map (`isMapScene`); maps and scenes convert through `sceneOfMap` / `mapOfScene` (shared/mapScene.ts); Save as Map Scene, opened as the map, exported as a game map, instanced as a room.
* [x] S5 Play scene: the editor's Play button and the game's `?scene=<id>` put a scene on its play map (`data/scene-maps/<id>.json`, written by the sync) with the player below it; a map tab's Play exports the map and opens `?map=`.

## Demos

* [x] Script Lab 2 (`demo-scripts2`, `npm run demo:scripts2`, a pad in the Pokécentre at (1, 8); c431084): hooks, run commands, signals
  with data, spawn, save / load, typed Call Script, camera; scripts in `project/scripts/demo2/` with project tests.
* [x] Camera & Player demo (`demo-camera`, `npm run demo:camera`, a pad in the Pokécentre at (1, 6); c082b36): a Camera that is not
  current (lookout), one that travels with a box limit (ranger), Camera Zoom on an Area, huts from the tile scene `demo/hut`, the map
  scene `demo/flower-garden` as a room and as its own map (`flower-garden`), an Instance of the player scene changed by overrides,
  Play. New demo builders share `scripts/demos/kit.mjs`.
