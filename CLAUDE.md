# Elementals

A 2D tile-based, Pokémon-like game plus its own desktop map/event editor. The editor writes JSON into `project/`, an exporter turns
that into what the game loads, and both sides share one data contract in `shared/`.

| Dir | What it is |
|---|---|
| `game/` | Phaser 3 + TypeScript + Vite web game (ECS runtime) |
| `editor/` | React + Dockview + react-konva + Electron editor (also runs in a plain browser, see the harness) |
| `shared/` | The data contract used by both: `engine/` (components, commands, graphs, validation, migration), `plugins/` (plugin contract, registry, manifests), `mapExport.ts`, `mapSchema.ts`, `mapTypes.ts`, `sceneTree.ts` (the map as a tree of nodes), `png.ts` |
| `project/` | The author's data: `maps/`, `tilesets/`, `graphics/`, `database/`, `database.json`, `plugins.json` + `plugins/<id>/` (editor reads/writes it) |
| `scripts/` | Dev runner (`dev.mjs`), worktree launcher (`wt.mjs`), `export-maps.mjs`, `sync-assets.mjs` |
| `docs/` | Design docs, read the matching one before changing a system (index at the bottom) |

## Setup and commands

Node **24** (`.nvmrc`, `engine-strict`; other versions are refused). Every checkout and every `git worktree` needs its own install:

```bash
npm install --prefix game
npm install --prefix editor
```

| Command | Does |
|---|---|
| `npm run dev` | Game + Electron editor together; if either exits, both stop. Checks installs and ports first |
| `npm run dev:game` / `npm run dev:editor` | One of them, on the default ports |
| `npm run verify` | typecheck + lint + scripts:check + all tests (what to run before calling something done) |
| `npm test` | game vitest + editor vitest + `test:scripts` (node `--test`) |
| `npm run typecheck`, `npm run lint` | both packages; `editor` typecheck = `tsc --noEmit` + the two electron tsconfigs |
| `npm run maps:check` / `maps:export` | compare / write `project/maps` -> `game/public/data/maps` (see Maps) |
| `npm run assets:sync` / `assets:check` | copy used graphics and write the manifests under `game/public/` |
| `npm run scripts:check` | type-check `project/scripts` against the SDK + the script guard rails (part of `verify`) |
| `npm run scripts:docs` | regenerate `docs/script-api.md` from `shared/script` (a test fails when it is stale) |

Run one test file: `cd editor && npx vitest run src/lib/paintOps.test.ts` (same in `game/`). Tests sit next to the code (`x.ts` + `x.test.ts`).
Editor vitest has two projects, `renderer` (jsdom) and `electron` (node).

## Worktrees and ports

Ports are `base + offset * 100` (game base `5175`, editor Vite base `5174`). The main checkout is offset `0`; a linked worktree gets a stable
offset `1..99` hashed from its real path and moves to the next free one if busy (the banner says so). `npm run dev:wt` / `dev:wt2` force offset 1 / 2.
Vite uses `strictPort`, so a clash fails loudly. Useful: `node scripts/dev.mjs --list` (show ports, `--json` for machines), `--dry-run`, `--offset N`.
Overrides, highest first: `--offset`, `PORT_OFFSET`, detected; `GAME_PORT` / `PORT` set one port; `WORKTREE_NAME` sets the shown name.
Tab/window titles show `[<worktree>] (Port: n)`. `Ctrl+C` stops the whole process tree. `npm run wt` lists, creates, installs, runs and removes worktrees.
Worktree detection uses git plumbing only (`scripts/lib/worktree.mjs`); `npm run test:scripts` covers the runners.

## How data flows

```
editor  --writes-->  project/maps/*.json (editor map format, tile index keyed)
                           |  shared/mapExport.ts  (npm run maps:export, or right-click a map > Export to Game)
                           v
                     game/public/data/maps/<id>.json  (Tiled 1.10 JSON + a top-level `entities` array)
                           |  MapParser -> PhaserTilemapAdapter + hydrateMapEntities
                           v
                     game (ECS world)
```

* The game **never reads `project/`**; the committed copies in `game/public/data/` are what ships. Editing in the editor does not update the game
  until you export. `maps:check` reports `IN SYNC | DRIFTED | MISSING_IN_GAME | INVALID`; `--write` only creates missing maps unless you pass
  `--only <name> --force`. Map id = source file name, lower-cased, non `a-z0-9` runs -> `-` (Export to Game uses the file name and also runs the asset sync into `game/public` when the repo scripts are beside the project; "Export as File…" uses the map's internal `name`, which can differ). Right-click a map > Resize… crops/grows it (`editor/src/lib/mapResize.ts`, see docs/maps.md).
* `shared/` is imported by the editor with relative paths and by Node scripts with explicit `.ts` extensions (type stripping), and by the game via `@shared/*`.
  Keep it **free of enums, namespaces, parameter properties and DOM/Node imports**. If a doc and `shared/engine/types.ts` disagree, fix the types first.
* Maps carry `schemaVersion` (current 12: a map is one tree of Godot-style `nodes`, only what draws or has a shape is a node (Movement / Sight / Event are the entity's own `components`, y-sort is a `ySort` field of a Node, schema 12), z relative to the parent Node's like Godot's `z_index`, see docs/maps.md; events stored as graphs started by **event nodes**, Areas detect and StaticBodies only block, node `groups` instead of the Tag). Old data is migrated on load by pure, idempotent functions in `shared/engine/migrate.ts`
  (editor on load, exporter on export, game defensively); nothing is written back until the author edits. Existing user data is never "fixed".
* **Scripts, autoloads, resources**: `assets:sync` copies `project/scripts/**/*.ts` to `game/src/project-scripts/` (generated, like `game/public`; the game bundles
  them with `import.meta.glob`; never edit them there), writes `project/scripts/tsconfig.json` once, copies `project/autoloads.json` to `data/autoloads.json` and
  `project/resources/<id>.json` (cleaned against the `defineResource` definitions that `node scripts/script-meta.mjs`, run in a child Node 24, reads from the
  scripts) to `data/resources/` + `data/resources.json`; `assets:check` reports drift for them too. `script-meta.mjs` prints `{ scripts: [{ id, meta | error }] }`
  for the editor and writes nothing.
* Tilesets and sprites: PNGs under `project/`; `assets:sync` copies the ones in use to `game/public/graphics/` and writes manifests. The tileset/layer named `collision` is data, never drawn. The editor runs this sync itself when you import a picture or tileset, save the game settings or Export to Game (`withAssetSync` in `editor/electron/ipc/projectApi.ts`; it runs the repo script in a child `node` because Electron's own Node cannot load the `shared/*.ts` it imports, so Node 24 must be on the PATH; skipped for project copies and packaged editors).
* **Looks** (colour grading of the map, a layer or a picture, per profile, with masks, user shaders and drop shadows) are `shared/look/`, drawn by the same GLSL in the game and the editor; profiles in `project/looks.json`, shaders in `project/shaders/`; see docs/looks.md.
* **Game settings** (view size, camera, movement) are `shared/gameSettings.ts`: the schema is the one source (the editor's **Game Settings** page in the main sidebar builds its form from it, the sync and the game clean values with `normalizeGameSettings`). Stored in `project/game-settings.json`, synced to `game/public/data/settings.json`, loaded by Boot/Preloader into `settingsStore`. New setting = one schema row + read it from `settingsStore`.
* Graphics (`project/graphics`) and tilesets (`project/tilesets`) are imported (several files at once, or a whole folder: **Import folder…** or a folder dragged in from the OS brings every PNG below it with its nested folders, under the destination folder; picked, dragged in from the OS or pasted with Ctrl/Cmd+V from the clipboard; the folder clicked last is the destination; all go through the same naming dialog), organised in folders, renamed, moved and deleted in **Database › Graphics / Tilesets** (`editor/src/lib/assetOps.ts` plans the change and rewrites
  sprites and maps); the Map Editor only browses and picks them. A tileset's id is its file name (folders do not matter to maps); a graphic's id is its path. Image-layer items point at a sprite (`assetId`) or a picture (`graphicId`).

## Plugins (see docs/plugins.md)

* **Game systems that not every game needs are plugins, not core code.** The monster taming / catching / battles are the
  **Creatures** plugin (`shared/plugins/creatures/`, `game/src/plugins/creatures/`); anything of that kind that comes next
  (battles, catching, crafting, shops with their own UI, quests with their own data ...) is built inside a plugin. Core code only grows
  the extension points a plugin needs; do not add creature/battle concepts to `shared/engine` or the core catalog.
* A plugin is compiled in: a pure manifest in `shared/plugins/<id>/manifest.ts` (`definePlugin`: settings, collections = Database tables,
  commands, condition kinds) listed in `INSTALLED_PLUGINS`, and a `GamePlugin` in `game/src/plugins/<id>/` listed in `GAME_PLUGINS`
  (handlers, condition evaluators, systems, scenes via `ctx.scenes.run`, save/load), run by `PluginHost`. The editor builds its parts
  (Plugins page in the sidebar, Database tables, palette, conditions) from the manifest (`editor/src/plugins/`).
* Everything is namespaced by the plugin id: commands and condition kinds `creatures.giveCreature`, collections `creatures.species`.
  `COMMAND_CATALOG` holds every installed plugin's commands; one of a disabled plugin is hidden, flagged (`plugin-off`) and skipped by the game.
* Project data: `project/plugins.json` (enabled + settings) and `project/plugins/<id>/<collection>.json` (records); `assets:sync` writes the
  enabled ones to `game/public/data/plugins.json`, which the game loads.
* **Plugin map layers and prefabs**: `layers` (painted cells, the `pluginLayer` node, one per kind per map, exported hidden with `kind` / `plugin` properties, left out while the plugin is off) and `prefabs: (kit) => Prefab[]` (built-in scenes with namespaced ids; helpers come through `PrefabKit` because a manifest must not import `shared/engine/commands.ts`; the menus hide them while the plugin is off). The Creatures plugin's Encounters layer and Trainer prefab are these.
* **Plugin components** (`components` in the manifest, `shared/plugins/components.ts`; Creatures: Trainer Team `creatures.trainerTeam`) draw
  nothing, so they are not nodes: they sit in the entity's `components` under their kind, are added from Properties › Add component, export
  as they are (left out while the plugin is off) and become runtime components through the plugin's `components` hook (`ecs/pluginComponents.ts`).

## Engine model (`shared/engine`, see docs/engine-design.md)

* An entity is a bag of **six components**: Transform, Sprite, Collider, Area, Movement, Event; a node's **groups** (`node.groups`, Godot's groups, Properties › Groups) replaced the Tag. The game expands them into runtime components (`game/src/ecs/expand.ts`). In a map the ones with a look or a shape are the entity node's **child nodes** (AnimatedSprite, StaticBody / Area with a CollisionShape); Transform, Movement (with its `controller`: wander / player / patrol / follow / platform / none), Sight and Event are the node's own `components`, added and removed in the Properties panel (a Node given one becomes an entity): read the bag with `componentsOfEntity` / `engineEntityOf` (`shared/sceneEntity.ts`) or `entityView` in the editor, write it with `entityWithComponents`. **Areas detect, StaticBodies only block**: Interact / Enter / Exit / While Inside / Near use the Areas only (`triggerArea`; without one they never fire, warning `needs-area` with an Add an Area fix), the body stops movement and gives On Bump.
* Tile = **32 px**. `Transform` is the **anchor**: bottom-centre of the entity's tile (`x = col*32+16`, `y = (row+1)*32`). Colliders are bottom-centred on the anchor
  (default one tile); sprites draw with their pivot on the anchor. There is **one kind of entity**: its box is its
  Collider box, else its Area box (a trigger zone; neither = one tile), resized with handles on the map and snapped with the top-toolbar magnet like pictures (box edges on grid lines; off = whole pixels).
  `Transform.free` is derived from the position, never chosen (`withDerivedFree`, `shared/engine/placement.ts`): off the tile grid = the game keeps its pixel position and steps from it. See docs/engine-design.md.
* Events are state machines (states with conditions) whose body is a **node graph** (`shared/engine/graph.ts`, `docs/event-graph-spec.md`). A state's graph starts at its **event nodes** ("When": On Interact, On Enter, On Exit, While Inside, On Near, On Bump, On Timer, On Input, On Animation, On Game State, On Activated, On Map Enter / Leave, On Signal; `shared/engine/eventNodes.ts`, each with its own `blocks` / `priority`, one run per (entity, node)); only common events keep a `start`. The game starts them in `game/src/events/TriggerSystem.ts`; plugins add their own and call `TriggerSystem.fire`. Command target `'other'` = whoever started the run. New interpreter command:
  catalog entry in `shared/engine/commands.ts`, handler in `game/src/events/commands/*.ts`, test with `makeRig()`. Demo of every event node: the **Trigger Gallery** map (`demo-triggers`, built by `npm run demo:gallery`, reached from a pad in the Pokécentre); of the phase 2 behaviours (Sight, Patrol, Follow, Platform, Area against Area, terrain kinds): the **Behaviour Park** (`demo-behaviours`, `npm run demo:behaviours`, the pad beside it).
* Characters (sprites) are v2 `CharacterDef`s in `project/database/characters/`; ids look like `characters/player`, `objects/chest`. A sheet's picture can be a **GIF** graphic (`x.gif`): the editor decodes it (`shared/gif.ts`), the sync writes its frames as a PNG sheet `graphics/x.gif.png` that the game plays like any sheet, the fps is the clip's; see docs/database-and-characters-spec.md §4. `editor/electron/ipc/{gif,pngEncode,gifSheet}.ts` are pinned copies of the `shared/` files (the main process cannot import `shared/`).
* **Sight** (`shared/engine/sight.ts`, docs/engine-design.md "Sight"): what an entity sees in map pixels (range, width, spread, an eye offset, directions, facing, blockedBy, who + group); `sightPolygons` is the one geometry the game (`TriggerSystem.checkSight`, per target) and the editor (`drawSightRange`, the on-canvas handles of `KonvaSightHandles` / `lib/sightHandles.ts`) share; the old `shape` line / cone is read by `normalizeSight`, no migration.
* **Signals** (`shared/engine/signals.ts`, docs/engine-design.md "Signals"): event node **On Signal** (`signal`, `from`), command `emitSignal`, built-in ones mirror the event nodes (`BUILT_IN_SIGNALS`, `builtInSignalsOf`: `body_*` / `area_*` / `interacted` / `near_*` from an Area, `spotted` / `lost`, `bumped`, `animation_finished`; per Area when a Node has several, `from` = an Area id hears one; sent only while listened, Other = who caused it); the Properties panel's **Signals** card (`panels/entity/SignalsCard.tsx`) lists and connects them (on an Area node: its own); the game dispatches them in the TriggerSystem.
* **Areas** hold painted tiles (`cells`, offsets from the anchor's tile) and shapes (anchor-relative); a Node may have several (`shared/engine/triggerAreas.ts`). The editor edits a selected Area with the collision tools through `lib/areaView.ts` (light blue, a dot per tile); see docs/maps.md "Entity Areas".
* **Entities inside entities travel with them** in the game: the export sets `parent` on child entities and on sprites inside an entity; `ParentFollowSystem` / `world/attachedImages.ts` keep them on it. Plain Nodes stay baked. Flips mirror a picture in place (editor and game).
* Global switches / variables / stages live in `project/database.json`.

## Game (`game/src`, see docs/game-runtime.md)

* Scenes: `Boot` -> `Preloader` -> `Game` (+ `UIScene` for HUD). `ecs/` (World, systems by priority), `events/` (interpreter, triggers, routes), `sprites/`, `world/` (map + tilemap),
  `components/` (HUDs: dialogue, choices, debug), `core/` (GameState, settings, boot params). The `@/` alias is `game/src`.
* URL params: `?map=<id>`, `?renderer=canvas|webgl|auto`, `?debug=1` (debug HUD + `window.__game`), `?fps=<n>` (frame-rate limit, `0` = off; the setting is `display.maxFps`, `core/frameRate.ts`). Dialogue / choice HUDs are driven through the `EventBus`.
* The view is **16:9, 32 x 18 tiles by default** (`settingsStore.view`, from the game settings), fitted to the window at any zoom (whole-number zoom is a setting). Movement and the camera are frame-rate independent and sub-pixel (pixel snapping is a setting): do not add `Math.round`/`floor` to positions or camera scroll. Smaller maps are centred on the screen.
* **Scripts** (`game/src/scripting`, `shared/script/` = the `elementals` SDK, docs/game-runtime.md "Scripts"): TypeScript in `project/scripts/**/*.ts`
  (`defineScript`, `prop`, `defineResource`), attached by the **Script** component (`{ script, props }`); `ScriptHost` + `ScriptSystem` run one instance per
  node (`enterTree`, `ready`, `process(dt)` unless a cutscene runs or input is locked, `exitTree`) and per autoload (`project/autoloads.json`), over a `NodeRef`
  and a `GameApi`; errors are caught per call (debug HUD), hot reload keeps `state`. Graphs meet scripts through the **Call Script** command and script
  `commands` / `conditions` / `events` registered as `script.<id>.<name>`. Not core: a script is project code, a system many games need is still a plugin.
* Tile and image layer depth is the layer's `z` (Phaser depth), nudged by `layerDepth` (`ecs/depth.ts`) so layers of equal `z` draw in the editor's list order (the export lists layers top first).
* The game needs WebGL (or `?renderer=canvas`); some embedded browser panes cannot create the framebuffer and show a blank canvas.

## Editor (`editor/`)

* **Electron main** (`electron/`) owns file access through `electron/ipc/*Store.ts` (atomic writes, `resolveInside` path safety). The renderer gets `window.electronAPI`.
* **Browser harness** (docs/editor-harness.md): `vite-plugin-project-api.ts` serves the same IPC channels at `/__api/<channel>` so the whole UI runs in a normal browser.
  **The editor autosaves, so run it against a copy** when you will click around: `cp -R project /tmp/project-copy && cd editor &&
  ELEMENTALS_PROJECT_DIR=/tmp/project-copy PORT=5199 npx vite --port 5199 --strictPort`, then open `http://localhost:5199/#/editor`.
  Against the real `project/` only when you mean to edit it, and check `git diff project/` afterwards.
* **Views stay alive**: the main views (Map Editor, Database, Plugins, Game Settings...) are drawn by `KeptViews` in `routes/__root.tsx` once visited and only hidden after that (routes render `KeptView` = null), so switching views keeps everything. The editor is hidden with CSS + `inert` (Dockview and the Konva stage need their size), the others with React `<Activity>`. Window key listeners of a hidden view must check `useViewActive` / `useViewActiveRef` (`lib/viewActive.ts`). Each view's last search is reused by the sidebar links (`lib/viewMemory.ts`); a map saved from another view (`saveMapFile`) is noted in `lib/externalMapWrites.ts` and the editor adopts it when shown again (it flushes its saves when hidden).
* **State shape**: one `EditorPage` (`src/routes/editor.tsx`) composes the managers in `src/hooks/editor/` (`useMapManager`, `useLayerManager`, `useEntityManager`,
  `useGridSettings`, `useTilesetManager`...) plus `usePaintTools`, `useHistory`, `useMapAutosave`. It puts everything into one memoised context
  (`components/editor/layout/EditorContext.tsx`); Dockview panels read slices through `useEditorSelector` in `layout/dockview/PanelWrappers.tsx`.
  Adding editor state means: manager hook -> `EditorContext` type -> a field of the `contextValue` object in `editor.tsx` (kept stable by `useShallowStable`, so there is no deps array) -> a wrapper selector.
  The map's **scene tree** (`MapData.nodes`) is the one source of truth: `useSceneTree` holds the tree commits and the selection, `useLayerManager` (layers, groups, collision items; composes `useImageItems` for pictures) and `useEntityManager` are thin wrappers over its pure operations (`lib/sceneOps.ts`); read-only views come from `sceneIndex(nodes)` (`lib/sceneIndex.ts`, cached per tree identity: lookups, inherited shown/locked, layers in draw / list order, the canvas `drawPlan`) and the selection views from `lib/sceneSelection.ts`.
* Pure logic lives in `src/lib/` (`paintOps`, `sceneOps`, `sceneIndex`, `sceneSelection`, `layerSelection`, `history`, ...) and is unit-tested; hooks are thin wrappers around it. Alias `@/` = `editor/src`.
* **Dialogs**: Esc closes (Radix). Enter presses the button marked `data-dialog-confirm` (handled once in `components/ui/dialog.tsx`; fields inside a `<form>`, buttons and text areas keep their own Enter). Confirm dialogs use `ConfirmFooter`/`DangerHeader` (`dialogs/ConfirmParts.tsx`): the Delete button takes focus and shows its key. Inline "Delete anyway / Cancel" boxes are `<InlineConfirm>` (`ui/InlineConfirm.tsx`, which mounts `<ConfirmKeys>`). New dialogs: mark the confirm button.
* **Help text goes in an info icon**: explanations, how-it-works notes and tips are an `InfoTip` (`ui/controls.tsx`, the little "i" that opens on click, or `info=` on `Field`/`Section`) next to the label or title they explain, never a standing paragraph (`ed-hint`) in the layout. Only state ("No images yet", errors, live readouts) stays as visible text.
* UI conventions: `ed-*` classes in `src/index.css` (rows, badges, buttons), controls in `components/editor/ui/controls.tsx`, native `title` attributes as tooltips,
  lucide icons. Canvas is react-konva (`components/editor/canvas/konva/`).
* **Reuse before writing** (each replaced several hand-written copies): a small 2D canvas is set up with `prepareCanvas` and thumbnails fit with
  `fitZoom`/`centredRect` (`lib/canvas2d.ts`); a map preview draws through `drawMapScenery` (`lib/mapScenery.ts`); a mouse drag that leaves the
  element uses `trackWindowDrag`/`trackWindowPan` (`lib/windowDrag.ts`); a hand-made popover closes with `useDismiss` (`hooks/useDismiss.ts`); a
  CSS-transform preview pans and zooms with `usePanZoom`. Game code reading raw map JSON uses `game/src/world/tiledRaw.ts`; `isRecord` comes
  from `shared/engine/util.ts`; scripts write files with `scripts/lib/atomicWrite.mjs`. A list row being renamed shows `<RenameInput>` (`ui/RenameInput.tsx`);
  an object handed to a context or a dependency list is kept stable with `useShallowStable`; where a dock panel opens is the `PANEL_PLACEMENT` table
  (`layout/dockview/panelPlacement.ts`). `npm run lint` fails on any warning, so fix them as they appear.

### The scene tree and the canvas

* A map is **one tree of Godot-style nodes** (`shared/sceneTree.ts`, schema 8, table in docs/node-tree-plan.md "Schema 7" and "Schema 8"; labels have no "2D"): Node (`group`; its `ySort: true` field makes everything in it sort by its feet, `sortsBelow`), TileMap (`tile`), `terrain` / `objects`, a plugin's map layer (`pluginLayer` with its `kind`, e.g. the Creatures plugin's Encounters `creatures.encounters`; an old `encounters` layer is read back as it), Sprite (`picture`, only inside a Node), Look (`look`, one per TileMap / Sprite / Node), the map's StaticBody (`collision`, holding `collisionTiles` / `collisionShape`), and Entity with its shaped component nodes (AnimatedSprite, StaticBody, Area). There are no image layers. `NODE_TYPES` gives each type its label, lucide icon and colour; `childTypesOf` / `canHold` / `canPlace` are the placement rules with slots (one Look per node, one of each component per entity, one shape per body or area, one terrain per map, one plugin layer of each kind). Children are stored in **draw order** (first child at the back). Old trees are retyped on load by `typedNodes` (`shared/sceneTreeMigrate.ts`; pass the map's `schemaVersion`, it also runs `componentNodesToFields`, the schema 12 step, on maps, prefabs and pasted trees). Sprite runs (`shared/sceneLayers.ts`) are what export as `kind=image` object groups.
* The **Scene panel** (`panels/SceneTree.tsx`, dock panel id `layers`, titled SCENE; a saved layout's old title is replaced by `RENAMED_PANELS`) has the map as its top row (selected while nothing else is, so the Look panel edits the map look; drops on it use `SCENE_ROOT_ID`) and lists the whole tree **top first** (a container's children last-first), so the top row is drawn on top and what the list shows is what you see. One row component and one right-click menu (`RowMenu`) serve every type: click / Ctrl-Cmd+click / Shift+click select, double-click renames, Godot-style connector lines (`Guides`), eye and lock on every row (inherited: a node is hidden or locked when an ancestor is; a hidden collision item is hidden in the editor only), a chevron only on nodes with children opens and closes them (`collapsed`, not an undo step), the root row's filter button hides node types and picks what Node rows show as icon (type, picture, both; `lib/sceneTreeView.ts`, localStorage), drag and drop between any places the rules allow (`dropWhere`, `canDrop` / `moveNodesTo`: lower half of a container = inside; a Look goes inside any row that can take it, or trades places with that node's own Look, `lookSwap`). New nodes are named free among their **siblings** only (`newNodeName(siblingNames(...))`, Godot-style: every Node's Look is just "Look"); the exporter makes tile layer names unique for the game. Menus: Edit event, **Add Child Node** (what the node may hold, Prefab included; Sprite opens the picture browser; the legacy `objects` type is not offered), Save as New Prefab… / Update Prefab "name"… (Nodes; Update only on a node placed from or saved as a prefab), Place more copies (Sprite), Rename / Copy / Paste (inside) / Duplicate, Group / Ungroup, Delete (asks first for layers and groups). The root row's menu: Add Child Node, Add Look and Paste; the map's look is a Look row under the root. A Node's z, opacity and pick-as-one are in the Properties panel. New layers go on top of their container, below the collision / terrain / plugin layers (`defaultIndex`).
* A layer's `z` is a separate property (shown as a badge, exported as a Tiled property, used by the **game** as depth). Since schema 9 it is **relative**: a Node's or TileMap's z adds to the z of every Node above it (`effectiveZ`; a Sprite's own z only orders its run). The editor does not sort by it. Moving nodes never edits `z` (a moved picture only takes its neighbour's picture `z`, see `settlePictureZ`).
* **One kind of Node** (docs/node-tree-plan.md "One kind of Node"): every Node (`group`, `entity`, `picture`) has an anchor (`nodeAnchor`; a `group` may carry `x`/`y`/`rotation`), moving or turning one carries what it holds (`translateSubtree` / `rotateSubtree`; editor `placeNode` / `rotateNode`, Alt = anchor only), a `group` that gets a shaped component node becomes an `entity` on commit (`promoteNodes`), and one given Movement / Sight / Event in the Properties panel too (`entityFromGroup`; YSort does not promote it), and a Node shows only its anchor on the map: a box comes from a StaticBody / Area holding a CollisionShape. A click on a sprite of a **placed prefab** (a Node with `prefab`) picks and drags the whole Node, like a Godot scene instance (`instanceOwner` in `konva/KonvaImageItems.tsx`; single sprites from the Scene panel), and placing one previews its sprites (`KonvaGhostEntity`). Every anchor on the canvas uses one design, `drawAnchor` (`konva/entityDraw.ts`, `ANCHOR_COLORS`). **Scenes** (phase 3, replacing prefabs) are saved node trees `project/scenes/**.json` (`shared/scenes.ts`, `lib/sceneLibrary.ts`, `dialogs/PrefabDialogs.tsx`; the legacy `project/prefabs.json` entries and the built-ins show as scenes `prefabs/<id>`), searched in the menus (`ui/PrefabMenuItems.tsx`); placing one puts an **Instance** node (`type: 'instance'`, `shared/sceneInstance.ts`: overrides, `editable`, `added`; expanded by `sceneIndex` for drawing and by the exporter, edits of its nodes become overrides through `lib/instanceEdits.ts`, docs/maps.md "Scenes and instances"). Save Branch as Scene / Update Scene are in the row menu; the Scenes list in the Maps panel opens a scene in its own tab (`sceneAsMap`, saved back to its file) and has New Scene / New Inherited Scene. Node types, their labels, icons and property schemas are `shared/nodeTypes.ts` (`NODE_TYPES`); a field an instance overrides gets a revert arrow (`lib/nodeOverrides.ts`). Demo: the **Scene Workshop** (`demo-scenes`, `npm run demo:scenes`, a pad in the Pokécentre). The **Properties** panel (dock id `inspector`) is always at the top of the right sidebar: node, tag, transform (rotation, a Sprite's origin), drawing, components (every Node: **Add component** lists the components, the enabled plugins' components and YSort, YSort is a small card with a remove button); a Look node shows the look editor there.
* **Entities** sit in the tree where they draw (any group; migrated maps put them in a group named "Entities" where the old Entities row was). The canvas draws the tree bottom-up (`drawPlan`): runs of neighbouring entities sort among themselves; entity areas, labels and the selection always draw on top. There is no separate Entities panel or `entitiesIndex` (an old saved layout's `entities` panel is closed on load).
* **Collision layers** hold their items as children: sets of painted tiles (`collisionTiles`; the cells are the layer's `data`, `tile.group` names the item) and single shapes (`collisionShape`, closed polygons or open lines), see docs/maps.md. While one is active the **Collision panel** (`panels/CollisionPanel.tsx`, dock panel `collision`, `collisionFocus`) replaces the tileset panels: + Tiles / + Shape / + Rect, the item list and the picked item (`lib/polygonEditStore.ts`); the toolbar's Move / Edit points / Pen / Rectangle shape / paint tools do the work (a drawn shape fills an empty CollisionShape first), and with Move a handle drags the whole StaticBody (`KonvaBodyAnchor`). Painting puts new cells into the picked tiles item (`paintCollision`). All collision layers export into the one `collision` tile layer the game reads, plus one `kind=collision` object group per layer with shapes.
* **Sprites** (`picture` nodes: anchor `x/y`, `z`, `scale`, `flipX/flipY`, `opacity`, `crop`, `name`) sit in a Node (what an image layer was); they never take tile paint. Lock always freezes; a Node with **`pickAsOne`** is picked as a whole when one of its sprites is clicked (`expandPictureClick`). Sprites are picked on the canvas only while their own Node is the active node (the top-toolbar **Lock pictures to their layer**, on by default). Entities always win over pictures: their handles (`KonvaEntities part="hits"`) are stacked above the picture handles. Placement and dragging snap to the
  tile anchor when the top-toolbar magnet (`snapToGrid`) is on, and are free otherwise. Exported as a Tiled `objectgroup` with property `kind=image` (inherited visibility and y-sort folded in); the game draws them (`game/src/world/imageLayers.ts`, one texture per picture, crops as frames; `assets:sync` copies the pictures).
  While a sprite is picked, placed or being chosen the **Graphics panel** (`panels/ImagesPanel.tsx`, dock panel `images`, titled GRAPHICS) replaces the tileset panels on the right (`useDockviewLayout` `imageFocus`; an entity selection still wins): the picture browser (opened by Add Child Node › Sprite through `openPicturePicker`, whose open state `usePicturePickerOpen` brings the panel up), the picture being placed, and the inspector of the picked picture: preview, **Crop…** (`dialogs/CropImageDialog.tsx`, maths in `lib/cropRect.ts`), **Resize** (corner handles on the canvas, `konva/KonvaImageResize.tsx`, maths in `lib/imageResize.ts`), fields; Ctrl+G / Ctrl+Shift+G group and ungroup. The picture rows themselves are in the Scene panel. Crops are regions of the one shared picture (`lib/imageItems.ts` draws sub-rectangles), never copies.
* **Navigation**: the canvas has the zoom bar bottom-left (slider 10%-800%, +/-, 1:1, **reset** = fit the whole map) and a minimap bottom-right (the map as drawn, tiles and sprites through `drawMapScenery`, entities as dots; frame = visible area; click or drag to move the view, collapsible).
  The stage is driven imperatively; `useCanvasViewport` exposes its scale/position through a small external store (`viewStore`) so only the navigator re-renders while panning. Maths in `hooks/editor/canvas/viewMath.ts`.
* **Map tools** (`lib/canvasTools.ts`, docs/maps.md "Map tools"): the top toolbar shows only the tools of the selected node's context (tiles / collision / shape / node); each context remembers its tool in `canvasToolStore`, `layerManager.activeTool` is the effective one. Only paint tools paint (`isPaintTool`); each tool has a native CSS cursor (`lib/toolCursors.ts`: `move`, `grab`, `crosshair`..., set on the stage container; the `.konvajs-content` inherit rule must stay outside Tailwind's layers in `index.css` or Tailwind drops it); collision layers start on Move; Move / Edit points / Pen / Rectangle shape drive `KonvaShapes`; with Move the arrow keys move the picked thing (MapCanvas nudges Nodes and entities); Hand pans. A Node drag shows everything it holds moving (`onCarry` / `Visuals.carry`: entities, Areas, StaticBodies, anchor). A new tool = `ActiveTool` member + `CONTEXT_TOOLS` + `TOOL_INFO` + a `tool.*` shortcut.
* **Pin** (Active Selection panel): Ctrl/Cmd+click layers, then right-drag samples all of them; painting writes each part back to its own layer (`lib/layerSelection.ts`, `usePaintTools`).
* Collision layers paint a `__collision__` marker tile (with or without a tileset tile picked); `fitSelectionToLayer` keeps that marker off tile layers and tile selections off collision layers.

## Conventions

* TypeScript everywhere, no `any` in new code unless the surrounding file already does it. Match the neighbouring code's comment density and naming.
* Commits use conventional prefixes seen in history: `feat(editor):`, `fix(game):`, `style(editor):`, `test(game):`, `chore:`. Small, focused, imperative. No AI attribution lines.
* Add or update tests with the change (colocated). Before saying something is done run `npm run verify`; UI changes also deserve a look in the editor (harness above).
* Do not hand-edit generated or synced files (`game/public/data/*`, `game/public/graphics/*`); use the scripts. Do not edit `project/` data by hand while an editor is open on it.
* Keep `shared/` pure and dependency-free; put new contract types there, not in one app.

## Docs

`docs/engine-design.md` (components, migration, sprites) · `docs/game-runtime.md` (boot, events, animation, loading) · `docs/event-graph-spec.md` (graph events) ·
`docs/database-and-characters-spec.md` (database + characters v2) · `docs/maps.md` (formats, export, image layers) · `docs/looks.md` (colour grading, masks, profiles, shaders) · `docs/plugins.md` (plugin architecture, the Creatures plugin) · `docs/script-api.md` (the script SDK reference, generated) · `docs/future-issues.md` (known scaling/cleanup items to look at later; **add to it whenever you notice one**) · `docs/editor-harness.md` (browser harness) ·
`docs/event-triggers-proposal.md` (implemented; the design and why) and `docs/picture-drawing-proposal.md` (proposal awaiting a decision) · `docs/node-tree-plan.md` (phases 1–4 implemented: the scene tree of schema 6 maps; phases 5–6 open) · `docs/scenes-and-scripting-plan.md` (Godot-like scenes, scripts and event nodes; phase 1 implemented = schema 10, phase 2 implemented but the on-canvas Path editing, phases 3 and 4 implemented, phases 5, 6 open, issues #52–#58) · `roadmaps/event-editor.md` · `game/refactor_game.md` (ECS migration plan) · `README.md` (quick start, worktree launcher).
