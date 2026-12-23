# Scenes, signals, behaviours and scripts: the plan

Status: **phase 1 implemented** (event nodes, Areas detect, bodies collide, groups), **typed variables** (schema 11) and
**phase 2 implemented** except the Path edited by dragging points on the map (see below). **Phase 3 implemented** (scenes, instances,
inheritance, scene tabs, the node type registry, revert arrows, plugin components; see "Phase 3"). **Phase 4 implemented** (SDK, metadata CLI,
sync, runtime, Call Script, script graph nodes, autoloads, resources, demo scripts, and the editor parts: the Script component card, the Scripts
page, the metadata in the palette). **Phase 5 implemented** (data wires and data nodes, position and list variables, functions,
For Each / Repeat / Sequence / Parallel, the graph debugger; the checklist is docs/phase5-plan.md, the report docs/phase5-report.md, the
demo the **Data Lab** `demo-data`). **Phase 6 implemented** (plugin node types, controllers, scripts, autoloads, resources and event
nodes; the Ambience example plugin (removed later); Creatures battles, wild encounters and the Trainer prefab's battle; help for every node type and
`docs/node-reference.md`; `npm run starter`; the checklist is docs/phase6-plan.md, the report docs/phase6-report.md, the demo the
**Plugin Grove** `demo-plugins`). Each phase has a GitHub issue (label `roadmap`), linked from the tracking issue "Scenes,
signals, behaviours and scripts".
Phase 1's demo is the **Trigger Gallery** map (`demo-triggers`: one signed station per event node, reached from the pad in
the Pokécentre; rebuilt by `npm run demo:gallery`, `scripts/demos/trigger-gallery.mjs`). Phase 2's is the **Behaviour
Park** (`demo-behaviours`, the pad beside it in the Pokécentre; `npm run demo:behaviours`, `scripts/demos/behaviours.mjs`). Phase 3's is the
**Scene Workshop** (`demo-scenes`, `npm run demo:scenes`, `scripts/demos/scenes.mjs`), phase 4's the **Script Lab** (`demo-scripts`,
`npm run demo:scripts`); both have a pad in the Pokécentre.

The goal: everything a Pokémon-like game needs can be built **without code** (node settings, prefabs, event graphs),
**reused** after a one-time setup (prefabs and scenes, script nodes in graphs), and **scripted in TypeScript** only for
the genuinely complex parts (surfing, battles, elevators with rules of their own). Godot is the model where it fits:
a game is a tree of nodes, nodes send signals, scripts attach to nodes, maps and prefabs are scenes. Every piece is
open to plugins with the same API the core uses.

## The model in one page

```
Scene (a saved node tree: a map, a prefab, a UI)
└─ Node                       type, properties, children, groups, optional script
   ├─ emits signals           body_entered, interacted, timeout, animation_finished, spotted, ... (+ the script's own)
   ├─ Event                   states (RPG Maker pages: conditions pick the active one)
   │  └─ graph                event nodes ("When ...") start runs; flow / condition / action / data nodes do the work
   └─ script (TypeScript)     lifecycle (ready, process, exit), signal handlers, exported properties, own graph nodes
```

* **Signals are how things happen.** Every trigger is a signal of some node, or of the game (map entered, input,
  a flag changed). An event node in a graph listens to one; a script method can connect to one. So a graph, a
  script and a plugin all react to the same thing in the same way.
* **Bodies collide, Areas detect.** A StaticBody (and, later, a moving CharacterBody) only blocks movement. An Area
  only detects: who entered, left or stays in it, who pressed the action key at it, which other Area touches it. An
  entity without an Area cannot be talked to or stepped on; one without a body does not block.
* **Groups, not tags.** Any node can be in any number of groups (Godot's groups). Graphs and scripts find nodes by
  group ("every node in `guards`"), event nodes filter by group ("when someone in `pushable` enters").
* **Three levels, one plumbing.** Settings and prefabs → event graphs → scripts. A script can add graph nodes and
  signals, so a complex thing written once becomes a visual building block (as plugin commands already are).

## The user's trigger list, mapped

| Trigger | Example | Event node (phase) |
|---|---|---|
| Enter | enter tall grass | **On Enter** an Area (who: player / any character / a group) (1) |
| Exit | leave a region | **On Exit** an Area (1) |
| While inside | poison zone | **While Inside** an Area, every N seconds (1) |
| Area overlap | spell hits enemy | **On Area Entered**: another node's Area touches this one (2, needs moving Areas) |
| Proximity interaction | talk to NPC | **On Interact**: action key at an Area, with a reach (1) |
| Directional interaction | read a sign | **On Interact** with *Only when facing it* and *From sides* (only from below, ...) (1) |
| Physical collision | projectile hits enemy | **On Bump**: someone walks into this body (1); moving bodies hitting each other (2) |
| Timer | bomb explodes | **On Timer** (repeat or once) (1); a Timer node with start / stop (4) |
| Input | press switch | **On Input**: a key action while the state is active (1) |
| Animation | sword attack frame | **On Animation**: a clip finished, or reached a frame (1) |
| Game state | quest completed | **On Game State**: conditions become true (1) |
| Tile-based | step on teleport tile | **On Enter** an Area of painted tiles (1); terrain-type triggers (2) |

Also: **On Near** (comes within N tiles, optional line of sight), **On Activated** (the state became active),
**On Map Enter / Leave**, **On Signal** (a custom signal from Emit Signal, or another node's signal), and later
**On Spotted** (a Sight node sees someone, phase 2) and **On Called** (a function graph, phase 5).

## Phase 1: event nodes, Areas detect, bodies collide, groups (schema 10)

* **Event nodes.** A state's graph starts from event nodes, any number of them; each has its own settings (which
  Area, who, reach, interval, blocking, priority...). They are catalog entries like commands (`entry: true`,
  category `when`), so plugins can add their own. The state keeps its name, conditions, appearance and solidity.
  The schema 10 migration turns a state's `trigger` and its settings into one event node in place of `start`
  (same node id, so wires stay), and a `playerEnter` state of a solid entity into On Enter + On Bump.
  Common events keep `start` ("When called").
* **Runs per event node.** An entity can run several of its event nodes at once (a background On Timer while On
  Interact talks); one run per event node; still at most one blocking run in the game.
* **Areas detect.** Interact / Enter / Exit / While Inside / Near use the entity's Areas only, never its body. The
  migration gives an entity whose events relied on its body (or on its tile) an Area of that shape, so nothing
  changes in play. An entity with only an Area exports an `Area` (no longer a non-solid Collider).
* **Who** caused the event is the command target **Other** (the one who entered, interacted, bumped or sent the
  signal).
* **Groups** replace Tag: `groups` on every node; the Tag component, its icon and colour are gone (a migrated tag
  becomes a group). Editor boxes take the colour of what they are: StaticBody red, Area blue.
* **Demo**: the *Trigger Gallery* map (`demo-triggers`), one labelled station per event node, reached from the
  Poke Centre's teleport pad.

## Variables, Godot-style (schema 11; before and in phase 2)

Self switches, global switches, variables and stages copied RPG Maker: four kinds of flag, each with its own command
and condition, and an event's local flags only ever on / off. Godot has one idea instead: a node has **typed variables**
(`@export var opened := false`), a scene has its own, and autoloads hold the global ones; scripts and the inspector read
and write them all the same way. The model:

* **A variable** has a name, a **type** (`bool`, `number`, `text`, `stage` = one of an ordered list of named values,
  `enum` = one of the values its node or map declaration lists in `options` (a Godot enum; node and map scope, the game's are
  stages), `node` = a reference to an entity, and since phase 5 `position` and `list`) and an initial value. It lives in one of three **scopes**:
  * **node**: declared on an entity node (`vars` on the node, the Properties panel's *Variables* card, like Godot's
    exported variables); every placed entity has its own values, kept per map and entity for the whole game (as self
    switches were). A node may also use a name it did not declare: it starts at the type's default (off, 0, '').
  * **map**: declared on the map (`vars` on the map, right-click a map › Settings…); one value per map, kept for the
    whole game.
  * **game**: the database's lists (`switches` = bool, `variables` = number, `stages` = stage, and `texts` = text).
* **One reference, one condition, one command.** A `VarRef` is `{ scope, type, name, node? }` (`node`: '' = this node,
  else an entity id: a node can read and write another node's variables). The condition **Variable** compares any of
  them (`==`, `!=`, and `<`... for numbers and stages, by order), and the command **Set Variable** writes any of them
  (bool: set / toggle; number: set, add, subtract, multiply, divide, modulo, from a constant, another variable or a
  random number; text: set / append; stage: set / advance; enum: set to one of its values / advance to the next,
  wrapping (`nextEnumValue`; a value it does not list is refused with a warning); node: set). No scripts needed.
* **Self switch is a preset**: one click adds the condition or command for a `bool` named A (B, C, D) on this node; the
  Variables card's *+ Self switch* declares one. Nothing else about self switches is special any more.
* **The type travels with the reference**, so the game never guesses: a `bool` game variable reads the switches,
  a `number` the variables (a switch and a variable may still share a name). Saves keep their shape: node `bool`
  variables are the self switches (`map/entity/name`), new maps hold the rest.
* **Migration (schema 11, `shared/engine/variables.ts` `migrateEventVariables` / `migrateGraphVariables`)**: `switch`, `variable`, `stage` and
  `selfSwitch` conditions (a state's conditions, the Conditional command, On Game State) become **Variable** conditions,
  and Set Switch / Set Variable / Set Stage / Set Self Switch nodes become **Set Variable** nodes, with the same ids, so
  wires stay. Maps, saved prefabs and common events migrate on load; nothing is written back until the author edits,
  and the game migrates defensively. The old kinds keep working in the game.
* **Phase 4 (scripts)** reads and writes the very same variables: `node.vars.opened = true`, `map.vars.visits += 1`,
  `game.vars.badges`, with the declared variables of a node being a script's exported properties (a script may declare
  more; the editor shows them in the same card). **Phase 5** adds data pins: *Get Variable* as a wire into any param.

**Implemented** (schema 11): the contract (`variables.ts`, `VarRef`, the `var` condition, `setVar` with `varRef` /
`varValue` fields, the old commands `hidden` in the palette), the migration, the game (`GameFlags.getVar` / `setVar` /
`declare`, snapshots with `nodeVars` / `mapVars` / `texts`), and the editor (Variable condition + Self switch preset,
`VarRefPicker` / `VarValueInput`, the Properties panel's Variables card, map variables in Map Settings, game-variable
usage in the Database). Not yet: a Database page for game `texts` (a text game variable is used by name), and the
`node` type has no command that uses its value yet (phase 4 / 5).

Why now: phase 2's behaviours (Sight, Patrol, the Trainer prefab) need per-node state beyond on / off ("has this
trainer battled?", "which patrol point is next?"), and every graph written before the change has to migrate once, so the
earlier the better.

## Phase 2: characters and behaviours

Implemented: On Bump both ways and On Area Entered / Exited (`game/src/events/TriggerSystem.ts`), the Patrol, Follow,
Sight and Platform nodes (`AIPathSystem`, `PlatformSystem`, `SightComponent`), the Approach and Emote commands, On
Spotted, the Trainer prefab, terrain kinds named on the Terrain node with On Terrain (`shared/terrain.ts`), and the
Behaviour Park demo. A patrol walks into a character standing on its path (a bump) and waits for them
(`WAIT_FOR_CHARACTER_MS`) before it walks around, like an NPC of the GBA games. A platform's riders slide onto the middle
of their tile, and a rider never steps into or out of the Areas of the platform it stands on (an elevator's On Enter does
not fire again when it arrives). Still open: the Path's points are edited as a list in the Movement node (and drawn on
the map), not yet dragged on the canvas like a shape's points.

* **CharacterBody**: an entity that moves is a character; NPCs block the player and each other while walking, and
  push events (On Bump) both ways. Area-vs-Area overlap (**On Area Entered / Exited**) for moving Areas.
* **Movement nodes**: Wander (exists), **Patrol** (a Path: loop, ping-pong, wait at points), **Follow** (a node or
  the player, keep a distance), Mover (routes, exists). A **Path** node (points on the map, edited like shapes).
* **Sight** node: a general sight in map pixels (`shared/engine/sight.ts`): `range`, `width`, `spread`, an eye offset, any of front / back / left / right,
  a fixed or own facing, blocked by walls and bodies / walls / nothing, and who it sees (the player, or characters of a group); one geometry for the game and the editor, with
  handles on the map for range, spread, width and the eye. The old line / cone are read as width 1 / spread 0 and width 0 / spread 89. Signals **spotted** / **lost** per target.
  The *Trainer* prefab: Sight → "!" → walk up to the player (new command **Approach**) → talk → battle (Creatures).
* **Moving platforms**: a **Platform** node moves its entity along a Path (or on command) and carries the bodies
  standing on its Area; it can open tiles to walking (a bridge over water, an elevator floor).
* Terrain-type triggers (every tile of a terrain: tall grass, ice) as event nodes of the map.
* Demos: a trainer alley, an elevator, a moving bridge, a patrol guard.

## Phase 3: scenes

**Status (implemented):** scene files and their store, the scene library (replacing the prefab library), the Instance node with
overrides, Editable Children, Make Local, Revert All Overrides, inheritance (New Inherited Scene), export flattening, `missing-scene` /
`scene-cycle` validation, the scene menus and dialogs, scene tabs (a node scene opens as a small map and saves back to its file), the
node type registry with property schemas (`shared/nodeTypes.ts`) and the schema-built node fields, per-property revert arrows in the
Properties panel (node fields, components, and the StaticBody / Area / AnimatedSprite nodes behind the Collider, Area and Sprite cards),
plugin components (see below and docs/plugins.md "Components") and the *Scene Workshop* demo. **Open:** moving a scene file between
folders with its instances rewritten (legacy prefab folders can be moved, scene files cannot yet).
See docs/maps.md "Scenes and instances".

* **Maps and prefabs are scenes** (`project/scenes/**.json`; a map is a scene whose root is a Map node). Prefabs
  become real **instances**: an Instance node points at a scene and stores only overrides; editing the scene updates
  every instance (with "editable children" and per-property revert). Scenes can inherit another scene.
* Open any scene in the map editor in its own tab; the Scene panel works the same for all of them.
* **Node type registry with property schemas** (docs/node-tree-plan.md phase 5): one inspector built from the
  schemas; plugins add entity components.
* The exporter flattens instances, so the game keeps loading flat maps until phase 4 needs the tree.

### Design

* **Scene files.** `shared/scenes.ts` (pure): `SceneFile = { schemaVersion, kind: 'node', root: SceneNode, description?,
  icon? }`, its id the path under `project/scenes/` without `.json` (`npcs/villager`), like a graphic's id. A map stays
  in `project/maps/` (it already is a scene whose root is the map: its ids, warps and exports do not move); "a map is a
  scene" means it can hold instances and be opened in a tab like any scene. The root of a node scene is one Node with
  its anchor at (0, 0) (as a prefab's is).
* **Prefabs become scenes.** The scene library (`editor/src/lib/sceneLibrary.ts`, replacing `prefabLibrary`) lists
  `project/scenes/**.json`, then the legacy `project/prefabs.json` entries as scenes `prefabs/<id>` (read only from that
  file: saving one writes `project/scenes/prefabs/<id>.json` and drops it from `prefabs.json`), then the built-ins.
  Nothing is written until the author saves. Menus say **Save Branch as Scene…** and **Instance Scene** (Godot's words);
  the Add Node menu's prefab list is the scene list (folders = sub-folders).
* **Instance node** (`type: 'instance'`, a Node: anchor `x` / `y` / `rotation`, `groups`, eye and lock):
  `scene` (the scene id), `overrides` (scene node id -> the properties that differ: `{ name?, visible?, x?, y?,
  components?: { Movement?: { speed: 2 } }, ... }`, a sparse deep patch), `editable?: true` (its children are shown and
  can be edited in the Scene panel and on the map: each edit is stored as an override) and `added?` (nodes the author
  added under the instance's nodes: scene node id -> nodes). `shared/sceneInstance.ts`: `expandInstance(instance,
  resolve)` builds the subtree: the scene's root as of now, the instance's anchor and overrides applied, every id made
  unique and stable as `<instance id>/<scene node id>` (nested instances nest the prefix), and every reference to a
  scene-local id inside it (event targets, On Signal senders, Follow targets, variable refs) mapped to the new id
  (an exact-string replace over the components: scene ids are uuids). A missing scene expands to an empty Node with a
  warning (`missing-scene`); a scene instancing itself (directly or not) is refused (`scene-cycle`).
  `diffOverride` / `setOverride` / `revertOverride` give the inspector its marks: a property that differs from the
  scene shows a revert arrow.
* **Editing the scene updates every instance**: instances are expanded from the scene library when the map is drawn,
  exported or validated; a scene saved in another tab re-expands every open map's instances.
* **Inheritance**: a scene whose root is an Instance of another scene (**New Inherited Scene…** on a scene) is an
  inherited scene, exactly as in Godot: its overrides and added nodes are what it changes.
* **Tabs.** The map editor gets a document tab strip (maps and scenes; open, switch, close, a dot while unsaved). A
  node scene opens as a small map (`sceneAsMap`: a blank 20 x 15 tiles canvas, its root placed in the middle) and
  saves back to its file; the Scene panel, Properties and the map tools work the same.
* **Node type registry** (`shared/nodeTypes.ts`): `NODE_TYPES` grows a property schema per type (`props: FieldDef[]`
  for the fields kept on the node, the same `FieldDef` the component registry and plugin collections use), and the
  Properties panel builds the node's own fields from it (custom editors stay for Transform, Look, the sprite picker
  and events). **Plugins add entity components** in their manifest (`components`: kind `<plugin>.<name>`, label, icon,
  accent, props, defaults). They draw nothing, so (like Movement or Sight) they are not nodes: they sit in the entity's own
  `components`, are added from the Properties panel's Add component, export as they are, and the game plugin turns them
  into runtime components with its `components` hook (`ecs/pluginComponents.ts`, called from `expand.ts`). The Creatures
  plugin adds Trainer Team as the example. (A first version stored them as `plugin` child nodes; such maps are read back.)
* **Export**: `mapExport` takes a scene resolver and flattens instances before anything else (the game never sees an
  instance); `scripts/export-maps.mjs` and the editor's Export to Game load the scenes. `maps:check` compares the
  flattened result.
* **Demo**: the *Scene Workshop* map (`demo-scenes`, `npm run demo:scenes`, a pad in the Pokécentre; its scenes are
  `project/scenes/demo/*`): several instances of `demo/villager` (one, Mira, with an overridden name, picture and line), an
  inherited scene (`demo/guard`: red, still, with Sight and its own event), a nested instance (`demo/camp` holds a chest and
  an Instance of `demo/villager`), a camp with editable children changed on the map, and a guard given the plugin
  component Trainer Team as an override.

## Phase 4: TypeScript scripts

* Scripts in `project/scripts/**.ts`, attached to a node (`script`, plus values of its exported properties). The
  sync copies them into the game build; the editor reads their metadata (exported properties, signals, graph nodes)
  through the same Node 24 child process the asset sync uses.
* **Runtime node tree** in the game over the ECS: `NodeRef` (position, visible, children, `getNode(path)`, groups,
  play animation, move, tween, emit / connect signals, wait). Lifecycle: `enterTree`, `ready`, `process(dt)`,
  `exitTree`. Pausing.
* Scripts and graphs meet both ways: a graph node **Call Script** (method + args) and script-defined graph nodes
  (commands, conditions, event nodes); a script can start a node's event graph.
* **Autoloads**: project scripts that live for the whole game (a day/night clock, a quest log).
* **Resources**: typed data (a collection with a schema) declared by scripts or plugins, edited as Database tables.
* Hot reload in dev; errors shown in the game's debug HUD and the editor.
* Demos: an elevator script with floors, a surf-like ability, a puzzle with pushable boulders.

### Design

* **Writing one.** A script is `project/scripts/<path>.ts` (its id is the path without `.ts`, `puzzles/boulder`):

  ```ts
  import { defineScript, prop } from 'elementals'

  export default defineScript({
    props: { floors: prop.number(3, { info: 'How many floors' }), speed: prop.number(2) },
    signals: ['arrived'],
    async ready() { this.node.say(`I go to ${this.props.floors} floors`) },
    process(dt) {},
    methods: { async goTo(floor: number) { await this.node.moveTo({ col: 4, row: 10 - floor }); this.node.emit('arrived') } },
  })
  ```

  `this` is the instance: `node` (its NodeRef), `props` (the exported properties with the node's values), `state` (its
  own storage), `game`. Files are stripped of types only (Node 24 and esbuild agree on that), so no enums or
  namespaces, as in `shared/`. The SDK is `shared/script/` (pure: `defineScript`, `prop`, `defineResource`, the types
  of NodeRef and the game API); `elementals` resolves to it in the game (Vite alias), the metadata reader (a Node
  resolve hook) and the author's IDE (`project/scripts/tsconfig.json`, written once by the sync).
* **Attaching one**: the **Script** component of a Node (Properties › Add component › Script: pick the script; its
  exported properties appear as fields, from the metadata). A Node with a script is an entity.
* **Into the game**: `assets:sync` copies `project/scripts/**` to `game/src/project-scripts/` (committed, like the data
  under `game/public`; the game never reads `project/`), and the game registers them with `import.meta.glob`. In dev the
  editor's save runs the sync and Vite hot-reloads the module: live instances get the new code and keep their `state`.
* **Metadata for the editor** (`scripts/script-meta.mjs`, run in a Node 24 child process like the asset sync, by the
  Electron main process and the browser harness): imports each script and prints its props, signals, methods,
  commands, conditions, event nodes and resources as JSON, or the error. The editor caches it per file.
* **Runtime** (`game/src/scripting/`): a `ScriptSystem` keeps one instance per scripted entity: `enterTree` when it is
  created, `ready` once every entity of the map exists, `process(dt)` every frame (not while the game is paused or a
  blocking event runs, unless `processAlways`), `exitTree` when it goes (map change, destroyed). **NodeRef** wraps an
  entity: `id`, `name`, `position` / `tile`, `facing`, `visible`, `groups`, `parent`, `children`, `getNode(path)`
  (`'../Door'`, `'Lamp/Light'`, by name), `vars` (its node variables), `play(clip)`, `move(dir, steps)` / `moveTo(tile)`
  (Move Route, a Promise), `tween(props, ms, ease)`, `say(text)`, `emit(signal)` / `connect(signal, from?, fn)`,
  `runEvent(state?)`, `wait(ms)`. The game API: `game.player`, `game.find(nameOrId)`, `game.group(name)`, `game.vars`,
  `game.map` (`id`, `vars`, `change(id, tile)`), `game.input`, `game.resources(id)`, `game.autoload(name)`, `game.wait`.
  Errors in a script are caught per call and listed in the debug HUD; the instance goes on.
* **Graphs and scripts meet**: the **Call Script** command (target node, method, arguments, wait for it); a script's
  `commands` / `conditions` / `events` become graph nodes `script.<id>.<name>` in the palette (the game runs them through
  the same handlers as plugin commands; a script fires its event nodes with `game.fire`); a script runs a node's event
  graph with `node.runEvent`.
* **Autoloads**: scripts named in `project/autoloads.json` (the editor's Scripts page) live for the whole game, with no
  node; others reach them with `game.autoload(name)`.
* **Resources**: `defineResource({ id, label, fields, defaults })` in a script declares a typed table; the Database page
  shows it like a plugin collection; records in `project/resources/<id>.json`, synced to `game/public/data/resources/`.
* **Editor**: a **Scripts** page in the main sidebar (the scripts in folders, New script from a template, a code editor
  with save, Open in external editor, the metadata and its errors, autoload toggles).
* **Demo**: the *Script Lab* map (`demo-scripts`, a pad in the Pokécentre): an elevator with floors (a Platform driven
  by a script, floor buttons calling `goTo`), a surf-like ability (a player script: facing water, the action key asks
  to surf, then water can be walked until land), and a boulder puzzle (boulders a script pushes a tile when bumped;
  all on their switches opens a door through a signal), a clock autoload and a resource table.


### Phase 4: implemented (game side and toolchain)

Done, with tests (docs/game-runtime.md "Scripts" describes how it works):

* **SDK** `shared/script/` (`types.ts`, `sdk.ts`, `graph.ts`, `index.ts`): `defineScript` (typed `this` through `ThisType`: `node`, `props`, `state`,
  `game` and the methods), `prop.*` (number, text, bool, select, node, tile, group, facing, color, each with default and `info`), `defineResource`,
  the `ScriptDef` / `ScriptThis` / `NodeRef` / `GameApi` types, `scriptMetadata` / `moduleMetadata` (JSON-safe: props, signals, methods with
  parameter names, commands, conditions, events, resources), `cleanPropValues`, and `scriptCommandDefs` / `scriptConditionDefs` /
  `scriptNodeType` / `parseScriptNodeType` (the catalog entries `script.<id>.<name>`, for the game and the editor alike).
* **`elementals` resolves** in the game (Vite and vitest alias, `game/tsconfig` paths), in `scripts/script-meta.mjs` (a `module.registerHooks`
  resolve hook; Node 24; `--dir`, default `ELEMENTALS_PROJECT_DIR` or `project`; prints `{ scripts: [{ id, meta | error }] }`, writes nothing) and
  for the IDE (`project/scripts/tsconfig.json`, written once by the sync).
* **Sync** (`scripts/lib/assets.mjs`): `project/scripts/**/*.ts` -> `game/src/project-scripts/` (mirror, a README, stale ones deleted),
  `project/autoloads.json` -> `data/autoloads.json`, `project/resources/<id>.json` -> `data/resources/<id>.json` (cleaned against the
  definitions read from the scripts) + `data/resources.json`; `assets:check` reports drift for all of them (not for the once-written tsconfig).
  `syncAssets` takes `scriptsOutDir` (default: `<game>/src/project-scripts` when the public dir sits in a game package).
* **Runtime** `game/src/scripting/`: `ScriptHost` + `ScriptSystem`, `NodeRef`, `GameApi`, lifecycle (`enterTree`, `ready`, `process`, `exitTree`,
  `reloaded`), pausing, per-call error catching with the debug HUD list, hot reload that keeps `state`, autoloads, resources.
* **Graphs and scripts**: the **Call Script** command (`callScript`, category `script`), script `commands` / `conditions` / `events` as
  `script.<id>.<name>` (`EventRuntime.setScriptConditions`, `setScriptBridge`, `onSignal`), `node.runEvent`.
* **Small additions the design did not list**: `NodeRef.ask`, `teleport`, `walkOn` (the SpatialSystem lets an entity walk on terrain kinds the map
  blocks: the surf demo), `call`; `game.terrainAt`, `game.refreshStates`; a script's `state: () => ({...})` factory and `processAlways` / `reloaded`.
* **Demos** (`project/scripts/demo/*`, `autoload/clock.ts`; the Script Lab map is not built yet): `elevator` (a Platform moved by `goTo(floor)`, a
  command and a condition), `surf` (about the player: terrain "water" + the action key asks "Surf?", then water can be walked until land), `boulder`
  (an On Bump leads to its command "slide away"; it slides when the next tile is free, emits `moved`), `switchboard` (boulders of a group on the
  switches of another: `solved` / `unsolved`), `clock` (autoload counting in-game minutes), `resources` (the `demo.quests` table and
  `project/resources/demo.quests.json`).

**Done since (the editor, and the map):** the Script component in the Properties panel (pick a script, its props as fields from the metadata) and a
Scene tree node type for it (a node with a script is an entity; `shared/sceneEntity.ts` does not carry `components.Script` yet), the Scripts page
(folders, New script, code editor, Open in external editor, metadata and errors, autoload toggles), script graph nodes in the palette and condition
menu (the editor runs `scripts/script-meta.mjs` in a child Node, caches it per file and builds `scriptCommandDefs` / `scriptConditionDefs` from it;
the game's `COMMAND_CATALOG` entries are made while a `ScriptHost` runs), the Database page for resource tables (`ResourceDef` is shaped like a
plugin `CollectionDef`), running the sync on a script save (`withAssetSync` around save / create / delete script), the
Script Lab map, and showing script errors in the editor. A script is a component of its node (`components.Script`), not a node type.

## Phase 5: visual scripting data (implemented, docs/phase5-plan.md)

* **Variables** on nodes, maps and the game exist since schema 11 (see "Variables, Godot-style"); phase 5 adds
  positions and lists to the types and lets a pin take a variable's value.
* **Data nodes and pins**: a param can take a value from a wire (Get Variable, math, compare, random, position of a
  node, ...); value nodes for numbers, text, booleans, positions.
* **Functions**: common events with parameters and a return value (On Called); For Each in a group; Parallel /
  Sequence flow.
* **Graph debugger**: the game highlights the running node in the editor; breakpoints.

## Phase 6: plugins everywhere and polish

* Plugins add node types, behaviours, event nodes, scripts, resources and autoloads with the same API as the core
  and the project's scripts. The Creatures plugin moves its encounters to terrain / Area signals and battles to the
  Trainer prefab.
* Docs and the in-editor help for every node and event node; a starter project with all demos.
* **Status: implemented** (docs/phase6-plan.md, docs/phase6-report.md). Encounters come from terrain kinds named by Encounter
  tables and from the Areas of nodes with the Wild Encounters component (with the event node On Wild Encounter) rather than from
  signals; the old Encounters layer still counts.

## Rules that hold in every phase

* Data migrations are pure and idempotent (`shared/engine/migrate.ts`); play must not change on load.
* `shared/` stays pure; the game never reads `project/`.
* Every feature has tests next to the code and a demo map or scene.
* Help text goes in info icons; new UI follows the existing controls.
