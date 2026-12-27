# Phase 6 report: plugins everywhere and polish

> Later: the Ambience plugin described here was removed (docs/plugins.md "The test-only plugin").
>
> The demo maps named here were merged into one map per kind of feature later: docs/demo-maps.md says where each part is now.

Phase 6 of `docs/scenes-and-scripting-plan.md` (GitHub issue #57), done on 2026-11-30 on the branch
`claude/phase6-plugins-polish-d22532`. The checklist with a commit per item is `docs/phase6-plan.md`; the reference is
`docs/plugins.md` (every extension point, the Creatures and Ambience plugins) and the generated `docs/node-reference.md`.

## What was built

| Piece | Where | Commit |
|---|---|---|
| Plugin scripts (`<pluginId>:<name>`), autoloads, movement controllers, collections as script resources; the Ambience example plugin (day cycle, lantern, Skittish, On Nightfall / On Daybreak, Is night, Set Night, Moods) | `shared/plugins/{controllers,installedScripts}.ts`, `shared/plugins/ambience/`, `game/src/plugins/{PluginHost,types}.ts`, `game/src/ecs/pluginControllers.ts`, `game/src/scripting/`, editor Movement / Script cards, Plugins page | 6cec8e9 |
| Plugin node types: `pluginNode` in the tree, Add Child Node, Properties card, canvas box, export `pluginNodes`, the game's `nodes` hook; Ambience Fireflies | `shared/plugins/pluginNodes.ts`, `shared/sceneTree.ts`, `shared/mapExport.ts`, `editor/.../KonvaPluginNodes.tsx`, `PropertiesPanel.tsx`, `game/src/plugins/ambience/fireflies.ts` | e48dc55 |
| Creatures battles: the pure battle model, Start Battle implemented, the `creatures.battle` hook, the `creatures:battle` scene (lazy), heal spot, the Trainer prefab's Won / Lost | `shared/plugins/creatures/battle.ts`, `game/src/plugins/creatures/{index,BattleScene,party}.ts`, `shared/plugins/creatures/prefabs.ts` | ef537fa |
| Creatures wild encounters: Encounter tables with a Ground, the Wild Encounters component, the old layer as ground `encounters`, On Wild Encounter, `ctx.terrainAt` | `shared/plugins/creatures/manifest.ts`, `game/src/plugins/creatures/encounters.ts`, `game/src/ecs/systems/SpatialSystem.ts` | d4af0fc, 44b5158 |
| Help for every node type: an (i) by the type in the Properties panel and in Add Child Node | `shared/nodeTypes.ts` (`NODE_HELP`), `PropertiesPanel.tsx`, `SceneTree.tsx` | 552ae8e |
| `docs/node-reference.md`, generated (`npm run docs:nodes`), with a staleness test | `scripts/lib/node-docs.mjs`, `scripts/node-docs.mjs` | f50b498 |
| `npm run starter -- --out <dir>`: a clean project copy with the maps reachable from the start map | `scripts/lib/starter.mjs`, `scripts/starter-project.mjs` | 4799f68, 49b2212 |
| The Plugin Grove demo | `scripts/demos/plugins.mjs`, `project/maps/demo-plugins.json`, demo records under `project/plugins/` | 09587e9 |
| Docs (plugins.md, game-runtime.md, engine-design.md, CLAUDE.md, the scenes plan, future-issues.md) and this report | `docs/` | 8f52daf |

## How to use it

* **Write a plugin**: docs/plugins.md "Adding a plugin". The manifest declares everything (settings, collections, commands and
  event nodes, conditions, components, layers, node types, controllers, autoloads, hooks, prefabs); scripts go into
  `shared/plugins/<id>/scripts.ts`; the game part is a `GamePlugin` with handlers and the `components` / `controllers` / `nodes`
  hooks. Ambience is the small example of each point; read its manifest and `game/src/plugins/ambience/index.ts` side by side.
* **In the editor**: turn a plugin on in **Plugins**; its tables show in the Database, its node types in Add Child Node, its
  components in Properties › Add component, its controllers in the Movement card, its scripts in the Script card's picker, its
  event nodes and commands in the palette. Every node type has an (i) saying how it works.
* **Wild creatures**: name a terrain kind on the map's Terrain node (e.g. "tall grass"), make an Encounter table with that Ground;
  or give a node an Area and the Wild Encounters component. Add On Wild Encounter to react (its data: species, level, ground);
  without one the battle starts by itself.
* **Trainers**: place the Trainer prefab, pick a trainer of the database in its Trainer Team; it battles when it spots the player
  or is talked to. A script with the `creatures.battle` hook (picked in the Battle rule setting) can decide battles instead.
* **A starter project**: `npm run starter -- --out ../my-game` (or `--dry-run` to see what it keeps); its README says how to open
  it in the editor (`ELEMENTALS_PROJECT_DIR`) and play it.

## The Plugin Grove, station by station

`?map=demo-plugins`, or the Pokécentre pad at (0, 8) (arrives at (15, 13)); the mat at (15, 18) goes back. Each was played in the
game (preview server on this worktree's port, `?debug=1&renderer=canvas`, driven through `window.__game` with the Phaser loop
stepped by hand because the browser pane was hidden):

1. **Night post** (3, 8): Make it night / day (Set Night) and Skip (Call Script `skip` on the autoload `ambience.daycycle`). Played:
   night falls, day breaks with the toast "Birds greet the morning." (a Moods record read as a resource).
2. **Lantern** (7, 8): the Script `ambience:lantern`. Played: its alpha pulses 0.3 to 1 at night and stays 0.3 by day.
3. **Fireflies**: two swarms. Played: the yellow one (Only at night) is hidden by day and shown at night, the green one always.
4. **Owl** (15, 8): Day / Night states, Night with the condition Is night. Played: "!" on nightfall, "zZ" on daybreak, and at
   night talking gives the Night state's line.
5. **Rabbits** (fenced meadow): Movement controller Skittish. Played: walking up, both ran away and stayed inside the fence.
6. **Ranger** (25, 4): the Trainer prefab with the database trainer Grove ranger (Embercub Lv 5). Played: spotted, "!", walked up,
   "Let's battle!", the battle scene, won, the defeat text from the database, then "You beat me fair and square." (self switch A);
   the partner's HP came back from the battle.
7. **Keeper** (27, 8): Give Creature (a Sproutle Lv 8) and Heal Party (also the heal spot). Played: both.
8. **Meadow** (2-7, 14-17): terrain kind "grove grass", the table Grove meadow. Played with free movement: a wild Sproutle battle
   started by itself after a step.
9. **Reeds** (22-27, 15-17): an Area with Wild Encounters (table Grove reeds) and its own On Wild Encounter. Played: "Something
   rustles in the reeds...", then a wild Puddlit (from the table, species and level from the event's data).

Also replayed: every demo map loads with no script problems (Trigger Gallery, Behaviour Park, Script Lab, Script Lab 2, Scene
Workshop, Camera & Player, Data Lab, city, Pokécentre); the Data Lab's Calculator ("7 + 5 = 12") and Merchant (the function:
"A 15% tip on 80 coins is 12 coins"); Script Lab 2's Breeder (the `creatures.giveLevel` hook: a Sproutle at 5 + 10 = 15). In the
editor harness (a copy of project/): the grove opens, the Fireflies boxes draw with their labels, the Fireflies card shows its
size and props, the Reeds node shows its Area and the Wild Encounters card (table Grove reeds, 25%).

## Tests

Colocated with each piece: `editor/src/lib/pluginExtensions.shared.test.ts`, `pluginNodes.shared.test.ts`,
`editor/src/scripts/pluginScripts.test.tsx`, PropertiesPanel / SceneTree / Movement card tests, `game/src/plugins/ambience/
ambience.test.ts` (day cycle, lantern, Skittish, Fireflies), `game/src/plugins/creatures/battles.test.ts` (model, Start Battle,
hook, scene, heal spot, Trainer prefab), `encounters.test.ts` (tables, ground, Areas, the old layer, free movement, warps, nodes
with their own Wild Encounters), `scripts/lib/node-docs.test.mjs` (the reference is current), `scripts/lib/starter.test.mjs`
(reachability through events, placed scenes and map scenes; the copy; refusals). The real-map hydration test now registers the
controllers of the plugins the game ships. `npm run verify` is green: game 74 files / 854 tests, editor 228 / 3094, scripts 225, project scripts 13.

## Fixes found on the way

* Wild encounters counted a step only at the end of a grid move, but this project moves freely (`movement.tileBased: false`), so
  no encounter ever happened in the real game. A step is now a move onto a neighbouring tile (44b5158).
* A ground encounter also started the On Wild Encounter of a node that has its own Wild Encounters (the reeds spoke in the
  meadow); such nodes now hear their own Areas only (44b5158).
* The battle background was a gradient fill, which the canvas renderer draws black; solid bands now (44b5158).
* `npm run starter` reported the map scene `flower-garden` as missing; map scenes are followed and listed now (49b2212).
* The demo builder first placed the Trainer prefab at (0, 0) (the prefab's own Transform won); it keeps the tile's now.

## Follow-up: the collider view

In debug mode (`?debug=1`) **F2** (or `__game.debug.colliders = true`) draws the colliders of everything on the map, above it and
following the camera: the map's collision tiles and shapes (red), its edge (grey), every body (orange, the player's own
StaticBody from the player scene included; a non-solid Collider dashed), the character box walking characters stop each other with
(dashed pink), the feet box they are tested with against walls (yellow) and Areas (blue).
The debug HUD says `Colliders: ON/OFF (Press 'F2' to toggle)`. The geometry is pure and tested (`game/src/world/colliderView.ts`)
and uses the box functions `SpatialSystem` blocks with, so what is drawn is what blocks. Checked in the game on the Plugin Grove
(fence, NPCs, signs, the reeds' Area), Camera & Player (walls, houses, Camera Areas; the player walking, its 16 x 8 body drawn where
its Transform is each frame) and the city (its collision polygons); off by default, nothing drawn while off. A test spawns the player
from the shipped player scene and finds its body in the view. See docs/game-runtime.md "Collider view".

## Not done / known limits

* Encounters come from terrain kinds and Areas, not from signals (the plan's wording); the old Encounters layer still counts.
  The encounter ground is a field of each Encounter table, not a plugin setting (plugin settings have no text kind).
* Battles: no catching, experience, evolution, prize money or species sprites (the scene draws coloured discs with the initial).
* Ambience has no night look; the fireflies are faint on the day-coloured map. A Look profile per time of day is the likely way.
* The demo adds records (elements, moves, species, a trainer, encounter tables, moods) and switches Ambience on in project/; the
  day cycle therefore runs (and toasts its moods) on every map.
* `maps:check` reports city, market, neo and test as DRIFTED; that predates this phase and was left alone.
* More in docs/future-issues.md "Plugins".
