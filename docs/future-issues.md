# Future issues

Things that work today but will need attention later. Add an entry whenever you notice one (what, why it is fine now, when it stops being fine, the fix idea), and remove it once it is done.

## Every map's pictures load at boot

- **What:** `game/src/scenes/Preloader.ts` (`loadPictures`) queues the picture texture of every map's image layers before the game starts, not per map.
- **Fine now:** a handful of small pictures; boot cost is negligible.
- **Stops being fine:** many maps with large pictures (long boot, memory held for maps the player never visits).
- **Idea:** load a map's pictures when it is entered (or on warp, like `charactersForMap` does for sprites) and unload the ones no longer used. `imagePictureIds(rawMapData)` already lists what a map needs.

## Sprite items on image layers are still frames

- **What:** a sprite placed on an image layer shows the character's static frame, in the editor and in the game.
- **Idea:** let an item pick an animation and play it in both places (the game side would use the sprite registry's animations).

## The game canvas ignores the screen's pixel density

- **What:** Phaser runs in `RESIZE` mode with a canvas of CSS pixels, so on a retina display the browser upscales it 2x. Sub-pixel smoothness is limited to CSS pixels.
- **Fine now:** movement is steady and the picture is sharp enough at the default 32-tile view.
- **Stops being fine:** if motion should be as fine as the screen allows or text looks soft.
- **Idea:** size the canvas to `innerWidth * devicePixelRatio` and shrink it back with CSS (`Scale.zoom = 1 / dpr`), then include the ratio in the camera zoom in `Game.handleResize`.

## A picture that no map uses is not copied to the game

- **What:** `assets:sync` (and so the automatic sync after an import) copies only pictures that characters or image layers use, and removes copies nobody uses.
- **Fine now:** the game only ever needs the used ones.
- **Stops being fine:** if something should load a picture by id from an event (e.g. a "show picture" command): it would have to be added to the used set.

## One tile size for every map

- **What:** maps can be any size in pixels, but the tile grid is always 32 px (`TILE_SIZE` in shared/engine/constants.ts and the game's `GAME_CONSTANTS.TILE_SIZE`).
- **Fine now:** tilesets, collision, tile-based movement and entity anchors all assume 32.
- **Stops being fine:** if a map should use 16 px or 48 px tiles.
- **Idea:** a per-map `tileSize` read everywhere `TILE_SIZE` is used today (painting, tileset slicing, export `tilewidth`, collision, movement, anchors), with migration defaulting to 32.

## Tile layers cannot be y-sorted

- **What:** y-sort works on pictures (image layers, folders, groups, single pictures); a tile layer is one Phaser tilemap layer drawn at one depth.
- **Idea:** draw a y-sorted tile layer as one small tilemap per row (width x 1) at `sortDepth(playerZ, (row + 1) * 32)`, or move tall tile-built objects onto image layers.

## Open collision lines and AI / sight

- **What:** wander targets and the line-of-sight blocker (`Game.ts` `setSightBlocker`) only ask `isWalkable` for a point, so closed collision shapes count but open lines do not: a wanderer can pick a target behind a wall line (its steps are still blocked) and a trigger can see through one.
- **Idea:** give the sight blocker a segment query (`shapeCrossesPath` from the viewer to the cell) and let wander reject targets whose path crosses a shape.

## A mover's own polygon collider

- **What:** a polygon collider blocks other movers, but an entity with one still moves by the fixed 16 × 4 feet box (a box collider moves by its box).
- **Idea:** sweep the mover's own collider (box or polygon) against shapes, if non-box movers ever matter.

## Warps: the debug handle and a walkable check

- **Game debug handle drives a private method**: the browser checks for warps call `scene.warpPlayer(...)` (private) through `window.__game`. A small public `warp()` on `GameDebugHandle` would let a test or script do it without reaching into the scene.
- **Previews of a map have no per-pixel hit test**: the warp picker's free position is any pixel, including ones inside a solid building. Nothing warns; a "walkable" overlay from the collision shapes would.

## Code health (from the November 2026 review)

The shared helpers listed under "Reuse before writing" in CLAUDE.md came out of this review. Its follow-up split
`useLayerManager` (pictures moved to `useImageItems`), removed the hand-kept deps array of the editor context, turned the
dock's per-panel placement code into a table, removed dead files and fixed every lint warning (lint now fails on warnings).
Left for later:

- **`PropBag` is `Record<string, any>`** (`editor/src/types/editor.ts`, behind an eslint-disable): component props in the
  inspector are untyped. Making it `Record<string, unknown>` touches most inspector editors; worth doing together with typed
  per-component props from `shared/engine/components.ts`.
- **Still-large modules:** `routes/editor.tsx` (~680 lines, mostly the context object), `panels/ImagesPanel.tsx` (~740: the
  rows' drag-and-drop could move to a hook), `panels/DatabasePanel.tsx` (~720: one section per database kind).
- **Editor commit cost** (from the performance pass): an edit commit on the neo map takes ~16 ms in a dev build. What is
  left is mostly the top toolbar (~32 buttons re-render on every commit, the context value changes) and Konva redrawing the
  content layer. `KonvaTilemapLayer.tsx` also exports `drawImageItem` beside its component, which breaks Fast Refresh for it.
  Hover and pan no longer re-render the canvas (`lib/valueStore.ts`, `viewStore`); keep fast-changing values in such stores.

## Looks (colour grading)

- **Deleted profiles leave their looks behind**: deleting a profile only removes it from `project/looks.json`; maps keep
  `look.profiles[id]` (ignored, never shown). A cleanup across all maps (like `assetOps` does for renames) would drop them.
- **Renaming / deleting a shader does not update the looks that use it**: a look then shows "Missing: <id>" and the game
  skips it with a warning.
- **Editor map look grades the whole content canvas on every draw** (one GPU pass + copy back at device pixel ratio). Fine on
  laptops; on 4K screens while panning it may cost a few ms per frame. A cheaper path would grade only while idle.
- **Every slider tick re-bakes the LUT** (32³ colour evaluations per look strip, a few ms). Debouncing the bake during a
  drag (or a 16³ draft LUT) would make slow machines smoother.
- **Picture looks are cached per placement**: dragging a picture with its own look re-grades it every frame of the drag.
- **Look panel width**: the mask component rows and shader headers crowd below ~280px.
- **Game tile-layer shadows bake every chunk at map load** (a canvas blur per 16 × 16-tile chunk and profile shadow). Fine
  for town-sized maps; a very large map with soft layer shadows would want to bake chunks as the camera reaches them.
- **Shadow silhouettes are read with `getImageData`**: one small `drawnPixels` helper exists in both the editor
  (`lib/look/shadowDraw.ts`) and the game (`look/LookShadows.ts`) because `shared/` stays DOM-free.

## Node tree (schema 6)

- **`maps:check` shows `market` as drifted after the bump**: the game copy still says `schemaVersion: 5` and keeps an entity's editor-only
  `folder: null` (`city` drifted before the tree; its export is unchanged apart from `schemaVersion`). Re-export with `node scripts/export-maps.mjs --write --only market --force` (the game ignores both).
- **Two exports can change when a schema 5 map migrates.** Pictures of equal `z` that a picture group pulls apart, and entities that interleave
  with entity folders, end up grouped together (draw order of equal-`z` pictures, `entities` array order). Nothing in `project/maps` does either.
- **A hidden folder with one shown layer** migrates to a shown group (the canvas honoured the layer's own eye); with inherited visibility the
  author hides the layer too, or the group. Maps made before the tree never relied on the difference.
- **Tree operations walk the whole tree**: `sceneIndex` (cached per tree) answers the lookups the canvas makes per frame or mouse move,
  but every edit in `lib/sceneOps.ts` (`locate`, `canHold`'s singleton check, `insertNode`'s duplicate-id check) is O(tree). Fine at
  map sizes today (hundreds of nodes).

## Node tree (schema 7)

- **`maps:check` drift on the committed maps is older than schema 7**: `game/public/data/maps/city.json` was re-exported in 1b89482
  from a city map with y-sorted layers that was never committed (the committed `project/maps/city.json` has no y-sort), and
  `market.json` still has the entity field `folder` dropped in schema 6. Export to Game from the editor (or
  `node scripts/export-maps.mjs --write --only <map> --force`) once the project maps are the ones wanted.
- **An empty image layer exports nothing now**: it became an empty Node, which cannot be told from an empty folder. The game drew
  nothing for it either.
- **The y-sort migration can wrap single sprites**: a y-sorted picture in an image layer that was not sorted becomes a YSort holding only
  that sprite (`<id>:ysort`). It exports and draws the same, but the tree shows one extra row per such sprite; a "Merge into YSort" action
  could gather neighbouring ones.

## One kind of Node

- **Turned pictures are picked, snapped and resized by the box around them** (`rotatedBounds`): the Resize handles and
  the look masks of a turned picture do not follow its rotation yet.
- **The placement ghost of a prefab shows only its root's sprite and collider**, not the sprites of the nodes inside it.
- **Adding a node with an entity selected puts it inside that entity** (as Godot does); the game now carries it along
  (`ParentFollowSystem`), but the editor's drag of a child entity does not show the parent's later moves until export.
- **Pictures attached to one entity across several image layers** draw above it in file order (layers are exported top
  first), not strictly in the tree's draw order; rare (one entity's sprites are normally one run).
- **Signals carry no data and do not cross maps**: the body that entered is the run's `other` target (schema 10), but a
  signal has no payload (a value, a message) and a listener cannot name the sender separately from `other`.
- **An entity row's eye is editor-only** (as before schema 6), while a hidden Node hides its sprites in the game too;
  to start an entity hidden, turn off its AnimatedSprite's eye. Worth unifying once maps rely on it.
- **A plain Node's anchor has a drag handle only while it is the active node**; entities can always be grabbed.


## Event nodes (schema 10)

- **Wandering NPCs stand still while movement is continuous** (the default here): `AIWanderSystem` only runs in tile-based
  mode (there is a test for it). A Move Route on an On Timer works in both modes (the Trigger Gallery's walker does that);
  a free-movement wander would make Wander useful again.
- **The TriggerSystem looks at every active event node every frame** (one index per update, then a pass per kind). Fine for
  a map of a few hundred entities; a big map with many While Inside / On Near nodes would want a spatial index of the Areas.
- **On Near is a square around the Areas' box** and line of sight is tile-based (a solid thing on a tile hides it); a
  trainer that sees only straight ahead (a cone or a line in its facing) is a phase-2 node or a setting.
- **An Area's box is resized on the map only when the entity has no body**: the handles resize the StaticBody when there
  is one, so an NPC's talk Area larger than its body is edited by selecting the Area node (collision tools) or in Properties.
- **On Input knows Action and Cancel only**: the game has no input map yet (named actions, rebinding), so custom keys
  (menu, run) cannot start events.

## Plugins

- **Plugin node types draw only what their game part draws** (docs/plugins.md "Node types"): a `pluginNode` is a box with props;
  it has no picture of its own in the editor (a dashed box) and no shape that blocks or detects. Fine for effects (Fireflies);
  a plugin zone that should detect would still use an entity with an Area and the plugin's component (as Wild Encounters does).
- **A plugin's game part reaches Phaser through two small ports** (`graphics()` for plugin nodes, lazy `scenes.add({ load })`):
  enough for Fireflies and the battle scene; a plugin that wants sprites or sounds needs the preload hook below.
- **Wild encounters roll on every tile change, battles are simple** (Creatures, docs/plugins.md): no repel, no encounter
  cooldown after a battle, no catching, no experience, no prize money, and the battle scene draws coloured discs (no species
  sprites). Each is plugin work.
- **Ambience's night has no look**: day and night change fireflies, lanterns and events, not the map's colours. A Look profile per
  time of day switched by the plugin (it would need a core way for a plugin to pick the active Look profile) is the likely fix.
- **Demo records are added to the project's tables** (`scripts/demos/plugins.mjs` adds elements, moves, species, a trainer,
  encounter tables and moods when their ids are missing, and switches Ambience on): a project made with `npm run starter` keeps
  them; delete them in the Database when starting a real game.
- **Plugin prefab ids are not checked by `checkPlugins`** (namespace, duplicates): calling `prefabs` there would need the
  `PrefabKit`; the test in `pluginLayers.shared.test.ts` covers the installed one.
- **A Pokémon name left in core**: the game UI's bitmap font key `PokemonFont` (`fonts/PokemonFont2.*`, Preloader and the
  HUDs). Cosmetic; rename it together with the font files.
- **No preload hook for a plugin's own assets** (battle backgrounds, cries): `Preloader` only loads the core manifests.
- **The plugin bundle is one file with every enabled plugin's records**: fine for hundreds of species, worth splitting per
  plugin (or per collection) if a game ships thousands of records.
- **Plugin records have no folders UI yet** (`folder` is stored and shown, not editable) and no reorder.

## Scripts (phase 4)

- **Script graph nodes live in `COMMAND_CATALOG` while a `ScriptHost` runs** (the host adds and removes entries of that shared object). The
  editor builds the same entries from the script metadata; a catalog that is a function of "the project's scripts" instead of a global
  would be cleaner, and `EventComponent.entriesOf` caches per state, so an event node added by a hot reload is found only after a map reload.
- **Script event nodes (`events`) cannot name an Area or a signal sender**: they take the params the script declares; the TriggerSystem
  filters (`who`, `area`) are those of the built-in event nodes only.
- **`NodeRef.tween` moves the anchor without collision** and skips the Platform carry (a tweened platform does not take its riders); use a
  Move Route (`move`, `moveTo`) for anything that walks.
- **Tiles in scenes** (`shared/sceneCells.ts`): an instance's TileMap cannot be painted on the map (edit the scene; there is no
  per-cell override), its cells do not turn with a rotated instance, and two instances of the same scene give two tile layers of the
  same name (the export makes them unique). A spawned scene's tiles are not placed at runtime (below).
- **Spawned scenes bring their entities only** (`world/sceneSpawner.ts`): a scene's Sprites, TileMaps and collision are not placed at
  runtime, and node ids a scene's own graphs or props name (`{ entity: 'scene/chest' }`) are not rewritten to the copy's ids
  (`<scene>#<n>/...`); `self` / `other` and Node variables work. Every scene is preloaded at boot (`data/scenes.json`): fine for dozens,
  a game with hundreds would load them on first spawn. Spawned entities are not part of a saved game (a load rebuilds the map without them).
- **Param sources (`{ $var }` / `{ $signal }`) work in commands only**: plugin conditions and event node params take plain values
  (the editor does not offer the menu there; a hand-written source in a condition is never resolved). A `$signal` data field is not
  checked against what the listened signal declares (the editor only suggests the declared names), and the graph's Emit Signal sends no
  data (scripts and plugins do).
- **Script props are only cleaned by kind**: no per-prop validation in the editor yet, a `node` prop is an editor id (renaming the node breaks it).

## Visual scripting data (phase 5)

- **End inside a Parallel branch ends that branch only**, and Parallel waits for all branches: there is no "race" / "any" mode, and no
  Break node to leave a For Each or Repeat early (End leaves the whole run).
- **Position and list variables are Node and Map scope only** (`typesOfScope`): a game-wide list (a party, an inventory of tiles) needs
  a script or a plugin collection for now.
- **Data nodes are evaluated on every read** (`evaluateDataNode`): a chain of data nodes read by many params is recomputed each
  time, and Random changes on each read (the Data Lab stores it in a variable first). A per-node cache for one command's reads
  would make both cheaper and clearer.
- **A wire from a flow node reads its last outputs** (`Frame.outputs`): before that node ran it gives the param's default, with no
  warning; validation could flag a wire from a node that is not on every path before its reader.
- **The graph debugger**: a breakpoint holds one run only (the rest of the game, other events and movement go on); breakpoint ids are
  node ids not scoped by map or graph (an id two graphs share would stop both; pasted nodes get new ids, so rare); it needs the game's
  dev server (no relay in a built game) and shows no variable or wire values yet (a watch panel would read them from the snapshot).
- **The editor's debugger link is per window** (`gameDebugStore`): two editor windows each connect and each sends its breakpoints, the
  last one wins.

## Maps and scenes (scripting v2)

- **A map scene placed as a room keeps its own warps** (a gate that leads out of the garden still leads there from the room copy; the
  Camera & Player demo turns its gate off with an override) and leaves its map-level fields behind: the room's graphs that use map
  variables (`vars` of the map scene) read the host map's variables of that name, and its `look` / `settings` do not apply.
- **The editor writes `fileName` / `folderPath` into map files** (and an empty `children: []` on leaf nodes): editor bookkeeping that
  ends up in `project/maps/*.json` on the first save, so a regenerated demo map and the editor's save of it differ only by these.
  Strip them in the save path (and on read) so the files hold only the map.
- **The older demo builders** (`scripts/demos/{trigger-gallery,behaviours,scripts,scenes}.mjs`) keep their own copies of what
  `scripts/demos/kit.mjs` now shares (ids, event states, entities, pads, writing with `--check`); moving them onto the kit would
  shorten each by a third.
- **The dialogue box measures a long word by setting its text** (`breakLongWords`, `DialogueHUD.layout`): one measure per word, and a
  word wider than the box costs a measure per character. Fine for dialogue; a long text (a book page) would want the font's glyph
  widths read once.
- **The plugin store refuses text settings** (`editor/electron/ipc/pluginStore.ts` `validatePluginProject`): a plugin setting must be a
  number or true/false, so a `pick` setting (the Ambience plugin's Day look / Night look, a script with a hook) cannot be saved from the
  Plugins page. The game settings store had the same check (Player scene could not be saved) until the Input Map; allow strings there too.
- **Key names come from `KeyboardEvent.key`** (`shared/inputMap.ts` `keyName`): with Shift held a digit is its sign (`1` -> `!`) and
  the names follow the keyboard layout. An Input Map bound to Shift (run) plus a digit misses; physical keys (`KeyboardEvent.code`,
  as Godot's physical keycodes) would not, but scripts that name keys today would need their names mapped.
- **A level scene gets a play map too** (`data/scene-maps/<id>.json`, the asset sync writes one for every scene), the same map as its
  game map `data/maps/<game id>.json`. Once the project's maps are converted (docs/scenes-and-maps-plan.md phase 4) that is a second
  copy of every level in `game/public`; Play could open `?map=<game id>` for a level and the sync skip its play map.
