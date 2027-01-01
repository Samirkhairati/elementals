# The demo maps

One map per kind of feature, each packed with small stations and a sign beside every one that says what it shows and how it is made. They are
the place to look up how something is done, and to try it after a change. Every demo has a pad in the **Pokécentre** (`?map=pokecentre`, the
hub) and a mat back to it.

| Map | Shows | Pad | Builder |
|---|---|---|---|
| **Event Lab** (`demo-events`, 30 x 31) | visual scripting: every event node, groups, data wires and data nodes, lists, positions, loops, Sequence / Parallel, functions, items, enums and stages, showing / hiding / fading, animations, dialogues of the database (choices, a portrait, text codes, one line each time), the graph debugger | (0, 8) | `npm run demo:events` |
| **Behaviour Park** (`demo-behaviours`, 42 x 22) | what entities do on their own: Sight, Patrol, Follow, Platform, Area against Area, On Bump, terrain kinds, movement modes; and cameras: one that travels, one that is not current, zoom, pan, Make Current | (2, 8) | `npm run demo:behaviours` |
| **Script Lab** (`demo-scripts`, 36 x 26) | TypeScript scripts: elevator, surfing, boulder puzzle, autoloads, resources, signals with data, typed Call Script, scenes at runtime (from a script and from a graph), save and load, plugin hooks, packs, menus and screen effects | (1, 6) | `npm run demo:scripts` |
| **Plugin Grove** (`demo-plugins`, 30 x 20) | what the Creatures plugin adds: the Trainer prefab, battles, a partner and healing, a map layer, components, event nodes, wild encounters (also in a Scatter's grass) | (7, 8) | `npm run demo:plugins` |
| **Tile Valley** (`demo-tiles`, 60 x 66) | tiles, terrains, pictures and looks in six yards: Garden (TileSet features), Meadow (terrains), Cliffs (tall tiles, 47-tile sets), Studio (pictures, shadows, looks, shaders, profiles), Trails (32 / 16 / 8 px cells), Works (walls, stairs as patterns, a walkway); the crossings in the south (sideways stairs, a ladder, vines, climbable walls, ledges, two bridges) and below them the Fields (Scatter: a meadow, the three layouts and winds, a drawn flower bed, a wood; docs/scatter.md); sketches past the bounds (the infinite canvas) | (9, 8) | `npm run demo:tiles` |
| **Scene Village** (`demo-scenes`, 36 x 22) | scenes and instances: overrides, inherited and nested scenes, editable children, tiles in scenes, map scenes and rooms, the player scene, Play; joined to Tile Valley (map connections) | (11, 8) | `npm run demo:scenes` |
| **Sound Garden** (`demo-audio`, 46 x 27) | sound: a campfire, a river (an Area), birds, a stove behind walls, a cart that carries its sound, an animation's; zones (a cave's echo, under water, a shop's music); footsteps on five kinds of ground; music, ambience, jingles and an alarm from events; a piano played by a script | (10, 6) | `npm run demo:audio` |

Besides these: the **Golden Forest** (`demo-forest`, `npm run demo:forest`, docs/lighting.md) shows shadows, lamps, god rays and light masks with art of its own, reached
from the menu's Maps page; `flower-garden` is the map scene `demo/flower-garden`, reached from the Scene Village, where it also stands as a room; `city` is
the game's own map, built by hand in the editor, not by a builder.

The Scene Village lies on the right edge of Tile Valley (the group `demo-valley` in the Map Groups view): walk east along the road and you are
in it, without a warp.

## Changing a demo

A builder writes the whole map, so change the builder, not the map (edits made in the editor are lost on the next build). With no editor open
on `project/`:

```bash
npm run demo:events
node scripts/export-maps.mjs --write --only demo-events,pokecentre --force
npm run assets:sync
```

`-- --check` after the npm command only says whether the files are up to date.

* `scripts/demos/kit.mjs`: what the builders share. Ids (stable from run to run), graphs from short lists, entities, signs, the way out, the
  Pokécentre's pads (`HUB`: one row per demo, with its pad and where you arrive) and the connected maps (`NEIGHBOURS`).
* `scripts/demos/terrain.mjs`: painting terrains with the editor's own solver, from a seeded random.
* `scripts/demos/art/`: the tilesets and pictures drawn in code (garden16, meadow, cliffs, the Sound Garden's fire and machine), written only when
  the file is missing.

**A new feature gets a station in the map of its kind**, not a map of its own: an entity, a sign that says how it is made, and room to walk
around both. A new map is only for a new kind of feature: a builder, a row in `HUB`, an npm script and a row in the table above.

Arriving and leaving: a pad's arrival must not be in line with the map's way out, and the way out arrives below the pad, because a player who
still holds the key walks on after the warp.

## Not shown anywhere

* **Break Loop**, **Loop** and **Exit Event** are older commands kept for old events (use wires, For Each and Repeat). Screen tint, weather,
  shops and quests are in the catalog but not built yet.
* The tileset `autocliff` is a template to colour in.
