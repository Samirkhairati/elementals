# Scenes and maps: one library, one canvas (plan; phases 1 to 5 implemented)

> The demo maps named here were merged into one map per kind of feature later: docs/demo-maps.md says where each part is now.

The request: stop keeping scenes and maps apart. Maps become a `maps` folder inside Scenes; every scene and map is edited on
an infinite canvas; opening one is selecting it (a click highlights and shows it); and the gap between the two closes
completely. Phases 1 to 5 are built (see each phase); the project's maps are level scenes now. Read the **Decisions** first: each has a recommendation.

## Where it stands

* **Maps** are `project/maps/**.json` (`MapData`): a fixed `width` x `height` in tiles, TileMaps and the map's StaticBody key
  cells by map index (`row * width + col`), and map-level fields (`settings`, `look`, `vars`, terrain, plugin layers). The
  game id is the file name (`maps:export`, Export to Game).
* **Scenes** are `project/scenes/**.json` (`SceneFile`): a node tree rooted at (0, 0), TileMaps and StaticBodies key cells as
  offsets `"col,row"` from their `cellAnchor` (`shared/sceneCells.ts`), so a scene's tiles are already unbounded.
* **Map scenes** (`shared/mapScene.ts`) already bridge the formats: a scene file with `map` (size, settings, look, vars) opens
  as a map, exports as a game map and instances into another map as a room. `sceneOfMap` / `mapOfScene` convert.
* The Maps panel lists maps and, below them, a collapsible Scenes section. Both now open with one click (commit 08d6916); each
  opened document gets a tab.

So most of the data model is there. What is missing is one list, one kind of document in the editor, and a canvas that does
not start from a fixed map size.

## Target

```
SCENES                                    +
  > maps/                                  (every map: a scene with a Level root)
      city            <- click: highlighted, shown in the editor (a preview tab)
      pokecentre
  > npcs/
      villager
  > props/
  player
```

* **One kind of document.** The editor opens a scene. A map is a scene whose root is marked as a **level**: it carries what a
  map carries today (settings, look, vars, terrain, plugin layers, the play bounds). Godot has no maps, and any scene can be the
  main scene. A level scene placed inside another scene is a room: its level-only parts stay behind, as they do now.
* **An infinite canvas.** No document has a fixed size. Each TileMap stores offset cells (`"col,row"`, the scene format) and is
  unbounded, like Godot's TileMapLayer (no dimensions; decided in phase 2). A level's **bounds** (camera limits, export size, the "map" the
  game sees) are its own rectangle, drawn as a frame and dragged by its edges; by default the union of its TileMaps' dimensions.
* **Opening is selecting.** One click on a row opens it in a **preview tab** (title in italics, replaced by the next click,
  as in VS Code); the first edit or a double-click keeps the tab. The row of the shown document is highlighted, open ones carry a
  dot (as the Scenes list now does).

## Decisions

1. **Move the files, or only list them together?**
   *Recommended: list first, move later.* Phase 1 shows `project/maps` as the `maps/` folder of the Scenes list without touching
   any file (a virtual folder). Phase 4 offers an explicit **Convert maps to scenes** command that writes
   `project/scenes/maps/<id>.json` level scenes and removes the old files. It is never run on load (existing data is never fixed
   behind the author's back), it keeps every game id, and it is one commit the author can revert.
2. **What makes a scene a level?**
   *Recommended: a `level` field on the scene file* (what `map` is today, renamed in a migration that reads both), not a
   separate node type. The Properties panel shows a **Level** card on the root (settings, bounds, vars) with Add / Remove,
   like a component.
3. **How the game names levels.**
   *Recommended: unchanged ids.* A level's game id stays its file name lower-cased (`maps/city.json` -> `city`). Transfer commands,
   `?map=` and saves keep working. Two levels with the same file name in different folders are reported by `maps:check`
   (`duplicate-id`) instead of being renamed.
4. **Tabs.**
   *Recommended: preview tabs* as above. The alternative, one tab per click, is what the user found noisy.
5. **Negative space.**
   *Decided in phase 3: allowed in the editor, and the bounds always start at (0, 0).* Cells may sit left of or above the map.
   Instead of an origin field and a shift in the export, growing the bounds on the left or the top moves the content (as Resize
   always did), so a map's positions are the game's positions, the export is unchanged and no `originX` / `originY` is needed.

## Phases

Each phase ends with `npm run verify`, a look in the harness, and its own commits.

1. **One list** (editor only, no format change). *Implemented:* the dock panel is titled SCENES; the map scenes Save as Map
   Scene writes to `scenes/maps/` are listed inside the `maps` folder after the maps; the preview tab is `lib/previewTab.ts`
   (the dock's `openMapTab` puts the next document in its place, `commitSnapshot` and double-clicks keep it).
   * The Scenes section becomes the whole panel: `maps/` (virtual, from `project/maps`) first, then the scene folders.
   * Map rows keep the map menu (Export to Game, Resize, Settings, Rename, Delete), scene rows the scene menu, one row component.
   * New Map / New Scene from the header's `+` menu, and from a folder's menu.
   * Preview tabs in `EditorDockview` (`preview: true` on the open document, cleared on the first commit or a double-click).
   * Tests: the list order, a click opening a preview tab, the next click replacing it, an edit keeping it.
2. **Offset cells everywhere.** *Implemented, with changes decided on the way:*
   * An open map holds every TileMap and StaticBody in offset cells from the map's first tile (`toEditorMap` / `toDiskMap`,
     `editor/src/lib/mapCells.ts`); paint, fill, sampling, collision items, Areas and Resize go through one codec
     (`shared/cellKeys.ts`: `cellPos` / `cellKey` / `cellAt`). Every project map round-trips byte for byte (`mapCells.test.ts`).
   * A TileMap now travels with a moved Node (as an instance's always did); a moved one keeps its offsets and `cellAnchor` in the
     file instead of being cut to the map.
   * **No dimensions** (decided: Godot's TileMapLayer has none). Instead the **TileMap card**: Column / Row (its position), Painted
     (the used rect), and a TileMap **Opacity** that the export and the game apply. "Enabled" is the eye, which already exports.
   * Snap grid size and offset already existed (right-click the magnet); the magnet now has a small arrow that opens them.
   * Left for phase 3 (done there): the drawing readers (canvas, minimap) baked to the map's size, so tiles off the map were kept
     but not shown. Terrain and plugin layers keep map cells. Tile size stays 32 px.
3. **The infinite canvas.** *Implemented:*
   * The map's `width` x `height` is its **bounds**: what the game gets. Painted cells of a TileMap or the map's StaticBody may lie
     anywhere around them (offset cells); the editor draws and keeps them, the export leaves them out (`bakeCells`). Terrain and
     plugin layers keep map cells and stay inside.
   * Drawing: a layer draws the box of its cells wherever it is (`layerTileGrid`, `editor/src/lib/canvasExtent.ts`); the grid
     covers the visible area (fainter outside the bounds); zoom **reset** fits everything the map holds (`contentRect`, `fitRect`);
     the minimap shows the content box with the bounds outlined.
   * Painting: brush, eraser and rectangle reach anywhere on offset layers; fills stay inside the bounds and the layer's used box
     (`GridSize.fillArea`, `lib/paintOps.ts`), so a fill outside cannot run forever.
   * The **bounds frame** (`canvas/konva/KonvaBoundsHandles.tsx`): always drawn; with the map's top row selected and Move, corner and
     edge handles move each side by whole tiles. Letting go is one undo step, `applyResize(..., { keepCells: true })`: nothing
     painted is cropped, growing or shrinking on the left / top moves the content (decision 5) and the view follows (`shiftBy`).
     The Resize dialog still crops what falls off.
   * No export or game change: unchanged maps stay IN SYNC. The camera preview already clamps to the bounds (the map size).
   * Demo: the **Canvas Lab** (`demo-canvas`, `npm run demo:canvas`): an island and a pond past the bounds, a path over the edge.
4. **Levels are scenes.** *Implemented:*
   * `level` on the scene file (`SceneFile.level`; `cleanSceneFile` reads `map` too, new saves write `level`).
   * The **Level card** in Properties (`panels/LevelCard.tsx`) while the map's top row is selected: file, game id, bounds, player z,
     Settings…, Resize…, Export to Game, Convert to scene… (a map) / Remove level (a level scene); **Add level** on a plain scene
     rooted at a Node (decision 2: a field, Add / Remove like a component).
   * **Convert maps to scenes** (decision 1): the `maps` folder's menu or the Level card shows the dry run, then writes
     `scenes/maps/<path>.json` level scenes and removes the map files; `npm run maps:convert` (dry run) / `-- --write` from the
     command line. Game ids stay (decision 3); every project map exports the same converted (tested), so `maps:check` keeps each
     status. Never run on load; the project's own maps were converted in phase 5.
   * `assets:sync` / `maps:export` already read levels from both places (`maps:check` reports two levels with one game id); the game
     is not touched. A level scene's Export to Game names the game map by its game id. Found on the way: opening a level dropped its
     tiles past the bounds (`mapOfScene` baked them), and the converted map's entities gained `free: false`; both fixed.
5. **Cleanup.** *Implemented:*
   * The project's 14 maps are level scenes in `project/scenes/maps/` (`npm run maps:convert -- --write`); `project/maps` is empty,
     every game id and `maps:check` status stayed.
   * **New Map** makes a level scene (`newLevel`, `shared/levelConvert.ts`: an empty one) in `scenes/maps`, in
     the folder it was asked on (a level folder's menu has New Map…) and the folders typed before the name (`caves/Deep Cave`);
     map folders of `project/maps` are not made any more (New Map Folder is gone; a level folder exists while it holds a level).
     Level rows are green like maps. *Later:* one long list was hard to read, so the `maps` folder row became a **Maps | Scenes**
     switch on top of the list (`panels/ScenesSection.tsx`); Maps lists every level, also one of another folder.
   * A level gets no play map (`data/scene-maps`): Play on a level exports it and opens `?map=<game id>`, so `game/public` keeps one
     copy of each level.
   * The demos' builders write level scenes (`scripts/demos/kit.mjs` `levelOutput`, `readLevel`, `pokecentreOutput`; every builder,
     the older ones too). The tests over the project's maps read the levels (`editor/src/lib/projectMaps.testing.ts`).
   * Kept on purpose: the map-file paths (`MapsPanel`'s map rows, `useMapManager`'s map files, the electron map store and the map
     index keys of the file format) read a project that has not converted yet, and Convert maps to scenes needs them; they go
     when no project needs them (docs/future-issues.md).

## Risks

* **Paint performance.** Map index arrays are fast for big maps; offset keys are strings. Phase 2 measures painting and drawing
  on the largest map (`city`) before switching, and keeps a per-TileMap index cache if needed.
* **Plugins.** The Creatures plugin's Encounters layer is level-only; plugin manifests do not change.
* **Open branches.** The phase 5 and phase 6 branches touch the scene tree and the editor's map loading. Merging them first
  avoids a painful rebase of phase 2.

## Questions for the author

* Are the five recommended decisions right?
* Should a map placed in another scene keep its TileMaps as editable children by default, or stay one picked block (today's rule)?
* Merge phases 5 and 6 before this starts?
