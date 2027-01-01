# Traversal: stairs, ledges, ladders, climbable walls, bridges

How a character gets across a map that is more than flat ground. Branch `traversal`. Covers O5, O16 (the mechanism), O21, E4 and
part of E10 of [pokemon-plugin-plan.md](pokemon-plugin-plan.md); it is core, not Pokémon: every game can use it.

**The rule for where a thing is made: tiles for how ground behaves everywhere, a node for one particular thing.**

| Thing | Made by | Step |
|---|---|---|
| Stairs straight up / down the screen | tiles without collision (works already) | – |
| Sideways stairs, ramps | the tile's **Movement**: Slope | 1 |
| Ledges | the tile's **Movement**: Ledge | 1 |
| Ladders, vines | the tile's **Movement**: Climb | 2 |
| A wall climbed in one go | **Climbable Wall**, a ready-made node | 3 |
| A bridge walked over and under | **Bridge**, a ready-made node | 4 |

## 1–2. A tile's Movement

`TileData.movement` (`shared/tileset.ts`), its own field and not the `ground` data: a tile has one ground, and a sand staircase is both
`sand` and a slope.

| Kind | Fields | In the game |
|---|---|---|
| `slope` | `up` (left / right: the high side), `rise` (px per 32 px walked sideways: Gentle 16, Steep 32, or custom), `speed` | walking sideways also goes up / down |
| `ledge` | `hop` (the way one hops) | walked into that way: a hop to the first tile past the ledge. Any other way it is solid |
| `climb` | `speed` | the character faces up and plays its `climb.walk` / `climb.idle` bindings |

* **Editor**: Database › Tilesets › Select, card **Movement**; the same as a property of the **Paint** tab, to give it to a whole staircase
  with one drag. The picture shows it (a line along the slope, an arrow for a ledge, rungs for a climb), and **View › Movement** shows it on the map.
* **Flips**: a flipped alternative flips it.
* **A ledge needs no collision of its own**: it is solid by itself.
* A TileMap whose Collision is off is only drawn, so its tiles' movement is off too.
* **Export**: a tile layer's `moves` property, per cell (so a big tile covers its whole box); the game reads it with `game/src/world/tileMoves.ts`.
* **Game**: in the `MovementSystem`, for everyone who walks (free movement, tile steps, Move Routes). The way over a slope is cut at cell
  edges, so up and down again ends exactly where it began.
* A hop is refused (the character bumps) when the landing is blocked.

## 3. Climbable Wall

A node with a box over the climbable part of a wall. **The box is the climb**: it starts at one edge and ends past the other.

| Field | |
|---|---|
| Climb | Up / Down / Both |
| Starts when | Walk into it / Press action |
| Animation | a clip of the character (none = its `climb` bindings) |
| Speed | px/s |
| Needs | a switch, optional |
| Otherwise say | the text shown when it is off |

The map shows an arrow and the landing tiles, red when something blocks them.

## 4. Bridge

A node with a box over the deck; what is inside the node (art, people, StaticBodies) is **on** the bridge.

Each character has a **level**, a plain number: 0 = the ground, else the height of the bridge it is on. Nobody sets it by hand:

| What you do | Level |
|---|---|
| Step into the box through an **End** | the bridge's height |
| Step into the box through any other edge | stays: you are under it |
| Step out of the box | 0 |

| Edge | On the bridge | Under it |
|---|---|---|
| **End** (green) | get on and off | blocked |
| **Rail** (red) | blocked | open |
| **Drop** (orange) | a hop down to the tile past the edge | open |

* Fields: **Runs** (Left–right / Up–down: fills in the four edges), the edge of each side, **Height** (2 = passes over a bridge of height 1).
* An End takes you on from the ground only: on a bridge, crossing another one changes nothing.
* On the bridge the ground's collision does not count; bodies, Areas, interaction, sight and other characters count only at one's own level.
* Drawing: whoever is under it, even with only a hat, is drawn below the deck, whoever is on it above; higher bridges over lower ones.
* Arriving in the middle of one (a warp, a saved game without a level) = on it.

Later, when a map needs them: openings in an edge (a StaticBody inside the node does the job until then), an End that leads to another
bridge (**Leads to**), slopes on a deck.

## Checklist

- [x] 1 Slope and Ledge: contract, export, game, editor card + paint, view on the map
- [x] 2 Climb
- [x] 3 Climbable Wall
- [x] 4 Bridge
- [x] Demo stations (Tile Valley's south yard), docs (tilesets, its tutorial's lesson 12, engine-design, demo-maps)
