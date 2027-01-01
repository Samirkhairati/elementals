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

## Menus of scripts

`this.game.ui.menu(rows, options)` (graphs: Show Choices; plugins: `ctx.ui.openMenu`) opens a list in the theme's frame for choices, `ui/scriptMenu.ts`. It
returns `{ result, selected, set, select, pick, close }`; `result` is the row picked, or null. Options: `title`, `columns`, `x` / `y`
(0..1 of the screen), `size: 'small'`, `cancel`, `stay` (picking does not close it), `onMove`, `onPick`.

| | The player walks | The menu has the keys |
|---|---|---|
| default (`world: 'wait'`) | no | yes |
| `world: 'run'` | the map goes on, the player stands | yes |
| `keys: false` | yes | no: mouse, `select` and `pick` (a hotbar) |

It closes when its script ends. A dialogue opened over it takes the keys until it is done. A menu of another shape (a ring, a
wheel) is a Phaser scene of a plugin (`ctx.scenes`), or HTML made with the blocks above.

## Effects

`ui/screenFx.ts` draws on a small canvas above the windows, in font pixels (shapes: `ui/wipes.ts`, pure). Scripts have
`this.game.screen`, plugins `ctx.ui.effects`:

- `cover(kind, ms)` / `uncover`: `fade`, `circle`, `bars`, `blinds`, `tiles` over world and windows. A script that ends while the screen
  is covered opens it again; so does a warp.
- `flash`, `shake` (camera and windows together), `burst` (bits that fly from a place).

Graphs: **Fade Screen** › Style, **Shake Screen** › Windows too; without them both touch the world alone, as before. Demo: the juke
box of the Script Lab (`project/scripts/demo2/quickmenu.ts`).

## In the editor

Game Settings › Windows (`components/settings/ThemesEditor.tsx`, maths `lib/uiThemeEdit.ts`): copy a theme, change it, see every
window at once. Classic is not changed, only copied. `text/UiStage.tsx` draws the previews with the game's own `ui.css` and
`shared/uiThemeCss.ts` in a shadow root, so the two cannot drift apart; the text box preview of Dialogues uses it in the theme
the game starts with, page count included. Pictures of themes count as used in Database › Graphics, cannot be deleted while they
are, and a rename or move is written into the themes (`moveThemePictures`).

## Limits

- The bitmap font's ink colour is fixed when the game starts.
- The editor counts pages in the theme the game starts with; a player who picked another may get other page breaks.
