---
name: autotiles
description: Make or change autotile tilesets for Elementals (47-tile terrain sets: cliffs, grass, mud, sand, paths) in the project's template layout, drawn by code, with peering bits, texture origins, collision and variants. Use when asked to draw, restyle or extend an autotile, terrain or cliff tileset.
---

# Autotile tilesets

Tiles are **32 px** (or 16 px for finer paths, see below), drawn by a Node 24 script that writes `project/tilesets/<folder>/<name>.png` + `.json`.
Read `docs/tilesets.md` ("Terrains") if the format is in question. Run commands from the repo root.

## The template

![template](template.png)

12 x 4 slots, 47 tiles, slot (9, 1) empty. Pink = the sides and corners the tile joins on (Godot's "Match corners and
sides"). `template.json` holds the same as data (`TEMPLATE` in `lib.mjs`); never retype the bits by hand. `make-template.mjs`
redraws the picture. If the user gives a different template image, read its bits from the pixels (3 x 3 samples a slot).

## Which kind of set

| Kind | Example script | Layout | Notes |
|---|---|---|---|
| Cliff (tall, opaque) | `tilesets/rockcliff.mjs` | slots 32 x 64 | face hangs into the lower cell; `size {w:1,h:2}`, `origin {y:32}`, `z:1`, collision on rim and face |
| Wall / raised floor | `tilesets/ledgewall.mjs`, `tilesets/pipewall.mjs` (pipe railing, lamp posts) | slots 32 x 64 to 32 x 192 | painted cells are the floor, no side margin, face of 2 or 4 cells below; also writes the side stairs as stamp blocks and saved Patterns (diagonals cannot be a terrain) |
| Surface overlay (grass) | `tilesets/sagegrass.mjs` | 32 x 32, variants in row 4 | transparent outside; its full tile is also the ground fill |
| Soft overlay (mud) | `tilesets/mud.mjs` | same | see-through fringe (alpha) so it blends into anything below |
| Half-grid overlay (path) | `tilesets/dirtpath16.mjs` | 16 x 16, variants in row 4 | painted on a TileMap of 16 px cells |
| Floor (stone) | `tilesets/pipefloor.mjs` | 32 x 32, variants in rows 4 and 5 | overlay with broken edges; stones and variants shared with `pipewall` through `parts/pipeStone.mjs`, so regenerate both |
| Grass and path pair | `tilesets/gardengrass.mjs`, `tilesets/cobblepath.mjs` | 32 x 32, variants in rows 4 and 5 | textured, on 2 px blocks; one border painter (`parts/garden.mjs`) for both, so grass on path and path on grass look alike |

Default to **overlays**: one set per surface, painted on a layer above the ground or above the cliffs, not a set per
pair of terrains. Draw an opaque two-terrain set only when the transition must be special.

## Rules that keep tiles joining

- Edges come from `shapeMask(bits, {side, north, south, round, wobH, wobV})`. The wobble arrays are 32 long and shared by
  every tile of the set, so neighbours meet. Textures repeat every 32 px (`noise`, `mod`).
- An overlay's margins must be **at least** `CLIFF_MARGINS` (side 6, north 6, south 8), or it covers a cliff's rim.
- Variants: more tiles with all eight bits, chosen by the terrain's `weight` (plain high, details low). Keep details 3 px
  clear of the tile's edges.
- Where a cliff has ground to the south, only its inner corners get a face in the lower cell, and no side bank or shadow
  there (it would draw over the next tile).
- A tall tile without `origin {y: 32}` draws upward and sits a row too high.
- Keep patches low-contrast: strong detail shows the 32 px repeat.

## 16 px sets

Same template and rules. Pass `size: 16` to `shapeMask` and `writeTileset` (it writes the atlas tile size), `newImage(16, 16)`, wobble
arrays of 16, `noise(x, y, n, salt, 16)`; margins 2 to 3, `round` 4. A texture on every tile shows its repeat twice as much: keep the plain tile
flat and put the detail in weighted variants. `preview()` draws each layer at its set's tile size (`cell` overrides it), so
shapes of a 16 px layer have twice the columns.

## Steps

1. Copy the nearest script in `tilesets/`, rename the set, change palette and shapes. Match the user's reference image.
2. `node .claude/skills/autotiles/tilesets/<name>.mjs` (`--force` replaces an existing set, losing hand edits; never
   overwrite a set you did not make).
3. `node .claude/skills/autotiles/check.mjs <name>`: all 256 neighbourhoods must be right.
4. `node .claude/skills/autotiles/preview.mjs <scratch>/preview.png <base> <name>` and **look at the picture**; write a
   small script using `preview()` to layer several sets with their own shapes. Fix seams, stray pixels and repeats.
5. Say what was not seen: the preview is not the editor or the game. A set reaches the game through `assets:sync` once a
   map uses it.
