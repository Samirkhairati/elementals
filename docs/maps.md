# Maps

How a map gets from the editor into the game, and how to keep the two in sync.

## Formats and who owns what

| Format | Where | Written by | Read by |
| --- | --- | --- | --- |
| **Level** (a scene file with `level`: the map's node tree under one root, its size, settings, look and variables; see "Scenes and instances") | `project/scenes/maps/**/*.json` (folders allowed) | the editor (New Map, Convert maps to scenes), the demo builders | the editor, `scripts/export-maps.mjs`, `assets:sync` |
| **Editor map** (own JSON: a tree of `nodes` since schema 6; before that `layers[].data` keyed by tile index and `entities`): the older form of a level, read until it is converted | `project/maps/**/*.json` (folders allowed) | the editor (Electron) | the editor, `scripts/export-maps.mjs` |
| **Tiled map** (Tiled 1.10 JSON with a non-standard top-level `entities` array) | `game/public/data/maps/<name>.json` | right-click a map > **Export to Game** (writes it straight there), or `npm run maps:export` | the game (`MapParser`) |
| **Tilesets** (`*.png`, optional sibling `*.json` with a display `name`) | `project/tilesets/**` | the editor | the editor and the script (image size comes from the PNG header) |

The game never reads `project/`; the committed copies in `game/public/data/maps` are what ships.
Editing a map in the editor does **not** update the game by itself.

## One converter

`shared/` is the single implementation, used by both runtimes:

- `shared/mapExport.ts` - `convertEditorMapToTiled(map, tilesets)` and `serializeTiledMap` (2-space JSON, no trailing newline).
  The map is migrated first (`migrateMap`, so a schema 5 map and a schema 6 map export the same file) and the output carries the
  current `schemaVersion` (10). It walks the node tree (see "Map format, schema 10", "schema 9" and "schema 8").
- `shared/mapSchema.ts` - `validateEditorMap` (schema 6 `nodes`, or the older `layers`; also validates entities/events via `shared/engine`) and `validateTiledMap` (hand-written, no dependencies).
- `shared/sceneTree.ts` - the node types and the pure tree operations; `shared/sceneTreeMigrate.ts` - schema 5 <-> 6 and 6 -> 7 (`typedNodes`); `shared/sceneEntity.ts` - entity node <-> component bag; `shared/sceneLayers.ts` - the layers a tree draws as.
- `shared/png.ts` - `readPngSize`. `shared/mapTypes.ts` - types only.

The editor imports it from `src/hooks/useExportMap.ts` (relative path, no extension); Node imports it with explicit `.ts`
paths (type stripping). Keep the files free of enums, namespaces, parameter properties and DOM/Node imports.
**Export to Game** (a map's context menu in the Scenes list) validates the editor map and the converted map, then writes `game/public/data/maps/<id>.json` atomically with no dialog (`export-map-to-game` channel, `mapStore.exportMapToGame`; the id is the editor file name slugified, see below). It refuses to write (notice with the first errors) when either is invalid. **Export as File…** is the old save dialog. Run against a project copy (`ELEMENTALS_PROJECT_DIR`), the game folder is the one *beside that copy*, so the real game is never touched. Export to Game also runs the asset sync (what `npm run assets:sync` does: pictures, tilesets, sprites and manifests are copied into `game/public`, `electron/ipc/gameAssets.ts`), so the pictures and tilesets a map uses reach the game with it, and the notice says how many files were copied. It needs the repo's `scripts/lib/assets.mjs` next to the project; for a project copy (the harness) or a packaged editor it is skipped, the notice says so, and you run `npm run assets:sync` yourself. A failed sync never fails the export. `npm run dev` also syncs at start.

## Map format, schema 10: event nodes, Areas detect, groups

Schema 10 keeps the schema 9 tree and changes what is inside an entity's Event and how its nodes are read
(docs/scenes-and-scripting-plan.md phase 1, engine-design.md §1 and §3):

* **Event nodes start a state's graph** (On Interact, On Enter, ..., On Signal; `shared/engine/eventNodes.ts`). The state loses
  `trigger`, `blocks`, `range`, `mustFace`, `lineOfSight`, `interval`, `priority`, `repeat`, `faceOnInteract`, `signal`, `signalFrom`:
  they are the params of the event node that replaced the graph's `start` (same id and place, `triggerToEventNode`). Common
  events keep their `start`.
* **Areas detect, StaticBodies only block.** An Area node is read as the `Area` component (`componentsOfEntity` no longer returns
  a non-solid Collider for it). Migration gives an entity whose events are about places an Area (its body's shape, or one tile)
  and turns a solid `playerEnter` into On Enter + On Bump, so old maps keep working.
* **Groups replace the Tag**: a node's `groups` (string list, Godot's groups); a Tag's value becomes a group.
* Migration is `migrateEntity` per entity, run by `migrateMap` for older maps (pure, idempotent; nothing is written back until the
  author edits). The game also migrates exported entities on spawn, so game maps exported before schema 10 still play.

## Map format, schema 9: z is relative to the parent

Schema 9 keeps the schema 8 tree and makes **z add up down the tree**, like Godot's `z_index` (relative by default): a
Node's or TileMap's z is added to the z of every Node above it (`effectiveZ` in `shared/sceneTree.ts`), so a whole branch
moves up or down by changing the z of the Node it sits in, and the children's z only orders things inside it. The
exporter writes that sum as the layer's `z` (the game is unchanged). Before, the nearest z replaced the ones above it
(sprites took the nearest Node z, a TileMap only its own), so a Node's z did nothing to children that had their own:
`dam` z 31 holding `wall` z 25 drew at 25, under decorations at 30.

* Not part of it: a **Sprite's** own z (it only orders the sprites of its run), the **StaticBody** (never drawn), an
  entity's Transform `depth` and the map's `playerZ` (both absolute, compared with the layer sums).
* **Migration** (`relativeZ` in `shared/sceneTreeMigrate.ts`, run by `migrateMap` only for maps older than 9): every z
  becomes its difference from the nearest z above it, and a TileMap-like layer without z inside a Node with one gets
  minus that z, so every layer keeps the depth it had (`dam` 31 / `wall` 25 becomes 31 / -6). Nothing is written back
  until the author edits the map.
* The Scene panel's z badge shows the node's own z; its tooltip and the Properties panel's Z-index info say where it
  draws in all. Moving a node into another Node keeps its own z, so it draws relative to the new parent (as in Godot).
* Prefabs keep their trees as saved (their z is relative to the Node they are placed in). `project/prefabs.json` had no
  nested z when this changed, so it has no version of its own.

## Map format, schema 13: the map's look is a node

The map's look was a field of the map (`look`, a level's `level.look`). Since schema 13 it is a **Look node** at the top level of the tree (one
at most), like the Look of a Node, and **where a Look stands counts**: it colours what lies above it in the Scene panel and leaves what is
below it alone (docs/looks.md "What a Look reaches"). On load the old field becomes a Look at the bottom of the list, and the Looks of Nodes
go to the bottom of theirs (`looksToBack`), so an old map looks as it did. The exported file still has the map property `look`; tile layers,
picture groups and entities below the Look carry `mapLook: false`.

## Map format, schema 12: component-like nodes leave the tree

Schema 12 keeps the tree but only what draws or has a shape stays a node. An entity's **Movement** (the controller is the
node type of schema 11: Wander, PlayerController, Mover, Patrol, Follow, Platform), **Sight** and **Event** are now its own
`components` (`components.Movement = { controller: 'wander' | 'player' | 'none' | 'patrol' | 'follow' | 'platform', ...props }`),
and **YSort** is `ySort: true` on a Node or entity (a hidden YSort migrates to no field). Sprite, Collider and Area are still
child nodes (AnimatedSprite, StaticBody, Area with CollisionShapes). `typedNodes` (`componentNodesToFields`) migrates old maps,
prefabs and pasted trees; the exported file is the same as before apart from `schemaVersion`. Details in
docs/node-tree-plan.md, "Schema 12".

## Map format, schema 8: YSort is a child node

*(Superseded by schema 12: a `ySort: true` field of the Node.)* Schema 8 keeps the schema 7 tree and makes **YSort a child node** a Node holds (at most one, like its Look) instead of a
container: while it is shown, everything in that Node draws y-sorted; hidden, it does not. Old YSort containers and
y-sorted branches become Nodes with a YSort child (`<id>:ysort`); a y-sorted lone sprite is wrapped in a Node holding it and
its YSort (`typedNodes`). The export does not change. Details in docs/node-tree-plan.md, "Schema 8".

## Map format, schema 7: Godot-style nodes

Schema 7 keeps the schema 6 tree (below) and makes everything in it a node (full table in docs/node-tree-plan.md, "Schema 7"):

* **No image layers.** Sprites (`picture`) sit in a **Node** (`group`; with `ySort` everything below it is
  y-sorted), never at the root and never inside another sprite. A run of neighbouring sprites of one host exports as one
  `kind=image` objectgroup named after that host (`shared/sceneLayers.ts`), so the game reads them as it read image layers. A
  Node without a z or Look of its own inside a Node that holds sprites stays in that run (as a picture group did).
* **Looks are nodes**: a `look` child of a TileMap, Sprite, Node (one per node) holds what the `look` field held.
* **Entities hold their components as nodes**: AnimatedSprite (Sprite), StaticBody with a CollisionShape (Collider),
  Area with a CollisionShape (where the entity detects others: the `Area` component; until schema 10 a lone Area read as a
  non-solid Collider); until schema 12 also one movement node (Wander / PlayerController / Mover = Movement), Sight and
  Event (now `components.Movement` / `Sight` / `Event`). `Transform` stays in the entity's `components` (until schema 10
  also `Tag`, now the node's `groups`).
* **Lock** always freezes; a Node picked and dragged as one has `pickAsOne`.
* Migration from schema 6 is `typedNodes` (pure, idempotent): image layer -> Node, sorted branch -> YSort (a Node when
  something below opts out, its sorting children YSorts), sorted lone picture -> wrapped in a YSort, `look` -> Look child, locked
  picture group -> `pickAsOne`, component bag -> component nodes. The export does not change.

## Map format, schema 6: one tree of nodes

A map file (`schemaVersion: 6`) has `nodes`, the children of the map root, instead of `layers`, `entities`, `entityFolders`
and `entitiesIndex`. The map itself keeps `name`, size, `pixelWidth` / `pixelHeight` and `settings` (until schema 13 also `look`). The model lives in
`shared/sceneTree.ts` (pure) and is described in docs/node-tree-plan.md ("Implementation decisions").

* Every node has `id`, `type`, `name`, `visible?` (absent = shown) and `locked?`. Containers (`group`, `image`, `collision`) also
  have `children` and `collapsed?` (list state). **Children are in draw order**: the first child draws first, at the back; the
  panel lists them last-first, so the top row is drawn on top.
* Types: `group` (`ySort?`), `tile` (`data`, `z?`, `look?`), `image` (`z?`, `ySort?`, `look?`; holds `picture` and `group`), `picture`
  (today's picture fields), `collision` (`data`, `z?`; holds `collisionTiles` and `collisionShape`), `collisionTiles`, `collisionShape`
  (`points`, `closed`), `terrain`, `pluginLayer` (a plugin's painted layer, with its `kind`: the Creatures plugin's Encounters; an old `encounters` node is read back as one), `objects` (`data`, `z?`) and `entity` (`x`, `y`, `components`, the node id is the
  entity id). A collision layer's cells are its `data`; a cell's `group` is the id of a `collisionTiles` child (none or unknown =
  the first one).
* **Placement** (`canHold`): the root and groups outside image and collision layers hold everything but `picture`,
  `collisionTiles` and `collisionShape`; an image layer (and the groups below it) holds `picture` and `group`; a collision layer
  holds the two collision item types; leaves hold nothing; a map has at most one `terrain` node and one `pluginLayer` of each kind.
* **Inherited**: a node is hidden or locked when any ancestor is; y-sort is the nearest value set (picture, groups, image layer,
  groups above), off when none; opacity multiplies down (`isVisible`, `isLocked`, `effectiveYSort`, `effectiveOpacity`).

**Migration** (`migrateToNodeTree`, run by `migrateMap`; pure, idempotent, deterministic ids; the editor, the exporter and the
scripts all call it, nothing is written back until the author edits). From schema 5 and older:

* layers (top first) become root nodes in draw order (reversed); a `folder` becomes a group holding its `folderId` layers (a hidden
  folder with a shown layer in it becomes a shown group: the layer's own eye is what the canvas always honoured);
* an image layer's `images` become `picture` children in draw order (`z`, then array order) and its `groups` become groups: each sits where
  its first picture is, empty ones go to the front; `locked` and `ySort` of a picture group carry over;
* a collision layer's `tileGroups` and `shapes` become children (old `polygons` layers become collision layers first);
* all entities go into one group named "Entities" (id `ENTITIES_GROUP_ID`), placed so that `entitiesIndex` layers are above it (missing = on top;
  an index inside a folder puts it just below that folder); entity folders become groups inside it (`expanded: false` = collapsed), each
  where its first entity is, empty ones first; the editor-only entity field `folder` is dropped. The group exists even without entities;
* ids are the old ids; one that is already taken (two collision layers that each have a tiles item "tiles") gets a new deterministic id
  and the cells follow.

The exporter writes the same Tiled file as before the tree (a golden test, `shared/fixtures/golden-export`, compares the output of the
schema 5 exporter with the tree exporter for the project's maps and synthetic ones covering folders, picture groups, y-sort, looks,
entities and collision): the only differences are the stamped `schemaVersion` (5 -> 6) and the dropped entity field `folder`. Layers
are written in list order (top first), each with what its ancestors pass down (a hidden group hides its layers; y-sort is resolved per
picture). Pictures keep their draw order: sorted by `z`, ties in tree order. Two things can change an export when a schema 5 map is
migrated: pictures of equal `z` that a group pulls apart (a group's pictures sit together), and entities that interleave with entity
folders (an entity folder's entities sit together in the `entities` array).

**The editor works on the tree**: it loads every map through `migrateLoadedMap` (= `migrateMap`), so an older file becomes schema 6
in memory, and the first edit saves it as schema 6 (`nodes` only). The exporter, `validateEditorMap`, the reference scans
(`shared/engine/references.ts`), the Database tables (`nodesOfMap`, `entitiesOfMap`) and `scripts/lib/assets.mjs` read either schema.

## Looks

The map, tile and image layers and pictures can carry a `look` (colour grading per profile), exported as a Tiled string
property `look` (JSON); see docs/looks.md.

## Layer folders

*(Schema 5 and older; in schema 6 a folder is a `group` node, see above.)* A layer of type `folder` grouped tile and image layers in the old layer list: the layers it held followed it in `layers[]` and carried `folderId`; the folder had `collapsed` for its open/closed state. Folders were editor-only: the exporter leaves them out (the held layers export as normal layers, in list order) and `validateEditorMap` only warns about a `folderId` that points at no folder or sits on a layer kind that cannot be held. Groups (schema 6) export the same way: they draw nothing themselves and pass their visibility and y-sort down.

## Image layers

*(In schema 7 an image layer is a Node holding Sprites, see "Map format, schema 7"; what follows about pictures, crops, the Graphics panel (once the Images panel) and the game still holds, with "image layer" read as the sprites' Node.)* An editor layer of type `image` holds freely placed pictures (`picture` children, in schema 5 `images[]`: `assetId` for a sprite or `graphicId` for a picture from the graphics library, never both; pixel `x`/`y` = the sprite anchor, optional `z`, `scale`, `flipX`, `opacity`)
instead of tile cells. In the editor they are drawn in layer `z` order (equal `z` keeps the list order) and placed with or without grid snapping. Snapping puts the picture's edges on the grid: on each axis the edge nearest to a line (left or right, top or bottom) moves onto it, using the size the game draws (`round(w * scale)`), so a picture two tiles wide is not half a tile off. The grid is the 32 px tile grid unless changed with a right-click on the grid snapping button (size X/Y and offset X/Y, an editor preference shared by every map; drawn as dashed yellow lines when it differs from the tile grid). Holding Shift while placing or dragging a picture locks it to one axis (guide lines along its edges): a drag stays in the row or column it started from, and while placing, once a picture has been placed the next Shift-locked one lines up with it (before that, the lock starts where Shift went down); **Place multiple** (menu of a right-clicked picture, the Graphics panel, or Ctrl/Cmd+Shift+D) keeps placing copies of a picture with the same crop, scale, flips and opacity; pictures (and entities) can be placed and dragged past the map's edge (they are never clamped to it); a one-tile picture lands exactly where an entity does (`snapImageAnchor`).
The converter writes them as a Tiled `objectgroup` with the layer property `kind = image` (and `z` when set); each image is an object with type `image`,
`x`/`y` and the property `sprite` (asset id) or `graphic` (graphic id) plus `cropX`/`cropY`/`cropW`/`cropH`, `z`, `scale`, `flipX`, `opacity` when set, sorted by draw order. The object's `name` is the item's `name` (its picture id when it has none).
A Sprite's `rotation` (degrees, clockwise) is the object's Tiled `rotation`, and its origin (`originX` / `originY`, the point of the picture on the anchor as fractions of its size, default 0.5 / 1) the properties `originX` / `originY` when not the default; the game sets the image's origin and angle from them (`readImageObjects`). An entity's `rotation` stays on the exported entity and turns its sprite (`SpriteComponent.angle`).
**Crops.** A picture item may carry `crop` (`x, y, w, h` in the picture's pixels, whole numbers inside the picture; pictures only, sprites have their own frames).
Several items can show different parts of one picture: they all point at the same file, so nothing is cut out, copied or re-saved. The editor decodes each picture once and draws a sub-rectangle of it;
the game should do the same (one texture per picture, one frame per distinct crop, e.g. Phaser `texture.add(name, 0, x, y, w, h)`), and `assets:sync` copies the picture once however many crops use it.
The pictures are rows of the **Scene panel** under their Node (right-click: place more copies, rename, copy, paste, duplicate, group, delete; drag rows to change the draw order; y-sort is a YSort child of the Node, a drop shadow lives in the Look). **Add Child Node › Sprite** on a Node opens the picture browser. While a sprite is picked (or one is being placed or chosen), the **Graphics panel** replaces the tileset panels on the right: the picture being placed, a zoomable preview of the picked picture with **Crop…** (a dialog with a draggable box), and its properties. **Add** opens the picture browser: **Pictures**, **Sprites** (tiles beside a folder tree) and **New**, where a picture is uploaded, dropped or pasted (Ctrl/Cmd+V); it is added to Graphics under `pasted/<map name>/` and placed straight away (move or rename it later in Database › Graphics: the maps that use it follow). With a group selected, what is placed goes into it. Name, position, rotation, origin, flips, z and opacity are in the Properties panel above it.
**Groups.** Pictures of one image layer can be put into `group` nodes inside it (they nest), all from the Scene panel: **Group** / **Group N nodes** (right-click a picked picture), **New Group** (a group's or the layer's menu), **Ungroup** (the pictures stay where they are) and **Delete Group and Pictures**; dragging rows moves pictures into, out of and between groups (and other image layers). Ctrl/Cmd+G groups the picked pictures (one is enough), Ctrl/Cmd+Shift+G ungroups. A group's row has the same menu as any group (rename, add picture inside, copy, duplicate, paste inside, lock, y-sort, ungroup, delete) and its pictures under it; it is picked, duplicated, copied and pasted (also into another image layer) and dragged as a whole. **Lock** a group inside an image layer and a click on any of its pictures on the map picks the whole group (it does not freeze them); select the group's row and single pictures can be picked again until another picture is clicked. Schema 5 stored them as `groups: [{ id, name, locked? }]` on the layer and `groupId` on its pictures; the migration turns them into group nodes. The export and the game ignore groups (their visibility and y-sort are folded into the pictures).

**Scale.** `scale` (0.1-16) enlarges nearest neighbour: smoothing is off, so picture pixels are never blended. The editor draws the exact size (`w * scale` x `h * scale`); only the game should round to whole pixels (`round(w * scale)`, at least 1) and use nearest-neighbour filtering. **Resize** (Graphics panel, Ctrl/Cmd+T) shows a frame with four corner handles around the picked picture on the canvas: dragging a corner scales it (one factor, the shape is kept, `lib/imageResize.ts`) with the opposite corner fixed, drawn live and applied as one undo step when let go; the button reads **Done** while the handles show, and Done, Enter or Esc hides them; **Crop…** is bound to C; both are rebindable in Settings › Shortcuts. In the panel, typing a scale shows `W×H px → W'×H' px` and the preview at once; Enter applies it (one undo step), Esc restores the old value.
The Scene panel rows can be rearranged by dragging a row onto another (in front of / behind it; one undo step). With an image picked, the arrow keys move it 1 px, and Shift+arrow 8 px that doubles for every key repeat while held (up to 512; `lib/imageNudge.ts`); each press is an undo step, and nothing happens while typing in a field, in a dialog, on a locked layer or while placing a picture.
The top toolbar's **View** menu (`layout/ViewMenu.tsx`, settings `hooks/editor/canvas/canvasView.ts`) picks what the canvas shows: every kind of
node (TileMaps, Sprites, AnimatedSprites, StaticBodies, Areas, Lights, plugin layers and nodes), Looks, Shaders, Light and shadows, and the marks
(anchors, names, event badges). It is view-only and remembered per browser: the map, the eyes in the Scene panel and the game stay as they are, and
**what is selected always shows** (`withoutTypes` in `lib/sceneIndex.ts` hides the types in the canvas's index only). What the open map has none of
is grey, with the reason as its tooltip (`lib/viewParts.ts`). A new node type belongs in
`TYPES_OF` there. Its **Clip to map** hides whatever is drawn past the map's edge (pictures and sprites that run off it); it is view-only, off by default, and remembered per browser like the other View toggles.

### Map tools

The top toolbar shows only the tools that fit the selected node (`lib/canvasTools.ts`: `toolContextOf` picks the context, `CONTEXT_TOOLS` lists its tools); each context remembers its own tool (`canvasToolStore`), so going back to a tile layer brings back the brush:

| Selected | Tools (shortcut) |
|---|---|
| TileMap / Terrain / plugin layers (Encounters) | Brush (B), Eraser (E), Rectangle fill (M), Paint bucket (G), Tile picker (I), Hand (H); paint modes for brush, rectangle and bucket |
| Collision layer or one of its items, an entity's Area | Move (V), Resize (S), Edit points (A), Pen (P), Rectangle shape (R), the four paint tools, Hand |
| An entity's StaticBody or its CollisionShape | Move, Resize, Edit points, Pen, Rectangle shape, Hand (no painting: a body holds one shape) |
| An entity's polygon collider being drawn (Collider › Draw on map) | Move, Edit points, Pen, Hand |
| Node, Sprite, Entity, Look, or nothing (the map) | Move (V; the arrow keys move the selected Node or entity a pixel, Shift a tile, carrying what it holds), Move anchor (O: a drag moves the anchor only, like Alt + drag), Hand; the "lock pictures to their layer" toggle |

**Picking on the map.** With Move, a click picks what you see there: the entity or sprite whose picture has something at that pixel
(`lib/silhouette.ts`; a sprite of another Node picks that Node while the lock is on), before any collision under it; a click on nothing selects the
map. **Esc** first ends what is going on (placing, drawing, mask handles, an open menu) and otherwise lets go of the selection
(`hooks/useEscDeselect.ts`). Picking another node ends whatever the last one had going (`endActivities` in `routes/editor.tsx`); a new tool or
mode that waits for clicks must end there too.

Only the paint tools paint (`isPaintTool`): with any other tool there is no tile cursor on the map. Every tool has its own native mouse cursor (`lib/toolCursors.ts`: `move` for Move, `grab` for the Hand tool and `grabbing` while dragging, `crosshair` for the drawing and paint tools); what is under the pointer can change it (`move` over a shape with Move, `grab` over a point with Edit points, `pointer` over a shape's first point while the Pen can close it). The cursor is set on the stage's container; `.konvajs-content` inherits it through a rule kept outside Tailwind's layers in `index.css` (Tailwind drops layered rules for classes it does not find in the source, and the global `* { cursor: default }` would win). While the Pen is drawing, Undo (Ctrl/Cmd+Z) takes back the last point and Redo puts it back. The Hand tool covers the map so a drag anywhere pans (Space + drag and the middle button pan with any tool). The shortcuts can be changed in Settings › Shortcuts.
A picture waiting to be placed follows the mouse as a translucent ghost (snapped like the placement itself).
**In the game** (`game/src/world/imageLayers.ts`): `Game.switchMap` shows every visible `kind=image` object group through `ImageLayerRenderer`. A picture item (`graphic`) is a Phaser image of ONE texture per picture file (`picture:<id>`, loaded for all maps in the Preloader from `graphics/<id>`); each distinct crop is a frame of that texture, added once. A sprite item (`sprite`) shows the character's own static frame, pivot and sheet (its character loads with the map, `charactersForMap`). Position = the bottom-centre anchor, depth = the layer's `z` (`layerDepth`: layers of equal `z` keep the editor's order; items keep their exported order), flips and opacity as set, size = `round(w * scale)` x `round(h * scale)` whole pixels, nearest-neighbour (the game runs with `pixelArt`). A missing picture or sprite, or a crop outside the picture, warns in the console and is skipped. `npm run assets:sync` copies every picture a map's image layer uses to `game/public/graphics/<id>` (once, however many crops) and removes it again when no map uses it.

## Collision layers

Everything that blocks movement is on a **collision layer** (`type: 'collision'`, right-click the Scene panel › New Layer › Collision Layer; any number per map, and they can sit in groups). A collision layer holds its **items** as children, each either a set of painted tiles or one shape (`shared/collisionLayers.ts`, `collisionItemsOf` in `shared/sceneTree.ts`):

* **Tiles items** (`collisionTiles` nodes): the painted cells are the layer's `data` (each a `__collision__` marker) and `tile.group` names the item a cell belongs to. A cell with no group (or an unknown one) belongs to the first item, so maps from before items existed load unchanged (their cells become the item "Tiles"). Deleting a tiles item deletes its cells. Schema 5 listed them as `tileGroups: [{ id, name }]` on the layer.
* **Shapes** (`collisionShape` nodes): `points: [{ x, y }]` in map pixels (whole pixels) and `closed`. **Closed** shapes are solid areas; **open** ones are lines (walls) that cannot be crossed. Schema 5 kept them as `shapes: [...]` on the layer.

While a collision layer is active the **Collision panel** (`panels/CollisionPanel.tsx`, dock panel `collision`) replaces the tileset panels on the right (`useDockviewLayout` `collisionFocus`; an entity selection still wins): **+ Tiles** (a new, empty tiles item; takes the Brush), **+ Shape** (takes the Pen), **+ Rect** (takes the Rectangle shape tool), a status line saying what the current tool does, the **Items** list (every tiles item and shape with its count: click picks, double-click renames, the eye hides it in the editor, the bin deletes; they are rows of the Scene panel too) and the picked item (`lib/polygonEditStore.ts`) with the picked shape's Closed / Open line switch. Delete removes the picked item.

With the Move tool the active StaticBody (or Area) shows a **move handle** in the middle of everything on it (`konva/KonvaBodyAnchor.tsx`): dragging it moves all its shapes and painted tiles together (`moveCollisionLayer` in `lib/sceneOps.ts`), by whole tiles when it has painted tiles or the magnet is on. Moving a Node also carries the painted cells of the StaticBodies inside it (`translateSubtree` with the map's size moves cells by the nearest whole tiles; cells pushed off the map are dropped).

What a click does is the **map tool** of the top toolbar (see "Map tools" below). A collision layer offers:

* **Move** (V, the default: selecting a collision layer never paints by itself): click a shape (anywhere on it) or a painted tiles item to pick it and drag it to move the whole of it (Shift: one axis; tiles items move by whole tiles and stop at the map's edge, `moveTileGroup` in `shared/collisionLayers.ts`); the arrow keys nudge the picked one (shapes by a pixel, Shift by a tile; tiles items by a tile). The picked shape shows a dashed box.
* **Resize** (S): the picked shape (or the only one) shows its box; an axis-aligned rectangle (a closed shape of four points with horizontal and vertical edges, what + Rect makes) gets eight handles, corners and edge midpoints. Dragging one moves only those edges (with the magnet onto grid lines, else whole pixels; the size shows while dragging); letting go is one undo step. Other shapes show their box dashed, without handles. Maths: `shapeRect` / `resizeRectShape` in `lib/polygonEdit.ts` with `resizeArea` from `lib/entityResize.ts`.
* **Edit points** (A): drag a point, double-click an edge to add a point, Alt+click a point to remove it.
* **Pen** (P): click to place points, **Shift** keeps the new edge horizontal or vertical, click the first point to close, double-click / Enter / right-click finishes an open line, Backspace removes the last point, Esc cancels. Another tool drops a shape that is half drawn.
* **Rectangle shape** (R): drag a rectangle (shown with its size while dragging; Shift: a square; with the magnet its corners land on grid lines, else on whole pixels), Esc cancels. It becomes a closed four-point shape.

A drawn shape fills an empty shape of the layer when there is one (a CollisionShape added with Add Child Node is empty: it has no default box, on an Area or a StaticBody of the map; the picked one first), else it is a new item. With Move and nothing picked, the arrow keys move the whole StaticBody or Area (a pixel, Shift a tile; always a tile when it has painted tiles).
* **Brush / Eraser / Rectangle / Bucket**: work as on a tile layer and always lay the collision marker, no tileset tile needed. New cells join the picked tiles item; with none picked, painting makes a new item and picks it (`withPaintedData` in `hooks/usePaintTools.ts`). The eraser removes cells of any item. The picked item's cells are outlined on the map.

The shape editor is `canvas/konva/KonvaShapes.tsx` (maths in `lib/polygonEdit.ts`); Delete removes the picked shape. While a point lines up (within 5 screen pixels) with another collider's point (any shape, any entity collider's corners or points), a cyan guide is drawn, solid when on exactly the same pixel; nothing snaps. Picking an item in the Scene panel keeps a tool that works on it (a paint tool or Move for a tiles item, Move or Edit points for a shape) and switches anything else to Move.

While an entity is selected the map edits the entity (clicks pick, drag and resize it), never the collision layer; entity / picture placement wins too. Maps saved with the old shapes-only `polygons` layers are migrated on load and on export (`migrateCollisionLayers`, called by `migrateMap`): each becomes a collision layer.

The exporter writes the painted cells of **every** collision layer into the one Tiled tile layer named `collision` that the game reads (where the first collision layer with painted cells is; a map with only shapes gets none), and the shapes of each collision layer as an object group named after the layer. That object group has the property `kind=collision`; each usable shape is an object at its first point with `polygon` (closed) or `polyline` (open) points relative to it (`shared/mapExport.ts`). Validation checks the shape fields and warns about shapes with too few points (3 closed, 2 open), which are dropped on export. The game (`game/src/world/collisionShapes.ts` → `CollisionSystem`) uses them whether the layer is shown in the editor or not: a mover's feet (16 × 4 px on its anchor) may not overlap a shape or cross one of its edges (`shapeBlocksMove` in `shared/collisionShapes.ts`, used by free movement and grid steps); a point inside a closed shape is not walkable (wander targets, line of sight). A mover already overlapping a shape can always step off it.

### Entity Areas

An entity's **Area** node holds the same kinds of items as a StaticBody: painted tiles (`collisionTiles` children; the cells are the Area's `cells`, keyed `"dc,dr"` from the tile of the entity's anchor, `anchorTileOf` in `shared/engine/triggerAreas.ts`) and any number of shapes (points relative to the anchor), so it travels with its entity. A Node may have several Areas. One Area of one shape is still the plain box or polygon it always was; anything more is exported as `areas` on the entity's Area and the game tests each tile and shape exactly (`areaCoversTile`), sending body signals per Area.

Selecting an Area or an entity's StaticBody (or one of its items) makes it the active "layer" of the collision tools (`areaAt` in `lib/sceneSelection.ts`; a StaticBody gets the StaticBody tools, without painting, and a shape drawn on it replaces its one shape; the entity's own eight box handles, `KonvaEntityResize`, show only while the entity itself is selected): the Collision panel, Move, Edit points, Pen, the paint tools and the move handle all work on it through a collision-layer view in map pixels (`lib/areaView.ts`: `areaView` / `areaFromView`, `editCollisionTarget`; tiles left of, above or right of the map are kept untouched; a box shape stays a box while it is still an axis-aligned rectangle, so moving or resizing a body keeps a plain box Collider). Areas draw light blue with a dot in each tile (a StaticBody is red with crosses), always by the shape layer: the entity's own box is drawn only for a solid Collider (an entity StaticBody). A shape added to an Area starts empty and counts for nothing until it is drawn (`shapesIn` in `shared/sceneEntity.ts`). While a Node is dragged (by its anchor, as an entity, or as a placed prefab by one of its sprites) everything in it is drawn moving: sprites, entities, their Areas, the StaticBodies inside it (shapes, and painted tiles by whole tiles) and the Node's anchor (`onCarry` in `MapCanvas.tsx`, `Visuals.carry`). The **Tile Event** prefab is a Node with an Area of one painted tile under its anchor and an event that starts when the player steps on it.

### Scatter

A `scatter` node (docs/scatter.md) keeps its area the same way: painted cells in `data` and `collisionShape` children, edited with
the same tools (lime), the brush with cells of 32, 16 or 8 px. It exports as an empty object group with `kind=scatter`: the recipe and the area, not the plants.

## Entities: one kind

An entity's area is its Collider box (any size): the box of a StaticBody or Area that holds a CollisionShape. Without one it has no box on the map, only its anchor (snapping and the game still use its tile). Entities and plain Nodes are one kind of node in the editor, see docs/node-tree-plan.md "One kind of Node". `components.Transform.free` is derived from the
position, never chosen: `true` when the anchor (`x = col*32+16`, `y = (row+1)*32` on the tile grid) is off the grid, absent or `false`
otherwise. The map format and the Tiled export carry it unchanged inside the entity's Transform (`convertEditorMapToTiled` never touches
entities beyond migration), and a map written before the flag keeps validating and exporting byte for byte: nothing is rewritten. Resizing a map (below) moves entities by whole tiles. See docs/engine-design.md (Coordinates) for how the
editor snaps and resizes entities and how the game treats one off the grid.

## Checking and exporting

```sh
npm run maps:check     # = node scripts/export-maps.mjs --check
npm run maps:export    # = node scripts/export-maps.mjs --write
```

Recommended flow: edit in the editor -> `npm run maps:check` -> `npm run maps:export` (new maps) or
`node scripts/export-maps.mjs --write --only <name> --force` (overwrite a drifted game map after looking at the diff) -> commit.

`--check` converts every level of `project/scenes/maps/**` (and any map file of `project/maps/**`) in memory, validates the source and the result, and compares the result
(key order and whitespace ignored) with `game/public/data/maps/<name>.json`.
**Name mapping:** `<name>` is the source *file* name without `.json`, lower-cased, runs of non `a-z0-9` replaced by `-`
(`Old Town.json` -> `old-town`), folders ignored; a level's is the last part of its scene id made file-safe the same way
(`maps/caves/Deep Cave` -> `deep-cave`). Two sources mapping to the same name are INVALID.
Note that **Export as File…** names its file after the map's internal `name` field, which can differ from the file name; the script reports that.

| Status | Meaning | Exit code |
| --- | --- | --- |
| `IN SYNC` | game copy equals the conversion | 0 |
| `DRIFTED` | game copy exists but differs (reasons listed) | 0 (1 with `--strict`) |
| `MISSING_IN_GAME` | no game copy yet | 0 (1 with `--strict`) |
| `INVALID` | source or converted map fails validation, unreadable JSON, duplicate name | 1 |

`--write` only ever writes `MISSING_IN_GAME` maps, or exactly the maps named with `--only` (repeatable / comma separated).
It never replaces an existing file without `--force`, never writes an `INVALID` map, and writes atomically (temp file + rename).
`--out-dir <dir>` redirects the writes; `--maps-dir`, `--tilesets-dir`, `--game-dir` override the inputs (used by the tests).
Usage errors exit 2.

## Current state (`npm run maps:check`)

Every level is `IN SYNC`: `city`, the Pokécentre, the six demo maps (docs/demo-maps.md) and `flower-garden`.

- The older game-only maps (`city`, `map1`..`map5`) were removed from `game/public/data/maps/`; every game map now has an editor source.

Tests: `npm run test:scripts` (CLI and library), `cd editor && npm test` (shared module, incl. a golden test against the previous export implementation).

## Map size

A map is a size in pixels with a grid of 32 px tiles over it. `width` x `height` are tiles (tile layers paint on that grid); a map that is not a whole number of tiles also stores `pixelWidth` / `pixelHeight` (at most the grid, more than one tile less). `shared/mapSize.ts` (`mapPixelSize`) is the one reading of it: the editor's map frame, the exporter (map properties `pixelWidth` / `pixelHeight`, only when not whole tiles) and the game (`world/mapProps.ts`: camera bounds and the walkable area) all use it. **New Map** takes the size in tiles or as a resolution in pixels (the grid then covers it). The tile size is 32 px for every map; a different tile size per map would touch painting, tilesets, collision and movement (see docs/future-issues.md).

## Map settings

Right-click a map > **Settings…**: `settings.playerZ`, the depth the player draws at in the game (default 20, the usual character depth); tile and image layers with a higher `z` draw over the player. Y-sorted pictures sort among the characters at this depth. Exported as the map property `playerZ`; the game spawns the player with it (`spawnPlayer(..., depth)`). The map's `name` is exported as the map property `name`: the game's map switcher lists maps by it (`mapTitle` in `world/mapProps.ts`; the map id, the file name, when a map has none), so it shows the names the editor shows. The dialog also shows the size, with a Resize… button.

## Y-sorting

A y-sorted picture draws among the characters by how far down its anchor (bottom-centre) stands, like a character's feet: a character walking behind a tree is hidden by it, one in front covers its trunk. Since schema 12 a Node (or entity) is y-sorted by its `ySort` field (Properties › Add component › YSort; its remove button turns it off; schemas 8 to 11 had a YSort child node, hidden = off), and everything below it sorts (`effectiveYSort` in `shared/sceneTree.ts`). *(Before that, `ySort` was a setting on folders, image layers, picture groups and pictures, nearest one winning; `typedNodes` turns those into the `ySort` field.)* Rows that draw y-sorted show a **Y** badge (faded when inherited). The exporter resolves the inheritance and writes `ySort: true` on each picture (folders and groups are editor-only). The game draws those at `sortDepth(playerZ, y)` (`ecs/depth.ts`, the same depth rule as entity sprites), and each picture gets a fixed depth inside the characters' band in the draw order (layer z, then the layer's order) wherever two of them overlap on screen; pictures that do not overlap each other go by anchor y instead (`ySortDrawOrder`: their order cannot be seen, and a building listed early but standing low would otherwise hide a character standing in front of a building listed later right above it), and a character is put between them by comparing its own y with each picture's anchor y (`YSortField` in `ecs/depth.ts`; behind the pictures whose anchor is at or below its feet, in front of the rest; only the pictures the character overlaps on screen count, so it can be in front of one building and behind another that is drawn earlier; if the pictures it overlaps still disagree with their order it takes the place where the fewest are wrong); so the player (and characters at the same depth) draws on top while its feet are lower than the picture's anchor and behind it while they are higher. Y-sorting is a game setting only: the editor keeps drawing every picture in its layer, in list order (pictures that are not y-sorted draw at their layer's `z` in the game). So a Node that is not y-sorted but has a higher `z` than the y-sorted ones (all of which draw around the player's depth) draws over them in the game even where the list puts it below them: give it a YSort and a `z` no higher than theirs, or a `z` below the player's. Tile layers cannot be y-sorted (they draw as one piece).

## Resizing a map

Right-click a map > **Resize…** opens a crop-style dialog: the map is drawn small with a frame whose edges and corners are dragged, or the width, height or each side can be typed, in **Tiles** or **Pixels** (positive grows, negative crops). **Snap to tiles** (on by default) makes dragged edges stop on whole tiles; off, every edge stops on any pixel (typed sizes are never snapped). Painted tiles always sit on the tile grid, so an edge that is off the grid moves them by the nearest whole tile, while pictures, entities and collision shapes move by the exact pixels. The preview zooms (wheel, +/-, Fit) and pans (drag the background). Nothing placed is removed: pictures and entities move with the map and stay where they end up, outside it if need be. Only painted tiles that fall off the new tile grid are cropped; those cells are tinted red and the warning lists them per layer. The resize is applied to the open map (the map is opened first), saved by the normal autosave, and is one step in undo/redo (history snapshots carry the map size).

The logic is pure: `editor/src/lib/mapResize.ts` (`applyResize`, `resizeLoss`; edges in pixels) and `mapResizeView.ts` (preview geometry in tiles, fractions allowed). Tile `(x, y)` becomes `(x + round(left/32), y + round(top/32))`; tile-layer indexes are rebuilt for the new width; entity anchors, image-layer items and collision shapes move by `(left, top)` pixels (tiles by `round(left/32)`, `round(top/32)`). Map connections are not part of this yet; when they exist (they sit on map
edges) they should hook into `applyResize` / `resizeLoss`.

## The infinite canvas and the bounds

The map canvas has no edge (docs/scenes-and-maps-plan.md phase 3). The map's `width` x `height` is its **bounds**, drawn as a thin
frame: what Export to Game writes and the game shows. A TileMap or the map's StaticBody may hold painted cells anywhere around it
(offset cells, left of and above the map too); the editor keeps and draws them, the export leaves them out (`bakeCells`). Terrain and
plugin layers keep map cells and stay inside. The grid covers the whole view, fainter outside the bounds; zoom **reset** fits
everything the map holds (`contentRect` in `editor/src/lib/canvasExtent.ts`) and the minimap shows it with the bounds outlined.
Brushes, the eraser and rectangles paint anywhere; a fill stays inside the bounds and the layer's used box (`GridSize.fillArea`).

With the map's top row selected in the Scene panel (nothing else) and Move, the frame gets corner and edge handles
(`KonvaBoundsHandles`). Dragging one moves that side by whole tiles; letting go is one undo step, `applyResize(map, edges,
{ keepCells: true })`: unlike the Resize dialog nothing painted is cropped. The map always starts at (0, 0), so growing or shrinking
on the left or the top moves its content (tiles, nodes, entities, a Camera's box) and the view follows it. Demo: the
sketches left of and above **Tile Valley** (`demo-tiles`).

## Map groups and connections

Walk from one map into the next without a warp, like the routes and towns of the GBA games (docs/map-connections-plan.md, issue #24).
A **map group** is a named layout: its maps sit at whole-tile positions in one shared space, and two maps of a group are
**connected** along every stretch of edge they share (a corner touch connects nothing; overlapping maps are an error, drawn red).
Nothing else is stored: move a map and its connections follow.

* **Where it lives.** A level's group and place are its own: `level.group = { id, x, y }` (tiles, the map's top-left corner in the
  group's space) in its scene file, so a map is in one group at most and renaming its file needs no fix-up. The groups' names are
  `project/map-groups.json` (`{ version: 1, groups: [{ id, name }] }`; ids lower-case, `-`, `_`). An older project/maps file may carry
  `group` too (the sync reads it); the editor offers groups for levels only.
* **Model** (`shared/mapGroups.ts`, pure): `connectionsOf` (side, the shared stretch, the offset between two maps), `connectionAt`,
  `reachableMaps` (every map one can walk to), `connectedViewBox`, `mapsNear`, `overlappingMaps`, `normalizeMapGroups`, the game file
  (`gameMapGroups` / `readGameMapGroups`).
* **Sync.** `assets:sync` writes `game/public/data/map-groups.json`: each group with its maps by **game id** and box in tiles; it warns
  about a level naming a group the file does not list, and about overlaps. Exported maps do not change (`maps:check` is untouched).
* **Map Groups view** (the sidebar, `editor/src/components/editor/mapGroups/`): three panes.
  * **List** (left): + New group, a search, the groups with their maps and the levels in none (rename, delete: its maps leave it; a
    group only a level names shows "not listed" with a fix). Badges: `overlap`, `alone` (connects to no other map of its group,
    `isolatedIds`). A level dropped on a group row joins it (right of its maps, `freeSpot`), on Not in a group leaves its group; its
    + adds it to the shown group. A click picks it and brings it into view; double-click opens it.
  * **Layout** (`MapGroupCanvas`): every map drawn small (`LevelThumb`: `drawMapScenery` plus the entities' sprites). Click picks,
    Shift / Ctrl / Cmd + click adds, dragging the background picks every map in the box (`mapsInRect`), Ctrl/Cmd+A the whole group.
    Dragging a picked map moves all picked ones (whole tiles; their box snaps onto a neighbour's edge within a tile, `snapSelection`),
    with the connections, overlaps and lone maps they would make drawn live (`movedBy`). A level dragged in from the list shows a ghost
    where it will land. Right-click › Open map / Play from here / Move to group / Remove from group. Green bars mark connections
    (`connectionBars`), red frames overlaps, amber frames lone maps; a cross marks the group's origin. The zoom controls (100% = the
    maps' own pixels), the wheel (pan; Ctrl/Cmd: zoom), Space or the middle button + drag (pan), F (fit), the tile under the pointer.
  * **Inspector** (`MapGroupInspector`): a picked map's scene, game id, size, group (moving it to another group puts it right of that
    group's maps), Column / Row, its connections (side and stretch; a click picks the neighbour), Play from here, Remove; several:
    their group, Remove; nothing: the group's name, id, maps, connections, size, the parts it falls into (`groupParts`) and its lone
    maps, Play the group (from the map nearest the origin).
  * The arrows move the pick (Shift: ten tiles), Delete takes it out, Ctrl/Cmd+Z / Shift+Z (or the header's buttons) undo and redo.
    **Play** exports every map of the group to the game (`exportMapToGame`) and opens the game on the map. Changes are written to the
    levels through the scene library (`lib/mapGroupsProject.ts`, `setLevelGroups`) and the groups file is saved after them, which runs
    the asset sync; an open level takes its new group when the Map Editor is shown again (`takeLevelGroupsWrittenElsewhere`), so its
    autosave keeps it.
* **Level card**: the level's **Group** (none, or a group: it joins right of the group's maps) and a button to its layout.
* **Game**: docs/game-runtime.md "Connected maps". Demo: **Tile Valley** and the **Scene Village** (`demo-tiles`,
  `demo-scenes`, the group `demo-valley`; docs/demo-maps.md).

## Map previews

The resize dialog and the warp destination picker draw a small picture of a map. Both go through `editor/src/lib/mapScenery.ts` (`drawMapScenery`): visible tile layers and the pictures of visible image layers, bottom layer first. `LAYER_SCENERY` there says, for every layer type, whether it is drawn, so a new layer type fails to compile until someone decides. Do not paint map layers in a component: a copy once missed image layers and the preview of the city map (all pictures) was blank, twice.

**Inside an entity.** A sprite inside an entity exports with the property `parent` (the entity's id), and an entity
inside an entity with `parent` on its game entity: the game keeps them on their entity (they move, turn and hide with
it, docs/engine-design.md "Entities inside entities"). Sprites in plain Nodes have no `parent` and stay scenery.

**Flips.** `flipX` / `flipY` mirror a picture in place, inside its own box, in the editor as in the game (Phaser's
`setFlip`, Godot's `flip_h` / `flip_v`); only a turn changes the box a picture covers.

## Scenes and instances (phase 3)

A **scene** is a saved node tree: `project/scenes/<id>.json`, `{ schemaVersion, kind: 'node', root, description?, icon? }`, its id
the path below `project/scenes/` without `.json` (`npcs/villager`). The root is one Node (or entity) with its anchor at (0, 0),
or an Instance of another scene (an **inherited scene**, Godot's New Inherited Scene). The maps are scenes too: the **levels** of
`project/scenes/maps/` (see the Level card and Convert maps to scenes below).
`shared/scenes.ts` (pure) has the file type, `cleanSceneFile` (migrates like a map tree), ids and `collectScenes`;
`editor/electron/ipc/sceneStore.ts` stores them (`list-scenes`, `save-scene`, `delete-scene`, `rename-scene`; the browser harness
serves the same channels).

The editor's scene library (`editor/src/lib/sceneLibrary.ts`) lists the scene files, then the legacy `project/prefabs.json`
entries as read-only scenes `prefabs/<id>` (saving one writes `project/scenes/prefabs/<id>.json` and drops it from
`prefabs.json`), then the built-in prefabs when the project has no `prefabs.json`. Nothing is written until the author saves.

An **Instance** node:

```json
{ "id": "6f1c...", "type": "instance", "name": "Lamp A", "scene": "props/lamp", "x": 160, "y": 224,
  "overrides": { "<scene node id>": { "components": { "Movement": { "speed": 30 } }, "name": "Red lamp" } },
  "editable": true,
  "added": { "<scene node id>": [ { "id": "...", "type": "picture", "...": "..." } ] } }
```

* Expansion (`expandInstance(instance, resolve)`): the scene's root with the overrides applied (a sparse deep patch per scene
  node id, `null` removes a property), turned and moved to the anchor, ids `<instance id>` for the root and
  `<instance id>/<scene node id>` below (nested instances nest: `a/b/c`), every exact-string reference of a scene node id inside the
  scene's nodes (event targets, Script props, collision cells' tiles item...) mapped to the new id, then the `added` nodes
  appended under the node they were added to (they keep the map's own ids). The root takes the instance's name, eye, lock and
  groups. A missing scene expands to an empty Node (`missing-scene`, a warning), a scene that instances itself directly or
  not is refused the same way (`scene-cycle`, an error); `validateEditorMap(map, { scenes })` reports both.
* Overrides keys are the scene's own expansion ids: a node of a scene the scene instances is `<inner instance id>/<its node id>`;
  an inherited scene's root is its Instance, so its nodes are `<root id>/<node id>`.
* `diffOverride`, `setOverride`, `revertOverride`, `overriddenPaths`, `makeLocal` are the editing API.
* **Editable Children** (row menu): the scene's nodes show under the instance (dimmed) and each edit made to them in the Scene
  panel, Properties or on the map is stored as an override (a position is stored in the scene's own space). With it off a click
  on one of its sprites picks the whole instance. **Make Local** turns an instance into a plain copy (fresh ids, overrides baked in,
  linked to the scene so Update Scene can write it back); **Revert All Overrides** clears them; **Open Scene** dispatches the window
  event `open-scene` (`detail.id`) and logs, the tab UI is a later step.
* Menus: **Save Branch as Scene…** (name and folder, optionally replacing the branch by an instance of it), **Update Scene "x"…**
  (on a node linked to a scene), **New Inherited Scene…** and **Instance Scene** (the place menus) in the Scenes list.
* **Tiles in scenes** (`shared/sceneCells.ts`): a scene may hold TileMaps and StaticBodies (Terrain, plugin layers and Objects stay
  map-only). Their cells are keyed `"col,row"`: offsets from the tile whose anchor is the layer's `cellAnchor` ((0, 0), the scene's
  origin, in a scene file). `translateSubtree` moves `cellAnchor` like an anchor, so an Instance carries the cells to its own tile
  (a nested instance keeps its offset); `bakeCells(nodes, width, height)` writes them into the map's cell indices where a map is known:
  the export (after expanding instances: an instance's TileMap is a tile layer of the map, named like the scene's, its StaticBody's
  cells join the one `collision` layer), the canvas and the minimap (`layerCells`, cached). A scene opened in a tab is baked onto the
  20 x 15 canvas (`sceneAsMap`) and turned back into offsets on save (`mapAsScene` / `cellsAsOffsets`); Save Branch as Scene and Update
  Scene do the same with the map's width. Painted cells do not turn with a rotated instance, and an instance's TileMap is painted in
  its scene, not on the map.
* **Offset cells in open maps** (docs/scenes-and-maps-plan.md phase 2): the editor holds every TileMap and StaticBody of an open
  map the same way, with `cellAnchor` = `MAP_CELL_ANCHOR` (the map's first tile), converting on load and save
  (`editor/src/lib/mapCells.ts` `toEditorMap` / `toDiskMap`). Code that reads or writes a cell by column and row goes through
  `cellPos` / `cellKey` / `cellAt` (`shared/cellKeys.ts`), which take both kinds of layer. A layer still on the first tile with every
  cell on the map is saved in map cells, so untouched maps do not change; a TileMap or StaticBody that was moved (by its own
  Column / Row or by a Node above it) or reaches off the map keeps its offsets and `cellAnchor` in the file, so nothing is cut off.
  The export and the canvas bake them (cells off the map are not drawn or exported until the canvas is infinite, phase 3).
  Terrain and plugin layers keep map cells.
* **The TileMap card** (Properties, `panels/TileMapCard.tsx`): **Column** / **Row** of the tile its grid starts on (from the map's
  first tile, or a scene's origin; changing it moves every painted tile, like a Godot TileMapLayer's position) and **Painted**,
  the area its tiles cover (`usedCells`, Godot's `get_used_rect()`). A TileMap's **Opacity** (Drawing card) multiplies with its
  Nodes' (`effectiveOpacity`), is drawn by the canvas and exported as the Tiled layer's `opacity`, which the game applies.
* **Map scenes, or levels** (`shared/mapScene.ts`): a scene file with `level` (`map` in files saved before phase 4, read the same;
  `width`, `height` and the map-level fields: pixel size, `settings`, `vars`) is a whole map. Its root is a Node standing on the map's first tile (the anchor (16, 32) moved to
  (0, 0)) holding the map's top-level nodes; TileMaps and StaticBodies key their cells as offsets from that tile like any scene's;
  Terrain and plugin layers keep their map cells. `sceneOfMap(map)` and `mapOfScene(id, file)` are the one way between the two
  (`mapOfScene` writes map cells where a layer fits the bounds and keeps the offsets of one that reaches past them, as a map file
  does; entities keep their `Transform.free` flag, so a map and its level export the same).
  The map's right-click menu has **Save as Map Scene** (a copy under `scenes/maps/`, `newMapScene`); opened in a tab it is edited
  as the map it is (full size, any number of top-level nodes, terrain allowed: `scene.map` on the document keeps the root's id and
  name, `keepSceneRoot` is skipped); `maps:check` / `maps:export` write it as the game map `mapSceneMapId(id)` (the last part of the
  id, file-safe; one of the same name as a map is an error), and warp pickers list it. Instanced into another map it brings its
  tiles, collision, entities and pictures to the tile the instance stands on and leaves what only a map has behind (`withoutMapOnly`
  in the expansion). The asset sync copies the pictures every scene file places, not only the maps'. Demo: the **Scene Village**
  (`demo-scenes`, `npm run demo:scenes`): huts from the tile scene `demo/hut`, the map scene `demo/flower-garden` as a room and as its own map.
* **The Level card** (Properties, `panels/LevelCard.tsx`, while the map's top row is selected): the file, the game id, the bounds
  (width / height move the right / bottom edge without cropping), player z, Settings…, Resize…, Export to Game (a level scene's game
  map is named by `mapSceneMapId`, `gameFileNameOf` in `hooks/useExportMap.ts`), and **Convert to scene…** on a map file or **Remove
  level** on a level scene; a plain scene shows **Add level** (`setSceneLevel` in `routes/editor.tsx`, the pure parts
  `addLevelProblem` / `levelSizeOf` / `withLevel` / `withoutLevel` in `lib/sceneDocument.ts`: only a scene rooted at a Node can be a
  level; its bounds reach from the first tile, where its origin stands, to the right and bottom of what it holds; Remove level is
  refused while it holds terrain or plugin layers). A level scene row's menu has Export to Game too.
* **Convert maps to scenes** (docs/scenes-and-maps-plan.md phase 4, decision 1): the menu of the Scenes list's free space under Maps (all maps) or the Level card
  (one map) shows the dry run (`ConvertMapsDialog`), then writes each map as the level scene `scenes/maps/<path>` and removes the map
  file; the game id stays (`planLevelConversion`, `shared/levelConvert.ts`; a map whose scene exists is left alone). From the command
  line: `npm run maps:convert` (a dry run) and `npm run maps:convert -- --write` (`--only <game id>`, `--project <dir>`). Every
  project map exports the same after it (`levelConvert.shared.test.ts`); never run on load. The project's maps are converted
  (docs/scenes-and-maps-plan.md phase 5).
* **New Map** (the Scenes list's + and menus while it shows Maps) makes a level scene, `newLevel`
  (`shared/levelConvert.ts`): a map with nothing in it, in `scenes/maps/<folder>/<name>`; folders typed before the name
  (`caves/Deep Cave`) are made with it. The Scenes list shows **Maps** (every level, wherever its folder is) or **Scenes** (the rest),
  one at a time; the switch on top follows what is being edited. A level has no play map: Play exports it and opens `?map=<game id>`.
* **Export**: `convertEditorMapToTiled(map, tilesets, scenes)` expands instances first, so a map with an instance exports exactly like the
  same map with the instance replaced by its expansion (golden test `mapExport.instances.shared.test.ts`). `scripts/export-maps.mjs` and
  `maps:check` load `project/scenes/**.json`, then `prefabs.json` (built-ins when absent); the editor's Export passes its library.
