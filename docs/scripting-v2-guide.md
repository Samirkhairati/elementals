# Scripting v2, scenes as maps, camera and the player scene: a guide

What the scripting v2 work added (the checklist with commits is `docs/scripting-v2-plan.md`), how to use each piece, and how to test it, by
hand and with the automated tests. The reference documents stay where they were: `docs/game-runtime.md` "Scripts" (the runtime),
`docs/script-api.md` (the SDK, generated), `docs/engine-design.md` "Camera", `docs/maps.md` "Tiles in scenes" / "Map scenes".

## At a glance

| Area | What you get |
|---|---|
| Writing scripts | Monaco editor with the SDK's types, templates, `npm run scripts:check`, errors with the script's line, `game.log`, per-script timing |
| Graphs and scripts | Call Script with named, typed fields and a stored result; params that read a variable or a signal's data; signals with data |
| Script API | `game.run` (any command), `game.spawn` / `node.destroy`, `game.camera`, any key, `game.random`, `game.ui`, `findPath`, `canSee`, typed autoloads, `this.vars` |
| Scale | helper modules, script packs (`definePack`), project script tests (`elementals/testing`), guard rails |
| Plugins | `game.plugin(id)`, plugin hooks answered by scripts, settings that pick a script or a scene |
| Saving | Save Game / Load Game commands, `game.save` / `game.load`, scripts keep their state with `persist: true` |
| Camera | a Camera component on any node, Camera Follow / Pan / Zoom / Reset commands, limits of the map or a box |
| Player | the player is a scene (`project/scenes/player.json`), chosen in Game Settings |
| Scenes and maps | tiles and walls inside scenes, map scenes (a scene that is a whole map), Play for any map or scene |
| Demos | **Script Lab 2** (`demo-scripts2`) and **Camera & Player** (`demo-camera`), both reached from Pokécentre pads |

## Try it in five minutes

```bash
npm run dev
```

1. In the game, go into the Pokécentre (or start there with `?map=pokecentre`). The pads along its west wall lead to the demos: (1, 8) to
   **Script Lab 2**, (1, 6) to **Camera & Player**. You can also go straight there with `?map=demo-scripts2` or `?map=demo-camera`.
2. Every station has a sign beside it that says what it shows and how it is made. Read the sign, then try the station.
3. Add `&debug=1` to the URL to see the debug HUD (position, script logs, script errors, script timings) and `window.__game`.
4. In the editor, open the same maps from the Maps panel to see their graphs (double-click an entity's event) and the scripts on the
   **Scripts** page (sidebar).

The demos rebuild from their builders (run them with no editor open on `project/`):

```bash
npm run demo:scripts2
```

```bash
npm run demo:camera
```

Then copy them to the game:

```bash
node scripts/export-maps.mjs --write --only demo-camera --force
```

```bash
npm run assets:sync
```

(`--only demo-scripts2`, `--only flower-garden` and `--only pokecentre` the same way.)

---

## 1. Writing scripts

### The Scripts page

* **Sidebar › Scripts** lists `project/scripts/**`. A script opens in **Monaco** with the `elementals` SDK's types: completion, hover help
  and red underlines for type errors, the same errors `scripts:check` finds.
* **New script** starts from a template: Basic script, NPC behaviour, Puzzle piece, Autoload, Command pack, Plugin hooks, Helper module,
  Script pack, Script test. Every template passes `scripts:check` as it is.
* A file that has no `defineScript` default export is a **helper module**: other scripts import it (`import { tileDistance } from
  '../lib/grid.ts'`), it is never offered on a node.

### Checking, errors and logs

* `npm run scripts:check` type-checks every script and applies the guard rails: no `window`, `document`, `fetch`, `localStorage`, no `eval` /
  `Function`, no dynamic `import()`, imports only of `elementals` and files inside `project/scripts`. It is part of `npm run verify`.
  It prints `file:line:col  error CODE  message`. Warning `methods-untyped`: a method that uses `this` needs a return type
  (`ring(): number { ... }`), or TypeScript cannot type the others.
* A script error never stops the game. With `?debug=1` the HUD lists the last errors with the script's own line (`demo/elevator.ts:14:22`).
* `this.game.log('anything', value)` writes to the console and to the last lines of the debug HUD.
* The debug HUD also shows how long scripts take per frame: the total, then the three costliest (`demo/npc x12`, `1.23 (peak 12.50)`); the menu's Debug page picks what it lists.

**Test it:** open a script, type a wrong call (`this.node.flyAway()`): Monaco underlines it, `npm run scripts:check` reports it. Throw an
error in a method and run it in the game with `?debug=1`: the HUD shows it with the line.

## 2. Graphs and scripts meet

### Typed Call Script with a result

A method can declare its parameters. Call Script then shows one field per parameter, and can store what the method returns in a variable:

```ts
methods: {
  add: {
    params: [
      { key: 'a', label: 'A', kind: 'number' },
      { key: 'b', label: 'B', kind: 'number' },
    ],
    run(values): number {
      return Number(values.a ?? 0) + Number(values.b ?? 0)
    },
  },
}
```

In the graph: **Call Script** › method `add` › fields A and B › **Result** = a variable. The editor warns when the method does not exist on
the target's script (`missing-method`) or a required value is missing. Plain methods (`ring(times)`) still take a list of arguments.

### A param reads a variable or a signal's data

Next to most command fields there is a **`{}`** button: *A value*, *A variable* (`{ $var }`), or *The signal's data* (a field of the signal
that started the run, `{ $signal: 'count' }`). Example (Script Lab 2's lamp): On Signal `rang` › Set Variable `rings` = signal data `count`, Show Text with
speaker = signal data `who` and text = signal data `message`.

### Signals with data

```ts
signals: { rang: { count: 'number', who: 'text', message: 'text' } },
...
this.node.emit('rang', { count, who: 'Bell', message: 'Ding!' })
```

Listeners get it: graphs through On Signal and `{ $signal }`; scripts through `node.connect('rang', from, ({ data }) => ...)` or
`const { data } = await node.signal('rang')`. Scripts also hear the built-in signals (`body_entered`, `area_entered`, `interacted`, `spotted`,
`bumped`, `animation_finished` ...): connecting to one counts as listening, so the game sends it.

### Declared variables

```ts
vars: { visits: prop.number(0), open: prop.bool(false) },
...
this.vars.visits++
```

They become variables of the script's node: typed in the script, listed in the editor's variable pickers and on the Script card, usable by
Variable conditions and Set Variable, kept by saved games.

### Running commands from a script

`await this.game.run('showText', { speaker: 'Abacus', text: 'Hi' })` runs any command of the catalog (core, an enabled plugin's, a script's)
and resolves `true` when it completed. Missing params take the command's defaults.

**Test it (Script Lab 2):** ring the **bell** (3, 8): the **lamp** beside it answers with the count. Use the **abacus** (8, 8): it says
"the beads say 42" (Call Script add with a 2, b 40, stored in `sum`, handed to `tell`).

## 3. More of the script API

| Call | Does |
|---|---|
| `await game.spawn('demo/villager', { col, row })` | puts a copy of a scene on the map, resolves with its root `NodeRef` (null for an unknown scene) |
| `node.destroy()` | removes a node and what it holds |
| Graph: **Spawn Scene** / **Destroy Node** | the same from a graph; Spawn Scene can store the root in a Node variable |
| `game.camera.follow(node)` / `panTo(node or point, ms)` / `zoomTo(z, ms)` / `reset(ms)` / `shake` / `fade` | moves the camera for a while |
| `game.input.on(key, fn)` / `held(key)` / `direction` | any key by name, not only action / cancel |
| `game.random` | one seedable random sequence |
| `game.ui.toast(text)` / `game.ui.text(id, text, { x, y, ... })` | a toast, or a text on the screen that the script owns |
| `game.findPath(node, tile)`, `node.canSee(other)` | the steps to a tile, whether the node's Sight sees another now |
| `node.tween({ x, y }, ms, { collide: true })` | a tween that stops at walls and bodies (a tweened Platform carries its riders) |
| `game.autoload<typeof Clock>('clock')` | an autoload typed by its script: its methods and state |

**Test it (Script Lab 2):** the **summoning circle** (12, 8) summons up to three villagers around it ("Villager appears (1 of 3)") and sends
them back. The **telescope** (20, 8) pans to the Statue in the top right, zooms in and comes back.

## 4. Scale: packs, modules, tests

### Script packs

A folder of `project/scripts` with a `pack.ts` is a pack: a piece of game behaviour with its own settings and autoloads, switched on and off as
one.

```ts
export default definePack({
  name: 'Step counter',
  settings: { goal: prop.number(50) },
  autoloads: [{ name: 'steps', script: 'counter' }],
})
```

On the Scripts page the folder is marked `pack`, and its `pack.ts` shows **Enabled** and the settings as fields (saved in
`project/packs.json`). Scripts read it with `game.pack<typeof Pack>('stepcounter')?.settings.goal`. New script › **Script pack** makes one.

**Test it (Script Lab 2):** walk a few tiles, then read the **pedometer** (27, 8): "You walked 6 steps. 44 more ...". Switch the pack off on
the Scripts page, sync, reload: the pedometer says the pack is off.

### Testing project scripts

Tests of your own scripts sit beside them (`project/scripts/**/*.test.ts`) and run with `npm run scripts:test` (part of `verify`):

```ts
import { describe, expect, it, scriptTest } from 'elementals/testing'

describe('demo2/abacus', () => {
  it('adds', async () => {
    const world = await scriptTest({ nodes: [{ id: 'abacus', col: 2, row: 2, script: 'demo2/abacus' }] })
    expect(await world.call('abacus', 'add', { a: 2, b: 40 })).toBe(42)
    await world.call('abacus', 'tell', { sum: 42 })
    expect(world.texts).toEqual(['Abacus: Click, clack... the beads say 42.'])
  })
})
```

The world has `node(id)`, `player`, `call`, `press(key)`, `hold(key, frames)`, `interact(id)`, `choose(...)`, `texts`, `errors`, `logs`, `stateOf`,
`frames` / `wait` / `until`. It loads the project's scripts, autoloads, resources, packs and the synced scenes (so `game.spawn` works).
Examples: `project/scripts/demo2/demo2.test.ts`, `stepcounter/counter.test.ts`, `autoload/clock.test.ts`, `demo/switchboard.test.ts`.

## 5. Plugins and scripts

* `game.plugin('creatures')` gives what the plugin offers scripts (typed): for Creatures the party, the storage, give, heal, count. It is null
  while the plugin is off.
* A plugin declares **hooks**; scripts answer them while they run:

```ts
hooks: {
  'creatures.giveLevel'(input): number { return input.level + this.props.bonus },
  'creatures.creatureGiven'({ creature, to }): void { this.game.ui.toast(`${creature.species} went to the ${to}.`) },
},
```

  A hook is `first` (one answer decides) or `all` (everyone hears it). A plugin setting of kind `pick` lets the author choose one script (or
  scene) for a rule: Plugins › Creatures › **Level rule**.

**Test it (Script Lab 2):** talk to the **breeder** (23, 8). You get a Sproutle at level 15 (5 + the hook's bonus 10), and the toast
"sproutle (level 15) went to the party." comes from the second hook. With Creatures switched off on the Plugins page, the breeder says so.

## 6. Saved games

* Commands **Save Game** / **Load Game** (a slot name), scripts `game.save(slot)` / `game.load(slot)` / `game.hasSave(slot)`.
* A save holds the map, where the player stands, every variable, the bag, appearance changes, each plugin's data (the party) and the scripts'
  state: `persist: true` keeps `this.state`, or write `save()` / `load(data)` yourself.
* Slots are in the browser's localStorage (`elementals:save:<slot>`).

**Test it (Script Lab 2):** ring the bell twice, use the **save crystal** (16, 8) › Save, ring again, then › Load the last save: you are back
where you saved and the bell counts from 2.

## 7. The Camera component

Any node can carry a **Camera** (Properties › **Add component** › Camera). It draws nothing; it says where the game's camera looks when it follows
that node:

| Field | Meaning |
|---|---|
| Current | on: the map's camera follows this node (the first current one; without one, the player) |
| Offset | where it looks, pixels from the anchor (default 0, -24: a character's body) |
| Zoom | times the game's view (0.25 to 4) |
| Own follow lag | off: the game setting (Camera › Follow lag); on: its own lag |
| Limits | the whole map, or a box of tiles it never looks past |

Selected in the editor, a node with a Camera shows the view it would give and its box. Graphs move the camera with **Camera Follow**
(another node, gliding there), **Camera Pan** (a tile), **Camera Zoom**, **Camera Reset** (back to the map's camera or the player) and **Set Current Camera** (makes a node's Camera the current one);
scripts with `game.camera`.

Ideas: a Camera on a fixed node is a room camera; on a Patrol or Platform node an auto-scroller; on the player scene the player's own zoom and
limits.

**Test it (Camera & Player):**
* **Lookout** (top left): step on the carpet under the rock: the view widens to the whole map (the rock's Camera, zoom 0.5, not current). Step
  off: it comes back.
* **Ranger** (the fenced yard): use the **monitor** below it: the camera follows the patrolling ranger at zoom 2.5 and never leaves the yard
  (his Camera's box limit), then comes back after 3.5 s.
* **Zoom patch** (the sand square): walking onto it zooms in 2x, walking off zooms back.

## 8. The player is a scene

* **Game Settings › Player › Player scene** names the scene the player is made from; the default is `player`, the shipped
  `project/scenes/player.json` (the player sprite and a small body at the feet). Open it from the **Scenes** list in the Maps panel and edit
  it like any scene: another sprite, a Camera, a Script, an Event, things it carries.
* On every map the node with the player controller (else the root) becomes the player; the other nodes travel with it.
* Empty, or a scene the game does not have: the built-in player.

**Test it:** open the `player` scene, add a Camera with zoom 1.5 (or another sprite), save, run `npm run assets:sync`, reload the game: every
map uses it. In Camera & Player, **Your reflection** (bottom right) is an Instance of the same scene that overrides make wander and talk.

## 9. Tiles in scenes

A scene can hold **TileMaps** and a **StaticBody** with painted tiles. In a scene file their cells are offsets from the scene's origin
(`"col,row"`), so every Instance paints them where it stands, and moving the Instance moves its tiles and walls with it. **Save Branch as
Scene** turns a map branch's tiles into offsets; opening a scene in its tab shows them on the stage.

**Test it (Camera & Player):** the two **huts** (top right) are Instances of `demo/hut`: their walls block you, the door talks. In the
editor, drag one hut: its tiles and walls go along. Open `demo/hut` from the Scenes list and repaint it: both huts change.

## 10. Map scenes

A scene file with `map` (its size and the map's settings, look and variables) is a whole map:

* Map's right-click menu › **Save as Map Scene** makes a copy under `scenes/maps/` and opens it. It is edited as the map it is.
* The export makes it a game map named after the last part of its id (`demo/flower-garden` → `flower-garden`); warp pickers list it.
* Placed into another map as an Instance it is a **room**: its tiles, walls, entities and pictures come along, its terrain and plugin layers
  stay behind. Overrides change things in that copy only.

**Test it (Camera & Player):** the **flower garden** (bottom left) is the map scene `demo/flower-garden` placed as a room; the gardener talks
there. The pad beside it goes to the same scene played as its own map (`flower-garden`); its gate brings you back. In the room copy the gate is
switched off by an override (its Event removed): standing on it does nothing.

## 11. Play

The **Play** button in the editor's top toolbar plays what the tab shows:

* a map: exports it and opens the game with `?map=<id>`;
* a scene: saves it, syncs, and opens `?scene=<id>`: a plain scene stands in the middle of a blank 20 x 15 stage with the player two tiles
  below it, a map scene plays on itself.

The game needs its dev server (`npm run dev` starts both). The Electron editor opens the page in your browser. The asset sync writes the play
maps (`game/public/data/scene-maps/`).

**Test it:** open the scene `demo/hut` and press Play (or open `?scene=demo/hut`): the hut stands on the stage with you below it.

---

## A walkthrough to check everything by hand

Start `npm run dev`, open the game with `?map=pokecentre&debug=1`.

**Script Lab 2** (pad at (1, 8)):

- [ ] Bell → the lamp says "Bell: The bell has rung 1 time." (signals with data, param sources)
- [ ] Abacus → "the beads say 42" (typed Call Script, result in a variable, `game.run`)
- [ ] Summoning circle → Summon three times (the third says "3 of 3", a fourth is refused), Send them back
- [ ] Save crystal → Save; ring the bell; Load → the bell's count is the saved one
- [ ] Telescope → the camera pans to the Statue, zooms, comes back
- [ ] Breeder → a level 15 Sproutle and a toast (plugin hooks, `game.plugin`)
- [ ] Pedometer → the steps you walked and how many are left (script pack)
- [ ] Way out (bottom) → back to the Pokécentre

**Camera & Player** (pad at (1, 6)):

- [ ] Lookout step → the whole map; off the step → back
- [ ] Monitor → follows the ranger inside his yard, then back
- [ ] Zoom patch → 2x in, 2x out
- [ ] Hut doors talk, hut walls block
- [ ] Garden room: gardener talks; its gate does nothing
- [ ] Garden pad → the Flower Garden map; its gate → back beside the pad
- [ ] Your reflection wanders and talks
- [ ] Way out (bottom) → back to the Pokécentre

**Editor** (best on a copy: `cp -R project /tmp/project-copy`, then the harness in `docs/editor-harness.md`):

- [ ] Camera & Player draws its huts and garden room from their scenes; selecting the Ranger shows his camera's view and box
- [ ] Play on a map opens `?map=`; Play on a scene tab opens `?scene=`
- [ ] Right-click a map › Save as Map Scene → a `maps/<name>` tab, full size
- [ ] Scripts page: Monaco completion and underlines; New script lists the templates; the `stepcounter` pack shows Enabled and Goal
- [ ] A command field's `{}` button offers A value / A variable / The signal's data
- [ ] Game Settings › Player scene lists the scenes

## Automated tests

```bash
npm run verify
```

It runs typecheck, lint, `scripts:check`, the project script tests and every test suite. It passed on 2026-11-29 with editor 3024, game
786, scripts 219 and project script tests 13. Where the new features are tested:

| Feature | Tests |
|---|---|
| Script runtime, signals, vars, tween, timings, lines | `game/src/scripting/{ScriptHost,signals,scriptVars,tween,timings,scriptLines,scriptApi}.test.ts` |
| Plugins and hooks | `game/src/scripting/pluginHooks.test.ts`, `game/src/plugins/creatures/creatures.test.ts` |
| Saved games | `game/src/core/saveGame.test.ts` |
| Param sources | `game/src/events/paramSources.test.ts`, `editor/src/lib/engine.paramSources.shared.test.ts`, `ParamForm.test.tsx` |
| Spawning scenes | `game/src/world/sceneSpawner.test.ts` |
| Camera | `game/src/world/CameraController.test.ts`, `game/src/events/camera.test.ts`, `editor/src/lib/camera.shared.test.ts` |
| Player scene | `game/src/world/playerScene.test.ts`, `editor/src/lib/playerScene.shared.test.ts` |
| Tiles in scenes, map scenes, Play | `editor/src/lib/{sceneCells,mapScene}.shared.test.ts`, `mapExport.instances.shared.test.ts`, `game/src/world/startMap.test.ts`, `editor/src/lib/playGame.test.ts`, `scripts/lib/{maps,assets}.test.mjs` |
| Packs, script metadata, editor pages | `editor/src/lib/scriptPacks.shared.test.ts`, `editor/src/lib/scriptVars.test.ts`, `ScriptsPage.test.tsx`, `editor/src/scripts/scripts.test.tsx` |
| Project script tests (the rig itself) | `game/src/test/projectTesting.test.ts` |
| The demo scripts | `project/scripts/demo2/demo2.test.ts`, `project/scripts/stepcounter/counter.test.ts`, `game/src/scripting/demoScripts.test.ts` |
| Dialogue long words | `game/src/components/dialogueText.test.ts` |

One file at a time: `cd game && npx vitest run src/world/CameraController.test.ts` (same in `editor/`), `npm run scripts:test` for the project's
own tests.

## Known limits

The ones worth knowing are in `docs/future-issues.md` ("Scripts (phase 4)", "Maps and scenes (scripting v2)"). The main ones:

* Spawned scenes bring their entities only (not their sprites or tiles), and are not part of a saved game.
* An Instance's tiles are painted in its scene, not on the map, and do not turn with a rotated Instance.
* A map scene placed as a room keeps its own warps and leaves its map variables, look and settings behind.
* Param sources work in commands, not yet in conditions or event node params; the graph's Emit Signal sends no data.
