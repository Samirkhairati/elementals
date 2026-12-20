# Autotiles: painting grass, paths and water with a terrain brush

Painting a path tile by tile (edges, outer corners, inner corners) is slow and error-prone. **Autotiles** let you set up once,
per tileset, which tiles belong to which ground and how they join. After that you paint "Grass", "Path" or "Water" with a brush
and the editor picks every tile from its neighbours. Edges, corners and shorelines come out right, and erasing repairs them.

Autotiles are an **editor** feature: the brush writes ordinary tiles into a TileMap, so the export and the game are unchanged.
They are not the **Terrain node**. That node says what a painted tile *is* for the game ("tall grass" for On Terrain and wild
encounters). Autotiles say how tiles *look* next to each other. They work together: a TileMap painted with the Grass terrain
can also be the map's Terrain node, whose kinds then name those tiles.

## How the main editors do it (and what we took)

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

## The data: autotile sets in the tileset's metadata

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

## The solver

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

## Using it

**Set up (Database › Tilesets › a tileset › Autotiles).** The Terrains panel's settings buttons open this tab. It has
three columns (they wrap under each other on a narrow page): the sets and terrains, the picture, and the **Patterns**.

1. **+** makes a set; give it a name and how it **joins** (Corners and sides / Sides / Corners). Add its terrains (colour +
   name). In a Corners set the first terrain is the **background** (badged): move another up to change it.
2. **Label** tool: pick a terrain and move over a tile. Its parts come up as shapes, the way Godot draws peering bits: the
   middle a square, the sides bars on its edges, the corners quarter discs (a Corners set: four quarters with rounded inner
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

**Paint (Map Editor).** A TileMap paints either **Tiles** or **Terrains**, switched in the top toolbar while it is selected;
the right sidebar shows only what that needs. Tiles: the Tileset Browser, the Tileset and the Active Selection as three
panes. Terrains: the **Terrains** panel alone, every terrain of every tileset by tileset and set (the shown tileset first;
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

## Demo

`npm run demo:autotiles` (`scripts/demos/autotiles.mjs`) draws the tileset `project/tilesets/Outside/meadow.png` in code
and writes its labelled sets to `meadow.json` (both only when missing, so your own labels survive):

| Set | Joins by | Terrains | Tiles |
|---|---|---|---|
| Meadow | Corners | Grass (the background), Path, Water | rows 0–1 grass↔path, rows 2–3 grass↔water, row 4 variants (grass with flowers or clover ×0.25, tufts ×0.4, pebbly path, sparkling water ×0.5) |
| Trail | Sides | Trail | rows 5–6, a narrow dirt trail on a clear background |
| Tall grass | Corners and sides | Tall grass | rows 7–12, the 47 tiles on a clear background |

Row 4 also has four loose decorations (red and yellow flowers, a rock, a mushroom) for the scatter brush. The builder then
paints the **Autotile Meadow** level (`demo-autotiles`) with the same solver the brush uses (a seeded random, so the map is
the same every run): a path and a pond on the ground layer, two side by side trails painted with Path and a cross painted
with Connect, tall grass patches, scattered flowers, and a sign at each. The Pokécentre pad at (11, 8) leads there. Then
`node scripts/export-maps.mjs --write --only demo-autotiles --force` and `npm run assets:sync` (`?map=demo-autotiles`).

## Not done yet (see docs/future-issues.md)

* Animated tiles (water frames): the game has no tile animation yet; a water terrain is still one frame.
* Sets spanning several tilesets, and Godot-style terrain *priorities* for three-way corners (the best-score pick covers
  most cases).
* Showing a picked terrain's tile under the cursor (the brush shows the cell outline).
