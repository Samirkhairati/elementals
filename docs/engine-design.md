# Elementals engine design

Goal: an RPG-Maker-XP-style engine for Pokémon-like games with a modern setup (TypeScript, ECS, data in
JSON, an editor that is pleasant to use). The editor and the game must always agree on the data, so
everything below is defined once in `shared/engine/` and consumed by both.

Contract types: [`shared/engine/types.ts`](../shared/engine/types.ts). If this document and the types ever
disagree, fix the types first, then this document.

## 1. Entities and components

An entity is a bag of components. A map holds a list of entities. There are **six** components; each one
answers one question about the entity:

| Component | Question it answers | Replaces (schemaVersion 1) |
|---|---|---|
| **Transform** | Where is it, and what draws on top of what? | Transform |
| **Sprite** | What does it look like (and how does it animate)? | SpriteView + CharacterAnimation |
| **Collider** | What space does its body occupy (what blocks movement)? | Collider |
| **Area** | Where does it detect others (who steps in or out, who presses Action at it)? | — (new in schema 7) |
| **Movement** | Does it move, and who drives it? | GridMovement + FreeMovement + PlayerControl + AIWander |
| **Event** | What happens, and when (event nodes start its graphs)? | Interactable |

Since schema 10 a node's **groups** (`node.groups`, Godot's groups: `npc`, `guards`, `walker`) replace the old `Tag` component;
event nodes count "someone in a group" by them (Properties › Groups in the editor; `groupsInTree` lists the map's groups).
`migrateEntity` turns a Tag's value into a group.

**Areas detect, StaticBodies only block** (schema 10). On Interact / On Enter / On Exit / While Inside / On Near use the
entity's Areas only, never its body; the body (a solid Collider) stops movement and gives **On Bump**. A non-solid Collider
of an older map becomes an Area, and an event that is about places gets an Area (the body's shape, or one tile) when it
is migrated, so old maps behave as before.

**In a map (schema 7, narrowed in schema 12) the components that draw or have a shape are nodes** of the entity, as in
Godot (`shared/sceneEntity.ts`, docs/node-tree-plan.md): **AnimatedSprite** is the Sprite, **StaticBody** + CollisionShape
the Collider, **Area** + CollisionShape the Area. The others live in the entity node's own `components` next to `Transform`
and unknown components: **Movement** (`controller` wander / player / none / patrol / follow / platform), **Sight** and
**Event**, added and removed in the Properties panel (schema 12; before, Wander / PlayerController / Mover / Patrol /
Follow / Platform, Sight and Event were child nodes). An entity holds one of each. Code that wants the bag reads `componentsOfEntity` / `engineEntityOf` (the game,
the exporter, the database) or `entityView` (the editor's entity code); writes go through `entityWithComponents`. In the game
`triggerArea` (`game/src/events/footprint.ts`) is the Area; an entity without one is never found by the event nodes about places
(the editor warns `needs-area` and offers **Add an Area**). An entity may have several Area nodes, each of painted tiles and
shapes; those export as `areas` and are tested exactly (`triggerCovers`), see docs/maps.md "Entity Areas".

### Why the old set was confusing
* *SpriteView vs CharacterAnimation*: one drew a single frame, the other picked animations by name.
  Authors had to add both and keep texture/character keys in sync. Now there is one **Sprite** that points
  at a **sprite asset**; whether and how it animates is a property of the asset (`kind: character` assets
  have 4-direction walk/run/idle that the engine drives from movement and facing automatically).
* *GridMovement / FreeMovement / PlayerControl / AIWander*: whether the world moves tile-by-tile or freely
  is a **game-wide setting**, not a per-entity choice, and "player control" and "wander" are just two ways
  to drive movement. Now there is one **Movement** with a `controller`: `none | player | wander`.
  NPC controllers (wander, patrol, follow, platform) stand still while an event locks the player, unless the Movement's **Moves during
  events** (`duringEvents`) is on (`GridMovementComponent.duringEvents`, read by the AI systems and the grid step).
* *Interactable*: a hard-coded message/warp. Now it is an **Event** with states and commands.

### Nodes in the editor

In the editor an entity is a Node with components, and a plain Node gets components (and becomes an entity) by adding a
shaped component node or, in the Properties panel, Movement, Sight or an Event; every Node has an anchor, and moving or turning one carries what it holds. See docs/node-tree-plan.md
"One kind of Node".

### Coordinates
* Pixels in map space, tile = 32px. `Transform` is the **anchor**: bottom-centre of the entity's tile
  (`x = col*32 + 16`, `y = (row+1)*32`). Placing on the grid snaps to this.
* Collider box is bottom-centred on the anchor, then shifted by `offsetX/offsetY` (+y is down). A collider can instead be a **polygon**
  (`shape: 'polygon'`, `points` relative to the anchor, `closed`: a solid area, or an open line that cannot be crossed); the box fields
  then hold its bounding box. Inspector › Collider › Shape: Polygon, edited on the map (same editor as collision shape layers, docs/maps.md).
  `normalizeProps` keeps the polygon only with enough finite points. In the game a solid polygon collider blocks other movers like a
  collision shape (`SpatialSystem.canMove` / `stepBlocked`); an entity with a polygon collider moves by the 16 × 4 feet box.
* **Characters collide by their bodies** (as in Godot): a *character* (an entity that walks: grid movement, so the player
  and every entity with a Movement node) is its StaticBody's box (its Collider: the player's from the player scene, 16 × 8
  at the feet in the shipped one) against the map's walls (`SpatialSystem.canMoveBody`, `moverBox`: corners and points
  along the edges), against other characters and against the box of any other solid body (an NPC without a Movement node,
  a sign, a chest; `characterBlocks`), in tile and continuous movement, and it never overlaps them: it stops with its box
  right against theirs (a 16 × 8 player walks up to 8 px below a one-tile sign, and up to its top edge from above). A
  character mid-step holds the box at the tile it steps from and the one it steps to. A character without a box (none,
  or a polygon) is a whole tile against bodies and its 16 × 4 feet box against walls. Continuous movement goes up to what
  is in the way (no frame's step short of it), and a body in the way is bumped on its own tile (On Bump fires even
  off-axis). A walker that is stopped tests many moves in one frame, so what is around it is looked up once
  (`SpatialSystem.near`) and the map's shapes are found by place (`world/shapeIndex.ts`): new tests of a move go through
  those, never through every body or shape of the map (a frame that takes too long shows as a stall and then a jump).
* **Footprints** (`game/src/events/footprint.ts`: the tiles a box blocks for bumps and triggers for Areas): a box must
  reach more than a quarter tile into a tile for it to count, so a box drawn off the grid (a door to the pixel) does not
  bump or trigger from the tile beside it; a box smaller than that covers the tile of its middle.
* Sprite is drawn with its pivot (asset `pivotX/pivotY`, default bottom-centre) on the anchor, then shifted
  by the Sprite `offsetX/offsetY`.
* **One kind of entity.** There is no tile entity and free entity: an entity's *box* is its Collider box (a rect, any size 1-4096 px,
  bottom-centred on the anchor and shifted by `offsetX/offsetY`), else its Area box (a trigger zone has only an Area), else one tile
  (`entityAreaLocal` / `resizedComponent` in `editor/src/lib/entityVisuals.ts`). The author resizes it on the map (eight handles on the
  selected entity, `KonvaEntityResize`, maths in `lib/entityResize.ts`; they resize the body, or the Area when there is no body) and
  the top-toolbar magnet (`snapToGrid`) snaps it the way it snaps pictures: on, the edges of the area land on grid lines
  (`snapImageAnchor` on the grid in force, `lib/entitySnap.ts`), so the default one-tile area lands on the tile anchor
  (`x = col*32+16`, `y = (row+1)*32`); off, on whole pixels. Placing, dragging and resizing all use this rule; the inspector's numbers never snap.
  `Transform.free` is **derived, never chosen**: the editor writes it whenever an entity is created, moved, pasted, duplicated or its
  Transform edited (`withDerivedFree` in `shared/engine/placement.ts`), and it is `true` exactly when the anchor is off the tile grid
  (`isOffGrid`). The game also derives it (`d.free === true || !isTileAnchor(x, y)` in `componentFactory` / `expand`), so an entity off the
  grid keeps its pixel position and steps from it, whatever the flag says: `TransformComponent.free` keeps
  `MovementSystem.snapTransformToGrid` from moving it onto a tile, and `AIWanderSystem` wanders it around its own pixel.
  Existing data is never migrated (a missing flag reads as `false`; `schemaVersion` stays 5) and validation no longer warns about an off-grid
  anchor. Triggers are unchanged: `footprint()` returns the tiles the pixel box touches, so an entity's events fire for every tile its box
  overlaps (a 10×10 box inside a tile still covers that whole tile for `playerEnter`), and solid colliders block by their exact pixels
  (`SpatialSystem.isWalkable`). A GIF picture on an image layer is one frame of its sheet (`graphicAsset` uses `newGifCharacter`), so its bounds snap like any other.
* **Default collider = one tile** (32×32, offset 0,0, solid). The old 16×8 default was a player "feet"
  box and looked wrong for placed objects. The editor offers "Fit to tile" and "Fit to sprite".

### Migration
Legacy maps (no `schemaVersion`, or components named in `LegacyComponentType`) are converted by
`migrateEntity` / `migrateMap` in `shared/engine/migrate.ts` (pure, idempotent, never mutate their input, return
`{ value, changed }`; `value` is the very same object when nothing changed). The editor migrates on load
(`useMapManager.loadMaps` / `onSelectMap`, nothing is written back until the author edits), the exporter migrates
on export (Tiled JSON always has canonical `entities` and the current `schemaVersion`, 6), and the game migrates defensively on
load. `migrateMap` also turns a schema 5 map (`layers`, `entities`, ...) into a schema 6 map (one tree of `nodes`, see docs/maps.md);
its first step, `migrateFlatMap`, brings older maps to the schema 5 shape. Rules for the entities:

| Legacy | Becomes |
|---|---|
| `SpriteView` + `CharacterAnimation` | `Sprite`. `asset`: `characterKey` -> `characters/<key>`; else texture `<key>-walk` / `<key>-run` -> `characters/<key>`; any other texture -> `objects/<texture>`. `facing` = `CharacterAnimation.direction` (else Grid/FreeMovement direction, else `down`). `frame`, `flipX`, `visible` kept; `alpha` -> `opacity`; numeric `tint` -> `#rrggbb` (white = none). `originX/Y` and `movementType` are dropped. |
| `GridMovement`, `FreeMovement`, `PlayerControl`, `AIWander` | `Movement`. `controller`: PlayerControl -> `player`, else AIWander -> `wander`, else `none`. `speed`: AIWander's own speed for `wander`, else Grid/FreeMovement speed (default 100). Wander radius/interval come from AIWander. `isMovementLocked` is dropped. |
| `Interactable` | `Event` with one state. `on_step` -> trigger `playerEnter`, anything else -> `interact`. Commands, in this order and only when set: `message` -> `showText`; `targetMap` -> `warp` (`targetX/targetY` are tile coordinates, a trailing `.json` is removed from the map id); `eventKey` -> `emit`. |
| `Transform`, `Collider`, unknown components | kept untouched. A missing `Transform` is created from `entity.x/y`; if both exist the Transform position wins and `entity.x/y` follow it. |
| `Tag` (schema 10) | its value becomes one of the entity's `groups`. A non-solid `Collider` becomes an `Area`. |

Generated ids (state, commands) are deterministic (`deterministicId(entityId/...)`), so exporting the same legacy map
twice gives byte-identical output and `npm run maps:check` has no spurious drift. Existing user data is never
"fixed" (e.g. a 16x8 collider stays 16x8).

## 2. Sprite assets (Characters v2)

> Characters replaced the v1 sprite kinds; the full model is in [database-and-characters-spec.md](database-and-characters-spec.md).
> Storage: `project/database/characters/<id>.json` (a `CharacterDef`: sheets + clips + animation bindings) and the images in
> `project/graphics/<graphicId>` (sheets reference them by id). `npm run assets:sync` copies the graphics characters use to
> `game/public/graphics/` and writes `data/characters.json`; `npm run assets:migrate` converts a v1 project once.
> Ids are unchanged (`characters/player`, `objects/chest`), so maps need no migration.

The v1 description below is what `shared/engine/characterMigrate.ts` converts from (kept as the golden reference in `shared/fixtures/sprites-v1/`):

* `character`: sheets `walk` (+ optional `run`); rows = down, left, right, up; `framesPerDirection` frames
  per row; idle = `idleFrame` of the row for the current facing (from the walk sheet).
* `object` / `animated`: one `sheet`, optional named `animations` (`frames`, `fps`, `loop`).
* Pivot defaults to bottom-centre so a sprite "stands" on the anchor.

`scripts/sync-assets.mjs` (`npm run assets:sync`) turns `project/` into what the game loads:
`game/public/graphics/sprites/<id>/*`, `game/public/graphics/tilesets/*`, and generated JSON manifests under
`game/public/data/` (`sprites.json`, `database.json`). The game never hard-codes asset lists.

Editor and game share the frame maths in `shared/engine/sprites.ts` so the editor preview shows exactly the
frame the game will show (`previewFrame`). Character sheets must be exactly `framesPerDirection` frames wide; a frame
index is `row * framesPerDirection + column`, `tick` is elapsed milliseconds.

Naming contract (the game registers exactly these keys; the sheet role is `walk`/`run` for characters, `sheet` otherwise):
`spriteTextureKey(id, role)` = `sprite:<id>:<role>`, `characterAnimKey(id, phase, facing)` = `sprite:<id>:<phase>-<facing>`
(phase `idle|walk|run`), `objectAnimKey(id, name)` = `sprite:<id>:<name>`. `buildAnimationRegistrations(id, meta)` lists every
animation to create. `buildSpriteManifest(assets)` produces `data/sprites.json`
(`{ version: 1, sprites: [{ id, meta, files: { 'walk.png': 'graphics/sprites/<id>/walk.png' } }] }`, sorted by id) and
`buildDatabaseManifest(db)` produces `data/database.json`.

## 3. Events

An **Event** component holds **states** (RPG Maker calls them pages). The active state is the *last* state whose
conditions all hold. A state has: conditions, optional appearance override, and a **node graph** (`graph`) whose
**event nodes** say when it runs.

* **Event nodes** (schema 10, `shared/engine/eventNodes.ts`, the "When" category of the palette, `entry: true` in the catalog) start
  the graph: each one starts its own run along its wires, so one state can react to several things (talk to it, and every 3 s, and
  when a switch turns on). Runs are keyed per (entity, event node): the same node does not start twice at once, two different ones
  can. The fourteen: **On Interact** (Action at one of its Areas: `range` = reach, `mustFace`, `sides` = only from those sides of it (the old one `side` is still read), `face` = turn to the player),
  **On Enter** / **On Exit** / **While Inside** (someone steps into / out of one of its Areas, or stays in it every `interval` s;
  `who` = player / character / any / a `group`, `area` = one Area or all; On Enter's `sides` = Coming from, On Exit's = Leaving by, by the way the step went), **On Near** (the player comes within `range` tiles of its
  Areas, once per approach, optionally with a `lineOfSight`), **On Bump** (someone walks into its body; `sides` = only from those sides, by the way the walker faces), **On Timer** (after
  `interval` s, `repeat`), **On Input** (Action or Cancel pressed anywhere while the player can move), **On Animation** (its sprite
  finishes `clip`, or shows `frame`), **On Game State** (`conditions` become true, on the false → true edge), **On Activated** (the
  state becomes active; `repeat` = the old autorun / parallel), **On Map Enter**, **On Map Leave** (the warp waits for it) and
  **On Signal** (`signal`, `from`). Every one has `blocks` ("Lock the player": a cutscene, one at a time, or a background run) and
  most a `priority` (several could start from one key press or one step: the highest wins, then the nearest).
  `AREA_EVENT_TYPES` are the ones about places; without an Area they never fire and validation warns `needs-area`.
  A state with no event node never runs (warning `no-event-node`). Plugins add their own (`entry: true` commands of their
  manifest, e.g. Creatures' On Wild Encounter) and start them with `ctx.fireEventNode` (the
  TriggerSystem's `fire`), optionally with data the run reads like a signal's. Plugins may also add Movement controllers (a
  `controller` of `<pluginId>.<name>`, its values in `controllerProps`) and node types (`pluginNode`); see docs/plugins.md.
* Command targets: `'self'`, `'player'`, `'other'` (whoever started the run: the one who stepped in, bumped, or the player who
  interacted; else the player) or `{ entity: <editor id> }`.
* Before schema 10 a state had one start kind (`trigger`: `interact`, `playerEnter`, `playerLeave`, `playerNear`, `eventEnter`,
  `eventLeave`, `onActive`, `timer`, `mapEnter`, `mapLeave`, `signal`) and its settings (`blocks`, `range`, ...) on the state, and the graph
  began at a `start` node. `migrateEntity` (`triggerToEventNode`) replaces that `start` with the matching event node (same id and
  place, the settings as its params); a solid `playerEnter` also gets an **On Bump** (walking into a solid door used to count as
  entering it). Older names (`action`, `playerTouch`, `autorun`, `parallel`, ...) are upgraded first by `upgradeLegacyTrigger`
  (`shared/engine/triggers.ts`). Common events keep their `start` node.
* Conditions: `switch`, `variable`, `stage`, `selfSwitch`, `hasItem`. A `stage` condition compares the stage's current value with
  another value of the same stage by the ORDER of the stage's values (`>=` "Found" holds from Found onwards).
* The graph (schemaVersion 4): `EventGraph { nodes, frames }`. A node is `{ id, type, params, out, x, y }`: an
  event node or a command from the catalog (or the structural `start` / `end` / `junction`), its canvas position, and `out`, a map
  from output port to the id of the next node. A state's graph starts at its event nodes (a common event's at its one `start`,
  `normalizeGraph(raw, idFn, { requireStart: true })`); a port with no wire ends the run. `conditional` has ports `then` / `else`, `showChoices` one port per option (+ `cancel`), `branchStage` one per
  chosen stage value (+ `default`); every other command has a single `next` port. A loop is a wire back to an
  earlier node (validation rejects a loop that never waits). `frames` are comment boxes, ignored by the game.
  Before schemaVersion 4 a state stored a command TREE (`commands`, with nested `branches`); it is converted on
  load (`commandsToGraph`, node ids = old command ids). See `docs/event-graph-spec.md`.
* Global state lives in `project/database.json` (version 2): **switches** (on/off), **variables** (numbers) and
  **stages** (progress through an ordered list of named values, e.g. Not started → Accepted → Found → Done; prefer a
  stage over several switches that must be set in order). Entries have stable ids, editable names and an optional
  `folder` path (`"Quests/Lost cat"`) that groups them in the Database panel and the pickers. Version 1 files load
  as version 2 with no stages. **Local flags** (the old self switches) belong to one event; their name is any
  non-empty text, stored per `mapId/entityId/name`. They are on/off **node variables**: a node has none until you make one (Properties ›
  Variables › + Self switch, or type a new name where an event picks one, which declares it on the node; `EventEnv.declareNodeVar`).
  Old data keeps its `A`–`D` names; there are no ready-made ones any more.
* The Database panel shows where every flag is used and whether it is read or changed there, and flags the two
  usual mistakes: **never set** (something reads it, nothing changes it) and **never read**.

### Command catalog (type → params). `●` implemented in the game now, `○` planned (authorable; the game
logs and skips it until the system exists)

**Dialogue**
* ● `showText` {speaker?, text} — dialogue box; waits for the player.
* ● `showChoices` {options: [{id, label}], cancel: 'none'|'last'|'branch'} — branches per option (+ `cancel`).

**Flow**
* ● `conditional` {conditions: Condition[]} — branches `then`, `else`.
* ● `branchStage` {id, cases: valueId[]} — one branch per listed value of the stage, plus `default`.
* ○ legacy tree commands `loop` / `breakLoop` / `exitEvent`: only exist in old command trees and are converted by `commandsToGraph` (a wire back, a wire out of the cycle, an `end` node); graphs cannot contain them.
* ● `wait` {ms}; ● `comment` {text}.
* ● `emitSignal` {name} — sends a signal from this event's entity; states of the map whose start is `signal` with that name (from this entity or from anyone) start on the next update (see "Signals" below).
* ● `callCommonEvent` {id} — runs a common event (`project/common/<id>.json`, `{ version: 1, id, name, folder?, graph }`) with the same self and local flags; its `end` returns to the caller; nesting is limited to 16 and call cycles are validation errors (`common-cycle`). The sync writes them to `data/common.json`.

**State**
* ● `setSwitch` {id, value}; ● `setVariable` {id, op: set|add|sub|mul|div|mod, operand: const|variable|random};
* ● `setStage` {id, mode: set|advance, value} — `advance` moves to the next value (the last value stays last).
* ● `setSelfSwitch` {key, value}.
* ● `saveGame` {slot} / ● `loadGame` {slot} — saved games (`game/src/core/saveGame.ts`): one JSON snapshot per slot (localStorage) of the map and the player's anchor and facing, every switch / variable / stage / node and map variable, the bag, the appearance overrides, each plugin's `save()` and each script that keeps state (`persist`, or its own `save` / `load`: autoloads, and the current map's node scripts by node id). Load Game restores them and loads the map, which ends the running events; an empty slot does nothing.

**Character**
* ● `setFacing` {target, facing}; ● `moveRoute` {target, steps[], wait} (steps: up/down/left/right/forward/
  back/turn/wait/speed); ● `setVisible` {target, visible}; ● `changeSprite` {target, asset, animation?, persist?: state|map|forever};
* ● `playAnimation` {target, animation, speed?, wait?, then?}; ● `stopAnimation` {target}; ● `setAnimationSpeed` {target, value, mode, clip?};
  ● `setMoveSpeed` {target, speed}; ● `setMovementMode` {target, mode}; ● `faceTowards` {target, other}.

**Map / screen**
* ● `warp` {map, x, y, free?, facing?, fade}; ● `fadeScreen` {mode: in|out, ms}; ● `shakeScreen` {power, ms}; ● `cameraFollow` {target, ms, wait}; ● `cameraPan` {x, y, free?, ms, wait}; ● `cameraZoom` {zoom, ms, wait}; ● `cameraReset` {ms, wait}; ● `cameraMakeCurrent` {target, ms, wait} (Set Current Camera; the Camera, below); ● `setLookProfile` {profile, ms, wait?} (looks, see docs/looks.md);
* ● `spawnScene` {scene, at: position|target, x, y, free?, target, store?} (a copy of a saved scene's entities; `store` = a Node
  variable that gets its root); ● `destroyNode` {target} (the node and what sits in it; see docs/game-runtime.md "Spawning scenes");
* ○ `tintScreen`, ○ `setWeather`.

**Audio**
* ● `playSound` {sound, volume, pitch, from: everywhere|node, target, radius, wait}; ● `stopSound` {sound, fadeMs}; ● `nodeSound` {target, mode:
  start|stop|toggle} (a Node's Sound component); ● `playMusic` {track, fadeMs}; ● `stopMusic` {fadeMs}; ● `mapMusic` {fadeMs}; ● `playJingle`
  {sound, wait}; ● `playAmbience` {sound, fadeMs}. The components Sound and Sound Zone, music and the mixer: docs/audio.md.

**RPG**
* ● `giveItem` {item, qty}; ● `removeItem`; ○ `openShop` {items[]}; ○ `startQuest` / `completeQuest`.
* Creatures, parties and battles are the **Creatures plugin**'s commands (`creatures.giveCreature`, `creatures.healParty`,
  `creatures.startBattle`), not core ones; see docs/plugins.md.

**Advanced**
* ● `emit` {event, payload?} — fires a custom EventBus event (replaces the old `eventKey`);
* ○ `runScript` {code}.

Parameter details as built (`shared/engine/commands.ts` is authoritative):
* `showChoices.options` is `{ id, label }[]` (default Yes/No); a branch exists per option id, and a `cancel` branch only
  while `cancel` is `'branch'`. Changing options keeps old branches (reported as `orphan-branch` warnings) so no commands
  are lost silently.
* `setVariable`: `id`, `op`, `operand`, plus `value` (const), `sourceId` (variable) or `min`/`max` (random).
* `warp`: `map`, `x`, `y` (tile coordinates; with `free: true` they are **pixels**, the exact spot of the player's feet, bottom and right map edge included; the editor's **Snap to tiles** switch sets it and converts the spot between the two), `facing` (`''` = keep), `fade`. `moveRoute.steps` is `{ type, value? }[]`
  (`turn` takes a facing, `wait` ms, `speed` px/s). `conditional.conditions` is a `Condition[]`.
* Validation (`validateGraph`; `validateCommands` remains only for un-migrated command trees): unknown commands, wrong types, dangling switch/variable/map/sprite/entity references
  (only when the id lists are given), `breakLoop` outside a loop, empty/duplicate choices and duplicate ids are errors; unset
  required parameters (a warp without map yet) are warnings, so freshly placed prefabs validate.

Game implementation notes (where the runtime is more specific than the catalog; details in [game-runtime.md](game-runtime.md)):
* `setVariable`: `div` is an integer division (truncated), `div`/`mod` by zero leave the variable unchanged; `random` is an inclusive integer.
* `showChoices` with `cancel: 'none'` offers no cancel; `last` picks the last option; `branch` runs the `cancel` branch.
* `giveItem` / `removeItem` run against an in-memory inventory (`hasItem` reads it); all other
  planned commands log one warning per type and are skipped.
* `moveRoute`: blocked steps are skipped; `wait` false lets the route outlive the event; `speed` persists; `back` also turns the character.
* `warp`: same map = teleport (no reload); other map = load it, which cancels every running event (commands after the warp do not run). A fade
  is faded back in on the new map. Unknown maps are skipped with a warning.
* An event with no active state is hidden and not solid. State overrides are applied when the active state changes, so a `changeSprite` lasts until then.
* Event node rules (On Interact lookup order and reach, enter / exit on step end, bumps, timers, On Near, map enter / leave) are listed in game-runtime.md.

Defaults for convenience (prefabs, `shared/engine/prefabs.ts`): NPC (wanders optionally, On Interact + `showText`, group `npc`), Sign,
Chest (two states + self switch A), Door/Warp (an Area, On Enter + `warp`), Trigger Zone (an Area, On Enter),
Item Ball (`giveItem`, then hidden by state 2), Trainer (placeholder `creatures.startBattle`). Prefabs use the sprite assets
`characters/player`, `objects/sign`, `objects/chest` (frame 1 = open) and `objects/item-ball`; without those assets the
entity simply has no graphic until one is picked. `instantiatePrefab(prefab, { x, y })` gives fresh entity/state/command ids.

## 4. Editor UX principles
* Every placed thing is visible and legible on the canvas: real sprite preview, a clear footprint
  (collider) outline, a label on hover/selection, an icon badge for entities with an Event or Movement,
  distinct colours for solid colliders vs trigger zones, handles only on the selected entity.
* One kind of entity: its box is its Collider box, else its Area box (one tile without either). On the map the magnet snaps placing,
  dragging and resizing (the box's edges land on grid lines; off, whole pixels); the handles on the selected entity resize the box. The inspector's
  numbers (position, collider) take any value and the collider diagram snaps to 4px (Shift = single pixels). New entities come from
  right-click › Entity › New / Prefab (the Scene panel and the map), and are placed with the same snapping. Duplicate and paste put
  the copy one whole tile down-right, so an entity on the grid stays on it.
* Inspector = one card per component with a coloured header, consistent 8px spacing scale, schema-driven
  fields, and *custom editors* where a form is not enough: Sprite (asset picker + live preview + animation
  playback + pivot/offset gizmo), Collider (mini diagram + Fit buttons), Movement (controller-dependent
  fields), Event (states + command list).
* Switches/variables are managed in a Database panel and picked by name everywhere.
* All editing goes through the existing pure state layer (history/undo, autosave); nothing writes files
  directly from components.

## 5. Where things live
* `shared/engine/*` — `types` (contract), `components` (schemas, defaults, `normalizeProps`), `commands` (catalog, tree
  helpers, validation), `migrate`, `validate`, `sprites`, `database`, `prefabs`, `ids`, `constants`; `index.ts` re-exports
  everything and loads under plain Node (type stripping) as well as Vite/tsc. `shared/mapSchema.ts` validates entities
  through it (legacy maps are migrated first and only warned about) and `shared/mapExport.ts` migrates on export.
* `editor/src/lib/componentRegistry.ts` — thin adapter over `shared/engine/components`.
* `editor/src/components/editor/inspector/customEditors.tsx` — registry of custom component editors.
* `game/src/ecs/*` — runtime; `expand.ts` expands editor components into runtime components (see [game-runtime.md](game-runtime.md)).
* `game/src/events/*` — event runtime (interpreter, state selection, state, triggers).
* `scripts/sync-assets.mjs`, `scripts/export-maps.mjs` — project → game pipelines.

## Sight (`shared/engine/sight.ts`)

What an entity sees, in **map pixels**, with one geometry for the game and the editor. `SightProps` (defaults in `DEFAULT_SIGHT`, read with `normalizeSight`):
`range` (tiles, decimals, 4), `width` (tiles at the eye, 1), `spread` (degrees, the cone's full angle, 0 = a straight beam), `offsetX` / `offsetY` (the **eye**,
pixels from the anchor, default `0, -16` = the middle of its tile), `directions` (any of `front`, `back`, `left`, `right` relative to its facing, `['front']`; left / right turn
on the screen, up -> left), `facing` (`own` or a fixed `up` / `down` / `left` / `right`), `blockedBy` (`walls and bodies`, `walls`, `nothing`), `who` (`player` or `character`, never itself) and
`group` (only nodes in it; empty = anyone). `sightPolygons(props, anchorX, anchorY, facing)` gives one trapezoid per direction: `width` tiles at the eye, `range` tiles long,
wider on each side by `tan(spread / 2)` per pixel. The editor draws those polygons (`drawSightRange`) and the game tests them, so what you see is what it sees.

**Old data needs no migration:** `normalizeSight` still reads `shape`: `line` = `width 1, spread 0`; `cone` = `width 0, spread 89` (a point eye opening by a tile on each side per
tile; just under 90 so tile centres on the edge stay out). An explicit `width` / `spread` wins over it, and `shape` is not kept when the data is written again.

In the game (`TriggerSystem.checkSight`) a target is **seen** when the middle of its tile (anchor, 16 px up) is inside one of the polygons and the straight line from the eye to it meets
no wall (`SpatialSystem.isWall`: collision tiles, closed shapes, the map's edge; the tiles at the two ends do not count) and, with `walls and bodies`, no other solid collider
(its box or polygon; never the Sight's own entity or the target). The line is sampled every 4 px. It works the same in tile and free movement because positions are pixels.
Each Sight keeps the set of who it sees (`SightComponent.seen`) and sends `spotted` / `lost` **per target** (Other = that target) and starts On Spotted. A Sight whose box holds no target is skipped.

On the map, with the node tools (Move / Anchor) and one entity with a Sight selected, `KonvaSightHandles` shows handles on the front polygon: the middle of the far edge (range), a far
corner (spread), a near corner (width) and the eye. They snap to half a tile (range, width), 5 degrees (spread) and 4 px (eye) while the magnet is on; the maths is `editor/src/lib/sightHandles.ts`.
A release is one history step through `updateComponentProps(id, 'Sight', patch)`.

## Shadow Body (`shared/engine/shadowBody.ts`)

An invisible block on a node (also an empty one) that throws a shadow by the hour of the day: docs/lighting.md.

## Climbable walls

The **ClimbWall** component (Add Child Node › Climbable Wall): a box over the climbable part of a wall, climbed in one go from one edge
to past the other by the `MovementSystem`. Climb up / down / both, start by walking into it or by the action key, an animation, a speed,
a switch it **needs** (the player only) and what is said without it. The map shows the landing tiles, red when blocked.

## Bridges

The **Bridge** component (Add Child Node › Bridge): a box over the deck; what is inside the node (art, people, StaticBodies) is on it.
The `BridgeSystem` keeps each character's level (`LevelComponent`: 0 = the ground, else the bridge's height); nobody sets it by hand.
Entering through an **End** gets on, through any other edge passes under, leaving the box is level 0.

| Edge | On the bridge | Under it |
|---|---|---|
| **End** (green) | get on and off | blocked |
| **Rail** (red) | blocked | open |
| **Drop** (orange) | a hop down to the tile past the edge, refused when that is blocked | open |

On a bridge the ground's collision does not count, and bodies, Areas and sight count only at one's own level. An End takes you on from
the ground only. Who is under a deck is drawn below it, and a shadow falls on the level of who throws it only (not on a deck above, nor from a deck past its rails); a character as soon as any of its sprite reaches there (not before an End, where the ground is as high as the deck). With the bridge selected, a click on an edge's badge
on the map changes it. The rules are `game/src/ecs/bridges.ts`, the marks `editor/src/lib/traversalMarks.ts`.

## Camera (`shared/engine/camera.ts`)

The game's camera follows the node whose **Camera** component is `current` (the first one of the map; without one, the player), as Godot's
current Camera2D. `CameraProps` (defaults `DEFAULT_CAMERA`): `current`, `offsetX` / `offsetY` (where it looks, pixels from the anchor, default
`0, -24` = a character's body), `zoom` (times the game's view, 0.25 to 4), `ownLag` + `lag` (seconds to catch up; off = the game setting
Camera > Follow lag) and `limit` (`map`, or `box` with `limitX` / `limitY` / `limitW` / `limitH` in tiles: a room it stops scrolling at). It is a
component of the node itself (it draws nothing), added from Properties › Add component. A Camera on a fixed node is a room camera, on a
Platform or a Patrol node an auto-scroller, on the player (or the player scene) the usual follow with its own zoom and limits.

In the game the Game scene's `CameraController` (`game/src/world/CameraController.ts`, pure, tested) answers every frame what it looks at,
the zoom, the lag and the limits; the scene puts that on the Phaser camera (a follow point, the lag ease of `cameraFollow.ts`, `setZoom` on top
of the fitted zoom, bounds from `cameraBounds(cameraLimits(...), view / zoom)`, so a box or a map smaller than the view is centred). A new map
starts from its own camera (`clear`) and the camera cuts to it. The **commands** (Camera Follow / Pan / Zoom / Reset, `events/commands/screen.ts`
through `EventContext.camera`) and scripts (`game.camera`: `follow`, `panTo`, `zoomTo`, `offset`, `reset`, `shake`, `fade`, and `following`,
`position`, `zoom`) take it elsewhere for a while: following another node (gliding there over `ms`, eased), holding a point, zooming; a
followed node that is gone hands it back. A glide (follow / pan / reset with `ms`) also glides the zoom from the old target's to the new
one's (`CameraFrame.pan`), and goes from the view as it was to the new target kept inside the new limits (bounds are off on the way, so a
box limit never pulls the view to a clamped spot first); while following, the eased position follows the target itself and only what is
shown is kept inside the limits, so a zoom near the edge moves the view with the limits instead of catching up after. In the editor a selected node with a Camera shows the view it would give (the game's view size from
Game Settings over its zoom, kept inside its limits) and its box (`drawCameraView`, `lib/gameView.ts`); with Move its limits have handles
(`konva/KonvaCameraLimitHandles.tsx`, maths in `lib/cameraLimitHandles.ts`: corners and edges resize the box of tiles, the round one
moves it; on a Camera that shows the whole map they sit on the map's edges and a drag makes it a box).

**Set Current Camera** (`cameraMakeCurrent`, Godot's `make_current`) and `game.camera.makeCurrent(node | null)` switch which Camera is
current at run time: the node's Camera becomes the only current one (`CameraWorld.setCurrent`) and the camera goes to it like Camera Reset
(its zoom, offset and limits, gliding over `ms`), so a later Camera Reset comes back to it. The player is a node like any other: the shipped player scene gives it a Camera
(`current` off, so a map's current Camera wins when a map starts; the player is followed when none is current, with its Camera's offset,
zoom and limits), and the picker offers **Player** only when the player scene (Game Settings › Player scene, `playerComponentsOf` in
`shared/playerScene.ts`) has one. A player without a Camera (the built-in player) or null = no Camera is current: the player is followed
with the default camera. A node without a Camera changes nothing (a warning; the editor's picker offers only nodes with a Camera,
`FieldDef.withComponent`, and the problems list warns `missing-component`, for the player too through `ValidationContext.playerComponents`).

Demo: the right side of the **Behaviour Park** (`demo-behaviours`, docs/demo-maps.md): a Camera that is not current
followed from a step (Camera Follow / Reset on On Enter / On Exit), a patrolling ranger whose Camera has a box limit (a monitor follows it),
Camera Zoom on an Area.

## Signals (`shared/engine/signals.ts`)

Godot-style signals connect what happens to one entity with events of another. An **On Signal** event node names the
signal (`signal`) and who must send it (`from`: `'self'`, an entity's or an Area's editor id, or empty for anyone; before
schema 10 a state's `signal` start with `signalFrom`). Built-in signals mirror the event nodes; each is sent only while an On Signal node listens to it (nothing is looked for
otherwise), and the run's **Other** is who caused it. Which an entity sends follows its components (`builtInSignalsOf`):

| Signal | Sent by | Other |
|---|---|---|
| `body_entered` / `body_exited` | an entity with an Area (per Area, `via` = its id, when they are listed), when a body steps into / out of it | the body |
| `area_entered` / `area_exited` | an Area, when another node's Area starts / stops touching it | the other node |
| `interacted` | an Area, when the player presses the action key at it by On Interact's default rule (on it, ahead within reach 1, next to it), per Area like the body ones; sent whether or not the node has an On Interact | the player |
| `near_entered` / `near_exited` | an Area, as the player comes within On Near's default distance (4 tiles, no line of sight) | the player |
| `spotted` / `lost` | an entity with a Sight, as the player comes into / goes out of view | the player |
| `bumped` | a solid body or a walker: both sides of a bump, the body walked into and the walker | the other side |
| `animation_finished` | an entity with a Sprite, when a clip that does not loop finishes | the entity itself |

Not signals (yet): On Timer (a Timer node comes later), On Input / On Game State / On Map Enter and Leave (game-wide, no
sender), While Inside (repeating; `body_entered` covers the moment) and On Terrain (about the map's ground, not an entity).
Any other name is sent by the `emitSignal` command. In the editor the
**Signals** card of the Properties panel lists what an entity sends, the states connected to each signal (click to open
the event), and **Connect** adds a state with an On Signal node to the entity chosen to react. The On Signal node has a signal
picker (built-in names, names sent or heard on the map, or a new one) and a sender picker. Each Area of a Node with several Areas (or with an Area of painted tiles or several shapes, see `areas` in
`shared/engine/triggerAreas.ts`) sends its own body signals and `interacted`: the game passes the Area's node id along
(`via`) and an On Signal node whose `from` is that id hears only that Area, while one listening to the entity hears them all
(`nodeHearsSignal`, `signalAreasOf`). The Signals card lists the Area signals of each Area on the Node (the others under "This node") and, on an Area node,
just its own; the sender picker offers "Node › Area". In the game the TriggerSystem dispatches them (docs/game-runtime.md); the
body that entered is the run's `other` target. Not there yet: signals across maps.

## Entities inside entities

An entity can hold sprites and other entities (any node the placement rules allow). The export marks each with the
entity it sits in (`EngineEntity.parent`, the image object property `parent`), and the game keeps their offset from it:
they move by however much it moves, turn around its anchor when its sprite turns and hide while it is hidden
(`ParentFollowSystem`, `world/attachedImages.ts`). A child entity still moves on its own on top of that. Plain Nodes
stay baked into the scenery (their visibility, z, opacity and look fold into the sprites inside them); give a Node any
component and it becomes an entity whose contents travel with it. The eye of an entity row hides it in the
editor only; whether it starts shown in the game is its AnimatedSprite's eye.
