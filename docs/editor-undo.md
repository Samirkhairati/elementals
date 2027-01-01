# Undo, history and panels

**Ctrl/Cmd+Z takes back anything you change in the project**, in every view: a painted tile, a deleted preset, a renamed picture with
all the maps that used it, a game setting, a script. Ctrl/Cmd+Shift+Z (or Ctrl+Y) does it again. What was undone is said at the bottom
right.

## The History panel

**View › History** (or Alt+H) lists every step, the newest on top.

![The History panel](images/undo/history.webp)

* A **map** icon is a step of the open map or scene, a **folder** icon a change of the project around it.
* Click a step to go there: what came after it is undone, what was undone before it is done again. Undone steps are grey.
* The maps and scenes you had open before keep their steps while you work on another one (the last five).
* The list lasts until the editor is closed.

Things that are deleted from a list for good (presets, patterns, terrain sets, time profiles, custom data layers) ask first.

## Panels

**View** in the top toolbar lists the panels beside what the map shows. A check means it is open; click to close it or bring it back.

![The View menu](images/undo/view-menu.webp)

The right column follows what you select, so some panels are grey: the tooltip says what to select to see them (the Collision panel needs a
StaticBody or an Area). A panel you closed stays closed after a restart. **Reset panels** puts everything back where it was at first.

In the Scene panel the rows of the nodes you are inside of stay at the top while you scroll through what they hold, and leave with the last
of it.

## How it works

Two histories, put in one order by the time of each step (`editor/src/lib/timeline.ts`), like Godot's scene and global histories:

* **The open map**: `lib/history.ts`, snapshots of its tree, size, settings, variables and map group. One per map (`hooks/useHistory.ts`);
  it goes on when a map is opened again as it was left. Step names are worked out from the two trees when somebody looks
  (`lib/historyLabel.ts`).
* **The project**: `electron/ipc/journal.ts`. All project writes go through one table of channels (`projectApi.ts`), and every writing
  channel is wrapped: the files it may touch (`TOUCHES`) are read before and after, and the difference is a step. So a new channel has undo
  as soon as it is in `TOUCHES`; a test fails when it is not. The browser harness runs the same table.

Details worth knowing:

* Saves of the same thing within 1.5 s are one step (typing a name), writes within 150 ms of each other belong to one action. Several calls
  that are one action are wrapped in `asOneStep(label, work)` (`lib/projectHistory.ts`).
* Undo first writes what waits to be saved (`flushAllSaves`). Everything that is debounced must therefore go through `createSaveQueue`,
  never a timer of its own.
* A file that changed since is not simply overwritten: for JSON only what the step changed is put back (`jsonPatch.ts`, lists matched by
  `id`). When the very same thing was changed again the step is refused as a whole, says so, and is passed over from then on.
* After an undo every store that holds project files reads them again: `reloadOnRestore(prefixes, reload)` for a store,
  `useReloadOnRestore` for a hook. A new store of project data needs one.
* The autosave of an open map or scene is not a step of the project (`quiet`): the map's own history has it.
* Steps are kept in memory: 200 of them, 256 MB at most.

Not covered: what the game gets (`game/public` follows the project by itself), pictures you export, and a map whose files another view rewrote
starts its own steps afresh.
