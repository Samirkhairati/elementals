# Pokémon plugin plan

Every system a Pokémon fan game has, whether we need it, how important it is, and the order we build in. Only step 0 (texts, in the core) is built.
Based on three studies: [PSDK](psdk-study.md), [Essentials](essentials-study.md), [Showdown](showdown-study.md).

**The goal**: a new plugin (`pokemon`, not built on Creatures) that is enough to make a whole fan game, from the starter to the credits.
Later, a tool that moves an Essentials + RPG Maker XP game over.

## How to read the tables

| Priority | Means |
|---|---|
| **1** | Needed for the *first playable*: one town and one route where you walk, battle, catch, heal and save |
| **2** | Needed for a *full game*, starter to credits |
| **3** | Good to have; many finished fan games do without it |
| **Skip** | Not planned. Somebody can still add it as a script or a plugin |

*From*: **Engine** = we have it already. **Engine +** = we have a part of it. **Showdown** = its simulator does it. **New** = ours to write.
Each system has an id (`B7`), so it is easy to say "move O12 up".

## B. Battle

The turn rules come from Showdown. Everything around them (screen, AI, catching, EXP) is ours.

### Rules

| Id | System | What it does | Priority | From |
|---|---|---|---|---|
| B1 | Turn flow | Choices, speed order, move priority, end of turn, win and loss | 1 | Showdown |
| B2 | Moves and damage | Damage, type chart, critical hits, accuracy, moves that hit several times, PP | 1 | Showdown |
| B3 | Status problems | Burn, poison, paralysis, sleep, freeze, confusion... | 1 | Showdown |
| B4 | Stat changes | Raise and lower stats | 1 | Showdown |
| B5 | Abilities | Intimidate, Levitate... | 1 | Showdown |
| B6 | Held items in battle | Leftovers, berries, Choice items | 1 | Showdown |
| B7 | Weather and terrain in battle | Rain, sun, Electric Terrain; may start from the map's weather | 1 | Showdown |
| B8 | Hazards and screens | Stealth Rock, Reflect... | 1 | Showdown |
| B9 | Switching | Change Pokémon, forced switch after a faint | 1 | Showdown |
| B10 | Battle layer | Our setup in, typed events and the result out; the only code that touches Showdown | 1 | New |

### Around the turn

| Id | System | What it does | Priority | From |
|---|---|---|---|---|
| B11 | Wild battle | Starts from an encounter, no reward but EXP | 1 | New |
| B12 | Trainer battle | A party, no running, no catching, prize money, win and lose texts | 1 | New |
| B13 | Catching | Balls, catch rate, shakes, critical catch, goes to the party or a box | 1 | New |
| B14 | Running away | The chance by speed, blocked by some abilities | 1 | New |
| B15 | Bag in battle | Potions, status cures, X items, balls | 1 | New |
| B16 | EXP and level up | EXP to who took part, Exp. Share, stats grow | 1 | New |
| B17 | Learning a move | On level up; replace one of four | 1 | New |
| B18 | Losing | Money lost, back to the last healing place | 1 | New |
| B19 | Trainer AI, simple | Picks good moves by score, levels from wild to champion | 1 | New |
| B20 | Trainer AI, clever | Switches, uses items, looks a turn ahead on a copy of the battle | 2 | New |
| B21 | Double battles | Two against two, also against two trainers | 2 | Showdown + New screen |
| B22 | Partner battles | A computer partner on your side | 2 | Showdown + New screen |
| B23 | Battle events | The boss talks at half HP, a forced loss, a fixed first turn: event nodes | 2 | New |
| B24 | Obedience | Too high a level for your badges: does not listen | 2 | New |
| B25 | EVs from battle | The hidden points each beaten Pokémon gives | 2 | New |
| B26 | Special battles | Ghost that cannot be caught, first battle of the game, one that runs away | 2 | New |
| B38 | Battle style: Switch or Set | Switch: before the foe's next Pokémon comes in, you may change yours. Set: you are not asked | 2 | New |

### Screen

| Id | System | What it does | Priority | From |
|---|---|---|---|---|
| B27 | Battle screen | Backgrounds, both Pokémon, trainers, HP and EXP bars, messages | 1 | New |
| B28 | Battle menus | Fight / Bag / Pokémon / Run, moves with type and PP, target choice | 1 | New |
| B29 | Basic animations | Send out, hit, faint, ball throw, stat arrows, one effect per type | 1 | New |
| B30 | Battle start effect | The flash and wipe from the map into the battle | 2 | New |
| B31 | Move animations | One per important move, kept as data, the type's effect for the rest | 2 | New |
| B32 | Move animation editor | Make them in the editor on a timeline | 3 | New |

### Special kinds

| Id | System | What it does | Priority | From |
|---|---|---|---|---|
| B33 | Mega Evolution | On or off in the plugin's settings | 3 | Showdown + New screen |
| B34 | Z-Moves, Dynamax, Terastal | Each on or off | 3 | Showdown + New screen |
| B35 | Rules of older generations | Physical / special by type and so on | 3 | Showdown, untested |
| B36 | Triple, rotation, horde battles | | Skip | |
| B37 | Shadow Pokémon | | Skip | |

## P. The Pokémon

| Id | System | What it does | Priority | From |
|---|---|---|---|---|
| P1 | The owned Pokémon | Species, level, EXP, nature, IVs, EVs, ability, gender, moves, HP, item, who caught it and where | 1 | New |
| P2 | Stats and growth | The stats and EXP formulas | 1 | New |
| P3 | Party | Six, change the order, swap | 1 | New |
| P4 | Shiny | The rare colours | 1 | New |
| P5 | Evolution | By level, stone, friendship, time, place, held item...; the evolution scene | 2 | New |
| P6 | Forms | Regional, by item, by season, by place | 2 | New |
| P7 | Boxes | The PC's storage | 2 | New |
| P8 | Friendship | Goes up and down, read by evolutions and moves | 2 | New |
| P9 | Nicknames | | 2 | New |
| P10 | TMs and move tutors | Who can learn what | 2 | New |
| P11 | Move relearner and deleter | | 2 | New |
| P12 | Gifts and in-game trades | Starter, fossil, NPC trade | 2 | New |
| P13 | Eggs and hatching | By steps | 3 | New |
| P14 | Day care and breeding | Egg moves, inherited values | 3 | New |
| P15 | Fusions | | Skip | |
| P16 | Pokérus, ribbons, markings | | Skip | |

## O. Overworld

| Id | System | What it does | Priority | From |
|---|---|---|---|---|
| O1 | Walking on the grid, running | | 1 | Engine |
| O2 | Warps, doors, connected maps | | 1 | Engine |
| O3 | Wild encounters | Groups by ground, rates and levels; steps between battles | 1 | New |
| O4 | Trainers that see you | "!", walk up, talk, battle, beaten for good | 1 | Engine + (Sight, Approach, Emote) |
| O5 | Ledges | Jump down, one way | 1 | New (engine) |
| O6 | Healing place | The nurse heals and becomes the place you return to | 1 | New |
| O7 | Items on the ground | Balls and hidden items, once each | 1 | Engine + |
| O8 | Zones | Maps with one name, a sign when you enter, music, weather, fly point | 2 | New |
| O9 | Time of day | Different encounters and light | 2 | Engine + (clock, time profiles) |
| O10 | Map weather | Rain, snow, sandstorm seen on the map and carried into battle | 2 | New (engine) |
| O11 | Surf | Walk on water, its own encounters | 2 | Engine + (demo script) |
| O12 | Cut, Rock Smash, Strength | Obstacles to remove or push | 2 | Engine + (boulder demo) |
| O13 | Fly | Choose a town on the map | 2 | New |
| O14 | Flash, Waterfall, Dig, Teleport | | 2 | New |
| O15 | Fishing | Three rods, a moment to react | 2 | New |
| O16 | Ice, currents, spinners | Ground that moves you (same mechanism as ledges) | 2 | New (engine) |
| O17 | Bicycle | Faster, blocked indoors | 2 | New |
| O18 | Repel | Keeps weak wild Pokémon away for some steps | 2 | New |
| O19 | Fixed and legendary Pokémon | Stands on the map, battle, gone after | 2 | Engine + |
| O20 | Poison on the map | Off in newer games; a setting | 3 | New |
| O21 | Bridges | Walk over and under | 3 | New (engine) |
| O22 | Your Pokémon walks behind you | | 3 | Engine + (Follow) |
| O23 | Berry trees | Plant, water, pick | 3 | New |
| O24 | Roaming Pokémon | Moves between routes | 3 | New |
| O25 | Dive, Rock Climb, Headbutt, Sweet Scent | | 3 | New |
| O26 | Wild Pokémon you can see on the map | As in newer games, in place of random ones | 3 | New |
| O27 | Safari zone | Balls and bait in place of battles | 3 | New |
| O28 | Poké Radar, random dungeons, secret bases | | Skip | |

Field moves: by default the player needs the badge and a Pokémon that *can* learn the move, no slot used. A setting brings back the old way.

## I. Items and money

| Id | System | What it does | Priority | From |
|---|---|---|---|---|
| I1 | Item records | Pocket, price, picture, what it does on the map and in battle | 1 | New |
| I2 | Bag | Pockets, amounts | 1 | Engine + (counts only) |
| I3 | Medicine | Heal, cure, revive on the map | 1 | New |
| I4 | Money | | 1 | New |
| I5 | Shop | Buy and sell; stock may depend on badges | 2 | New |
| I6 | Evolution stones, vitamins, Rare Candy | Used on a Pokémon | 2 | New |
| I7 | Giving held items | | 2 | New |
| I8 | Key items and quick keys | Bicycle, rods on a button | 2 | New |
| I9 | Item box in the PC | | 3 | New |
| I10 | Crafting, mail, phone, fossils machine | | Skip | A fossil is an event + P12 |

## M. Menus

| Id | Menu | Priority | From |
|---|---|---|---|
| M1 | Main menu entries (in the engine's own menu) | 1 | Engine |
| M2 | Party | 1 | New |
| M3 | Bag | 1 | New |
| M4 | Pokémon summary: info, stats, moves | 1 | New |
| M5 | Save and load | 1 | Engine |
| M6 | Choose the starter (a screen or an event) | 1 | Engine (event) |
| M7 | Pokédex: seen, caught, entry, where it lives | 2 | New |
| M8 | Box storage | 2 | New |
| M9 | Shop | 2 | New |
| M10 | Trainer card with badges | 2 | New |
| M11 | Town map | 2 | New |
| M12 | Title screen: New game, Continue | 2 | New (engine) |
| M13 | Options, see *Settings* | 2 | Engine + |
| M14 | Enter a name | 2 | New (engine) |
| M15 | Hall of fame and credits | 2 | New |
| M16 | Restyle a menu without code | 3 | New |
| M17 | Pokégear, jukebox | Skip | |

## Settings

Two lists: what the **player** changes in the game's Options, and what the **author** decides for the whole game in the plugin's settings.
The author can also fix a player option, for example Set only.

| Player options (M13) | Choices |
|---|---|
| Battle style | Switch / Set |
| Language | Those the game has |
| Window style | The themes the game has |
| Battle animations | On / Off |
| Text speed | Slow / Medium / Fast / At once |
| Music, sounds, cries | Volume each |
| Nickname after a catch | Ask / Do not ask |
| Party full after a catch | Ask / Always to the box |
| Running | Hold the key / Always |

| Author settings | Choices |
|---|---|
| Exp. Share | Whole party / only who fought / an item turns it on |
| EXP for catching | On / Off |
| EXP scaled by level | On / Off |
| Level limit, level cap per badge | A number / None |
| Bag items in trainer battles | Allowed / a number per battle / Not |
| Mega Evolution, Z-Moves, Dynamax, Terastal | On / Off each |
| TMs | Used up / Kept |
| Field moves | Badge and able to learn it / must know the move / a key item |
| Poison on the map | On / Off |
| Money lost on defeat | By level and badges / None |
| Shiny chance | One in a number |
| Trade evolutions | By trade / also by an item or level |

A setting arrives together with the system it belongs to, so most author settings exist long before the Options page.

## S. Story and people

| Id | System | What it does | Priority | From |
|---|---|---|---|---|
| S1 | Talking, choices, cutscenes, switches | | 1 | Engine |
| S2 | Badges and gyms | Which badges you have; what they allow | 2 | New |
| S3 | Player character choice | Name, looks | 2 | Engine + (player scene) |
| S4 | Rival | Name, a party that answers your starter | 2 | New |
| S5 | Rematches | | 3 | New |
| S6 | Quests | A list with goals | 3 | Engine + (demo) |
| S7 | Level cap, Nuzlocke, difficulty | Settings many fan games want | 3 | New |

## G. Side content

| Id | System | Priority |
|---|---|---|
| G1 | Battle Tower: battles in a row with rules | 3 |
| G2 | Trading and battling online | Skip for now; Showdown's model would allow it |
| G3 | Contests, Game Corner, mining, card games, Mystery Gift | Skip |

## E. What the engine itself needs

These are not Pokémon things, so they go into the core, where every game can use them.

| Id | Needed | Priority | For |
|---|---|---|---|
| E1 | A plugin can load its own pictures | 1 | Battle, menus |
| E2 | Plugin records in separate files, loaded when needed | 1 | 1,000 species are too much for one file |
| E3 | Bigger record pages: tabs and groups | 1 | A species has some 40 fields |
| E4 | Tiles that move the player | 1 | O5, O16 |
| E5 | Music, sounds, cries: the core has them (docs/audio.md; `game.audio`, the commands, the group Voices for cries); left: the battle's own sounds and the cries' files | 2 | Everything; first in priority 2 |
| E6 | Weather on the map (the same) | 2 | O10 |
| E7 | Enter a text or a number | 2 | M14, shop |
| E8 | More Move Route steps: jump, toward, away, random, through | 2 | Cutscenes, migration |
| E9 | Text codes: the player's name, variables, colours, pauses. **Built** ([dialogues.md](dialogues.md)) | done | S1, migration |
| E10 | Tiles blocked from one side | 2 | Maps, migration |
| E11 | Title screen | 2 | M12 |
| E12 | Pictures on screen in events | 2 | Cutscenes, migration |
| E13 | Languages: the game's texts in several languages, with dialogues and speakers in the database. **Built** ([dialogues.md](dialogues.md)) | done | M13, everything with text |
| E14 | UI style: one theme for text boxes, choices and menus | 1 | B27, B28, all menus |
| E15 | Ground kinds as a dropdown the plugins fill (free text today) | 1 | O3, O5, O16 |
| E16 | A plugin's own card on the Level (map) properties | 1 | Encounters, later zone, music, weather |
| E17 | A quick list editor: search and pictures on one side, the list on the other | 1 | Encounter groups, teams, shops |
| E18 | A plugin can bring an editor panel of its own | 2 | Town map, later move animations |

**E9 and E13, dialogues and languages.** Built before the plugin, in the core ([dialogues.md](dialogues.md)): dialogues and speakers in the
database, Show Dialogue, text codes, and a Translations page that gathers every text. What it asks of the plugin: its own texts (battle
messages, screens) are the manifest's `texts`, shown with `ctx.text(id, values)`, from the start (step 2), and the names of a table the
player reads (species, moves, items) are marked `namesShown`. The font has European letters only; others need another font.

**E14, UI style.** *Built (docs/ui.md), but for a font per theme: one font for all.* A theme (colours, window frame picture,
selection, corners) is part of the Game Settings, and the dialogue, the game menu and every plugin screen draw with it. It came before the
first battle screen, so no screen is built twice. Several themes = the player's choice of frame in the Options. The *layout* of a screen
stays code (M16 is the later step).

## D. Data in the Database

One table each, with a page in the editor.

| Id | Table | Priority |
|---|---|---|
| D1 | Species with forms, learnset, evolutions | 1 |
| D2 | Moves | 1 |
| D3 | Abilities | 1 |
| D4 | Items | 1 |
| D5 | Types and their chart | 1 |
| D6 | Natures, growth rates | 1 |
| D7 | Trainer classes and trainers | 1 |
| D8 | Encounter groups | 1 |
| D9 | Zones | 2 |
| D10 | Badges, regional Pokédexes, town map | 2 |
| D11 | Move animations | 2 |
| D12 | Pokémon Showdown team text, in and out for trainers | 3 |
| D13 | Shops | 2 |
| D14 | Berries | 3 |

**PBS importer** (priority 1): reads an Essentials game's text files into these tables. It fills the Database, and it is the first piece of
the migration.

## How an author makes things

Everything uses screens the editor already has. Where a thing is made follows from what it is:

| It is... | Made in |
|---|---|
| A property of a **tile**, the same wherever it is painted | Database › Tilesets › Paint |
| A **thing on the map** | Add Child Node › a ready-made scene of the plugin, set up in its Properties card |
| A **list used by name** in several places | A Database table |
| Something that **happens** | A command in the event editor |

| Thing | Where | What you fill in |
|---|---|---|
| Ledge | Tileset, once | Paint `ledge down` / `left` / `right` on the tiles; then just draw with them |
| Grass, water, ice, currents | Tileset, once | The same: pick the ground kind and paint it on the tiles |
| Berry tree | Ready-made scene | Berry, already grown or empty soil. How long it grows and how much it gives is in Database › Berries |
| Wild encounters | Database › Encounter groups, then the Level card | The group: Pokémon, levels, weight, time of day. The Level card: which group for grass, cave, water, each rod |
| A special patch | An Area with the Wild Encounters component | Another group for the painted tiles of that Area |
| Trainer | Ready-made scene | A trainer of Database › Trainers, how far they see, what they say |
| Item on the ground | Ready-made scene | Item, amount, hidden or not |
| Shop | Database › Shops, then a Shopkeeper scene or the Open Shop command | Items, a price of its own if wanted, from how many badges on |
| Nurse, PC, cut tree, boulder | Ready-made scenes | Little or nothing |
| Fixed Pokémon, gift, trade | Ready-made scene or a command | Species, level, what happens after |

* **No painted encounter layer** as in Creatures: the ground of the tile says it, and an Area covers the exceptions. One way instead of three.
* A ready-made scene is an ordinary scene: its event can be opened and changed like any other.
* Problems are shown: a tall grass tile on a map without a group, a trainer with an empty team, a shop with no items.
* New for this: E15 to E18. All else (tables with lists, components, ready-made scenes, commands) is there and used by Creatures.
* **Filling a list fast (E17)**: a list field of a plugin can ask for the quick editor. Left: every record with picture, search and filters; a click
  or a drag adds it. Right: the list, sorted by dragging, its values typed in place. It opens from the Database page and from the
  card on the map (Shopkeeper › Edit stock). One shared component for shops, encounter groups and teams, so they all look alike.
* **A panel of its own (E18)**: today the editor builds everything from the manifest, a plugin has no editor code. For what is no
  list or form (placing towns on the town map), a plugin gets an editor part, `editor/src/plugins/<id>/`, that registers a panel or
  replaces one field, made of the editor's own controls.

## Order of building

Each step ends with something to play or see.

| Step | Build | Systems | Done when |
|---|---|---|---|
| **0. Texts** (built) | Dialogues, speakers, text codes, languages | E9, E13 | The two dialogue stations of the Event Lab |
| **1. Data** | Plugin, tables, PBS importer | D1–D8, E1–E3, E15–E17 | An Essentials data folder shows up in the Database |
| **2. A battle** | Showdown inside, the layer, a plain screen, simple AI | B1–B10, B12, B19, B27–B29, P1, P2, E14 | A battle against a trainer runs in the game, start to end |
| **3. First playable** | Route, wild battles, catching, party, bag, healing | Everything else of priority 1 | You start in a town, cross a route, catch, win, heal, save and go on |
| **4. Sound and feel** | Music, sounds, battle start, move animations | E5, B30, B31, D11 | It looks and sounds like a game |
| **5. Growing** | Evolution, forms, boxes, TMs, Pokédex, shop, held items | P5–P12, I5–I8, M7–M9, B25, D13 | A team can be built over a whole game |
| **6. The world** | Zones, weather, field moves, fishing, bicycle, badges, town map | O8–O19, S2–S4, E4 (rest), E6–E8, E10, E12, E18, D9, D10, M10, M11, M14 | Two towns, a gym, a cave and a sea route |
| **7. Full battles** | Doubles, partners, clever AI, boss events, obedience | B20–B24, B26, B38 | A gym leader and an Elite Four that are hard to beat |
| **8. A whole game** | Title, options, credits | M12, M13, M15, E11 | A short game from title to credits |
| **9. Migration** | Maps and tilesets, then events, then trainers and items | see [essentials-study.md](essentials-study.md) | A real Essentials game can be walked through, then played |
| **10. Extras** | Priority 3, in the order people ask | | |

Steps 1 to 3 have to come in this order. 4 to 7 may trade places. 9 can start after 6, because it needs the things it converts to.

## Decisions this plan makes

Say so if one is wrong; they are cheap to change now.

1. **Rules**: generation 9. Mega Evolution, Z-Moves, Dynamax and Terastal are off until switched on.
2. **Battle view**: a screen of its own, seen from behind your Pokémon, not on the map.
3. **Items belong to the plugin**; the core bag keeps counting ids and the core commands (Give Item...) pick from the plugin's table.
4. **Creatures** stays as it is and is switched off in a project that uses this one.
5. **Ids** are Essentials' names in lower case, so imported games fit.
6. **The plugin stays separable**: its own folders and one line in each installed list, nothing Pokémon in the core.

## What is not solved by code

* **Pictures and sounds**: none of the three references gives us any we can use. The plugin will read Essentials' folder names
  (`Graphics/Pokemon/Front`, `Back`, `Icons`, `Items`, `Audio/SE`...), so the packs people already have can be imported.
* **Data to ship with**: Essentials' data files are under its licence (credit, non-commercial, share alike), and the names are Nintendo's.
  So the plugin ships the *importer* and a small made-up set of its own for the demo and tests, not the 1,025 species. Showdown's
  own tables have those names too: the published copy keeps the behaviour the plugin needs, to be settled in step 2.
