# Dialogues, speakers and languages

Conversations are kept by name in the database, events play them, and every text a player reads can be translated in one table. All of it
is core (`shared/text/`), so plugins and scripts use the same. Try it in the **Event Lab** (`demo-events`), the two stations beside the entrance.
**New here? Start with the step-by-step [dialogues-tutorial.md](dialogues-tutorial.md)**; this page is the reference.

| You want to | Do this |
|---|---|
| Say one thing in one event | **Show Text**, as before |
| Write a conversation, reuse it, have choices in it | **Database › Dialogues**, then **Show Dialogue** in the event |
| Turn texts of an event into a dialogue | pick the Show Text node › **Save as Dialogue…** (several in a row become one, the choices after them too) |
| Give someone a face and a colour | **Database › Speakers** |
| Translate the game | **Game Settings › Languages**, then **Database › Translations** |

## Dialogues

`project/dialogues/<id>.json`: `{ version: 1, id, name, folder?, play, lines: [{ id, speaker, text }], choices: [{ id, label }], cancel? }`
(`shared/text/dialogues.ts`). The ids of the dialogue, its lines and choices never change; a rename changes the name only.

* **Lines**: who says it and what. Enter starts the next line (its speaker is guessed from the lines before), Shift+Enter is a line break,
  Backspace in an empty line removes it, the handle drags it. The box under the lines shows the text as the game draws it; a line that
  needs more than one box says so.
* **Plays**: all lines in order; one at random; the next one each time; the next one, then the last again and again. Where a dialogue is
  at is kept in the save.
* **Choices** come after the last line. Each is an **output** of Show Dialogue, by its id, so renaming one keeps its wire. *Can be cancelled*
  adds the output Cancelled.
* **Used by** lists the events that play it, and deleting one in use asks first.

**Show Dialogue** (`showDialogue { dialogue }`) has a searchable picker, *New* makes a dialogue without leaving the event, and the lines are
edited right in the node's form: it is the one dialogue, so every event that plays it changes. The outputs come from the dialogue
(`branchesFor` reads `loadedDialogue`), so whoever checks or exports graphs loads the dialogues first (`setLoadedDialogues`: the editor's
`lib/textProject.ts`, the game's `GameTexts`, the scripts' `scripts/lib/dialogues.mjs`).

Scripts: `await this.game.dialogue('shop-hello')` gives the id of the picked choice (docs/script-api.md).

## Speakers

`project/speakers.json`: `{ version: 1, speakers: [{ id, name, folder?, color?, portrait? }] }`. A line or a Show Text names a speaker by id, or
is just a name typed in (the button beside the field makes it a speaker). The portrait is a picture of the graphics library, drawn as a
square at the left of the box; renaming the picture in Database › Graphics changes the speaker too.

## Text codes

They work in every text the player reads (`shared/text/codes.ts`), in translations too:

| Code | Shows |
|---|---|
| `{player}` | the player's name (Game Settings › Player, or the text variable `playerName`) |
| `{var:coins}` | a game variable, by id or name |
| `{color:red}…{/color}` | coloured letters: red, orange, yellow, green, blue, purple, pink, gray or `#rrggbb` |
| `{pause:500}` | waits so many milliseconds |
| `{{` | a plain `{` |

Anything else in braces stays as it is written. Codes are filled in **after** translating, so a translation may put them elsewhere in the
sentence.

## Languages

The languages are a game setting (`text.languages`); the first is the one the author writes in. A text without a translation shows the
original. The player picks one in the game menu › Settings (kept in the browser), and texts change at once; `?lang=de` starts in one.

**Database › Translations** gathers the texts by itself (`shared/text/collect.ts`), a row per text and a column per language:

| Group | Holds | Found by |
|---|---|---|
| Dialogues | lines and choices | the id of the line or choice |
| Events | Show Text, Show Choices, bubbles and the like in maps, scenes and common events, plugins' commands too | its own words |
| Speakers | names | the speaker's id |
| Database | text fields of plugin tables and script resources, names where the table shows them (`namesShown`) | table, record and field |
| Game | the game's own words (menu, saving) and the plugins' `texts` | its own words / the text's id |

* **Texts of events are found by their own words**: “Yes” is translated once for the whole game. Where the same word needs two
  translations, the node's **Translation note** (“the direction, not correct”) tells them apart, and the translator reads it.
* **Status**: *Missing*, *Done*, and *Check again* = the original changed since; the old translation stays and is used, and *Still right*
  takes it for the new words. A translation that lost a code of the original says so.
* **CSV**: the arrows at the head of a column save the language for a translator (Excel, Numbers, Google Sheets) and read it back; empty
  cells change nothing, rows of texts the game does not have are counted.
* **Unused**: translations of texts that are gone are kept until you remove them with the bin at the head of the column.
* While writing: the language switch of a dialogue and of the event editor shows the fields in that language, the original above.

Stored in `project/translations/<language>.json` (`{ version: 1, texts: { key: text | { text, from } } }`; `from` = the original it was made
for). `assets:sync` writes `data/texts.json` (dialogues, speakers) and one `data/translations/<language>.json` per language.

**A new text of the engine or a plugin**: the game's own words go through `gameTexts.ui('…')` and are listed in `shared/text/gameTexts.ts`; a
plugin puts its texts in the manifest's `texts` (`{ id: text }`) and shows them with `ctx.text(id, values)`; a command's text params are
found by their kind, a table's by its fields.

## Limits

* The font (`CyborgSister.ttf`) has the letters of European languages in Latin script; others need another font.
* Not gathered: texts written in scripts' code or script props, lists of texts in records, names of maps in the menu.
* Coloured letters need WebGL; with `?renderer=canvas` they are drawn in the plain colour.
