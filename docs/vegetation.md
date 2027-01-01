# Vegetation

A **Vegetation** node (type `scatter`, Add Child Node › Vegetation) fills an area with grass, flowers or trees. It keeps two
things: the **area**, which you paint or draw, and a **recipe** of what grows there. The plants themselves are not saved and are not
nodes: they are worked out from the recipe and its seed, the same ones every time, by the editor and by the game.

It is core, not a plugin. What happens in the grass (wild creatures, for example) is a plugin's: the node only names its ground.

A special tree, one with an event or a script of its own, is a scene you place, not a plant.

New to it? [vegetation-tutorial.md](vegetation-tutorial.md) walks through it step by step, with pictures.

Demo: the **Fields** of Tile Valley (`demo-tiles`, the bottom row) and the glade of the Plugin Grove (`demo-plugins`).

## In the editor

1. Add Child Node › **Vegetation**, on the map or in a Node. The brush is picked: paint the area (green). Line, eraser, rectangle
   and bucket work as on a TileMap; the Pen and the Rectangle shape draw an area that does not follow the tiles.
2. In the Properties panel pick a **preset**, or add plants of your own.

| Card | Sets |
|---|---|
| **Presets** | saved recipes of the project. A click copies one into the node; the node keeps its own copy |
| **Plants** | the pictures (graphics library, or a cropped part of a tileset): weight, size range, the still part (a trunk), a box that blocks, the shadow |
| **Layout** | aligned, shifted (like bricks) or random; the spacing across and down, density, mirroring, the seed |
| **Wind** | none, all in sync, row by row, a wave, each on its own; strength, speed, delay, whole pixels |
| **Walking through** | standing among the plants, hidden legs, bending and its reach, the bits that fly up, the ground kind |

A slider shows its result while it is dragged and is one undo step. The **View** menu hides Vegetation; **Animation** in the
toolbar moves it, with everything else that moves by itself (off at first: a map that stands still costs next to nothing). Bending and
hidden legs are only seen in the game (Play).

Code: `panels/VegetationCard.tsx`, `lib/vegetation.ts` (drawing), `lib/areaView.ts` (the area as a collision layer, so the collision
tools edit it), tool context `scatter` in `lib/canvasTools.ts`.

## Presets

`vegetation` in `project/tileset-settings.json`, beside the saved patterns: `[{ id, name, recipe }]`. Renaming a picture or a tileset
rewrites them. The project comes with **Meadow** and **Pine forest**. The pictures of
the Meadow (`plants/`) are drawn by `scripts/tools/draw-plants.mjs`: bands of thin upright blades with pale tips and nothing under them,
so the map's own ground shows between the tufts.

## The area

Stored like a StaticBody's: painted cells in `data` (the `__collision__` marker) and `collisionShape` children, so moving, resizing
and offset cells work without code of their own. An open line grows nothing. `shared/scatter/node.ts` turns it into the runs of tiles
and polygons that are planted.

## Where the plants stand

`shared/scatter/place.ts`. The spots are a grid of `spacingX` x `spacingY` pixels, counted from the map's origin. `shifted` moves
every second row by half a step, `random` nudges each spot by up to `jitter` of the way to the next one. A spot is planted when its
random number is below `density`, and another number picks the plant by weight. All of these come from the seed and the spot's own
column and row, so painting one corner never moves the plants elsewhere, and a few rows can be worked out without the rest.

## Wind

`shared/scatter/motion.ts` decides when and how hard, `shaders.ts` does it for every plant: the top moves, the foot does not, and
`still` keeps the lower part of a plant where it is. `delay` is how much later the next tile (`wave`) or row (`rows`) swings. With
**whole pixels** the picture is moved in steps of its own pixels.

## Walking through

* **Among them** (`contact.among`): the plants are sorted by their feet among the characters, in strips of a few pixels. Off, they
  are all drawn at the node's z, like a TileMap.
* **Hide legs** (`cover`): plants in front of a character hide it anyway; `cover` adds a part of those on its own tile. Small values
  (0.1) are enough: high ones hide everything but the head.
* **Bend**: the eight walkers nearest to the middle of the view push plants aside, and so do the places they just left, which swing
  back a moment later (`Footprints`).
* **Leaves**: at each step a few bits of that colour fly up.
* **Ground**: the kind of ground, as if the tiles had it. On Terrain event nodes, Encounter tables and `terrain.kindAt` read it.
  Sounds of steps belong to whatever plays them by ground kind; Vegetation has no sound of its own.

## Trees

A plant with **Blocks** has a box on its foot that nobody walks through; with the shadow **Outline** it throws one like a tree node. Give
it a still part, no bend and wide spacing. The preset Pine forest is set up like this.

## Shadows

`shared/scatter/shadows.ts` gives them to the light renderer (docs/lighting.md): `outline` is the plant's own shape, `spot` a soft
oval. They do not sway. An outline costs as much as a tree's, so one node gives at most 400 in view: use `none` for grass.

**Who stands among plants** throws only the shadow of what stands out of them, from there, onto them (`outOfPlants` in
`game/src/lighting/shadowPictures.ts`). How high the plants hide somebody is worked out from the recipe (`shared/scatter/cover.ts`: height,
rows, gaps, Hide legs), so it does not flicker from step to step, and grows over the first few pixels into the field. Plants that block or
throw a shadow of their own hide nobody's feet.

## How it is drawn

One renderer in plain WebGL (`shared/scatter/renderer.ts`) draws in the game and in the editor.

* **TypeScript** works out the plants in blocks of a few rows when they first come into view and puts them on the graphics card once
  (`field.ts`). Per frame it only picks the strips in view and sends the time, the wind and at most 24 places where plants are pushed aside.
* **WebGL** holds the plants of a node in one buffer and their pictures on one texture (`atlas.ts`, the empty space around them cut
  off), and moves every corner in the vertex shader. Neighbouring strips with nothing between them are one draw call.

Measured in the dev build on an Apple laptop:

| | Plants | Cost |
|---|---|---|
| Game, field over the whole view | 7,000 | not measurable: 1.4 ms a frame with it and without it |
| Editor, 1920 x 1088 | 23,700 | 0.03 ms of TypeScript, about 4 ms a frame in all, at 24 frames a second |
| Editor, first time in view | 23,700 | 60 ms, once |
| Editor, painting a cell | 23,700 | 5.5 ms |

In the editor the plants are drawn on a hidden WebGL canvas and copied to the map's. The copy is what costs (1 to 2 ms each, however
little is on it), so all nodes in view are drawn together on one **sheet** (`drawSheet` in `lib/vegetation.ts`), which stays until the view, a
recipe or the wind's time changes: plants that stand still are only a picture. The wind redraws the map 15 times a second (24 when it does
not move by whole pixels), and only while plants that sway are in view. What the map's light costs then: docs/looks.md "What an open map
costs". Without WebGL they are drawn standing still.

## In the game

`game/src/vegetation/Vegetation.ts`, made by the Game scene, also for the connected maps around the current one. With
`?renderer=canvas` the plants stand still and do not bend. Hidden vegetation neither blocks nor names its ground.

## In the exported map

An empty object group with `kind=scatter` and the property `scatter`: `{ recipe, cells: [[row, first column, how many]...], shapes }`
(`shared/scatter/exported.ts`). A long meadow is a few numbers, not thousands of objects. `assets:sync` copies the pictures and
tilesets a recipe names.
