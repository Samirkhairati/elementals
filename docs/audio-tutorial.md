# Audio tutorial: from a silent map to one you can hear

This walks through every sound feature in the order you would use them: bringing sounds in, music for a map, sounds that come from a place,
echo and muffling, footsteps, events, animations, scripts and the volumes. Each lesson says where to click and what you should hear. The
reference (every field, the file formats, how the mixer works) is [audio.md](audio.md).

![The Sound Garden in the game](images/audio/sound-garden.webp)

## The features at a glance

| You want | Use | Lesson |
|---|---|---|
| your own sounds in the project | **Database › Audio** › Import | 1 |
| a track that repeats without its intro | loop points on the waveform | 2 |
| music for a map, other music at night | the map's **Sound** card | 3 |
| a campfire you hear from the left or the right | a **Sound** on a Node | 4 |
| a bird that sings now and then | **Plays**: Repeats | 5 |
| a river that you hear all along its bank | **Area sound** | 6 |
| a sound that is dull behind a wall | **Muffled by walls** | 7 |
| a cave that echoes, a pond that muffles, a shop with its own music | **Sound Zone** | 8 |
| steps on grass, sand, wood | **Footsteps** | 9 |
| a door, an alarm, a tune when an item is found | event nodes | 10 |
| a sword that swishes as it swings | sounds on animation frames | 11 |
| anything cleverer | `this.game.audio` in a script | 12 |
| menu sounds, text blips, how loud it all is | **Game Settings › Sound** | 13 |

## Words used below

* **Sound**: one file under `project/audio`. Its name is its path without the ending: `project/audio/sfx/door.ogg` is `sfx/door`.
* **Music** and **ambience**: two tracks that play at the same time. Ambience is the background noise: wind, rain, a crowd.
* **Group**: music, sounds, ambience or voices. Each group has its own volume slider in the game.
* **Loop**: a sound that starts again when it ends.
* **Node**: a row in the Scene panel that stands somewhere on the map. Its **anchor** is the small cross where it touches the ground.
* **Area**: a part of the map that belongs to a Node, painted in tiles or drawn as a shape.
* **Muffled**: without the high tones, as if heard through a wall or under water.

## Before you start: hear the demo

The **Sound Garden** (`demo-audio`) has a station for every lesson, each with a sign that says how it is made. Start the game, then press Enter
and pick it on the menu's **Maps** page, or open the game with `?map=demo-audio`. From the Pokécentre it is the pad at (10, 6).

```bash
npm run dev
```

* Use headphones if you can: left and right are much clearer.
* **The game is silent until you press a key or click.** Every browser does this. The music starts at that moment.

In the editor the map is in the Scenes list under **Maps**. `npm run demo:audio` builds it again from code and replaces your own changes to it,
so try things out on a map of your own:

1. In the Scenes panel, pick **Maps** on top, press **+** (New Map…), name it `Sound Lesson` and press **Create**.
2. Paint some grass, so that you see where you walk (right-click the map's top row in the Scene panel › **Add Child Node** ›
   **TileMapLayer**).
3. To try it, press **Play** (the triangle at the top right). It exports the map and opens the game on it. Do this after each lesson.

---

## Lesson 1: Bring a sound in

1. Open **Database › Audio** (the database icon in the main sidebar, then Audio).
2. Click the folder the sound belongs in. The line **Importing into** shows which one is chosen.
3. Press **Import…** and pick one or more files, or **Import folder…**, or drag them from Finder onto the list.

The top folder decides how a sound starts out. You can change it later.

| Folder | Group | Repeats |
|---|---|---|
| `music` | Music | yes |
| `ambience` | Ambience | yes |
| `voices` | Voices | no |
| anything else (`sfx`, `ui`, `world`, `steps`...) | Sounds | no |

**Which files?** OGG, WebM, M4A, MP3, WAV and FLAC all work. Use **OGG** for everything that repeats: MP3 adds a little silence at both ends, which
you hear as a gap. Sounds for a place on the map are best in mono. With ffmpeg installed, this turns a file into OGG:

```bash
ffmpeg -i song.wav -c:a libopus -b:a 96k song.ogg
```

To hear a sound, press the small triangle beside it in the list. Every place where you pick a sound has the same triangle.

**Tidy up without fear.** Drag a sound to another folder, or press **Rename…**: every map, event, sprite and setting that plays it follows. Only a
name you typed inside a script's code does not. **Replace…** puts another file in its place and keeps the name and the settings. **Used by**, at the
bottom, lists everything that plays it.

## Lesson 2: Loudness, loops and variety

Click a sound. You see its waveform and its settings.

![The Audio page with a track, its waveform and its loop points](images/audio/audio-page.webp)

* **Click the waveform** to play from that point.
* **Volume**: 100 % is as recorded. Make a recording that is too quiet louder here, once, instead of everywhere it is used.
* **Repeat**: it plays until something stops it.
* **Loop points**: many tracks have an intro you want to hear only once. Turn **Repeat** on and drag the two lines in the waveform. The grey part is
  played once, the purple part goes round and round. The arrow keys move a line by a hundredth of a second, with Shift by a tenth.
* **Pitch variation**: each time it plays a little higher or lower. 5 % is plenty. Use it for everything that comes often: steps, hits, text.
* **At once**: how many of it can play at the same time. One more stops the oldest.

Changes save by themselves, and you hear them at once if the sound is playing.

> Try it on **music › village**: its first 4.6 seconds are the intro. Click the waveform near the end and listen to it jump back to the line.

## Lesson 3: Music for a map

1. In the Scene panel, click the map's top row.
2. In Properties, find the card **Sound**, under **Level**.
3. Pick the **Music** (`village`) and, if you like, an **Ambience** (`wind`).

![The Sound card with the list of sounds open](images/audio/level-sound.webp)

**Nothing picked** is not the same as **Silence**:

| Music | What happens when the player arrives |
|---|---|
| Goes on as before | the music that was playing goes on. Right for a house in a town |
| Silence | the music fades out |
| a track | it fades over to that track. If that one is playing already, it goes on without starting again |

**Other music at night.** The same card lists the time profiles: Default, Day, Sunset, Night, and any you made. Click **Night**, pick the music
`night`, and click **Default** again. A dot marks the profiles with something of their own. What you leave empty stays as in Default. Weathers
work the same way: give a profile "Rain" the ambience `rain`.

To hear the night without waiting: in the game press Enter › **Debug** › **Time profile** › Night.

**Echo** in the same card makes the whole map sound like a room, a hall or a cave. Music never echoes.

## Lesson 4: A sound from a place

Any Node can make a sound. Say you have a campfire, or no picture at all:

1. Right-click the map where it should be › **Node** › **New Node**. (For something that is there already, just click it.)
2. In Properties press **Add component** › **Sound**. Click the new card to open it.
3. Pick the sound: `world/campfire`.
4. Two circles appear on the map. Drag their white handles:
   * **inner, Full within**: at full volume up to here;
   * **outer, Heard within**: silent from here on.

![A campfire with its two circles and its Sound card](images/audio/sound-node.webp)

Play it and walk around the fire. It gets louder as you come closer, and you hear it on the side where you see it.

Good to know:

* **The sound moves with its Node.** Give the sound to a cart that patrols and it drives past you. Hide the Node and it is silent.
* The pink dot is the spot the sound comes from. Zoom in and drag it to move only the spot, for example to the top of a chimney. Zoomed out it hides,
  because it would be in the way of the cross.
* **Plays by itself** off: it waits until an event or a script starts it (lesson 10).
* The ears are the player's, not the camera's.

The Scene panel has the same things ready-made: right-click a row › **Add Child Node** › **Sound**. A node made this way from the map's top row
appears in the map's **top-left corner**: drag it to its place by its cross.

![The ready-made sound nodes in the menu](images/audio/add-sound.webp)

## Lesson 5: A sound now and then

A bird that sings without a break is tiring. In the Sound card set:

* **Plays**: **Repeats**
* **Pause**: 2 s, the shortest silence
* **Up to more**: 4 s, so the pause is anything between 2 and 6 seconds

(Or start with the ready-made **Now and then**.) **Once** plays a single time when the map is entered.

> Try `world/bird`. Three Nodes with different pauses make a whole forest.

## Lesson 6: A river

A river is not one spot. Its sound should stay beside you as you walk along it.

1. Right-click the map's top row › **Add Child Node** › **Sound** › **Area sound**. Pick `world/river` in its Sound card.
2. Open the node's row in the Scene panel and click its **Area**. The **Collision** panel opens on the right.
3. Press **+ Tiles** and paint over the water with the brush.
4. Click the item **Polygon 1** (the box it started with) and press **Delete shape**.

**Comes from** is now **Its Areas**: everywhere in the Area it is at full volume, and outside it fades from the nearest edge. Set **Full within** to 0
and **Heard within** to about 6.

The same works for a crowd, a waterfall or a field of crickets.

## Lesson 7: Walls

There is nothing to set up. The map's own collision between a sound and the player makes the sound dull and quieter: the map's StaticBody (painted
or drawn) and tiles that are solid by themselves. A whole tile of wall counts in full, a thin fence less. People and objects in between do not
count, even solid ones.

Turn **Muffled by walls** off for what should be heard through anything: thunder, a bell tower.

> In the Sound Garden, walk along the outside of the stove's room and then past its door.

## Lesson 8: Sound Zones

A **Sound Zone** changes how things sound while the player stands in its Area.

1. Right-click the map's top row › **Add Child Node** › **Sound** › **Sound Zone**.
2. Paint its Area over the room, as in lesson 6.
3. Open its **Sound Zone** card and set what you need:

| For | Set |
|---|---|
| a cave | **Echo**: Cave, **Echo amount** 0.7 |
| under water | **Echo**: None, **Muffled**: 0.9, **Ambience**: `ambience/underwater` |
| a shop inside a bigger map | **Echo**: Room, **Music**: `music/shop` |

Outside the zone everything is as before, and the map's music goes on where it was. Zones may overlap.

Is the whole map one cave? Then you need no zone: use **Echo** in the map's Sound card (lesson 3).

## Lesson 9: Footsteps

Steps are heard by themselves, for the player and for every character with a walking animation. What they sound like depends on the ground.

1. Open **Database › Audio** and press **Footsteps**.
2. Each card is a kind of ground with its sounds. One is picked at random for each step, never the same twice in a row, so three per ground is a
   good number.
3. For a new kind, type its name at the bottom (the kinds your tiles use are suggested) and press **Add ground**.

![The Footsteps page](images/audio/footsteps.webp)

* **Any other ground** is used for every kind without a card.
* A card with no sounds means silent steps there.

**How does the game know the ground?** From the tile: its custom data **Ground** in **Database › Tilesets** › Select
([tilesets tutorial](tilesets-tutorial.md), lesson 7). Set it once per tile and every map has it.

How loud steps are, and whether you hear those of others, is in Game Settings › Sound.

## Lesson 10: Sounds from events

A plate on the floor that you can press:

1. Right-click the map › **Node** › **New Node**. Add the components **Area** (so that it notices the player) and **Event**.
2. Right-click its row in the Scene panel › **Edit event…**
3. Drag from the dot on the right of **On Interact** to an empty place, type `play sound` and press Enter.
4. Pick the **Sound**. Set **From** to **A node** to have it come from the plate, or leave it at **Everywhere**.

![Play Sound in the event editor, followed by Node Sound](images/audio/play-sound.webp)

All of them are in the palette under **Audio**:

| Node | For |
|---|---|
| **Play Sound** | a door, a lever, a hit. **Wait until it ends** holds the event until the sound is over |
| **Stop Sound** | ends a sound that repeats, such as an alarm. With no sound picked: all that Play Sound started |
| **Node Sound** | starts, stops or switches over the Sound of a Node: a machine, a radio |
| **Play Music** | other music until the player leaves the map |
| **Stop Music** | silence until the player leaves the map |
| **Play Ambience** | other background noise; with no sound picked: none |
| **Map Music** | back to what the map has set |
| **Play Jingle** | the music stops, a short tune plays, the music goes on where it was |

Three you will need soon:

* **A boss**: Play Music `music/cave`, the fight, then Map Music.
* **An item found**: Play Jingle `jingles/item` with **Wait until it ends**, then the text.
* **An alarm with a switch**: a sound that **repeats** started with Play Sound in one state, Stop Sound in the other. The Sound Garden has one.

## Lesson 11: Sounds in an animation

A sword should swish on the frame where it swings, however fast the animation plays.

1. Open **Database › Sprites**, pick the sprite and its **Animations** tab, and pick the animation.
2. In the card **Sounds** press **Add a sound**.
3. Set the **Frame** (1 is the first) and pick the sound.

It comes from where the sprite stands. Do not use this for footsteps: those come from the ground (lesson 9).

> The machine in the Sound Garden thumps on its second frame.

## Lesson 12: Sounds from a script

Everything is in `this.game.audio`. A sound is named as in the Database, without its ending.

```ts
// A bell that answers each ring with a higher note, and hushes everything else while it sounds.
import { defineScript, prop } from 'elementals'

export default defineScript({
  props: {
    sound: prop.sound('world/bell', { info: 'The sound it rings with.' }),
  },
  state: () => ({ rings: 0 }),

  methods: {
    /** Rings once; each of five rings is a little higher than the last. */
    async ring(): Promise<void> {
      const { audio } = this.game
      const pitch = 1 + (this.state.rings % 5) * 0.12
      this.state.rings += 1
      const bell = audio.play(this.props.sound, { from: this.node, pitch, radius: 15 })
      audio.music(null, 300)
      await bell.done
      audio.mapMusic(1000)
    },
  },
})
```

1. On the **Scripts** page make a new script, for example `sound/bell`, and paste this.
2. Give a Node the components **Script** (pick `sound/bell`), **Area** and **Event**.
3. In its event, connect **On Interact** to **Call Script** and pick `ring`.

`prop.sound` gives the script a field with the sound picker. A sound picked there follows when you rename it in the Database; a name written in the
code does not.

| Call | Does |
|---|---|
| `audio.play(name, { from, volume, pitch, radius })` | plays; returns `{ playing, stop(ms), done }` |
| `audio.stop(name, ms)` | ends it; without a name, all of them |
| `audio.music(name, ms)`, `audio.ambience(name, ms)` | fades over; `null` is silence |
| `audio.mapMusic(ms)` | back to the map's own |
| `await audio.jingle(name)` | a tune in between |
| `audio.node(node, on)` | a Node's Sound on or off |
| `audio.muffle(amount, ms)` | everything dull: 0 clear, 1 under water |

## Lesson 13: The whole game's sound

**Game Settings › Sound** has what belongs to no map:

* **Text**, **Bump**, **Menu: move / choose / close**: small sounds the game plays by itself. Empty = none.
* **Volume** and the four groups: where the sliders start for a new player.
* **Music while talking**: how loud the music stays while a dialogue is open. 1 = no change.
* **Muffled in the menu**, **Left and right** (how far to the side sounds go), **Footsteps**, **Footsteps of others**.

The player has sliders of their own: Enter › **Settings** › Volume. Their choice is kept in the browser and wins over yours. So if you change a
volume in Game Settings and hear no difference, you have moved that slider before.

![The volume sliders in the game's menu](images/audio/volumes.webp)

## Put it together: a small village

1. Map: music `village`, at night `night` with the ambience `ambience/night` (lesson 3).
2. A campfire with `world/campfire`, full within 1, heard within 6 (lesson 4).
3. Two bird Nodes that **Repeat**, each with other pauses (lesson 5).
4. The river as an **Area sound** (lesson 6).
5. A cave mouth with a **Sound Zone**: echo Cave, ambience `ambience/wind` (lesson 8).
6. A chest: Play Sound `sfx/pickup`, then Play Jingle `jingles/item` (lesson 10).

## When you hear nothing

| What | Why, and what to do |
|---|---|
| The game is silent at first | press a key or click: browsers wait for that |
| Still silent | the sliders in Enter › Settings; the browser tab itself may be muted |
| A new sound or a change is missing in the game | press **Play** or **Export to Game** again |
| A sound on the map is silent | **Plays by itself** is off, the Node is hidden, or you are further away than **Heard within** |
| An Area sound or a Sound Zone does nothing | its Area is empty or somewhere else: click the Area in the Scene panel |
| The event plays nothing | its Node has no **Area**: On Interact and On Enter need one |
| Music does not change on a new map | its Music says **Goes on as before**: pick a track, or Silence |
| A loop has a gap | the file is an MP3: use OGG. Or there is silence at its end: move the loop end |
| Everything sounds dull | you stand in a Sound Zone with **Muffled**, or a script called `audio.muffle` and never went back to 0 |
| No sound in an older Safari | Safari plays these OGG files from version 18.4 on. Put an `.m4a` with the same name beside the file |

More: [audio.md](audio.md) has every field and the file formats, [script-api.md](script-api.md) the script calls, and
[demo-maps.md](demo-maps.md) the demo maps.
