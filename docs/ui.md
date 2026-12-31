# The game's windows (UI framework)

Windows, text, lists and bars are **HTML** over the canvas (`game/src/ui/`); the world, the battle field and effects are
**Phaser**. Both read one **theme** (`shared/uiTheme.ts`).

## Themes

A theme has colours, a layout (`lines`, `dialogue`, `cursor`, `letterMs`, `menu`) and a frame per slot: `window`, `dialogue`,
`plate`, `choice`, `toast`, `battler`. A frame is one of:

| Kind | What it is |
|---|---|
| plain | colours, corners and outline in CSS (the built-in **Classic**) |
| cut | a 9-slice picture: corners stay, edges and middle stretch (CSS `border-image`) |
| whole | one picture at a fixed size |

Themes live in `project/game-settings.json` under `ui: { theme, playerPicks, themes }`. Game Settings › Windows picks the one
in use; with `playerPicks` the player may change it in the game menu (Settings › Windows), at once. `assets:sync` copies the
pictures; a missing one falls back to plain with a warning. **Pixel** is the project's 9-slice example, its art drawn by
`scripts/tools/draw-ui.mjs`.

## Blocks

`ui/blocks.ts`: `uiWindow(frame, class)`, `ChoiceList` (columns, keys, mouse), `Gauge`. Sizes are in `--px`, one font pixel on
screen (2, 3 or 4). Keys go to the window on top (`input/keyCapture.ts`, a stack); `captureWhilePaused` feeds it while a plugin
scene pauses the map. Example: `plugins/creatures/BattleScene.ts`.

## Not built yet

- Editing a theme in the editor with a live preview (themes are edited in the JSON).
- Menus made by scripts, and overlay menus that do not pause the game.
- One fade / shake over both layers, and an effects canvas above the windows.
- The editor's text box preview always shows Classic, so its page count is wrong for a theme with fewer lines.
- Renaming a graphic in the Database does not rewrite the themes that use it.
- The bitmap font's ink colour is fixed when the game starts.
