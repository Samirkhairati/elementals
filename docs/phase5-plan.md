# Phase 5: visual scripting data

> The demo maps named here were merged into one map per kind of feature later: docs/demo-maps.md says where each part is now.

The work asked for on 2026-11-29: phase 5 of `docs/scenes-and-scripting-plan.md` (GitHub issue #56). Scripting v2 already did the
first part (E1 param sources `{ $var }` / `{ $signal }`, E2 Call Script stores its result, `docs/scripting-v2-plan.md`). This file is
the checklist; items are ticked as they land (commit hash after the item).

Status legend: `[ ]` open, `[x]` done, `[~]` partly (what is missing is said).

Fixes found on the way: Set Variable's value check compared lists and positions by identity and named every wrong value "text"
(33db002, `FieldDef.hiddenWhen` hides the value of Clear / Toggle / Advance); the Electron common event store dropped `params` /
`returns` (997353a); the Flags page's editor context had no `getCharacter`, so its common event editor crashed in a project with
sprites (99e07a1, older than phase 5).

## The model in one paragraph

Flow wires stay what they are (`out: { port: nodeId }`, one cursor). **Data wires are param sources**: a param holds
`{ $pin: '<nodeId>', out?: '<pin>' }` and takes the value of that node's output pin when the command runs, exactly like
`{ $var }` (shared/engine/paramSources.ts resolves it, the editor draws a wire for it). **Data nodes** are catalog entries with
`data: true`: no flow ports, typed **output pins** (`outputs`), params as inputs (which take wires themselves); the game evaluates
one when a param pulls from it (pure, lazy, every pull; shared/engine/dataNodes.ts). **Flow nodes may have output pins too**
(Call Common Event's result, Call Script's result, For Each's item / index, Spawn Scene's root): the interpreter keeps the last
outputs of each node of the running graph. No schema bump: the new param shape and node types are additive, old data means the
same.

## A. Variable types

* [x] A1 `position` (`{ x, y }` in tiles, fractional for a node off the grid) and `list` (an array of plain values / positions)
  variable types: `VarValue` widened, `coerceVarValue` / `defaultVarValue` / `sameVarValue`, node and map scope (game scope stays the
  database's bool / number / text / stage), declared on nodes and maps, saved in snapshots; Set Variable ops for lists (push,
  remove at, clear, set) and positions (set); the editor's pickers and declarations know them. (1259c33)
* [x] A2 Fields can bind a position (the `position` field of Warp, Spawn Scene, Camera Pan: `{ $var }` / `{ $pin }` stored on
  the field's key, resolved into x / y in tiles) and a node (`target` fields: a Node value becomes `{ entity: id }`). (512d88b)

## B. Data nodes and pins

* [x] B1 `{ $pin: nodeId, out? }` param source: `paramSourceOf`, `resolveParamSources` (reader `pin`), `paramSourcesIn`,
  summaries, `dataEdgesOf(graph)` (for the canvas and validation), validation (pin of a missing node, of a node without that output,
  a data cycle, a pin into an event node's params). (512d88b)
* [x] B2 Data node catalog (category `data`, `data: true`, `outputs`): values (Number, Text, On / Off, Position), Get Variable, Math
  (+ − × ÷ mod min max, power), Round / Abs (unary math), Compare (== != < <= > >=), Logic (and, or, not), Random (integer or
  fraction in a range, pick from a list), Position of a node, Make / Split Position, Distance (between two positions / nodes, in
  tiles), Format Text (`{a}` `{b}` placeholders), List Length / List Item / List Contains, Group Count, Function Input. Pure
  evaluation in `shared/engine/dataNodes.ts` with an env the game provides (variables, node positions, groups, random, inputs). (512d88b)
* [x] B3 Game: the interpreter resolves `$pin` through the run's frame (node outputs, function inputs), with a depth guard; flow
  handlers set outputs through `rt.output(values)`. (512d88b)
* [x] B4 Editor: data nodes on the canvas (compact cards, typed output handles on the right, coloured by type), an input handle per
  bindable param on every node (left, below the flow input), dragging output → param makes the wire (stores `$pin`), data wires
  drawn dashed in the type's colour, deleting a wire / node clears the params that read it, palette category Data; the param form
  shows a wired field as a picker of the graph's outputs ("A wire" in its {} menu; "A value" unwires it); Get Variable / value nodes edit inline in the form like any node. (a001cdd, 9b68878)

## C. Functions

* [x] C1 A common event may declare **parameters** (`params: [{ name, type }]`) and a **return type** (`returns`); its Start node
  reads "On Called" and shows the parameters as output pins; the **Function Input** data node reads one; the **Return** flow node ends
  the function with a value. (512d88b)
* [x] C2 Call Common Event gets a field per declared parameter (`args`, each bindable) and **Store the result in** (`result`, a
  variable); its output pin `result` gives the returned value to later nodes. Validation: unknown / missing arguments, Return in a
  state's graph. (512d88b)
* [x] C3 Editor: the common event dialog edits parameters and the return type. (a001cdd, 997353a)

## D. Flow

* [x] D1 **For Each** (in a group: every node of a group on the map; or the items of a list variable / pin): port `body` runs once
  per item (to where its wires end), then `done`; output pins `item` (a Node or the list's value) and `index`. (512d88b)
* [x] D2 **Repeat** N times: `body` / `done`, output `index`. (512d88b)
* [x] D3 **Sequence**: ports `then 1..N` run one after the other (each to its end), N set in the node (2-6). (512d88b)
* [x] D4 **Parallel**: branches `1..N` run at the same time; `done` follows when all have ended. (512d88b)
* [x] D5 Validation: a body / branch that wires back into its own loop node, a For Each over nothing. (512d88b)

## E. Graph debugger

* [x] E1 Game: `GraphDebugger` (game/src/events/debugger.ts): every run reports the node it is on (several for Parallel),
  breakpoints by node id pause that run before the node (Continue / Step), a throttled snapshot (running nodes, recently run
  ones, the paused node with the run's owner) goes to a sink; `window.__game.debugger` in `?debug=1`. (a0fa868)
* [x] E2 Relay: a plugin of the game's Vite dev server (`game/vite-plugin-debug-relay.ts`): the game sends snapshots over the HMR
  socket, editors listen on `GET /__debug/stream` (server-sent events), send breakpoints / continue / step with `POST
  /__debug/command`; the last breakpoints are kept for a game that starts later. (a0fa868)
* [x] E3 Editor: the event editor's debug bar (connect to the game, running / paused state, Continue, Step), the running node
  highlighted (green ring, recently run ones fade), breakpoints toggled with F9 or the node menu (red dot; kept per project in local
  storage, not in the map), the paused node in amber; works for state graphs and common events. (a001cdd, 02832af, 9b68878)

## F. Demo, docs, report

* [x] F1 Demo map **Data Lab** (`demo-data`, `npm run demo:data`, a Pokécentre pad at (11, 6)): a station per feature with a sign
  saying how it is made. (a2d33ff)
* [x] F2 Docs: event-graph-spec (data pins, data nodes, functions, flow nodes, debugger), game-runtime (debugger, relay),
  CLAUDE.md, scenes-and-scripting-plan Phase 5 status, future issues.
* [x] F3 `docs/phase5-report.md`.
