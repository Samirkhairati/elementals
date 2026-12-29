# Pokémon Essentials study (for the Pokémon plugin and the migration)

What Pokémon Essentials does, what we take from it, and what a migration of an Essentials + RPG Maker XP (RMXP) game has to
read. The second reference study, after [psdk-study.md](psdk-study.md); then [showdown-study.md](showdown-study.md).

* Read: `pokemon-essentials` at commit `44bb2d25` (2026-11-21, "based on Essentials v22"), cloned to
  `~/Documents/Development/References/pokemon-essentials`. By reading only: it was not run.
* **The repository has no maps, graphics, audio or map data.** It is the scripts and the data files; the rest comes with the full
  v22 download. So nothing here was tried on a real map.
* **Licence: CC BY-NC-SA 4.0.** Our plugin takes behaviour and data *fields*, not code.
* Size: 339 Ruby files, 170,000 lines. Battle 54,000 (of which the AI 14,500), debug tools 28,000, menus 20,000.

## In short

Essentials is the better source for **data, rules and events**, PSDK for **structure**. It is also what a migration has to read, so its
names (`BULBASAUR`, `FlinchTarget`, `Trainer(3)`) are the ones our importer must understand.

| Take | Do it differently |
|---|---|
| The data fields, nearly as they are | JSON records in our Database, not text files compiled at start |
| A move = data + a function code | Same idea, on our battle model |
| AI as skill flags, with "anti" flags to switch one off | Same flags, shown in the editor |
| Encounter tables per map with a time of day | Encounter groups (PSDK) with the time as a condition |
| Battle animations as data (tracks and emitters) | Same, as records the editor can edit later |
| Field moves, berries, day care, shops as ready-made things | Prefabs and commands, not magic event names |

## Data: the PBS files

Plain text: `[ID]` then `Key = Value` lines, one file per kind. Each data class has a `SCHEMA` (key -> field and type), so the importer
can be one parser and a table per file.

| File | Records | Holds |
|---|---|---|
| `pokemon` | 1,025 | types, base stats, abilities, level / tutor / egg moves, evolutions, dex entry |
| `pokemon_forms` | 433 | only what differs from the base form |
| `moves` | 829 | type, category, power, accuracy, PP, target, function code, flags, effect chance |
| `items` | 904 | pocket, price, field use, battle use, flags |
| `abilities` | 317 | name and description only; the behaviour is code |
| `types` | 19 | weaknesses, resistances, immunities |
| `trainers`, `trainer_types` | 20, 72 | party with moves, item, IVs, nature...; class, prize money, skill level, flags |
| `encounters` | 19 maps | per map (and version): land, cave, water, rods, each with times of day; weight, species, levels |
| `map_metadata` | 69 | outdoor, town map position, healing spot, weather, dark, battle background, music |
| `map_connections` | about 20 | map, edge, offset, map, edge, offset |

* Backups for generations 5 to 9 ship beside the current files.
* **Hard-coded in Ruby, not in PBS**: natures, growth rates, evolution methods (over 60), terrain tags, encounter types, weathers. We
  need our own tables for them. A game that added its own has changed the scripts.
* One move of 829 (`TRIPLEDIVE`) names a function code with no class; Essentials falls back to "unimplemented". Our importer must
  report such codes, not drop them.

## Battle

* `Battle` (the flow), `Battle::Battler`, `Battle::Move`, `Battle::AI`, and the visuals in a class of their own.
* **Function codes**: each move names one; 451 are used, 492 classes exist. The 88 plain damage moves are `None`.
* **Abilities and items** are tables of small handlers by moment (`OnSwitchIn`, `DamageCalcFromUser`, `EndOfRoundHealing`...): 242
  abilities, 160 items. Close to PSDK's hooks and Showdown's events, so the three agree on the shape.
* **The battle can run without its visuals.** `pbReduceHP` changes the HP itself and then tells the visuals, and
  `Battle::DebugNoVisuals` answers every call with nothing; the Battle Frontier generator uses it to play whole battles. PSDK
  cannot do that. The logic still *calls* the screen and waits (about 1,270 message calls in it), so our events-out model stays the
  better design.
* Most randomness goes through `pbRandom`, and recorded battles replay by storing the numbers. A seed gives us that for free.
* **AI**: a skill number (0 wild, 1+, 32+, 48+, 100+ best) sets flags: predict failure, score moves, think of HP, consider switching,
  keep the best for last. A scoring function per function code, over 300 of them. Good checklist for ours, much work to match.
* Rules by generation: one setting (`MECHANICS_GENERATION = 9`) checked all over the code.

## Overworld

* **Terrain tags** (21) hold what a tile does: ledge, grass, tall grass, sand, rock, waters, waterfall, ice, bridge, puddle, currents in
  four directions, "ignore passability". Most map to our `ground` tile data; ledges, ice, currents, waterfalls and bridges need the
  movement extension point the PSDK study asks for.
* **Encounters**: a chance per step, after some steps with none, growing a little the longer nothing comes. Repel, the lead's ability and
  item, and the bicycle change it.
* **Hooks**: `EventHandlers.add(:on_step_taken, ...)`, `:on_enter_map`, `:on_wild_battle_end`... about 20. Our plugin's event nodes and
  script events should cover the same list.
* **Menus** are built from registered entries (`MenuHandlers.add(:pause_menu, ...)`), so plugins add to them. Ours do that already.
* **Saves**: named values that save and load themselves, with conversions by version, but still dumps of live Ruby objects.

## Migration: what an RMXP map holds

`Data/MapXXX.rxdata` is a Ruby Marshal dump: size, tileset id, music, a 3-layer table of tile ids, and the events.
`Tilesets.rxdata` has the per-tile tables, `CommonEvents.rxdata` and `System.rxdata` the common events and the names of switches and
variables. We need a small Marshal reader in TypeScript (objects, plus RMXP's own binary `Table`, `Color` and `Tone`). It must only
read values, never run anything.

### Tiles

| In RMXP | In Elementals |
|---|---|
| Id 0 | Empty |
| 48 to 383: autotile `id / 48`, shape `id % 48` | A tile of a tileset we build from the autotile picture |
| 384 and up: tile `id - 384`, 8 per row | The same tile of the tileset picture |
| Autotile picture several frames wide | The tile's animation (a name ending in `[x]` sets the speed) |
| Priority 0 / 1 to 5 | Below / above characters (y-sorted, higher = further up) |
| Passages bits 1, 2, 4, 8 | Collision; **one side only has no counterpart yet** |
| Bit 64 (bush) | Feet hidden in grass: **no counterpart** |
| Bit 128 (counter) | Talk across a counter: a larger Area on the NPC |
| Terrain tag | `ground` tile data |

* **Autotiles map onto our Terrains.** Checked by a script on Essentials' own table: the 48 shapes are the 47 of *Match corners and sides*
  plus one duplicate. So an imported autotile can be a real, paintable terrain, not just baked tiles.
* **Passability is a rule, not a layer**: from the top layer down, a blocked tile blocks, a passable tile with priority 0 decides, one with
  a higher priority is looked through. Then Essentials' own exceptions: bridges, water while surfing, "ignore passability".
  PSDK's converter does not follow it: a walkable tile over a blocked one stays blocked.
* `EXTRA_AUTOTILES` in the scripts can turn the top tiles of a tileset into more autotiles. It is code, so we ask the author.

### Connections

Pairs with an edge and an offset each. Every set of maps connected to each other becomes one map group, with positions worked out from the
pairs. Pairs that contradict each other cannot be placed; report them.

### Events

This fits better than expected:

| RMXP | Elementals |
|---|---|
| Pages, **the last one that matches wins** | States, the same rule |
| Conditions: 2 switches, 1 variable (at least), 1 self switch | State conditions |
| Trigger: action / player touch / event touch / autorun / parallel | On Interact / On Enter / On Bump or Sight / On Activated / a second graph |
| Text, choices, branch, loop, labels, wait, common event | The same commands; loops and jumps are wires |
| Switches, variables, self switches | The same |
| Transfer player, move route, screen tone and shake | Warp, Move Route, Fade / Shake Screen |

What does not fit yet:

1. **Scripts in events.** A Script command, a Script condition and a switch *named* `s:...` are all Ruby run with `eval`. Usual ones we
   translate from a table (`pbItemBall(:POTION)`, `TrainerBattle.start(...)`, `pbReceiveItem`, `pbPokemonMart`, `pbSetPokemonCenter`,
   `pbAddPokemon`, `WildBattle.start`...). The rest becomes a marked node that keeps the original text, listed in a report.
2. **Event names mean things**: `Trainer(3)` and `Sight(3)` see 3 tiles, `Counter(1)`, `Item`, `HiddenItem`, `CutTree`, `SmashRock`,
   `StrengthBoulder`, `HeadbuttTree`, `BerryPlant`, `Size(2,1)`, `OutdoorLight`, `Light`, `Reflection`, `Airborne`. Each becomes a
   component or a prefab.
3. **The compiler rewrites events.** Trainers written as comments (`Battle:`, `Type:`, `EndSpeech:`), `Item:POTION`, doors and counters
   become normal pages when the game is started in debug mode. Import a game **after** it was compiled and those are already plain
   events. The compiler also has a table of old script names and their new ones, a useful list for games made with older versions.
4. **Commands we have only planned**: music and sounds, weather, screen tone, shop. Also pictures on screen (show, move, rotate), number
   input, the timer, fog and panorama. RMXP's battle and party commands (27 of them) do nothing in Essentials, so we skip them.
5. **Move routes** have more steps than ours: jump, diagonal, random, toward or away from the player, change picture, through, sounds.
6. **Text codes**: `\PN` (player), `\v[1]` (variable), `\c[1]` and `\b` `\r` (colours), `\se[...]`, `\wt[...]`, `\ch[...]` (choices).

### What will never convert by itself

Changed or added Ruby scripts and Essentials plugins: custom battle mechanics, menus, minigames. The tool lists them, the author rebuilds
what matters. A game that mostly uses stock Essentials moves over well; a heavily scripted one does not.

### Order of work

1. PBS importer (also gives the plugin its data, so it comes first anyway).
2. Marshal reader, tilesets and maps, passability, connections. A game can be walked through.
3. Events: pages, triggers, core commands, then the script table and the report.
4. Trainers, items, encounters and field-move objects as plugin prefabs.

## What Elementals needs, on top of the PSDK study's list

1. Tiles that block from some sides only (already in [future-issues.md](future-issues.md) as one-way collision).
2. Music and sounds, and pictures on screen, as real commands.
3. More Move Route steps: jump, toward / away, random, through.
4. Text codes for variables, colours, pauses and sounds in Show Text.
5. A "not converted" node that keeps the original script and shows as a problem in the editor.

## Changes to the plan

* PBS is the first importer: it feeds the battle test with real data.
* The plugin keeps Essentials' ids (lower case, original kept in the record) and function codes.
* Essentials' generation 9 rules as the default, which is also what Showdown runs by default.
* The migration needs a real game to test on.

## Open questions

* Which game is the test project? The full Essentials v22 download has demo maps and would be enough to start.
* Do we support only v22 (and v21), or older games too? Older ones have other file formats and script names.
