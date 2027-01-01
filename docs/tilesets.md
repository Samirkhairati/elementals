# Tilesets: Godot's TileSet, TileData and TileMapLayer

A tileset works like Godot 4's TileSet: a picture cut into tiles (its **atlas**), and per tile its **TileData**: size, texture
origin, tint, z, y-sort origin, probability, collision, animation, custom data and alternative tiles. A map paints them on
**TileMapLayers** (the TileMap node) with Tiles, Patterns or Terrains. Everything here goes to the game: the exporter writes it
into the map (`shared/tileExport.ts`) and the game draws and reads it (`game/src/world/tileLayers.ts`, `tileData.ts`).

New to it? [tilesets-tutorial.md](tilesets-tutorial.md) walks through every feature step by step, with the demos.

| Godot 4 | Here |
| --- | --- |
| TileSet | the project's tilesets together (`project/tilesets/**`), plus `project/tileset-settings.json` (custom data layers, patterns) |
| TileSetAtlasSource | one tileset: `<name>.png` and its metadata `<name>.json` (`atlas`, `tiles`, `autotiles` = the terrain sets) |
| Texture region size, margins, separation | Database › Tilesets › Setup: Tile size, Margins, Separation (`atlas`) |
| tile_set.tile_size | per TileMap: **Cell size** 32 (the map's tile), 16 or 8 px; a tile fills its cell, whatever its size in the picture. The game still moves on 32 px tiles |
| TileData | `tiles["x,y"]` (`shared/tileset.ts`): Select tab |
| Large tiles (size in atlas) | Setup › drag over cells › Merge into one tile (`size`); painted on its bottom-left cell |
| Texture origin, modulate, z index, y-sort origin | Select › Rendering (`origin`, `modulate`, `z`, `ySortOrigin`) |
| Probability | Select › Probability (`probability`; Random painting and the terrain solver follow it) |
| Physics layers | Select › Physics: None, Full, or polygons (`collision`); one layer |
| Animation (columns, frames, fps, mode) | Select › Animation (`animation`: frames to the right, `columns` wraps them; Loop or Random start) |
| Custom data layers | Setup › Custom data layers (project-wide, `tileset-settings.json`); `ground` is built in; values per tile in Select or Paint |
| Alternative tiles (flip, transpose, modulate) | Select › Alternatives (`alternatives`, id >= 1, stored as a painted cell's `alt`) |
| Paint mode of the TileSet editor | the Paint tab: one property over many tiles |
| Terrain sets (match corners and sides / corners / sides) | the Terrains tab (`autotiles`), see "Terrains" below |
| TileMapLayer (y_sort_enabled, collision_enabled) | the TileMap node (`tile`, labelled TileMapLayer): Properties › Drawing › Y Sort, Collision |
| TileMap panel: Tiles / Patterns / Terrains | the tabs on top of the paint panels (`PaintSourceTabs`) |
| Patterns | saved brushes (`tileset-settings.json` `patterns`), the Patterns tab |
| Scenes collection source | Scene tiles in the Patterns tab: a scene placed as an Instance on every click |
| Navigation, occlusion layers | not ported: the game has no navigation mesh and no 2D lights (docs/future-issues.md) |

## The atlas

`atlas: { tileSize: { w, h }, margin: { x, y }, separation: { x, y } }` (absent = 32 px tiles, no margins). The columns and rows
are `atlasGrid`; a tile's pixels `atlasRect` (a big tile includes the separations inside it). The map's cell stays 32 px:
the editor draws a tile scaled to it (`atlasScale`, `lib/tileDraw.ts`), and the exported tileset lists 32 px tiles with
`scaleX` / `scaleY` properties, so the game makes one nearest-neighbour copy of the texture that size
(`world/tilemap/scaledTexture.ts`) the first time a map needs it.

## Cell size (finer tiles in the same map)

A TileMap may have cells smaller than the map's 32 px tiles: `cellSize: 16` or `8` on the node (absent = 32; `CELL_SIZES` in
`shared/cellKeys.ts`, whole parts of a tile only). One TileMap has one size, so a 16 px path on 32 px ground is two TileMaps.

* **Cells**: `data` counts the layer's own cells. Offsets start at the first cell of the anchor's tile; map cells run over
  `width * cellsPerTile(layer)` columns. A map's `width` / `height` stay in tiles everywhere; read and write cells through
  `cellPos` / `cellKey` / `cellAt`, which convert.
* **Drawing**: a tile fills its cell: 16 px art is 1:1 on 16 px cells and 2x on 32 px ones. TileData's pixels (texture origin,
  collision polygons, y-sort origin) are for a 32 px cell and scale with it (`tileDrawBox(data, col, row, cell)`).
* **Terrains** need nothing else: the solver only sees columns and rows, so the neighbours are the small cells.
* **Editor**: **Cell 32 | 16 | 8** in the top toolbar while a TileMap is active. Picking a size goes to the TileMap to paint on
  (`lib/cellSizeLayers.ts`): the active one if it has it, the one that goes with it by name ("Ground" and "Ground (16 px)"), the
  active one resized while it is empty, the nearest one beside it of that size, else a new one right above it. Properties ›
  TileMap › **Cell size** changes the layer itself (its tiles keep their columns and rows, so they shrink or grow). The grid
  lines, hover cell and every paint tool follow the active layer. When the brush's tiles are another size than the cells, the
  paint panel says so and offers **Use 16 px cells**. Pinned layers are sampled and painted together only when their cell size is
  the same.
  Every TileMap row in the Scene panel has its size as a badge, and Add Child Node › **TileMapLayer** asks for the size.
* **A tileset's sizes** (metadata `cellSizes`, absent = every size; Database › Tilesets › Setup › **Cell sizes**): the TileMaps
  it is for. The Tiles, Patterns and Terrains tabs list only what is enabled for the active TileMap's cells and say how many are
  left out (`offeredTilesets`, `offeredPatterns`); a brush picked before is not blocked, the hint offers a size it is enabled for
  (`betterCellSize`). It is about painting only: tiles already on a map, the export and the game do not read it.
* **Export**: the layer has that many more columns and rows and the property `cellSize`; its tilesets are listed once more with
  tiles of that size (`name@16`, property `texture` = the tileset whose picture it is). Solid tiles become boxes in the
  `tile collision` group (`solidCellBoxes`), as the `collision` layer holds whole tiles.
* **Game**: Phaser lays out a layer by its tilemap's tile size, so each smaller size gets a tilemap of its own
  (`world/tilemap/fineMaps.ts`, used by the map and the connected maps); `MapSystem.tileLayers` has the layers by name. Tile data of a
  map tile (`ground`...) is the small cell's nearest to where a character stands on it.

A 16 px terrain set is made with the autotiles skill (`writeTileset({ size: 16 })`): **dirtpath16** (Outside) is one.

## TileData

A tile's data is keyed by its atlas cell (`"x,y"`, the top-left cell of a big tile). All fields are optional; `cleanTileData`
drops what is out of range, so an old metadata file reads as defaults and nothing is rewritten until the author edits.

* **size** (`{ w, h }` cells) and **origin** (px): a big tile draws from the painted cell's bottom-left up and right,
  shifted by the origin (`tileDrawBox`). A cliff edge 1 × 2 with origin y + 32 is painted on the edge and hangs into the
  cell below.
* **modulate** (`#rrggbb`), **z** (draws above the layer's other tiles), **ySortOrigin** (px added to the cell bottom when
  it sorts with characters).
* **probability**: how often Random painting (and the terrain solver among equal fits) picks it.
* **collision**: `'full'` or `{ polygons }`, in map pixels from the drawn box's top-left; it counts while the layer's
  Collision is on. Alternatives turn it with the picture.
* **animation**: `frames`, `columns` (0 = all in one row), `fps`, `mode` (`loop` / `random`: each cell starts on its own frame).
* **data**: values of the custom data layers (string, bool, int, float).
* **alternatives**: `{ id, flipH, flipV, transpose, modulate, z, data }`; transpose then the flips, so transpose + flip H is a
  90° turn clockwise (the Turn 90° button). A painted cell stores the id as `alt`.

## Movement (stairs, ledges, ladders)

A tile's `movement` (`shared/tileMovement.ts`) changes how a character moves on it: **slope** (`up` left / right, `rise` px per tile:
walking sideways also goes up or down), **ledge** (`hop`: hopped off that way, solid from every other) and **climb** (`speed`: the
character faces up and plays its `climb` bindings). Set it in Select › **Movement** or, for many tiles, the **Paint** tab; **View ›
Movement** shows it on the map. Flipped alternatives flip it. It counts only while the TileMap's Collision is on; a ledge needs no
collision of its own. Exported as the tile layer's `moves`, read by `game/src/world/tileMoves.ts` and the `MovementSystem`.
**Walls along a slope**: give the stairs one on both sides, each a straight line along the slope (a triangle or a cut corner per tile, as in
`ledgestairs`, made by `.claude/skills/autotiles/tilesets/ledgewall.mjs`); with none at the upper side one walks off it. Walls in steps work
too: who walks there drifts off a corner that comes up (up to 20 px), and up or down held as well only brings them as near as the way on is clear.
Stairs straight up the screen need nothing: tiles without collision. Demo: the south yard of Tile Valley.

## The TileSet editor (Database › Tilesets)

Tabs **Setup** (atlas, merge / split big tiles, the custom data layers), **Select** (the clicked tile's inspector: Rendering,
Probability, Physics with a polygon editor, Animation, Custom data, Alternatives), **Paint** (pick a property and a value, then
click or drag over tiles), **Terrains** (below) and **Used by** (the maps and scenes painted with it). Changes save by themselves (debounced) and have their own Undo / Redo
buttons for the session (Ctrl/Cmd+Z takes them back too, docs/editor-undo.md)
(`database/TileSetEditor.tsx`, `saveTilesetMeta`).
The texture origin is set on a small piece of the map (`database/TextureOriginField.tsx`, maths `lib/originView.ts`): the painted cell and
its anchor (the cell's bottom-left corner, where the picture's goes at 0, 0), the map grid and the tile's own cells; drag or arrow keys.

## The TileMap panel (Map Editor)

A selected TileMap shows the paint panels on the right with the tabs **Tiles | Patterns | Terrains** on top
(`panels/PaintSourceTabs.tsx`):

* **Tiles**: the tileset browser and the atlas (big tiles picked as one; a picked tile's alternatives in a strip under it),
  and the Active Selection. Random mode picks by probability; Density scatters.
* **Patterns**: saved brushes (`panels/PatternsPanel.tsx`). **Save brush as pattern** keeps what is picked (tiles in the
  atlas or right-dragged off the map); clicking a pattern paints it with any paint tool, and its empty cells keep what is
  under them (`TileSelection.sparse`). **Scene tiles** below lists the scenes: a pick places an Instance at each click.
* **Terrains**: the terrain brush (below).

The **Line** tool (L) paints the brush along a line. A TileMap's Properties › Drawing has **Y Sort** (its tiles sort
with the characters, like Godot's y_sort_enabled) and **Collision** (its tiles' collision counts).

The old **Terrain node** is no longer offered: what a tile *is* for the game is its `ground` custom data now. Its row menu's
**Move kinds to the tiles** writes its kinds into the tilesets' `ground` data and turns it into a TileMap
(`lib/terrainToTiles.ts`).

## In the exported map and the game

`shared/tileExport.ts`, called by `convertEditorMapToTiled`:

| What | Exported as | Game |
| --- | --- | --- |
| atlas of small tiles | tileset in 32 px tiles, margin / spacing scaled, `scaleX` / `scaleY` | a scaled copy of the texture |
| alternative (flip / turn) | Tiled flip bits on the gid (H, V, diagonal) | Phaser reads them |
| tint | the layer's `tileTints` (cell index → colour) | `tile.tint` (`applyTileTints`) |
| animation | tileset `tiles[].animation` (+ `animationMode=random`) | `AnimatedTiles`, by elapsed time |
| custom data | tileset `tiles[].properties` | `MapSystem.tileData(col, row, name)` |
| `ground` | as custom data | the terrain kind (On Terrain, wild encounters) after an old Terrain node's kinds |
| big / offset / z / y-sorted-layer tile | a picture object in a `kind=image` group above its layer (`tileset` + crop, `ySort`); its gid in the layer's `hiddenGids` | drawn like a Sprite (`world/imageLayers.ts`) |
| collision `full` | the `collision` tile layer | CollisionSystem |
| collision polygons | the `tile collision` group (`kind=collision`) | CollisionSystem |

Scripts read custom data with `this.game.tileData(col, row, name)`; graphs with the **Tile Data** data node (a layer name,
under a node or at a position; outputs Value and Has a value).

## Terrains

Painting a path tile by tile (edges, outer corners, inner corners) is slow and error-prone. **Terrain sets** (stored as
`autotiles`) let you set up once, per tileset, which tiles belong to which ground and how they join. After that you paint
"Grass", "Path" or "Water" with a brush and the editor picks every tile from its neighbours. Edges, corners and shorelines
come out right, and erasing repairs them. The brush writes ordinary tiles, so the export and the game need nothing more.

### How the main editors do terrains (and what we took)

| Tool | Model | Setup | Painting |
| --- | --- | --- | --- |
| RPG Maker | fixed autotile sheet layouts, built from quarter tiles | none, but the art must follow the layout | one brush |
| Tiled | Terrain / Wang sets: each tile's corners and/or edges are labelled | label tiles in the tileset editor | terrain brush, fill |
| Godot 4 | TileSet terrains: a centre terrain plus peering bits per tile; modes *match corners and sides*, *match corners*, *match sides* | paint bits on the tiles | Connect, Path, Rect, Bucket |
| LDtk | IntGrid values + rule-based auto layers | write rules | paint values |

We follow **Godot / Tiled**: labels on the tiles, three match modes, Connect and Path painting, plus weighted random variants.
Labelling is by hand, part by part, as in Tiled: it works with any sheet layout, so authors don't need a fixed template.
(A Label from pixels that guessed the labels from the colours was tried and dropped: averaging a third of the tile per part missed
the small notch of an inner corner, so 31 of the 47 tiles of the demo's Tall grass set came out wrong.)

### The data: terrain sets in the tileset's metadata

A tileset is `project/tilesets/**/<name>.png` plus `<name>.json` (its metadata, which already holds `name`). The sets go in that
file under `autotiles`, so they move and rename with the tileset and a tile is simply its column and row in the picture:

```json
{
  "name": "meadow",
  "autotiles": [
    {
      "id": "a1b2c3",
      "name": "Meadow",
      "mode": "corners",
      "terrains": [
        { "id": "grass", "name": "Grass", "color": "#4caf50" },
        { "id": "path", "name": "Path", "color": "#c8a165" }
      ],
      "tiles": [
        { "x": 0, "y": 0, "bits": { "nw": "grass", "ne": "grass", "sw": "grass", "se": "path" } },
        { "x": 3, "y": 3, "center": "path", "bits": { "nw": "path", "ne": "path", "sw": "path", "se": "path" }, "weight": 3 }
      ]
    }
  ]
}
```

* `mode`:
  * `blob`: *corners and sides*. 8 neighbours, a centre terrain, the classic 47-tile set. Good for RPG Maker-style ground
    drawn over another layer (edges against nothing), cliffs and walls.
  * `sides`: 4 neighbours, a centre, 16 tiles. Good for one-tile-wide paths, rivers, fences and pipes.
  * `corners`: the 4 corners, no centre, 16 tiles for a pair of terrains (Wang corners, the "dual grid"). Good for blends
    between grounds, such as grass↔path or grass↔water with the transition drawn across the tile. The first terrain is the
    background (below).
* `bits`: the terrain id on each side / corner (`n ne e se s sw w nw`); a missing bit is *nothing* (empty or a tile of
  another set).
* `center`: the tile's own terrain (`blob` and `sides`); required there, ignored by `corners`.
* `weight`: how often the tile is chosen among tiles that fit equally well (default 1; 0 = only when nothing else fits).
  Several "full grass" tiles with weights give grass variation for free.

Pure code: `shared/autotile.ts` (types, cleaning, the solver). `cleanAutotileSets` reads anything and keeps what is valid.
Deleting a terrain drops its bits and the tiles centred on it.

### The solver

Input: the set, the layer's cells (read by column / row), the cells painted (in stroke order) and the terrain (or none =
erase). Output: the cells to write. It never touches a tile that belongs to no set, except where the corners brush must draw a
rim (below).

**Cell modes (`blob`, `sides`).** A cell's terrain is the centre of its tile when the tile is in the set, the painted terrain
for painted cells, else none. Two neighbouring cells of the same terrain are *joined*:

* both painted: always (Connect), or only when consecutive in the stroke (Path);
* one painted: always (Connect), or, in Path mode, when it is the stroke's previous cell or the other one's tile already
  joined toward it (so a path started on a road stays joined to it);
* neither painted: as their tiles say now.

From that, a cell wants each side bit = its terrain when joined, else the neighbour's terrain (or nothing). A corner bit
(`blob`) = its terrain only when the 2×2 block around that corner is joined all round. Candidates are the set's tiles with
that centre, scored per bit: agreement on "joined or not" counts most (sides before corners), the exact other terrain a
little. The best score wins, ties go to a weighted random pick, and **a cell whose current tile already scores best is
kept**, so variants never re-roll. Painted cells and their neighbours (8 for `blob`, 4 for `sides`) are solved; cells of no
terrain are left alone.

**Corner mode (`corners`).** Terrain lives on the grid's vertices. Painting a cell sets its 4 corners. A vertex not painted
reads from the set tiles around it (the first that has a label), else nothing. Every cell touching a changed vertex picks the
tile whose corners match best. That is the painted cell itself and the ring of 8 around it: the ring cells draw the rim.
**The first terrain of a `corners` set is its background.** A rim corner with nothing on it (an empty cell) blends into the
background, so painting a path on an empty layer draws it with its grass edge. An empty cell that would come out as pure
background stays empty, so painting the background never spreads past the painted cells. When clearing, an emptied corner
takes the cell's main terrain (erasing a path gives the grass back). A cell left with nothing at all is cleared, but only
when it held a tile of this set. A tile of no set is painted over only by a rim, never by clearing.

### Using it

**Set up (Database › Tilesets › a tileset › Terrains).** The Terrains panel's settings buttons open this tab. It has
three columns (they wrap under each other on a narrow page): the sets and terrains, the picture, and the **Patterns**.

1. **+** makes a set; give it a name and how it **joins** (Corners and sides / Sides / Corners). Add its terrains (colour +
   name). In a Corners set the first terrain is the **background** (badged): move another up to change it.
2. **Label** tool: pick a terrain and move over a tile. Its parts come up as shapes, the way Godot draws peering bits: the
   middle a square, the sides bars on its edges, the corners the squares between them (a Corners set: four quarters with rounded inner
   corners); the part under the pointer is ringed in yellow, filled with the terrain it would get. Click or drag over the
   parts to give them the terrain. **Shift** labels the whole tile, **right-click** clears a part, **Shift+right-click**
   takes the tile out of the set. Labelled parts stay drawn in their terrain's colour (a dashed outline marks the tiles in
   the set). Parts left empty mean "not this terrain" (a Corners set labels every corner, the background where the other
   terrain is not). The info icon in the canvas toolbar is a short guide to all this. Undo / Redo cover every change; the
   set saves itself.
3. **Patterns** (like Tiled's Patterns view): every tile the set can ask for, grouped by terrain (a Corners set: by pair
   with the background, 16 for the first pair and 15 for each next one), with the summary "n of m missing" and an
   All / Missing switch. A pattern a tile fits shows that tile (a number = that many variants); a **missing** one is a red
   dashed box with the pattern drawn in the terrain colours. Hovering a pattern rings its tiles on the picture in green.
   **Click a pattern, then click tiles on the picture**: each is labelled exactly as the pattern (Esc or the chip's × stops).
   Sides sets need 16 tiles per terrain, Corners and sides 47 (a corner only matters where both sides beside it join).
   `lib/autotilePatterns.ts` lists them.
4. **Select** tool: drag a rectangle of tiles, then
   * **Fill with** *the terrain*: every part of those tiles is that terrain (full tiles and their variants).
   * **Weight**: how often a tile is picked among the tiles that fit equally well (1 = as often as the others, 0 = only
     when nothing else fits; drawn as ×0.5 on the tile).
   * **Remove from set**.

**Tall edges.** A cliff edge is a big tile labelled on its top cell, with the wall in the cell below. A big tile draws up
from the painted cell, so without a texture origin the edges cover the row above and inner corners do not meet. The tab
rings such tiles in amber and says how many there are; **Hang them below** gives each the texture origin that puts its top
cell on the painted cell (`lib/autotileWalls.ts`), **Put back** undoes it.

**Paint (Map Editor).** A TileMap paints **Tiles**, **Patterns** or **Terrains**, the tabs on top of the TileMap panel
(see "The TileMap panel" above). Terrains: the **Terrains** panel alone, every terrain of every tileset by tileset and set (the shown tileset first;
its folders' settings button opens the set-up tab). Click a terrain and the paint tools paint it; the top toolbar shows
its name and how it joins in place of the paint modes:

* **Brush**: **Connect** (joins with everything of its kind it touches) or **Path** (joins only along the stroke: draw a
  road, and a parallel road next to it stays separate). Path is offered for Corners and sides / Sides sets.
* **Rectangle** and **Bucket**: fill with the terrain. The bucket fills the region of the same ground: tiles of the set
  that are all one terrain count as that terrain (grass with flowers is still grass), tiles between terrains stop it.
* **Eraser**: clears cells and repairs the neighbours' edges while a terrain is picked.

Each mode keeps its pick: switching to Tiles and back finds the terrain still picked. Picking tiles (in the tileset, with
the picker or a right-drag) switches to Tiles. Painting terrains with none picked paints nothing. The Properties button on
the paint panels' header keeps the Properties panel above them (the TileMap's position, opacity...). On a collision layer
the tools paint the collision marker as always.

**Scatter.** For "a flower here and there": select several tiles, Random paint mode, and lower the **Density** in the
toolbar (the share of the stamp's cells the brush fills; the rest stay as they are). Tiles drawn on a clear background on
a layer of their own are best for this.

**Code.** The model, the editing operations and the solver are `shared/autotile.ts` (pure). The editor: storage
`setTilesetAutotiles` (`editor/electron/ipc/tilesetStore.ts`, IPC `save-tileset-autotiles`), the set-up tab
`database/AutotileEditor.tsx` (+ `lib/autotileLabel.ts`: where each part of a tile is and its shape, `AutotileShapes.tsx`
draws them, `lib/autotilePatterns.ts`: the patterns and the missing ones), the paint mode and the picked terrain
(`paintSource` / `pickedTerrain` / `autotileBrush` / `autotileJoin` / `scatterDensity` in `useLayerManager`,
`lib/autotiles.ts`), the Terrains panel (`panels/TerrainsPanel.tsx`, dock panel `terrains`), and the painting (`autotilePaint` / `terrainKeyOf` / `scatterPaint` in `lib/paintOps.ts`,
called by `usePaintTools`). The game needs nothing: painted terrain is ordinary tiles.

### Terrain demo

`npm run demo:tiles` (the drawing is `scripts/demos/art/meadow.mjs`) draws the tileset `project/tilesets/Outside/meadow.png` in code
and writes its labelled sets to `meadow.json` (both only when missing, so your own labels survive):

| Set | Joins by | Terrains | Tiles |
|---|---|---|---|
| Meadow | Corners | Grass (the background), Path, Water | rows 0–1 grass↔path, rows 2–3 grass↔water, row 4 variants (grass with flowers or clover ×0.25, tufts ×0.4, pebbly path, sparkling water ×0.5) |
| Trail | Sides | Trail | rows 5–6, a narrow dirt trail on a clear background |
| Tall grass | Corners and sides | Tall grass | rows 7–12, the 47 tiles on a clear background |

Row 4 also has four loose decorations (red and yellow flowers, a rock, a mushroom) for the scatter brush. The builder then
paints the Meadow yard of **Tile Valley** (`demo-tiles`) with the same solver the brush uses (a seeded random, so the map is
the same every run): a path and a pond on the ground layer, trails painted with Path and with Connect, tall grass patches,
scattered flowers, and a sign at each.

### Terrains: not done yet (see docs/future-issues.md)

* Sets spanning several tilesets, and Godot-style terrain *priorities* for three-way corners (the best-score pick covers
  most cases).
* Showing a picked terrain's tile under the cursor (the brush shows the cell outline).

## Demos

**Tile Valley** (`demo-tiles`, `npm run demo:tiles`, docs/demo-maps.md) has a yard for each part:

* **Garden**: the tileset `Outside/garden16.png`, 16 px art with a 1 px margin and separation; 2 × 2 trees and a 3 × 3 house on
  a y-sorted TileMapLayer (walk behind them), an arrow in all eight flips and turns, white flowers tinted by alternatives, grass
  and scatter by probability, an animated pond, full and polygon collision, `ground` and `slow` custom data (On Terrain slows you
  on sand; the Ground reader uses the Tile Data node), the pattern "Flower bed", and the scene `demo/garden-flower` placed as
  scene tiles.
* **Meadow** (Terrain demo above): the three terrain modes, a multi-terrain set, Connect and Path.
* **Cliffs**: the terrain set Cliffs (Match corners, Low ground and High ground) of `Outside/cliffs.png` whose edge tiles are
  1 × 2 with origin y + 32 and z 1, so the rock face hangs below the plateau; collision on the faces; stairs; low ground and
  cliffs on two TileMapLayers; and two cliffs of 47-tile sets.
* **Trails**: 16 px trails (dirtpath16) over 32 px ground, and the same terrain on 32, 16 and 8 px cells side by side.
* **Works**: concrete walls and a pipe walkway, their stairs saved as patterns.

## Not ported (see docs/future-issues.md)

* Navigation and occlusion layers: the game has no navigation mesh and no 2D lights.
* Several physics layers (one collision per tile), and per-tile collision one-way platforms.
* An animated tile that is also big, offset or on a y-sorted layer is drawn as a picture and shows its first frame.
