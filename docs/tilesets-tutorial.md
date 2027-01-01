# Tilesets tutorial: from a picture to a finished map

This walks through every tile feature step by step, in the order you would use them. Each lesson says where to click, what
you should see, and how to check it in the game. The reference (every field, the file formats, what the export writes) is
[tilesets.md](tilesets.md).

The system copies Godot 4's TileSet. If you know Godot, the names are the same: atlas, TileData, alternatives, custom data
layers, TileMapLayer, Tiles / Patterns / Terrains.

## Words used below

* **Tileset**: one picture of tiles (`project/tilesets/**/<name>.png`) plus its settings (`<name>.json`, written for you).
* **Atlas**: how the picture is cut into tiles: the tile size, the margins and the separation.
* **Cell**: one square of the map. A cell is always **32 × 32 px**, because the game moves on a 32 px grid.
* **Tile size**: the size of one tile *in the picture*. It does not have to be 32. Many asset packs draw 16 × 16 tiles.
  The editor and the game draw such a tile scaled up to fill the 32 px cell (16 px art at 2×, pixels kept sharp).
* **Margin**: an empty border around the edge of the picture, before the first tile.
* **Separation**: an empty gap (usually 1 px) between neighbouring tiles in the picture. Some packs leave it so tiles do not
  bleed into each other. The cutting skips these gaps, so they never show on the map.
* **TileData**: what one tile is and does: its size, collision, animation, custom data, and so on. Set in the Select tab.
* **TileMap / TileMapLayer**: a painted layer of a map (a row with a grid icon in the Scene panel).

## Before you start: look at the demos

**Tile Valley** (`demo-tiles`) uses everything in this tutorial. Open it side by side with the lessons. In the game, it is the
Pokécentre pad at **(9, 8)**. Its yards:

* **Garden** (top left): 16 px tiles, big trees and a house, flipped and tinted tiles, animation,
  collision, custom data, a pattern, scene tiles.
* **Meadow** (top middle): terrains painted with the brush.
* **Cliffs** (top right): cliffs painted with a terrain brush, with tall edge tiles.
* **Trails** (bottom middle): tiles on 32, 16 and 8 px cells.

In the editor, it is in the Scenes list under **Maps**. The tilesets are **garden16**, **meadow** and **cliffs** in
**Database › Tilesets › Outside**. Every station has a sign you can read in the game.

If it is missing, rebuild it with `npm run demo:tiles`, then `node scripts/export-maps.mjs --write --only demo-tiles --force` and
`npm run assets:sync`.

---

## Lesson 1: Import a tileset and cut it into tiles

1. Open **Database › Tilesets** (the database icon in the main sidebar, then Tilesets).
2. Click the folder you want it in, then import the PNG (Import, drag it in from Finder, or paste it with Cmd+V).
   Name it in the dialog.
3. Click the new tileset. Its page has four tabs on top: **Setup**, **Select**, **Paint**, **Terrains**. Stay on **Setup**.
4. In the **Atlas** card, set:
   * **Tile size**: the size of one tile in the picture (for a 16 px pack: 16 and 16).
   * **Margins**: the empty border around the picture (0 if the first tile starts in the top-left corner).
   * **Separation**: the gap between tiles (0 if the tiles touch).
5. Check the grid drawn over the picture. Each square should sit exactly on one tile. If the lines drift as they go right
   or down, the separation is wrong. If everything is shifted, the margin is wrong.

Changes save by themselves. The Undo / Redo buttons on the page undo tileset changes.

> Try it on **garden16**: tile size 16, margins 1, separation 1. Change the separation to 0 and watch the grid drift off
> the tiles, then set it back.

## Lesson 2: Big tiles (trees, houses)

A tree two cells wide and two cells high should be **one** tile, so you paint it with one click and it stays in one piece.

1. **Setup** tab. Drag over the cells of the tree on the picture (for a 2 × 2 tree, four cells).
2. Press **Merge into one tile**. An outline now goes around the whole tree.
3. To undo it, click the big tile and press **Split**.

**Painting a big tile.** In the Map Editor, a big tile is picked as one. Click the cell where its **bottom-left** corner
should stand: the tile grows up and to the right from there.

**Walking behind it (Y Sort).** A tree should cover the player when the player walks behind it, and be covered when the
player is in front.

1. Put your trees on their own TileMap (Scene panel › right-click a Node › Add Child Node › **TileMapLayer**, or use an existing one).
2. Select that TileMap. Open the Properties panel: while painting, it is hidden; press the **Properties while painting**
   button in the header of the right sidebar.
3. In the **Drawing** card, turn on **Y Sort**.

Now its tiles sort with the characters by the bottom of their cell. Turn it on only for layers of upright things (trees,
houses, fences). A ground layer should stay off.

> In the Garden, the layer **trees and house** has Y Sort on. In the game, walk around a tree.

## Lesson 3: What a tile is (the Select tab)

**Select** tab, click a tile. The inspector on the right has a card for each part of a tile. Each card has an info icon
with more detail.

**Rendering**
* **Texture origin** (x, y in px): moves where the tile is drawn, without moving the cell it belongs to. y = -8 draws it
  8 px higher; y = +32 draws it one cell lower. The view under the numbers shows it on the map grid (white): the painted
  cell and its anchor in amber, the tile's own cells in blue. Drag the picture there, or click it and use the arrow keys;
  Shift moves in quarter cells (8 px). The round arrow puts it back to 0, 0.
* **Modulate**: a colour the tile is multiplied with (a tint). White = unchanged.
* **Z index**: 1 or more draws the tile over the other tiles of its layer (useful for a tile that reaches into the next cell).
* **Y-sort origin**: on a Y Sort layer, moves the line the tile sorts by. Raise it (negative) for a tile whose "feet" are
  above the bottom of its cell.

**Probability**: how often the brush picks this tile when several are picked in Random mode (1 = normal, 0.25 = a quarter
as often). See Lesson 8.

The other cards (Physics, Animation, Custom data, Alternatives) have lessons of their own below.

> In the Garden, the bush (row 5 of garden16) has texture origin y = -8 and Z index 1: it stands a little higher than
> its cell and draws over its neighbours.

## Lesson 4: Collision on tiles

Instead of painting collision separately on every map, a tile can carry its own. Every map that paints it gets it.

1. **Select** tab, click the tile, open the **Physics** card.
2. Pick one:
   * **None**: you walk over it.
   * **Solid**: the whole cell blocks (water, rocks, walls).
   * **Polygon**: draw the shape that blocks. Click to add points, double-click (or **Close polygon**) to finish. Drag a
     point to move it, right-click a point to remove it, **Clear** removes them all. A tile can have several polygons.
3. On a map, each TileMap has a **Collision** switch (Properties › **Drawing**). It is on by default. Turn it off for a layer
   whose tiles should only be drawn (for example a decoration copy of a wall).

The old ways still work and add to this: a StaticBody's painted collision cells and shapes.

> Use polygons for things that only block part of their cell: a tree trunk, a fence rail, a round stump.
> In the Garden, press **F2** in the game (with `?debug=1`) to see every collider drawn.

## Lesson 5: Animated tiles

Water, torches, flowers in the wind: one tile that cycles through frames.

1. Draw the frames side by side in the picture, left to right, starting at the tile you will paint.
2. **Select** tab, click the **first** frame, open **Animation**, press **Animate**.
3. Set:
   * **Frames**: how many frames.
   * **Columns**: 0 = all frames in one row; another number wraps to the next row after that many frames.
   * **Speed**: frames per second.
   * **Mode**: **Loop** (every painted cell shows the same frame, so a pond moves in step) or **Random start** (each cell
     starts on its own frame, so a row of torches does not flicker in step).
4. Paint the first frame on the map. It plays in the editor and in the game.

**No animation** removes it.

> In the Garden: the pond (4 frames, 3 fps, Loop) and the torches (3 frames, 6 fps, Random start).
> One limit: an animated tile that is also big, offset or on a Y Sort layer shows only its first frame in the game.

## Lesson 6: Alternatives (flipped, turned and tinted copies)

One picture can give several tiles: the same fence corner flipped four ways, an arrow in eight directions, a white flower
in three colours. You draw it once.

1. **Select** tab, click the tile, open **Alternatives**.
2. Add copies with the buttons: **Flip H** (left-right), **Flip V** (upside down), **Turn 90°** (clockwise), **Tinted**
   (a colour). Each copy gets a row where you can change it: the **H**, **V** and **T** boxes (T = transpose, which with a
   flip makes a 90° turn) and its tint. The bin removes it.
3. A tile's collision turns with its copies: a turned fence rail blocks along its new direction.

**Painting an alternative.** In the Map Editor, pick the tile in the Tileset panel. An **Alternatives** strip appears
under the picture with the tile and all its copies. Click the one you want, then paint.

> In the Garden: the row of eight arrows (one tile and seven copies), the pen's fence (one corner tile flipped four
> ways, one rail turned for the sides), and the white flower tinted red, blue and yellow.

## Lesson 7: Custom data (what a tile means to the game)

Custom data lets a tile carry values your game logic reads: "this is sand", "this slows you down", "this is deep water".

**1. Make the data layers** (once for the whole project). **Setup** tab, the **Custom data layers** card:
type a name, pick a type (string, bool, int, float), press **Add data layer**. One layer is built in and always there:
**ground** (string), the kind of ground.

**2. Give tiles their values.** Two ways:
* One tile: **Select** tab, click it, open **Custom data**, fill in the fields.
* Many tiles at once: **Paint** tab. Pick the **Property** (Physics: collision, Probability, Z index, Modulate, or any data layer), set the
  **Value**, then click or drag over the tiles on the picture.

**3. Use it.**
* **ground** is the tile's terrain kind. The **On Terrain** event node fires when someone steps on it: pick the kind
  (the list offers every ground value of your tilesets), and when (every step, stepping onto it, stepping off it).
  Wild encounters read it too.
* Any data layer, in a graph: the **Tile Data** data node. Give it the layer name and where to look (under a node, or at a
  position). Its outputs are **Value** and **Has a value**. Wire them into a Branch, a Format Text, a Set Variable...
* In a script: `this.game.tileData(col, row, 'slow')` returns the value of the topmost tile at that cell that has one, or
  `undefined`.

> In the Garden: sand has ground = sand and slow = on. An entity "Slow sand" has two On Terrain nodes: stepping onto
> sand sets the player's speed to 70, stepping off sets it back to 150. The **Ground reader** sign uses two Tile Data nodes
> and a Format Text to tell you what you stand on.

## Lesson 8: Painting (the TileMap panel)

Select a TileMap in the Scene panel. The right sidebar shows the paint panels with three tabs on top:

* **Tiles**: pick tiles from a tileset and paint them.
* **Patterns**: paint a saved group of tiles (Lesson 9).
* **Terrains**: paint a terrain; the editor picks each tile from its neighbours (Lesson 10).

**In the Tiles tab:**
1. Pick a tileset in the browser, then click a tile in the Tileset panel (or drag over several to pick a block).
   Right-drag on the map picks what is already painted there.
2. Pick a tool in the top toolbar:
   * **Brush** (B): paint by clicking or dragging.
   * **Line** (L): drag from one cell to another; the brush is painted along the line (fences, roads, walls).
   * **Rectangle** (M): fill a rectangle.
   * **Bucket** (G): fill the area of the same tile.
   * **Eraser** (E), **Picker** (I), **Hand** (H, to pan).
3. Paint modes, next to the tools: single stamp, repeat, or **Random**. In Random mode, each cell gets one of the picked
   tiles, chosen by their **Probability** (Lesson 3). **Density** paints only that share of the cells and leaves the rest
   as it is: pick a few flowers, Random, density 10%, and brush over grass to scatter them.

## Lesson 9: Patterns and scene tiles

**Patterns** are saved brushes: a flower bed, a house front, a bridge. Save it once, paint it anywhere.

1. Pick the tiles: drag over them in the Tileset panel, or right-drag over a finished piece of the map.
2. Open the **Patterns** tab, press **Save brush as pattern**, and type its name.
3. Click the pattern in the list. Now every paint tool paints it. Its empty cells keep what is under them, so a pattern with
   holes does not erase the ground.
4. Double-click a pattern to rename it; the bin deletes it. Patterns belong to the project, so every map sees them.

**Scene tiles** (below the patterns): a list of your scenes. Click one, then every click on the map places a copy of that
scene (an Instance), snapped with the magnet. Esc or a right-click stops. Use it for things that are more than a picture:
a lamp with a light script, a flower pot that talks, a door.

> In the Garden: the pattern **Flower bed** is stamped three times (note the empty cell in each), and the two flower
> pots are the scene `demo/garden-flower` placed as scene tiles. Talk to one.

## Lesson 10: Terrains (and cliffs)

Terrains paint "grass", "path" or "water" and pick every edge and corner tile for you. The full guide is the **Terrains**
part of [tilesets.md](tilesets.md); the short version:

1. **Terrains** tab of the tileset: make a terrain set, choose its mode (**Match corners and sides** = 47 tiles,
   **Match sides** = 16, **Match corners** = 16), add its terrains, and label each tile's corners / sides with the Label tool.
   The **Patterns** column lists every tile the set needs and which are missing.
2. In the Map Editor, **Terrains** tab: click a terrain and paint with Brush (Connect or Path), Rectangle, Bucket or Eraser.

**Cliffs with tall tiles** (the Cliffs yard). A cliff edge has to show the rock face *below* the edge, in the next cell down:

1. Draw each edge tile two cells high: the top cell is the edge of the high ground, the bottom cell the rock face.
2. **Setup**: merge each into a 1 × 2 big tile.
3. **Select**, for each: **Texture origin** y = 32 (so it is painted on the edge cell and hangs one cell down; once the
   tiles are labelled, **Terrains › Hang them below** does this for all of them at once),
   **Z index** 1 (so it draws over the low ground painted below it), and a **Polygon** collision on the rock face.
4. Label them in a Match corners set (Low ground first, then High ground) and paint High ground on its own TileMap above
   the low ground layer.
5. Stairs: a tall tile with no collision, painted by hand over an edge cell.

## Lesson 11: Finer paths (16 px cells)

A TileMap can have smaller cells than the map's 32 px tiles, so a path can be half a tile wide.

1. Select your ground TileMap. In the Terrains tab pick **Dirt Path** (tileset dirtpath16).
2. The panel says "16 px tiles drawn at 32 px". Press **Use 16 px cells**, or pick **16** beside **Cell** in the top toolbar.
   The editor makes a TileMap "Ground (16 px)" right above yours and selects it. The fine blue lines are its grid.
3. Paint. The path joins like any terrain, on the small cells.
4. Pick **32** to go back to the ground, **16** to go on with the path.

You can also make one yourself: right-click a Node › Add Child Node › **TileMapLayer** › 32, 16 or 8 px cells. The badge on
a TileMap's row is its size.

Any tileset can be painted at any cell size: a tile always fills its cell. To keep a tileset to some sizes, open Database ›
Tilesets › the tileset › Setup and untick the others under **Cell sizes**: it is then listed only for TileMaps of those sizes. Characters still walk on 32 px tiles. See the
**Trails** yard.

## Lesson 12: Stairs, ledges, ladders, climbable walls and bridges

Stairs straight up or down the screen need nothing: paint them on a TileMap and leave their tiles without collision.

**Tiles that move you.** Open Database › Tilesets › the tileset › Select, click a tile and open the **Movement** card (for many
tiles at once, use the **Paint** tab and drag over them):

* **Slope**, for sideways stairs: pick the high side and how steep it is. Walking sideways then also goes up or down.
  Draw the tiles' collision as a straight line along the slope, at the lower side and at the upper one, or one can walk off there.
* **Ledge**: pick the way one hops off it. It is solid from every other side.
* **Climb**, for ladders and vines: pick the speed.

Paint them on a TileMap whose **Collision** is on. **View › Movement** in the top toolbar shows them on the map.

**A wall to climb.** Paint the wall, solid as usual. Then, in the Scene panel, right-click › Add Child Node ›
**Climbable Wall** and drag its box over the part one can climb. Green tiles show where one starts and lands; red means something
is in the way. Its card sets up / down / both, walk into it or press action, the animation, the speed, and a switch it
needs (climbing gear) with what is said without it.

**A bridge.**

1. Add Child Node › **Bridge**, and drag its box over the deck.
2. Put the deck's TileMap inside the Bridge node. Anyone standing on the bridge goes inside it too.
3. Set its edges, in the card or by clicking their badges on the map: **End** = get on and off, **Rail** = blocked,
   **Drop** = hop down.

There are no levels to set: who comes in through an End is on the bridge, who comes from any other side walks under it. For a
bridge that crosses over another one, give the upper one **Height** 2.

All of it stands in the south yard of Tile Valley, with a sign beside each.

## Lesson 13: Seeing it in the game

The game never reads `project/`. To update it:

* For one map: select the map's top row in the Scene panel, then **Export to Game** in the Level card (it also copies the
  pictures the map uses). Or right-click the map in the Scenes list › Export to Game.
* From the terminal: `npm run maps:check` says which maps differ from the game's copies; `npm run maps:export` writes the
  missing ones; `node scripts/export-maps.mjs --write --only <map id> --force` overwrites one. Then `npm run assets:sync`
  copies the pictures.

Then run the game (`npm run dev`, or **Play** in the top toolbar) and open the map, for example `?map=demo-tiles`.
Add `&debug=1` and press **F2** to see colliders.

## Moving an old map off the Terrain node

Older maps say what ground a tile is with a separate **Terrain** node. That job is now the tile's **ground** data, so the
same tile means the same ground on every map. To move a map over: right-click the Terrain row in the Scene panel ›
**Move kinds to the tiles**. Each kind is written into its tile's ground data (in the tilesets), and the node becomes an
ordinary TileMap. On Terrain and wild encounters keep working.

## Quick answers

* **My 16 px tiles are drawn too big.** They are on a TileMap of 32 px cells: pick 16 beside Cell (Lesson 11).
* **My 16 px tiles look blurry or cut wrong.** Check Setup › Tile size, Margins and Separation against the picture.
* **The tree is drawn in the wrong place.** Paint it on its bottom-left cell. Check its Texture origin.
* **The player walks through my tiles.** The tile needs Physics (Solid or Polygon), and its TileMap needs Collision on.
* **The player is always in front of the tree.** Turn on Y Sort on the tree's TileMap.
* **Nothing changed in the game.** Export the map to the game (Lesson 13).
* **What Godot has that we don't**: navigation and occlusion layers, several physics layers per tile, one-way tiles.
