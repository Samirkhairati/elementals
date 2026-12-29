# Pokémon Showdown study (for the Pokémon plugin's battles)

Can our battles be built on Pokémon Showdown's simulator? The third reference study, after [psdk-study.md](psdk-study.md) and
[essentials-study.md](essentials-study.md).

* Read: `pokemon-showdown` at commit `3d04c821` (2026-12-27), cloned to `~/Documents/Development/References/pokemon-showdown`.
* **Tested too**: its simulator was bundled with our esbuild and played battles in Node, outside the project. Not tested in a browser or
  in the game. The test was a throwaway and is not in the repository.
* **Licence: MIT.** We may copy and change the code if its copyright notice stays with it. The Pokémon names and numbers in it are
  Nintendo's all the same.
* Size of what we need: `sim/` about 21,000 lines (3,000 of them a team checker we skip), plus its data. The server, chat and ladder are not needed.

## Answer

**Yes: build on it.** It is TypeScript, needs no visuals, says what happened as a list of events, replays from a seed, and has the rules of
nine generations with about 2,100 simulator tests. What a game needs and it lacks (bag items, catching, running, EXP) could be added
**from outside, without changing its files**.

## What it is

* A `Battle` holds two sides of Pokémon and a queue of actions. Each side makes a choice (`move 1`, `switch 2`), the turn runs, and lines
  come out: `|move|p1a: Pyrekit|Ember Dance|p2a: Oddish`, `|-supereffective|...`, `|-damage|...`, `|faint|...`. About 80 kinds of
  line, all documented (`sim/SIM-PROTOCOL.md`). This is the "events out" model of the PSDK study.
* **Everything is an effect with event handlers**: moves, abilities, items, statuses, weather, side conditions, the format's rules. An
  effect has `onDamagingHit`, `onResidual`... each with an order and a priority of its own, which is what PSDK lacks.
* **Data and behaviour sit together**: a move is a record that may also have functions. 535 of 954 moves are plain data, 419 have code.
* Older generations are small patches (*mods*) over the newest one.
* The only opponent it brings plays at random. The AI is ours to write.

## What was tested

| Need | Result |
|---|---|
| Runs without Node | Yes. Four modules replaced from outside: `fs`, `path`, `node:util` and one npm package for random numbers |
| Size | 1.4 MB, **295 KB zipped**, with all Pokémon, moves, abilities and items; learnsets and texts left out |
| Speed | First battle after about 35 ms, then 0.3 ms per turn |
| Own Pokémon and own move from data | Works |
| Start with the HP, status and PP from the last battle | Works, set when the battle begins |
| Use a potion as the turn's action, the foe still moves | Works |
| Throw a ball, catch and end the battle | Works (with a made-up catch formula) |
| Run away | Works |
| Hear a faint, to give EXP | Works |
| Level up in battle (max HP grows, damage stays) | Works |
| Learn a move in battle | Works |
| Double battle | Works |
| Same seed, same battle | Works, line for line |
| Save in the middle, load, go on | Works, 16 KB |
| Copy a battle and try a turn, for the AI | Works, 0.6 ms each |

Not tested: EXP and prize formulas, evolution after battle, mid-battle talk, triple battles, the older generations, custom abilities.

### Traps found

* **Shrinking the code breaks save and copy**: the simulator uses its class names as tags. Keep the names, or give the classes fixed tags.
* **PP is always at its maximum of three PP Ups** (Tackle has 56, not 35). Set it at the start of the battle.
* **An unknown move is accepted** and gets `NaN` PP. Check the party's ids before the battle.
* Damage lines come twice, exact for the owner and rounded for the other side. We read the exact one.
* `Battle` holds everything in linked objects, not plain data. Fine inside a battle; the game keeps its own record of each Pokémon.

## Compared with Essentials' data

| | Essentials | In Showdown too | Missing there |
|---|---|---|---|
| Moves | 829 | **829** | none |
| Species | 1,025 | **1,025** | none (two Nidoran ids are spelled differently) |
| Abilities | 317 | 311 | 6: variants it names differently, one ability per form |
| Items | 904 | 429 | 475: TMs, medicine, key items, mail... nothing a held item does |

So the two fit together: Essentials' records for the game (catch rate, EXP, growth, dex text, prices), Showdown for what happens in battle.

**Essentials' function codes can be translated by example.** Every code in use belongs to at least one stock move, and every stock move exists
in Showdown. A fan game's own move with the code `FlinchTarget` can take its behaviour from a stock move with that code. Codes a game added
itself go in the migration report.

## How we would use it

* **A copy in our repository, not an npm dependency**: its API is "unstable" by its own words, it expects Node, and we want our own
  data in it. The pinned commit and the MIT notice go beside it.
* **In the game's side of the plugin** (`game/src/plugins/<id>/`), loaded when the first battle starts. Not in `shared/`: its code does not
  follow that folder's rules (file extensions in imports, global types). `shared/` gets our own types: the battle's setup, choices and
  events.
* **One thin layer around it** (`BattleModel`) that takes our setup and gives back typed events and the result. The Phaser scene, the
  AI and the tests only know that layer, so the simulator could be replaced.
* **Our Database is the source of the numbers.** At the start of a battle the enabled records fill the simulator's tables. Behaviour comes from
  Showdown by id; an own move or ability names a stock one to *behave like*, or a script with the same event names.
* Bag items, balls, running and boss talk are actions and handlers on our own *format*, as in the test.
* Changes to its files are kept to a short list, so newer versions can be merged.

## Changes to the plan

* **The battle test is mostly done**: the pass marks of the PSDK study hold in Node. What is left of it is the thin layer and one battle on
  screen in the game.
* Next is the plan itself (`docs/pokemon-plugin-plan.md`): the three studies settle who gives what.

| Part | Comes from |
|---|---|
| Battle rules and behaviour | Showdown (code, MIT) |
| Records, ids, overworld rules, migration | Essentials (fields and behaviour, no code) |
| Zones, encounter groups, menu structure, AI levels | PSDK (ideas only) |

## Open questions

* Generation 9 rules as the default, with Mega Evolution, Z-Moves, Dynamax and Terastal each a switch in the plugin's settings?
* Do Showdown's own generation patches come along (choose "generation 5 rules")? They are small, but each needs testing.
