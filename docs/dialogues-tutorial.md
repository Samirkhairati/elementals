# Dialogues tutorial: a talking shopkeeper in two languages

You build one small scene from start to finish: Rosa runs a flower shop, greets the player by name, offers a rose, counts the roses she
sold, and speaks German too. Each lesson says where to click and what you should see. The reference (every field, the file formats, the
limits) is [dialogues.md](dialogues.md).

![Rosa in the game: a line, the choices, the counter and the same line in German](images/dialogues/game.webp)

## The features at a glance

| Feature | What it gives you | Lesson |
|---|---|---|
| **Speakers** | a name with a colour and a portrait, set up once | 1 |
| **Dialogues** | conversations kept under a name, with lines and choices | 2 |
| **Text codes** | the player's name, values, colours and pauses inside a text | 2, 5 |
| **Show Dialogue** | an event plays a dialogue and goes on by what the player chose | 3 |
| **Save as Dialogue** | texts you already have in an event become a dialogue | 4 |
| **Plays** | small talk: another line each time | 6 |
| **Languages** and **Translations** | the whole game in other languages, normal event texts included | 7, 8 |
| **CSV files** | somebody else translates in a spreadsheet | 9 |
| `game.dialogue` | scripts play dialogues | 10 |

## Words used below

* **Line**: one thing somebody says. A long line is shown in several text boxes, one after the other.
* **Dialogue**: a list of lines, with choices at the end if you want some.
* **Speaker**: who says a line.
* **Original**: a text in the language you write in. A **translation** belongs to an original.
* **Output**: a dot at the right of a node in the event editor. The event goes on along the wire from it.

**Show Text or Show Dialogue?** A sign or one short sentence: Show Text, as before. A conversation, a text used in several places, or one
with choices: Show Dialogue. Both can use speakers and text codes, and both are translated in the same table.

**Look at the demo first** if you like: in the **Event Lab** (the game menu › Maps), the storyteller stands right of the entrance and the
gossip left of it. Their dialogues are in **Database › Dialogues**, folder **Event Lab**.

Everything below saves by itself. To keep your project clean, use names of your own or delete the practice things at the end.

---

## Lesson 1: a speaker

1. Open **Database › Speakers** (in the group **Text**).
2. Type `town/Rosa` into **New speaker…** and press Enter. The part before the `/` is a folder.
3. **Name colour**: pick pink.
4. **Portrait**: pick a picture. The example uses `forest/flowers-orange`; a face from your own graphics is better. Square pictures fit best.

![Rosa with a colour and a portrait](images/dialogues/speaker.webp)

The box below shows how her lines look in the game. Change the name, colour or picture later, and every line of hers changes.

> You do not have to make a speaker. Any name can be typed into a line. The small button beside such a name turns it into a speaker, and
> Show Texts that already use exactly that name get the colour and portrait too.

## Lesson 2: a dialogue

1. Open **Database › Dialogues**, type `town/Flower shop` into **New dialogue…** and press Enter.
2. In the first line, type `Rosa` as the speaker and this as the text:

   ```
   Welcome to my flower shop, {player}!
   ```

3. Press **Enter**. The next line is there, with Rosa already filled in. Type:

   ```
   My {color:red}red roses{/color} came in today.{pause:400} Would you like one?
   ```

4. Under **Choices**, press **Add option** twice and write `Yes, please` and `No, thanks`.
5. Turn on **The cancel key leaves the choices**.

![The finished dialogue with its preview](images/dialogues/dialogue.webp)

The box shows the line you are in, as the game draws it.

**While writing**

| Key | Does |
|---|---|
| Enter | starts the next line |
| Shift+Enter | breaks the line inside the box |
| Backspace in an empty line | removes the line |
| the dots at the left | drag the line to another place |

**Text codes**

| You write | The player sees |
|---|---|
| `{player}` | the player's name (**Game Settings › Player › Name**) |
| `{var:roses_sold}` | the value of a game variable (lesson 5) |
| `{color:red}…{/color}` | coloured letters: red, orange, yellow, green, blue, purple, pink, gray, or a colour like `#aa3300` |
| `{pause:400}` | the text waits 400 thousandths of a second |

An orange badge such as **2 boxes** under a line says that it does not fit in one box. That is allowed: the player reads it in two.

## Lesson 3: play it in an event

First you need somebody to talk to. On a map of yours, or a new one (right-click **maps** in the Scenes list › **New Map**):

1. In the Scene panel, right-click the top row › **Add Child Node › Instance Scene**, search `npc`, pick **NPC** and click on the map.
   Name the node `Rosa` in the Properties panel.
2. In its **Event** card, press **Open event editor**. The ready-made NPC already has an **On Interact** and a **Show Text**. Click the
   Show Text and press Delete.

Now the dialogue:

3. Drag from the dot of **On Interact** to an empty place. In the list that opens, type `show dialogue` and press Enter.
4. On the right, under **Dialogue**, pick **Flower shop**.

The node now has three outputs: **Yes, please**, **No, thanks** and **Cancelled**.

5. Drag from **Yes, please** to an empty place and add a **Show Text**: speaker `Rosa`, text `Here you are, {player}!`. From its own dot, add a
   second one: `Put it in water soon.`
6. Drag from **No, thanks** and add a Show Text: `Come back any time.` Then drag from **Cancelled** onto that same node.
7. **Layout** in the toolbar tidies the nodes.

![The event: the outputs of Show Dialogue are its choices](images/dialogues/event.webp)

8. Press **Play** (the triangle at the top right of the window). It saves the map, copies it to the game and opens it. The game has to run
   (`npm run dev` starts it with the editor). Walk to Rosa and press Space. A new map is black: you have not painted any ground.

**The lines are in the node too.** You can edit them right there. It is the one dialogue, not a copy: when several events play it, a note says
in how many places, and a change reaches all of them. The arrow beside the name opens it in the Database.

**A new dialogue without leaving the event**: open the **Dialogue** picker and choose **New dialogue…**. The node's name is offered; type over it.

**Renaming a choice is safe.** Its wire stays. Deleting a choice deletes its output.

## Lesson 4: turn texts into a dialogue

The two Show Texts after **Yes, please** belong together. Make them a dialogue:

1. Click the first one and press **Save as Dialogue…** below its fields.
2. Name it `town/Rose sold` and leave **All 2 in a row** on.
3. Press **Save**.

![Save as Dialogue](images/dialogues/save.webp)

One **Show Dialogue** now stands where the two texts were, with the wires kept. If a **Show Choices** follows the texts, it comes along
and its branches become the outputs. Translations you already made come along too.

## Lesson 5: show a value

Rosa counts her sales.

1. Drag from **Yes, please** to an empty place again and add **Set Variable**. It goes in between: first it, then **Rose sold**.
2. Set **Variable** to **Game** and **Number**. In the picker below, choose **New variable…** and name it `Roses sold`.
3. **Operation**: **Add**. **Value**: `1`.
4. Click the **Rose sold** node and add a line:

   ```
   Roses sold so far: {var:roses_sold}.
   ```

`roses_sold` is the variable's id: you find it in **Database › Flags › Variables**. Its name works as well: `{var:Roses sold}`.

Play it and buy two roses: she says 1, then 2.

## Lesson 6: small talk

Somebody who says something else each time needs one dialogue and one node, no conditions.

1. Make a dialogue with three lines and no choices.
2. Set **Plays** under the lines:

| Plays | What happens | Good for |
|---|---|---|
| **All lines in order** | the whole conversation | most dialogues |
| **One at random** | any one line | crowds |
| **The next one each time** | one line per talk, then from the first again | gossip, hints |
| **The next one, then the last** | one line per talk, the last one repeats | “I already told you everything.” |

Where somebody is in the list is saved with the game, separately for each node that plays it.

## Lesson 7: a second language

1. Open **Game Settings › Languages**. **You write in** is the language of your originals; check that it is right.
2. Type `Deutsch` (or pick another one) into **Translate into…** and press **Add language**.
3. Press **Translations** in the same card.

![The languages](images/dialogues/languages.webp)

**Database › Translations** lists every text of the game, without you collecting anything: dialogues, Show Texts and other event texts,
speakers, names in your tables, and the words of the game menu.

4. Search `flower shop`. Four rows are left. Type the translations:

| Original | Deutsch |
|---|---|
| `Welcome to my flower shop, {player}!` | `Willkommen in meinem Blumenladen, {player}!` |
| `My {color:red}red roses{/color} came in today.{pause:400} Would you like one?` | `Heute kamen {color:red}rote Rosen{/color}. Möchtest du eine?` |
| `Yes, please` | `Ja, bitte` |
| `No, thanks` | `Nein, danke` |

Codes stay as they are, but may stand elsewhere in the sentence. If `{player}` or a `{var:…}` is missing, the row says so.

5. Reload the game, press Enter for the menu and go to **Settings › Language**. Texts change at once, and the choice is remembered.

![The game menu in German, half translated](images/dialogues/menu.webp)

What has no translation yet shows the original, so a half-translated game still works. To start in a language while testing, add
`?lang=de` to the game's address (`&lang=de` when it already has a `?`).

**Translate where you write**: with two or more languages, a dialogue and the text nodes of the event editor have a language menu. Pick Deutsch,
and you write the translation under each original. Set it back to your own language when you are done.

## Lesson 8: keep translations right

**When you change an original.** Change Rosa's first line to `Welcome to the best flower shop in town, {player}!` and look at Translations again:

![Check again](images/dialogues/translations.webp)

**Check again** means the original changed after it was translated. The game keeps using the old translation until you act: type a new one,
or press **Still right** if it still fits. The filters **Missing** and **Check again** at the top are your to-do list.

This works for every text: a Show Text you reword in the event editor takes its translation along, marked the same way.

**When one word means two things.** The same words in events share one translation: you translate “Yes” once. But “Right” can be a direction or
“correct”. Write what you mean into the node's **Translation note** (“the direction”). That text then gets a row of its own, and the
translator reads the note.

**Leftovers.** Translations of texts you deleted are kept, in case the text comes back. A bin at the head of the language's column
removes them.

## Lesson 9: send it to a translator

1. In **Database › Translations**, press the **down arrow** at the head of the language. You get `de.csv`.
2. Open it in Excel, Numbers or Google Sheets. The translator fills the column **de** and changes nothing else. **where** and **note** tell
   them who says it and where.
3. Save it as CSV, and read it back with the **up arrow**.

The page says how many translations it took. Empty cells change nothing, so a half-finished file is fine, and you can go on working in the
meantime: if an original changed while the file was away, its row comes back as **Check again**.

## Lesson 10: from a script

Use the dialogue's **id**, the small grey text under its name. You get the id of the picked choice, or `null` when there was none or the player
cancelled.

```ts
import { defineScript } from 'elementals'

export default defineScript({
  commands: {
    offerRose: {
      label: 'Rosa: offer a rose',
      async run() {
        const choice = await this.game.dialogue('flower-shop')
        if (choice === 'opt1') await this.game.dialogue('rose-sold')
      },
    },
  },
})
```

The choices made with **Add option** have the ids `opt1`, `opt2`, … in the order you added them. They are in the dialogue's file,
`project/dialogues/flower-shop.json`, and stay the same when you rename or reorder the choices.

---

## When something looks wrong

| What you see | Why |
|---|---|
| The game says the old text | reload the game. Dialogues and translations are copied to it when they save; a text in an event needs **Play** or **Export to Game** again |
| `{var:coins}` is shown as it is written | there is no game variable with that id or name: check the spelling in **Database › Flags** |
| `{player}` shows “Player” | that is the default name: **Game Settings › Player › Name** |
| You see the originals, grey and not editable, with empty fields under them | the language menu above the lines is on another language |
| There is no **Language** in the game menu | the game has one language (lesson 7) |
| A translation does not show | its row on the Translations page is still empty, or the game was not reloaded since |
| A text is not on the Translations page | it is inside a script's code, in a list of texts of a table, or the name of a map: these are not collected |
| Letters are missing | the font has European Latin letters only; Cyrillic, Greek, Japanese and others need another font |
| The colour is missing | the game runs with `?renderer=canvas`; coloured letters need WebGL |

## Cleaning up

Delete the map in the Scenes list, the dialogues in **Database › Dialogues** and Rosa in **Database › Speakers** (each asks first when something
still uses it), the variable in **Database › Flags**, and the language in **Game Settings › Languages** if you do not want it.
