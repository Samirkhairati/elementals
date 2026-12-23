# Phase 5 report: visual scripting data

> The demo maps named here were merged into one map per kind of feature later: docs/demo-maps.md says where each part is now.

Phase 5 of `docs/scenes-and-scripting-plan.md` (GitHub issue #56), done on 2026-11-29 on the branch
`claude/phase5-visual-scripting-01437a`. The checklist with a commit per item is `docs/phase5-plan.md`; the reference is
`docs/event-graph-spec.md` §5.3a-e and §7 and `docs/game-runtime.md` "Data wires, flow nodes, functions" and "Graph debugger".

## What was built

| Piece | Where | Commit |
|---|---|---|
| Position and list variables (Node and Map scope), Set Variable ops for them, scripts see `Point` / arrays | `shared/engine/variables.ts`, `commands.ts`, `game/src/events/commands/variables.ts` | 1259c33 |
| Data wires (`{ $pin, out? }` param source), data nodes, functions, For Each / Repeat / Sequence / Parallel, validation | `shared/engine/paramSources.ts`, `dataNodes.ts`, `graph.ts`, `common.ts`, `game/src/events/EventInterpreter.ts` | 512d88b |
| The graph debugger in the game and the dev server relay | `game/src/events/debugger.ts`, `debugLink.ts`, `game/vite-plugin-debug-relay.ts` | a0fa868 |
| Editor: typed pins and dashed data wires on the canvas, a wire as a param source, function parameters in the common event dialog, debugger marks on nodes | `editor/src/components/editor/events/{GraphCanvas,GraphNodeView,graphModel,ParamSource,EventEditor}.tsx` | a001cdd |
| Editor: the debug bar (Continue / Step, breakpoints with F9 or the node menu) | `editor/src/lib/graphDebug.ts`, `events/DebugBar.tsx` | 02832af, 9b68878 |
| The Data Lab demo | `scripts/demos/data.mjs`, `project/maps/demo-data.json`, `project/common/datalab-tip.json` | a2d33ff |

No schema bump: the new param shape and the new node types are additive, old maps mean what they meant.

## How to use it

* **A wire into a param.** Drag from a node's coloured output pin (right side) onto a param's input pin (left side, below the
  flow input), or open the param's `{}` menu in the form and pick **A wire (another node's output)**, then the output. Dropping a
  drag from an input onto empty canvas opens the palette with data nodes only. Wires are dashed in the type's colour (number sky,
  text amber, on/off rose, position green, node violet, list orange, any grey); a wire into a param of the wrong type is refused.
  **A value** in the `{}` menu, or deleting the wire, puts the param back to its default.
* **Data nodes** are in the palette's **Data** category: values, Get Variable, Math, Round, Compare, Logic, Random, Node Position,
  Make / Split Position, Distance, Format Text, List Length / Item / Contains, Group Nodes, Function Input. They have no flow
  ports; they are worked out each time something reads them (a Random read twice gives two numbers: store it in a variable first).
* **Position and list variables**: declare them on a Node or the map (Properties › Variables) with the types Position or List;
  Set Variable sets / adds positions and sets / pushes / removes / clears lists.
* **Functions**: in a common event's dialog add parameters (name + type) and a return type. The Start node then reads **On
  Called** with a pin per parameter; **Return** ends it with a value. Call Common Event shows a field per parameter (each can take
  a wire or a variable) and **Store the result in**, and its `result` pin gives the value to later nodes.
* **Flow nodes**: For Each (the nodes of a group, or a list), Repeat N times, Sequence (outputs one after another), Parallel
  (branches at once, Done when all have ended).
* **Debugger**: run the game's dev server and open an event in the editor. The bar at the top right of the canvas says whether
  the game is reached and how many runs it has; the running node has a green ring, the ones just passed glow for a moment. F9 (or
  the node's menu) sets a red breakpoint dot; when a run reaches it the node turns amber, the bar says "Paused at ...", and
  **Continue** / **Step** go on. Breakpoints are kept in the editor's local storage, not in the map. From the console:
  `window.__game.debugger` (with `?debug=1`).

## The Data Lab, station by station

Reached from the Pokécentre pad "To the Data Lab" at (11, 6) (or `?map=demo-data`). Each station has a sign two rows below it.
All of these were played in the game; the results are what was seen.

| Station | Tile | What it shows | Seen |
|---|---|---|---|
| Calculator | (3, 6) | Number values, Math, Round, Format Text wired into Show Text | "7 + 5 = 12", then "7 / 5 = 1.4, rounded 1" |
| Dice | (7, 6) | Random into a variable, Compare, Format Text | e.g. "You rolled 4. Four or more: true." and a bubble |
| Surveyor | (11, 6) | Node Position, Distance (in a line and in steps), a position variable | the two positions, "1 tile / 1 step" when beside it |
| Collector | (15, 6) | A list variable: push, List Length, List Contains, clear | "a coin, a berry", 2 things, contains true; then "The bag is empty again." |
| Lamp lever | (21, 6) | For Each over the group `lamps` (the three lamps at (19/21/23, 3)) | each lamp answers, then "All 3 lamps answered" |
| Drum | (4, 12) | Repeat 3 with its index | "Boom 1", "Boom 2", "Boom 3", then quiet |
| Metronome | (8, 12) | Sequence: outputs in order | the lines in the order of the outputs |
| Gong | (13, 12) | Parallel: the two singers at (10, 12) and (11, 12) sing at once, Done after both | a1 and b1 together, then a2, then "Done" |
| Merchant | (18, 12) | The function `datalab-tip` (price, percent → number) with arguments and a result | "A 15% tip on 80 coins is 12 coins. My variable "tip" says 12." |
| Debug post | (23, 12) | A graph to set a breakpoint on | with a breakpoint on its Show Text the run held, the editor showed "Paused at Show Text", Continue went on |

In the editor (browser harness against a copy of `project/`): the Data Lab's wires draw dashed in their colours, the form's wire
picker lists the graph's outputs, dragging a wire works and Undo takes it back, F9 set a breakpoint that reached the game, the
paused node showed amber and the editor's Continue released the run, and the `datalab-tip` dialog shows its parameters, the
return type and the On Called pins with no problems listed.

## Tests

| File | Covers |
|---|---|
| `editor/src/lib/engine.dataWires.shared.test.ts` | `$pin` sources, `dataEdgesOf`, data node evaluation, pin types, validation codes, Set Variable list / position checks |
| `editor/src/lib/engine.paramSources.shared.test.ts`, `engine.commands.shared.test.ts` | pin sources beside `$var` / `$signal`; the new catalog entries |
| `game/src/events/dataGraph.test.ts` | the interpreter: wires, flow node outputs, functions and Return, For Each / Repeat / Sequence / Parallel |
| `game/src/events/variables.test.ts`, `variableTypes.test.ts` | position and list variables, Set Variable ops |
| `game/src/events/debugger.test.ts` | runs and snapshots, breakpoints holding a run, Continue / Step, the link |
| `editor/src/components/editor/events/graphModel.test.ts` | `wireData` / `unwireData` / `removeWire`, refused wires and cycles |
| `editor/src/components/editor/events/GraphCanvas.test.tsx` | data pins and wires drawn, debugger marks, the breakpoint toggle |
| `editor/src/components/editor/events/ParamForm.test.tsx` | the new field kinds have controls; targets take a `{}` source now |
| `editor/src/lib/graphDebug.test.ts` | snapshot parsing, the per-graph view, breakpoints, the store and its reconnect wait |
| `editor/electron/ipc/commonStore.test.ts` | the store keeps a function's `params` / `returns` |

`npm run verify` is green on the last commit.

## Fixes found on the way

* Set Variable's value check compared lists and positions by identity and called every wrong value "text"; Clear / Toggle /
  Advance showed a value field they ignore (33db002, new `FieldDef.hiddenWhen`).
* The Electron common event store dropped `params` / `returns` on save (997353a).
* The Flags page's editor context had no `getCharacter`, so its common event editor crashed once the project had sprites (99e07a1;
  older than phase 5).
* The debug bar overlapped the canvas toolbar and the EventSource retried every few seconds while the game was down; Show Text
  with a wired text summarised as "(empty)" (9b68878).

## Not done / known limits

Listed in `docs/future-issues.md` "Visual scripting data (phase 5)": End inside a Parallel branch ends that branch only and there
is no race mode or Break node; position and list variables are not in game scope; data nodes are recomputed on every read; a wire
from a flow node that has not run yet gives the default without a warning; a breakpoint holds one run, ids are not scoped per graph,
the debugger needs the dev server and shows no values yet; two editor windows each send their breakpoints.
