# Map connections and map groups: the plan

> The demo maps named here were merged into one map per kind of feature later: docs/demo-maps.md says where each part is now.

Status: **implemented** (GitHub issue #24 "map connections"), with the recommended decisions. Where it went another way than
planned: the camera box is every map one can walk to (the same from each, so a crossing never moves the view), not the current
map plus its neighbours; the maps drawn around the current one are all reachable maps within a view's size (diagonal ones too); the
editor's Map Groups view lists levels only (an older project/maps file can carry `group` and is synced, but is not shown). Not done
yet: the connected neighbours drawn faintly on the Map Editor canvas (docs/future-issues.md). How it works now: docs/maps.md "Map
groups and connections" and docs/game-runtime.md "Connected maps".

Walk from one map into the next without a fade or a loading pause, like the routes and towns of the GBA games: the next
map is already drawn past the edge, the camera keeps going, and the game swaps which map is "the" map under the
player's feet. Maps are laid out in **map groups**; each group is one set of connections, a map belongs to at most one
group, and a **Map Groups** view lays them out visually. Doors, caves and teleports stay warps.

## The model

* A **map group** is a named layout (think "Overworld", "Ice Cave"): its maps sit at whole-tile positions in one shared
  space, like a Tiled world file or an LDtk world.
* **Connections are where maps touch.** Two maps of a group are connected along every stretch of edge they share (the
  right edge of A lying on the left edge of B, with some overlap). Nothing else is stored: move a map in the view and its
  connections follow. A corner touch connects nothing; overlapping maps are an error (validation, the view shows it red).
* A map is in **at most one group**. Stored on the map itself, so this holds by construction and renaming a map file
  needs no fix-up:

```jsonc
// project/scenes/maps/route-1.json
"level": { "width": 20, "height": 30, ..., "group": { "id": "overworld", "x": 40, "y": -30 } }   // x, y in tiles
```

  The group's own data (its display name, order) is `project/map-groups.json` (`{ version: 1, groups: [{ id, name }] }`);
  a group with no maps can exist there, a map naming an unknown group gets a warning and a fix.
* Positions are whole tiles; a map's box is `width x height` tiles (a map with a smaller `pixelWidth` still connects at
  its tile edge).

`shared/mapGroups.ts` (pure, tested): types, cleaning, `groupLayout(levels)` (each group's maps and boxes),
`connectionsOf(layout, mapId)` (neighbour, side, the shared stretch, the offset between the two maps), `overlaps(layout)`.

## Export and sync

* `assets:sync` writes **`game/public/data/map-groups.json`**: per group, its maps by **game id** with their box in pixels
  (computed from the levels; `assets:check` reports drift). Exported maps do not change, so `maps:check` is untouched.
* A map in a group still exports alone; the game reads the group file to know its neighbours.

## Game

* **Neighbours as scenery.** On entering a map of a group, the game also builds each connected neighbour's tile layers
  and pictures at its offset (another Phaser tilemap through `PhaserTilemapAdapter`, its layers positioned; the
  neighbour's `imageLayers`), drawn but not live: no entities, events or collision of their own. Only the maps that
  touch the current one are built, so a big group costs what its neighbours cost.
* **The camera** may scroll past a connected edge: its bounds become the current map plus the connected stretches of
  the neighbours (`shared/engine/camera.ts` gets the union box; a Camera node's own limits still win).
* **Crossing.** The collision check lets a step leave the map across a connected stretch when the tile on the
  neighbour is free (its collision layer and shapes are read for that test). When the step ends on the neighbour,
  `Game.crossInto(neighbour)` swaps maps in place: the neighbour becomes the live map at (0, 0), the player's position
  and the camera's scroll move by the same offset (so nothing on screen moves), the old map becomes scenery, and the
  maps that now touch are built or dropped. No fade, input stays on, the walk continues.
* **Events.** On Map Leave of the old map and On Map Enter of the new one run as usual, without locking input (a warp
  locks it); On Map Enter's touch reset does not re-fire the tile the player stands on.
* **What pops** (first version): the neighbour's NPCs and entities appear when you cross, like the GBA games; map looks
  switch at the line. Later: show the neighbours' entities standing still, and blend looks across the edge.
* Saving and loading are unchanged (the player is always on one map); warps into a grouped map build its neighbours.

## Editor

* **Map Groups view** (a main view in the sidebar, kept alive like the others): on the left the groups as a `Tree`
  (+ New group, rename, delete) with their maps, and the maps in no group below; on the right a pan / zoom canvas of the
  picked group drawing every map as its scenery (`drawMapScenery`) with its name. Drag a map to move it (snaps to whole
  tiles, magnet to touching edges); drag one in from the list to add it; right-click › Remove from group / Open map.
  Connected stretches are drawn as bright bars along the shared edges, overlaps in red. Undo per move.
* **Level card** (Properties, the map's top row): the map's group with a picker and **Open in Map Groups**.
* **Map Editor canvas:** the connected neighbours drawn faintly past the map's edges (read-only), so painting a road up
  to the edge can line up with the next map. Second step, after the view.

## Demo, docs, tests

* Demo **Connected Routes** (`demo-connections`, `npm run demo:connections`, a Pokécentre pad): a town and two routes in
  one group, one route offset to show a partial edge, a tree line that blocks part of an edge.
* Docs: docs/maps.md "Map groups and connections", docs/game-runtime.md "Crossing into a connected map", CLAUDE.md.
* Tests: the layout and connection maths, the sync output, the crossing offsets and camera box (pure parts of the game
  side), the view's drag / add / remove, and the Level card picker.

## Order of work

1. `shared/mapGroups.ts`, the `level.group` field, `project/map-groups.json`, the sync output, validation.
2. The game: neighbour scenery, camera bounds, crossing, the swap, events.
3. The Map Groups view and the Level card.
4. The demo, then the neighbours on the Map Editor canvas, docs.

## Decisions (recommended first)

1. **Where a map's group and position live:** on the map's `level` (above) / or one `map-groups.json` listing every map.
2. **Neighbours' NPCs before crossing:** not shown in the first version / shown standing still from the start.
3. **Events on a seamless crossing:** On Map Leave / On Map Enter run, input stays on / they do not run for connections.
