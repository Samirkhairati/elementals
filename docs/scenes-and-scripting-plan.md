# Scenes, signals, behaviours and scripts: the plan

Status: **phase 1 implemented** (event nodes, Areas detect, bodies collide, groups). Phases 2–6 are open; each has a
GitHub issue (label `roadmap`), linked from the tracking issue "Scenes, signals, behaviours and scripts".
Phase 1's demo is the **Trigger Gallery** map (`demo-triggers`: one signed station per event node, reached from the pad in
the Pokécentre; rebuilt by `npm run demo:gallery`, `scripts/demos/trigger-gallery.mjs`).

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
| Directional interaction | read a sign | **On Interact** with *Only when facing it* and *From side* (only from below, ...) (1) |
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

## Phase 2: characters and behaviours

* **CharacterBody**: an entity that moves is a character; NPCs block the player and each other while walking, and
  push events (On Bump) both ways. Area-vs-Area overlap (**On Area Entered / Exited**) for moving Areas.
* **Movement nodes**: Wander (exists), **Patrol** (a Path: loop, ping-pong, wait at points), **Follow** (a node or
  the player, keep a distance), Mover (routes, exists). A **Path** node (points on the map, edited like shapes).
* **Sight** node: a line or cone of N tiles in the facing direction, blocked by bodies; signals **spotted** / **lost**.
  The *Trainer* prefab: Sight → "!" → walk up to the player (new command **Approach**) → talk → battle (Creatures).
* **Moving platforms**: a **Platform** node moves its entity along a Path (or on command) and carries the bodies
  standing on its Area; it can open tiles to walking (a bridge over water, an elevator floor).
* Terrain-type triggers (every tile of a terrain: tall grass, ice) as event nodes of the map.
* Demos: a trainer alley, an elevator, a moving bridge, a patrol guard.

## Phase 3: scenes

* **Maps and prefabs are scenes** (`project/scenes/**.json`; a map is a scene whose root is a Map node). Prefabs
  become real **instances**: an Instance node points at a scene and stores only overrides; editing the scene updates
  every instance (with "editable children" and per-property revert). Scenes can inherit another scene.
* Open any scene in the map editor in its own tab; the Scene panel works the same for all of them.
* **Node type registry with property schemas** (docs/node-tree-plan.md phase 5): one inspector built from the
  schemas; plugins add node types.
* The exporter flattens instances, so the game keeps loading flat maps until phase 4 needs the tree.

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

## Phase 5: visual scripting data

* **Variables** on nodes and scenes (number, text, on/off, position, node), beside the global switches / variables /
  stages and local flags.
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

## Rules that hold in every phase

* Data migrations are pure and idempotent (`shared/engine/migrate.ts`); play must not change on load.
* `shared/` stays pure; the game never reads `project/`.
* Every feature has tests next to the code and a demo map or scene.
* Help text goes in info icons; new UI follows the existing controls.
