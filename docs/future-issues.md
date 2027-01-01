# Future issues

Things that work today but will need attention later. Add an entry whenever you notice one (what, why it is fine now, when it stops
being fine, the fix idea), and remove it once it is done. Last reviewed against the code on 2026-12-02 (after levels became scenes).

## Housekeeping (small, do soon)

- **The flag usage list skips what a map put on its scene instances**: `databaseUsage.ts` scans the entities of the maps and scenes, not an
  instance's `overrides` and `added` nodes (`shared/engine/references.ts` `treesOf` / `idsInOverrides` do it for tilesets, pictures and
  sprites). A renamed animation is also only followed into an override that names its sprite too (`rewriteClipName`).
- **The plugin store refuses text settings** (`editor/electron/ipc/pluginStore.ts` `validatePluginProject`): a plugin setting must be a
  number or true/false, so a `pick` setting cannot be saved from the Plugins page. The game settings
  store already accepts strings; do the same here.
- **Renaming or deleting a shader does not update the looks that use it** (`lookStore.renameShader` / `deleteShader`): a look then shows
  "Missing: <id>" and the game skips it with a warning. Rewrite the looks the way `assetOps` rewrites maps on a picture rename.
- **Deleting a time profile leaves its looks and light values (`look.profiles[id]`, `Light.profiles[id]`) in every map** (ignored, never shown). Same cleanup across maps.
- **Unused font files**: nothing loads `game/public/fonts/PokemonDS.ttf` and `PokemonFont*.{png,xml}` since the UI uses CyborgSister
  (`game/src/ui/font.ts`). They still ship with the game; delete them once the new font is settled.
- **The map-file paths stay for unconverted projects** (docs/scenes-and-maps-plan.md phase 5): `MapsPanel`'s map rows and folder menus,
  `useMapManager`'s map files, the electron map store (`create-map`, unused by the editor now) and map index keys in the file format.
  The project has no map files left; once no other project needs Convert maps to scenes, these can go.

- **Arrow keys in an open menu or dropdown also nudge the selected node**: with a context menu or a card's select open, the arrow keys
  move its highlight and, behind it, the picked node or StaticBody on the map (`MapCanvas` nudge). Skip the nudge while the event comes
  from a menu / listbox.

## Sun and shadows (docs/lighting.md)

- **Tiles have no height**: a house or cliff made of tiles needs an empty Node with a Shadow Body over it. Next step: Wall / Roof labels
  on tiles (Database › Tilesets) and heights per terrain, turned into bodies at export.
- **A picture has no body of its own**: every placed copy needs its component; a default per picture ("all copies of this house")
  would save that. Until then save the house with its body as a scene.
- **Characters are shaded by the ground behind them**: the overlay knows bodies, not sprites, so a character's upper half takes the
  shade of the ground it covers. A pass with the characters' feet would fix it.
- **Outlines are flat and upright**: a sprite turned with Rotation casts as if it were not, and a tree's shadow gets thin when the sun
  is straight above it from the side.
- **An exit in a map's top row never fires**: `CollisionSystem.isWalkable` keeps walkers' feet out of row 0, so an Enter Area that lies only
  there cannot be reached, and nothing in the editor says so (a validation warning would).
- **The Golden Forest's ground is one painting**: its grass, path and stream are not tiles. Cutting the painter's grass and cobbles into
  a terrain set (skill `autotiles`) would let maps be painted in this style.
- **The canvas renderer has no lights or shadows**.
- **Lamps are drawn one by one**: each has a cast map of its own. Three cost about 1 ms; a town with dozens in view would want the still ones kept.
- **Neighbour maps** (map groups) are lit by the current map's sun, and their own lamps are not lit until the player crosses over.

## Game runtime

- **Every map's pictures load at boot**: `Preloader.loadPictures` queues the pictures of every map, not per map. Fine for a handful;
  many maps with large pictures mean a long boot and memory held for maps never visited. Load a map's pictures on entry (as
  `charactersForMap` does for sprites; `imagePictureIds(rawMapData)` lists them) and unload unused ones.
- **Every scene is preloaded at boot** (`data/scenes.json`): fine for dozens, a game with hundreds would load them on first spawn.
- **The canvas ignores the screen's pixel density**: Phaser runs in `RESIZE` mode with CSS pixels, so a retina screen upscales it 2x.
  Size the canvas to `innerWidth * devicePixelRatio`, shrink it back with CSS, and include the ratio in the camera zoom
  (`Game.handleResize`) if motion should be as fine as the screen or text looks soft.
- **A picture no map uses is not copied to the game** (`assets:sync` copies only used ones). Fine until something loads a picture by
  id from an event (a "show picture" command): it would have to join the used set.
- **One tile size (32 px) for every map** (`TILE_SIZE` in `shared/engine/constants.ts`, `GAME_CONSTANTS.TILE_SIZE`). A per-map
  `tileSize` would have to be read by painting, tileset slicing, export, collision, movement and anchors, migrating to 32.
- **Tile layers cannot be y-sorted** (one Phaser layer at one depth). Draw a y-sorted tile layer as one tilemap per row at
  `sortDepth(z, (row + 1) * 32)`, or move tall tile-built objects into Sprites.
- **Open collision lines and AI / sight**: the sight blocker (`Game.ts` `setSightBlocker`) and wander targets only ask `isWalkable` for a
  point, so closed shapes count but open lines do not: a trigger can see through a wall line and a wanderer can pick a target behind
  one (its steps are still blocked). Give the blocker a segment query (`shapeCrossesPath`) and let wander reject crossed paths.
- **Walkers collide by a box only**: a walker uses its StaticBody's box (or the tile / feet box); a polygon StaticBody blocks others but
  does not shape its own owner's movement. Sweep the polygon too if non-box movers ever matter.
- **The TriggerSystem looks at every active event node every frame**: fine for a few hundred entities; many While Inside / On Near
  nodes on a big map would want a spatial index of the Areas.
- **The dialogue box measures a long word by setting its text** (`breakLongWords`, `DialogueHUD.layout`): fine for dialogue; a book page
  would want the font's glyph widths read once.
- **Key names come from `KeyboardEvent.key`** (`shared/inputMap.ts` `keyName`): with Shift held a digit is its sign (`1` -> `!`) and names
  follow the layout, so Shift (run) plus a digit misses. Physical keys (`KeyboardEvent.code`) would not, but scripts naming keys today
  would need their names mapped.
- **Warp debug handle and walkable check**: browser checks warp through the private `scene.warpPlayer(...)` via `window.__game`; a public
  `warp()` on `GameDebugHandle` would be cleaner. The warp picker's free position may be inside a solid building with no warning; a
  walkable overlay from the collision shapes would show it.

## Scenes, spawning and maps

- **Spawned scenes bring their entities only** (`world/sceneSpawner.ts`): a scene's Sprites, TileMaps and collision are not placed at
  runtime; node ids a scene's own graphs or props name (`{ entity: 'scene/chest' }`) are not rewritten to the copy's ids
  (`<scene>#<n>/...`); spawned entities are not part of a saved game.
- **Tiles in scenes** (`shared/sceneCells.ts`): an instance's TileMap cannot be painted on the map (no per-cell override), its cells do
  not turn with a rotated instance, and two instances of one scene give two tile layers of the same name (the export makes them unique).
- **A level placed as a room keeps its own warps** and leaves its map-level fields behind: its graphs' map variables read the host map's
  variables of that name, and its `look` / `settings` do not apply.
- **Tree operations walk the whole tree**: `sceneIndex` is cached, but every edit in `lib/sceneOps.ts` (`locate`, `canHold`'s singleton
  check, `insertNode`'s duplicate-id check) is O(tree). Fine at hundreds of nodes.
- **The y-sort migration can wrap single sprites**: a y-sorted picture in an unsorted image layer became a YSort holding only it. Draws
  the same; a "Merge into YSort" action could gather neighbours.

- **Connected maps** (docs/maps.md "Map groups and connections"): the maps around the current one are destroyed and built again on every
  crossing (their offsets change); keep them and move them instead if a big group stutters. Their NPCs stand at their start until you cross, so one
  that wandered off jumps back when you leave its map and look at it from next door. Looks of a neighbour's tile layers and pictures, and
  plugin nodes, show only once you are on it. The Map Editor canvas does not draw the
  connected neighbours faintly past the edges yet. Only the player crosses; an NPC walking to the edge stops there.

## Editor: nodes and pictures

- **Turned pictures are picked, snapped and resized by the box around them** (`rotatedBounds`): Resize handles and look masks do not
  follow the rotation.
- **Sprites show still frames**: a Sprite (`picture`) pointing at a character shows its static frame in editor and game; letting it pick
  and play an animation (the sprite registry's) would help. An AnimatedSprite already animates.
- **A child entity's drag ignores the parent's later moves** in the editor; the game carries it (`ParentFollowSystem`).
- **Pictures attached to one entity across several image layers** draw above it in file order, not strictly in tree order (rare).
- **An entity row's eye is editor-only**, while a hidden Node hides its sprites in the game too; to start an entity hidden, turn off its
  AnimatedSprite's eye. Worth unifying once maps rely on it.
- **A plain Node's anchor has a drag handle only while it is the active node**; entities can always be grabbed.
- **An Area's box is resized on the map only when the entity has no body**: otherwise the handles resize the StaticBody, so a talk Area
  larger than the body is edited through the Area node or Properties.

## Events, scripts and visual scripting

- **Emit Signal (the graph command) sends no data and signals do not cross maps**: scripts and plugins can send data, the node only a
  name. A `$signal` data field is not checked against what the listened signal declares.
- **Param sources (`{ $var }` / `{ $signal }`) work in commands only**: plugin conditions and event node params take plain values (a
  hand-written source in a condition is never resolved).
- **Script event nodes cannot name an Area or a sender**: the TriggerSystem filters (`who`, `area`) are the built-in nodes' only.
- **Script graph nodes live in the global `COMMAND_CATALOG` while a `ScriptHost` runs**; a catalog that is a function of the project's
  scripts would be cleaner, and `EventComponent.entriesOf` caches per state, so an event node added by hot reload is found only after a
  map reload.
- **`NodeRef.tween` moves the anchor without collision** and skips the Platform carry; use a Move Route for anything that walks.
- **Script props are only cleaned by kind**: no per-prop validation in the editor; a `node` prop is an editor id (renaming breaks it).
- **Parallel has no race / any mode**: it waits for every branch, and End inside one ends that branch only.
- **Position and list variables are Node and Map scope only** (`typesOfScope`): a game-wide list needs a script or a plugin collection.
- **Data nodes are evaluated on every read** (`evaluateDataNode`): chains are recomputed and Random changes per read. A per-command
  cache would make both cheaper and clearer.
- **A wire from a flow node that has not run yet reads the param's default** with no warning; validation could flag it.
- **The graph debugger**: a breakpoint holds one run only (the rest of the game goes on); breakpoint ids are not scoped by map or graph;
  it needs the dev server (no relay in a built game); no variable or wire values yet (a watch panel). Its link is per window
  (`gameDebugStore`): with two editor windows the last one's breakpoints win.

## Plugins

- **Plugin node types draw only what their game part draws**: a `pluginNode` is a dashed box in the editor with no shape that blocks
  or detects. A plugin zone that detects still uses an entity with an Area and the plugin's component.
- **No preload hook for a plugin's own assets** (battle backgrounds, cries, sprites): `Preloader` loads the core manifests only, and a
  plugin reaches Phaser through `graphics()` and lazy `scenes.add({ load })` alone.
- **Creatures is minimal**: encounters roll on every tile change with no repel or cooldown; no catching, experience or prize money; the
  battle scene draws coloured discs. Each is plugin work.
- **Demo records sit in the project's tables** (`scripts/demos/plugins.mjs` adds species, moves, trainers...);
  `npm run starter` copies keep them. Delete them when starting a real game.
- **Plugin prefab ids are not checked by `checkPlugins`** (it would need the `PrefabKit`); a test covers the installed ones.
- **The plugin bundle is one file with every enabled plugin's records**: split per plugin or collection if a game ships thousands.
- **Plugin records' folders are shown but not editable**, and records cannot be reordered.

## Looks (colour grading)

- **The editor's map look grades the whole content canvas on every draw** (a GPU pass and copy back at device pixel ratio): may cost a
  few ms per frame on 4K while panning; grade only while idle.
- **Every slider tick re-bakes the LUT** (32³ evaluations per strip): debounce during a drag or use a 16³ draft LUT.
- **Picture looks are cached per placement**: dragging a picture with its own look re-grades it every frame.
- **Game tile-layer shadows bake every chunk at map load**: a very large map with soft shadows would bake chunks as the camera reaches them.
- **`drawnPixels` exists twice** (`editor/src/lib/look/shadowDraw.ts`, `game/src/look/LookShadows.ts`) because `shared/` stays DOM-free.
- **Look panel width**: mask rows and shader headers crowd below ~280 px.
- **Plugin nodes are always reached by the map's Look** in the game, also when they lie below it in the Scene panel: only tile layers,
  picture groups and entities are exported with `mapLook: false`.
- **A Look above something costs a second drawing** of the scene each frame (`look/LookReach.ts`), and the light over what is left alone is not
  graded either: a god ray over an ungraded ground keeps its own colour there.

## Sound (docs/audio.md)

- **Every sound is shipped**: a script may name any of them, so `assets:sync` copies all of `project/audio`. A list of what maps, events and
  scripts name, with a warning for the rest, would keep a big project small.
- **Long tracks are decoded whole** (about 20 MB a minute in memory). Streaming them would need an `<audio>` element, which cannot loop
  between two points without a gap.
- **Renaming a sound does not change script code** (`'sfx/door'` in a `.ts` file); `scripts:check` could flag names that no file has.

## Tilesets and terrains (docs/tilesets.md)

- **Animated tiles drawn as pictures stand still**: a tile that is big, has a texture origin or a z, or sits on a y-sorted
  TileMapLayer is exported as a picture object and shows its first frame; `AnimatedTiles` only steps tiles of a tile layer.
- **Connected maps' tiles do not animate**: `ConnectedMaps.build` tints its neighbours' tiles but does not track their animations.
- **Not ported from Godot**: navigation and occlusion layers (no navigation mesh, no 2D lights in the game), several physics
  layers per tile, one-way tile collision.
- **No map-region Select tool**: copying a region of the map into a pattern goes through a right-drag sample and Save brush as
  pattern; a Godot-style Select tool (move / copy a region) could come later.
- **Tile collision across flips of non-square tiles**: a transposed big tile that is not square squeezes its picture and its
  polygons into the same box.
- **A set lives in one tileset**: terrains whose tiles are spread over several pictures need a set that names its tileset per tile.
- **No terrain priorities**: where three terrains meet at one corner (path, water and grass) the solver takes the best-scoring tile;
  Godot-style priorities would pick which ground wins. The demo keeps path and water apart for this reason.
- **No preview under the cursor**: the brush shows the cell outline, not the tile it will pick.
- **The solver scans the set's tiles for every cell** (`paintAutotile`): fine for a few hundred tiles; index the tiles by their bits if
  a set grows into thousands or a bucket fills a huge map.

## Scatter (docs/scatter.md)

- **A Look inside a Node does not grade the Scatter in that Node**: only the map's look reaches it.
- **Shadows of plants stand still** while the plants sway.
- **The editor does not sort plants among characters**: a Scatter is drawn where its row is, the game sorts it by the feet.
- **No sound of its own**: rustling is a step sound for its ground kind, once steps play sounds.

## Undo (docs/editor-undo.md)

- **Steps are kept in memory**: closing the editor forgets them, and a library of hundreds of MB would fill the 256 MB quickly (the oldest
  steps go first).
- **A rename that rewrites the open map starts its steps afresh**: what was done on that map before it cannot be taken back step by step,
  only the rename itself.
- **Tileset channels read the whole `tilesets` folder** before and after an import, rename, move or delete (`TOUCHES`): fine for some MB.

## Code health

- **`PropBag` is `Record<string, any>`** (`editor/src/types/editor.ts`): inspector component props are untyped. `Record<string, unknown>`
  with typed per-component props from `shared/engine/components.ts` touches most inspector editors.
- **Large modules**: `routes/editor.tsx` (~880 lines, mostly the context object) and `panels/DatabasePanel.tsx` (~760, one section per
  database kind).
- **Editor commit cost**: an edit on the neo map takes ~16 ms in a dev build, mostly the top toolbar (~32 buttons re-render on every
  commit) and Konva redrawing the content layer. `KonvaTilemapLayer.tsx` exports `drawImageItem` beside its component, which breaks
  Fast Refresh for it. Keep fast-changing values in stores (`lib/valueStore.ts`, `viewStore`).
- **What a pick still costs**: the click shows at once (`hooks/usePick.ts`), but the work after it is one long task: selecting a node
  ~40-60 ms, opening a map ~200 ms in a dev build. `EditorPage` renders whole for every selection and publishes to the panels in a
  layout effect; the closed dialogs of the page and the toolbar render with it.
- **A Node's animated shader redraws the whole canvas**: a picture or layer whose own look moves with time makes the content layer draw 30
  times a second (its tile layers come from pictures, `lib/stillDrawing.ts`, the rest is drawn). Only the part it covers would do.
- **Hidden map tabs still render in React**: they do not draw, but `MapCanvas` of every open tab runs when the editor's state changes.
- **A Node's look does not reach Scatter plants**: the look of a Node (and its masks) colours the TileMaps and sprites in it, not the plants of a
  Scatter node (`sceneIndex.ts` and `mapExport.ts` give them no layer look); only the map's look does.
- **The editor can show what the game hides**: the canvas draws the scene tree in list order, the game by `z`. A new Node at the top of the
  map has z 0 and no YSort, a new map's ground layer z 1, so a picture placed there shows in the editor and lies under the ground in the
  game (seen with a truck on `test-2`). A warning on such a row, or a new Node starting above the layers below it, would catch it.
- **Traversal, known limits** (docs/traversal-plan.md): pathfinding (Go to tile, AI) knows slopes, ledges, climbs and bridges only in part;
  followers stop at ledges; the still maps of a group carry no tile movement or bridge levels; a climb that ends on a deck counts as on the
  ground; a climbable wall's Needs is for the player only, and others always start a climb by walking into it.
- **Texts that are not translated** (docs/dialogues.md "Limits"): lists of texts in plugin records, texts in scripts' code and props, map names in the
  game menu. Collecting them needs a kind for the field or a call (`game.text('…')`) the sync can find.
- **The Translations page draws 150 rows at a time**: fine for thousands of texts, but every keystroke counts the status of all of them. With
  tens of thousands, count per row that changed.
- **Other scripts than Latin** need another font, and one per language: `UI_FONT` is one bitmap font drawn at boot.
- **The bitmap font's ink is the theme's at boot** (docs/ui.md): texts drawn in the canvas (not the windows) keep their colour when the player picks
  another theme until the game is loaded again.
