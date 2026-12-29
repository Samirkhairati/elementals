# PSDK study (for the Pokémon plugin)

What Pokémon SDK (PSDK) does, what we take from it and what we do differently. The first of the reference studies for a new
Pokémon plugin (then [Essentials](essentials-study.md) and [Showdown](showdown-study.md)). The plugin is new: it does not build on Creatures.

* Read: `pokemonsdk` at commit `496e4e8e` (2026-12-28), cloned to `~/Documents/Development/References/pokemonsdk`, and Pokémon
  Studio's data schemas on GitHub. By reading only: PSDK was not run.
* **Licence: none found** in the PSDK repository. Studio has its own custom licence. So: ideas only, no code copied or translated.
* Size: about 1,650 Ruby files, 152,000 lines. Battle 57,000, the other systems 57,000.

## In short

PSDK's best parts are its **vocabulary** (actions, effects, handlers), its **data model** and its **separation of UI choices
from UI drawing**. Its weak part is that **the battle cannot run without its visuals**, which is the one thing our engine must
get right from the start.

| Take the idea | Do it differently |
|---|---|
| Everything lasting in a battle is an *effect* with hooks | Hooks carry an order of their own |
| Changes go through handlers (damage, status, stats, item...) | The model changes the state, the scene only shows it |
| Actions as objects, sorted into a turn | Actions and state are plain data |
| Battler = a copy of the owned Pokémon, written back at the end | Same |
| AI as capability levels | The AI may also simulate on a copy of the state |
| Evolution conditions and encounter groups as data | Special cases are script hooks, not methods per species |
| Item behaviour registered by kind or by item | Same, typed |
| Move animations: per move, else a generic one by category and type | Same, as data the editor can edit later |

## Battle

### How it is built (`scripts/5 Battle`)

* `Battle::Scene` holds the flow and the player's choices, `Battle::Logic` the state, `Battle::Visual` the pictures.
* **Actions** (`05 Actions`): attack, item, switch, flee, mega, shift. A turn collects, sorts and runs them.
* **Effects** (`06 Effects`, 418 files): moves, statuses, abilities, items, weather and field terrain all extend `EffectBase`,
  which has a do-nothing method per hook (`on_damage_prevention`, `on_end_turn_event`, `base_power_multiplier`...).
  An effect belongs to a battler, a position, a side (*bank*) or the whole field, and has a turn counter.
* **Handlers** (`04 Logic/1 Handlers`): one per kind of change (damage, status, stat, item, ability, switch, weather, terrain,
  flee, catch, exp, end of battle). Each asks the effects "may this happen?" (`prevent` / `passthrough`), does it, then tells them.
* **Moves**: a move record names its behaviour (`battleEngineMethod`, e.g. `s_basic`); flags, stat changes and statuses are data.
  One procedure runs them all: usable, targets, accuracy, damage, status, stats, special effect. About 350 behaviours, 275
  abilities and 186 items are registered.

### What goes wrong

1. **The animation changes the HP.** `DamageHandler#damage_change` never subtracts anything: it calls
   `visual.show_hp_animations`, and `HPAnimation` sets `target.hp`. Without the visuals no damage happens.
2. **Logic talks to the screen everywhere.** 256 of the 418 effect files and 140 of the 297 move files call the visuals or show a
   message, and wait for it. The AI needs mock scenes that swallow those calls.
3. **Game globals inside the logic** (`$game_temp`, `$env`, `$game_switches`, `$bag`), mostly in `04 Logic`.
4. **One fixed order for every hook** (`Logic#each_effects`): battler effects, status, position, side, weather, terrain, ability,
   item, with faster battlers first. A single hook cannot ask to run earlier or later. Showdown gives each hook an order.
5. **Few tests**: one battle spec file in the repository.

### What we do

* The battle is a pure model in `shared/plugins/<id>/battle/`: `(state, choices, seed) -> new state + a list of events`
  (`damage`, `faint`, `statusSet`, `abilityShown`, `message`...). The Phaser scene plays the events. Showdown works this way too
  (its log).
* That one choice gives us tests without Phaser, an AI that can try a move on a copy, replays from a seed and fast-forward.
* The model gets what it needs of the world (time, cave, surfing, weather) in the battle's setup, never by reading the game.
* Messages are keys with values (`battle.usedMove`, `{ user, move }`), not text or number ids (PSDK: `parse_text(18, 63)`), so games
  can translate and change them.
* Catching, bag items, fleeing, EXP and prize money are part of the model, as in PSDK. The Showdown test has to show whether they
  fit into its simulator.
* Battle events: PSDK runs a Ruby file per trainer battle (`pre_battle_begin`, `after_attack`, `battle_turn_end`...). Ours are
  plugin **event nodes** and script hooks, so a boss that talks at half HP is a graph.

### AI

Levels 0 to 7 (wild to champion) are sets of switches: sees power, sees effectiveness, understands move kinds, may switch, use
items, choose targets, heal, read the opponent's moves. Each action gets a score, the best one wins, ties are random. Simple, and easy
to show in the editor as a level plus advanced switches. We take this for the first version.

## Data

Studio keeps JSON records checked by schemas, with a migration per format change, close to how our editor works.

| Record | Worth taking | Ours |
|---|---|---|
| Species | Species -> `forms`, each with stats, types, abilities (3 slots), learnset, evolutions, held items, pictures | A form stores only what differs from the base (as Essentials does) |
| Learnset | One list, each entry with how it is learnt (level, TM, tutor, egg, evolution) | Same |
| Evolution | A list of conditions that must all hold (`minLevel`, `stone`, `itemHold`, `dayNight`, `maps`, `weather`...) | Same, plus a script hook for odd ones (PSDK has a method per species) |
| Move | Behaviour name + flags + stat changes + statuses with a chance | Same, plus Essentials' function code for the migration |
| Item | A kind (ball, heal, stat boost, TM, stone, repel...) with its own fields | Same: `visibleWhen` on the kind |
| Encounter group | Ground + tool (rods, rock smash, headbutt) + battle type + conditions + average steps + entries | Same; ground is our `ground` tile data |
| Trainer | Class, party, bag, AI level, battle type, texts, music, pictures | Same |
| Zone | Several maps with one name, fly point, forced weather and encounter groups | New: a Zones table; levels name their zone |
| Quest, world map, dex | Tables of their own | Later |

Ids: PSDK has a number **and** a symbol per record. We use the symbol only, equal to Essentials' internal name in lower case, and
keep the original in the record.

**The owned Pokémon** (`PFM::Pokemon`): species, form, level, exp, IVs, EVs, nature (and mint nature), ability slot, gender, shiny,
happiness, held item, status, moves with PP, where / when / how it was caught, original trainer, egg steps. PSDK stores stats as six
fields each (`iv_hp`, `iv_atk`...); ours are one object per kind.

**Saves**: PSDK dumps its live Ruby objects, so renaming a class or field can break old saves and needs fix-up code. Our plugin
state is plain JSON with a version, migrated on load, like the rest of the game.

## Overworld

* **Ground kinds** (*system tags*): grass, tall grass, cave, mountain, sand, pond, sea, underwater, snow, ice, puddle, plus tiles that
  *move* the player: ledges, currents, stairs, slopes, bridges, spinners, holes, bike tiles. Our `ground` tile data covers the first
  group. **The second has no counterpart in our engine** (the only case is the surf demo script).
* **Encounters**: a random number of steps around the group's average, not a chance per step, so there is no battle straight after a
  battle. Repel, the lead's ability and held item change the rate and the picks. Roaming Pokémon are kept apart.
* **Followers**: a chain behind the player (people, own Pokémon). Our Follow controller follows one target; a chain needs a trail of
  past positions.
* **Items on the map or in battle** (`ItemDescriptor`): registered by kind or by item: may it be used now, on whom (party, then a move),
  what happens on the map, what happens in battle.
* **Ready-made events**: Cut, Strength, Surf, Fly, rods, berry trees, day care, shop, PC, receive a Pokémon, trainer spots you. Ours are
  commands and plugin prefabs.
* **Menus**: party, summary, bag (pockets, search), dex, PC boxes, trainer card, shop, options, save. Battle menus split *what can be
  chosen* (`PlayerChoiceAbstraction`) from *how it is drawn*, so a game can restyle them. We do the same: a pure menu model per screen.
* **Move animations**: a timeline for the user and one per target, looked up by move, else by category and type. PSDK itself has only a
  small set of specific ones, so good generic ones matter most.

## Migration from RPG Maker XP

PSDK has a converter (`scripts/tools/Rxdata2Tiled`). It is a small useful map of the format: three layers, tile ids from 384 up are
the tileset, and each tile has passages, priority and terrain tag. It turns priority into separate layers.

**It skips autotiles** (ids below 384), so grass, water and paths drawn with them are lost, and it does not convert events. Both are
the hard parts and ours to write: autotiles become our terrains, events become graphs.

## What Elementals needs for this

1. A plugin can preload its own assets (battle pictures, icons, cries).
2. Plugin records split per collection, loaded when needed (now one file with everything).
3. Tiles that move the player (ledges, ice, currents, spinners): an extension point in movement, used by the plugin.
4. A real Items table: the core one is "planned" and the bag only counts ids. Decide whether core or the plugin owns it.
5. Open Shop, music and sound, weather and quests are still planned commands.
6. Forms for big records: a species has far more fields than any plugin table today (groups or tabs in the record page).

## Changes to the plan

* The first test (Showdown's simulator in our game) stays first. This study adds its pass marks: no visuals in the model, events
  out, catching / items / fleeing / EXP possible, a seed replays the same battle, and a custom move from our data works.
* Zones and encounter groups go into the first data step: the first route needs them.
* The movement extension point moves up: a first route without ledges does not feel right.

## Open questions

* Who owns items: core or the plugin?
* Which generation's rules are the default (critical hits, burn, EXP share)? PSDK mixes them in places; Showdown has them per generation.
* How is a battle shown in our 32 x 18 tile view: classic side view with pictures, or on the map?
