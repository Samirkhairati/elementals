# Scatter tutorial: from a first meadow to a wood with wild creatures

This walks through the Scatter node step by step. Each lesson says where to click and what you should see. The reference
(what each part does in the code, the file format, what it costs) is [scatter.md](scatter.md).

![Walking through the meadow of Tile Valley](images/scatter/meadow-game.webp)

Nobody placed the plants in this picture. It is **one node**: an area, and a description of what grows in it.

## Words used below

* **Scatter**: the node (a lime sprout in the Scene panel). It holds an area and a recipe.
* **Area**: where things grow. You paint it on tiles or draw it as a shape.
* **Plant**: one picture that grows there: a tuft, a flower, a tree.
* **Recipe**: everything else you set: the plants and how often each comes, how they are laid out, the wind, and what happens when
  somebody walks through.
* **Preset**: a recipe saved under a name, to use again on any map.
* **Seed**: a number that stands for one arrangement. The same recipe and seed always give the same plants, in the editor and in
  the game. Another seed gives another arrangement.

## Before you start: look at the demos

* **Tile Valley** (`demo-tiles`), the **Fields** in the bottom row: a meadow, the three layouts side by side, a drawn flower bed and a
  pine wood. In the game it is the Pokécentre pad at **(9, 8)**.
* **Plugin Grove** (`demo-plugins`): a small glade where wild creatures live. The pad at **(7, 8)**.

In the game you can also open both from the menu (Enter) › **Maps**. Every field has a sign that says how it was made. In the editor,
click a Scatter row of those maps to see its settings.

---

## Lesson 1: A meadow in a minute

1. Open a map, or make one: **+** in the Scenes panel › **New Map…**. Give it some ground on a TileMap.
2. In the Scene panel, right-click the map's top row › **Add Child Node** › **Scatter**. Type a name, press Enter.

   ![Add Child Node › Scatter](images/scatter/add-node.webp)

3. The **Brush** is already picked. Paint where the meadow should be. The area shows in lime. Nothing grows yet, because the recipe
   has no plants.
4. In the Properties panel, card **Presets**, click **Meadow**.

![The meadow of Tile Valley, with its recipe on the right](images/scatter/first-meadow.webp)

The whole area fills up. Keep painting and the meadow grows with the brush. The plants that are already there stay where
they are.

The tools are those of a TileMap: **Brush**, **Line**, **Eraser**, **Rectangle**, **Bucket**. Take the Eraser to cut a path through.

**Finer edges:** **Cell 32 | 16 | 8** in the toolbar sets how finely you paint. 32 is a whole tile, 8 a quarter of one. The plants stay the
same size; you only decide more exactly where they may stand. Mix them in one node: fill the field with 32, then round off its edge, or
erase a narrow path, with 8.

![A 32 px field with an edge painted in 8 px cells](images/scatter/fine-edge.webp)

> To see them sway, press **Animation** in the top toolbar. It is off at first, which is easiest on the computer. To see the ground without
> the plants for a moment: **View** › Scatter. Both change only what the editor shows; in the game the wind always blows.

## Lesson 2: See it in the game

Press **Play** (the triangle at the right of the top toolbar). It exports the map and opens the game on it. The game has to be running
(`npm run dev`).

Walk in: the grass hides your legs, leans away from you and swings back. Your shadow falls only from the part of you that stands out. **The editor never shows these**, so come back
here whenever you change something in Lesson 6.

To only update the game's copy of the map, select the map's top row and click **Export to Game** in the Level card.

## Lesson 3: Your own mix of plants

Make a second Scatter node and paint a patch. This time leave the presets alone.

1. Card **Plants** › **Add plant**. Click a picture: it is added at once. Take `plants/grass-short`. The **New** tab takes a picture from
   your computer.
2. Add `plants/flower-red` the same way. Now half of the plants are flowers: each plant shows its share in %.
3. Click the flower's row to open it and set **Weight** to 1. Its share drops, and there is a flower here and there.

Open a plant to see its picture: zoom with the slider or Ctrl/Cmd + scroll, drag to move around.

**Weight** is how often a plant comes next to the others: 20 grows twice as often as 10. The numbers do not have to add up to 100.

| Setting of a plant | What it does |
|---|---|
| **Crop…** | which part of the picture grows |
| **Scale** | how big it grows; 1 is the picture's own size. Type a number or pick 1× to 4× |
| **Vary** | makes some of them smaller, by up to this much. 20 % makes a field less even |
| **Weight** | how often it comes, next to the others |
| **Still part** | the part of its height, from the foot up, that does not move (a trunk) |
| **Blocks** | a box on its foot that nobody walks through |
| **Shadow** | None, Spot (a soft oval) or Outline (its own shape) |

Grass needs none of the last three. They are for trees (Lesson 8).

**A plant from a tileset:** **Add plant** › **Tilesets** and click a tileset. Click the tile you want, or drag over several, then **Add
plant**. The box keeps to whole tiles; switch **Whole tiles** off to take any part. **Crop…** changes it later.

![Cropping the mushroom out of a tileset](images/scatter/crop.webp)

**How the Meadow is made:** four kinds of grass and two flowers that are rare. Raise the weight of `grass-dry` for a more golden field, of
the flowers for a brighter one.

There is more grass in `plants/` to mix in: bright dry yellow (`grass-gold`), light green (`grass-light`), and other heights of each
(`-short`, `-high`; `grass-stubble` is the lowest, `grass-giant` and `grass-dry-giant` are two tiles high). The presets **Golden meadow**,
**Light meadow**, **Wild grass, very tall** and **Short grass** are made of them. The blades stand close; the ones named `-sparse`
(`grass-tall-sparse`, `grass-gold-sparse`...) leave gaps between theirs, for a worn field or its edge, and make up **Thin meadow**.

## Lesson 4: Layout and density

![Aligned, shifted and random, with a drawn flower bed below](images/scatter/layouts.webp)

Card **Layout**:

* **Pattern**: **Aligned** (straight rows and columns), **Shifted** (every second row moved by half a step, like bricks) or **Random**.
* **Across** and **Down**: the distance between plants and between rows, in pixels. A tile is 32. Aligned with 32 and 32 is one plant
  per tile.
* **Spread** (Random only): how far a plant may stand from its spot. At 0 % it is the aligned grid again.
* **Density**: how many of the spots have a plant. 60 % leaves holes all over.
* **Turn half**: mirrors about every second plant, so the same picture repeats less.
* **Seed**: the dice button gives another arrangement of the same recipe.

For thick grass, bring **Down** to about half of Across or less, so that each row covers the feet of the one behind it. The Meadow uses 20 and 11; 14 and 6 is a
closed carpet.

## Lesson 5: Wind

![The Layout, Wind and Walking through cards](images/scatter/wind-walking.webp)

Press **Animation** in the top toolbar to see it here. Card **Wind**, the field **Sway**:

| Sway | Looks like |
|---|---|
| **None, they stand still** | stones, cactus |
| **All in sync** | every plant moves together |
| **Row by row** | one row after the other |
| **A wave across the field** | gusts running over a meadow |
| **Each on its own** | restless, no pattern |

* **Strength**: how far the top moves, as a part of the plant's height. 15 % is a breeze; trees want about 3 %.
* **Speed**: swings per second. Large things look right when slow.
* **Delay** (row by row and wave): how much later the next row or tile swings. Small is one long, slow wave; big is many short ones.
* **Movement**: **Pixels** moves every row of the picture in whole pixels, like hand-drawn pixel animation: best for grass and flowers.
  **Smooth** leans the whole plant without steps and with soft edges: best for trees and everything big.

## Lesson 6: Walking through

Card **Walking through**. Change a value, press **Play**, walk in.

* **Among them**: characters stand between the plants. Off, all the plants are drawn at the node's z, like a TileMap.
* **Hide legs**: how much of what grows on your own tile is drawn over your legs. Small values are enough (the Meadow has 10 %); high
  ones leave only the head.
* **Bend**: how far plants lean away from the feet. **Reach**: how far around the feet.
* **Leaves**: the colour of the bits that fly up at each step. Empty means none.
* **Ground**: a name for this kind of ground, used in Lesson 9.

These work for every character, not only the player.

## Lesson 7: An area that does not follow the tiles

Painted areas follow the tiles. For a round flower bed or the bank of a river, draw the area:

1. Select the Scatter node and pick the **Pen** in the top toolbar.
2. Click the corners one by one, then click the **first corner** again to close the shape. The plants appear when it is closed.
3. **Edit points** moves the corners later. The **Rectangle shape** tool draws a box.

A node can have painted tiles and several shapes at once. An open line grows nothing: if you see only a line, close it.

## Lesson 8: Trees

1. Add a Scatter node, draw or paint a large area.
2. Preset **Pine forest**.

![The pine wood of Tile Valley, with the settings of one tree](images/scatter/wood.webp)

It is the same node with other numbers. To set up trees of your own, take these from it:

* **Across** and **Down** far apart (74 and 50), **Spread** 60 %, so that trees do not stand on top of each other.
* **Still part** 30 %, so that the trunk stands still and the top sways. Strength 3 %, speed 0.25, **Movement** on Smooth.
* **Blocks** on, with a small box (18 x 10): people bump into the trunk but walk behind the branches.
* **Shadow** Outline.
* **Bend** 0: nobody pushes a tree aside.

If a trunk stands in the way, click the dice beside Seed, or erase that bit of the area.

![The pine wood of Tile Valley in the game](images/scatter/wood-game.webp)

> One special tree, one you can talk to or cut down, is not a plant. Make it a scene and place it. Plants are only drawn, so they
> cannot have an event or a script of their own.

## Lesson 9: Something happens in the grass

Give the area a kind of ground: card **Walking through** › **Ground**, for example `tall grass`. It now counts as if the tiles below
had that kind. Two things listen for it.

**An event.** In any entity's Event, add the event node **On Terrain**. Set **Terrain** to `tall grass`, and **When** to one of:

* Every step onto it
* Stepping onto it from other ground
* Stepping off it

Connect what should happen: a message, a switch, a slower walking speed.

> Rustling steps are not possible yet: the game has no sounds so far (Play Sound is still marked as planned). When it has them, they
> can go by this same ground name.

**Wild creatures** (the Creatures plugin, switched on in Plugins):

1. **Database › Encounter tables** › add a table.
2. Set **Ground** to the same name, and **Chance per step**, for example 15 %.
3. Under **Creatures**, add who lives there, with levels and weights.
4. Press Play and walk around in the grass. **You need a creature that can fight in your party**: without one, nothing appears to
   happen, because no battle can start.

The glade of the Plugin Grove is set up like this, with the ground `grove grass` and the table **Grove meadow**. The keeper on that map
gives you a first creature.

To keep two meadows apart, give them different grounds, for example `tall grass` and `dark grass`.

## Lesson 10: Keep it as a preset

Card **Presets** › **Save as preset**, then type a name. It is now in the list on every map.

* The **save** button on a preset's row writes this node's recipe over it.
* **Double-click** renames it. The bin deletes it, after asking; Ctrl/Cmd+Z brings it back.

A node keeps **its own copy** of the recipe. Changing a preset does not change the meadows already made from it: click the preset on those
nodes to bring them up to date.

## Lesson 11: Your own plant pictures

1. Draw the plant as a PNG with a transparent background.
   * It stands on the **lower edge** of the picture, so leave no empty rows at the bottom.
   * Do not draw a shadow: the plant's Shadow setting makes it.
   * For grass, draw bands of strands about a tile wide rather than single ones. Make every strand as wide as one pixel of your
     characters (two map pixels for the player here), and bend some tips over. Two or three different bands are enough.
2. Import it in **Database › Graphics**.
3. Use it with **Add plant**. (Or skip step 2: the **New** tab there imports it.)

The Meadow's pictures are in `project/graphics/plants`. They are drawn by `scripts/tools/draw-plants.mjs`, in case you would rather change the
colours there.

---

## When something looks wrong

| What you see | Why, and what to do |
|---|---|
| The area is lime but nothing grows | The recipe has no plants yet (Lesson 1, step 4), or every weight or the Density is 0 |
| I drew a shape and nothing grows | The line is still open. Click its first corner with the Pen |
| The ground shows between the tufts | Lower **Across** and **Down**, or raise Density |
| The plants stand in visible rows | Pattern Random, Spread 100 %, Turn half on, and a second or third picture |
| Plants float above the ground | Empty rows at the bottom of the picture. Crop them off |
| The plants do not move in the editor | **Animation** in the top toolbar is off, or Sway is None |
| The editor is slow | Turn **Animation** off; use outline shadows for trees only |
| Grass does not bend in the editor | It only does in the game: press Play |
| Nothing bends in the game | Bend is 0, or the game was opened with `?renderer=canvas` |
| The game still shows the old meadow | The game has its own copy of the map: Play, or Export to Game |
| Only my head shows in the grass | Lower **Hide legs**, or use lower pictures |
| No wild creatures | No creature able to fight in your party; or the table's Ground is not spelled exactly like the node's; or the plugin is off |
| A Look does not colour the plants | A Look inside a Node does not reach the Scatter nodes in it. The map's Look does |
| Some trees have no shadow | One node gives at most 400 outline shadows in view. Use Spot or None for small plants |
| The wrong tools are in the toolbar | They belong to the selected node. Select the Scatter row |

## How it works, in short

The map file holds only the area and the recipe. The plants themselves are worked out from the seed, so a large meadow adds a few lines to
the map and not thousands of nodes.

The graphics card draws them: each plant is sent to it once, and the swaying and bending are calculated there. A field of 7,000 plants over
the whole view made no measurable difference to the game's frame time. What does cost something is outline shadows, so keep those for
trees. The numbers are in [scatter.md](scatter.md#how-it-is-drawn).
