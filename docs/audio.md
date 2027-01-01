# Audio

Music, ambience, sound effects, sounds that come from a place on the map, footsteps, echo and the volumes. Everything here can be heard
in the **Sound Garden** (`demo-audio`, `npm run demo:audio`, docs/demo-maps.md). Step by step: [audio-tutorial.md](audio-tutorial.md).

| Part | Where |
|---|---|
| The contract: files, groups, settings of a sound, footsteps, a map's audio | `shared/audio.ts` |
| The components Sound and Sound Zone, and their maths (distance, side, walls) | `shared/engine/sound.ts` |
| The game: mixer, music, sounds in the world, steps | `game/src/audio/` (`GameAudio` is the whole of it) |
| The editor: Database › Audio, the picker, the waveform, handles | `editor/src/components/editor/{database,audio}/`, `lib/{audioProject,soundOps,soundPreview,soundHandles,levelSound}.ts` |
| The project's sounds and their settings | `project/audio/**`, `project/audio.json` |

## In short

* **Bring sounds in**: Database › Audio › Import (or drag files or a folder in). OGG is best: it loops without a gap. An MP3 has a little
  silence at both ends, so use it for effects, not for loops.
* **Give a map its music**: click the map's top row in the Scene panel, Properties › Level › Sound.
* **Put a sound on the map**: Add Child Node › Sound, or give any Node the component Sound.
* **From an event**: Play Sound, Play Music, Play Jingle... From a script: `this.game.audio.play('sfx/door')`.
* **The player's volumes**: the game's menu, Settings.

A browser plays nothing until the player has pressed a key or clicked. The music starts at that moment; effects from before it are dropped.

## Files and settings

A sound is a file under `project/audio`; its **id** is its path without the extension (`sfx/door`). Several files with one name are one
sound in several formats (`door.ogg`, `door.m4a`): the game takes the first the browser can play (order: ogg, webm, m4a, mp3, wav, flac).
The project's own sounds are Opus in OGG, which Safari plays from version 18.4 on; for older ones put an `.m4a` beside them.

The top folder gives a sound its **group**: `music`, `ambience`, `voices`, everything else `sounds`. Each group has its own volume. What is
set in Database › Audio is kept in `project/audio.json`, only where it differs from the defaults:

| Setting | |
|---|---|
| `group` | music / sounds / ambience / voices |
| `volume` | 0 to 2, 1 = as recorded |
| `loop` | repeats until stopped (on for music and ambience) |
| `loopStart`, `loopEnd` | seconds: the first time it plays from the start, then it goes round between these (an intro). End 0 = the end of the file |
| `pitchVary` | 0 to 0.5: how much higher or lower it is each time, so repeats do not sound the same |
| `limit` | how many of it at once; one more ends the oldest |

`footsteps` is in the same file ("Footsteps"). `assets:sync` (`scripts/lib/audio.mjs`) copies the files to `game/public/audio` and writes
`data/audio.json`. Unlike pictures **every** sound is copied, because a script may name any of them.

Renaming a sound in the Database changes every map, scene, event, sprite and setting that names it (`lib/soundOps.ts`), as for graphics.
Names inside script code are not changed.

The project's sounds are made by `node scripts/tools/make-sounds.mjs` (nothing but maths, so they are free to use; needs ffmpeg).

## The mixer

`game/src/audio/mixer.ts`, plain Web Audio on Phaser's context; Phaser's own sound manager plays nothing.

```
voice (pitch, wall filter, volume, side) -> group -> [dip while talking: music, ambience] -> tone (muffled) -> everything -> limiter
                                        sounds, voices -> echo ->
menu sounds ------------------------------------------------------------------------------> everything
```

* Volumes and tones glide, so nothing clicks. The limiter keeps many sounds at once from distorting.
* **Dip**: while a dialogue is open, music and ambience go down to Game Settings › Sound › Music while talking.
* **Muffled**: the tone filter takes the high tones away, in the open menu (a setting), in a Sound Zone or by `game.audio.muffle`.
* **Echo**: a room, a hall or a cave, computed, not recorded. Two of them, so one fades into the next. Only sounds and voices echo.
* At most 32 one-shot sounds and 16 sounds of the world play at once; the quietest or oldest give way.
* Short sounds are loaded at the start, long ones when needed; of the long ones the last 4 are kept (a minute takes about 20 MB).

## Music and ambience

Music and ambience are two players of the same kind (`TrackPlayer.ts`): one track each, a new one fades over the old one. Which track
there is comes from the first of these that says something (`soundscape.ts`):

1. what an **event or a script** asked for (Play Music, Stop Music, Play Ambience), until the map is left or Map Music;
2. the **Sound Zone** the player stands in;
3. the **map**, as the time profile that is on has it, else its own.

A map says it in Properties › Level › Sound, kept as `settings.audio`:

```json
{ "music": "music/village", "ambience": "ambience/wind", "echo": "hall", "echoAmount": 0.5,
  "profiles": { "night": { "music": "music/night" } } }
```

* **Nothing set** for the music: what plays goes on (a house in a town). **Silence** is a choice of its own (`""`). Ambience is not carried on.
* The same track in the next map plays on without a break, also across connected maps.
* **Jingle**: the music stops, the tune plays, the music goes on where it was.
* `profiles`: the time profiles of docs/looks.md (night, rain...); it changes over 2.5 s when the profile does.

## Sounds in the world

The component **Sound** gives any Node a sound. It moves with the Node and is off while the Node is hidden.

| Field | |
|---|---|
| Sound, Plays by itself, Volume | which one; off = silent until an event or a script starts it; how loud |
| Plays | Endless; Repeats: again and again with a Pause of `wait` to `wait + waitVary` seconds; Once |
| Comes from | a point (`offsetX`, `offsetY` from the anchor), or its Areas: then it comes from the nearest place of them (a river) |
| Full within, Heard within | distances in tiles (`inner`, `outer`) |
| Muffled by walls | off: walls do not matter (thunder, a bell tower) |

* **How loud**: 1 within `inner`, 0 from `outer`, in between it falls fast at first.
* **From which side**: by where it is on the screen, so what one sees on the left is heard on the left. Game Settings › Sound › Left and right
  says how much.
* **Walls**: collision on the straight line between the sound and the player's head makes it dull and quieter; a whole tile of it in full.
  The wall a sound stands in itself does not count.
* The sounds of connected maps are heard over the border.

The ears are the player's, not the camera's. On the canvas a selected Sound shows its two distances with handles, and the point it comes
from can be dragged (not zoomed out, where it would cover the node's cross); the View menu hides them.

A **Sound Zone** is a Node with an Area: while the player stands in it there is another echo, everything is muffled (under water), or
there is other music and ambience. Zones may overlap: the last one that says something counts, of the muffling the strongest.

## Footsteps

Database › Audio › Footsteps lists the kinds of ground (the `ground` of a tile, docs/tilesets.md) with the sounds of a step on each, one of
them picked per step, never the same twice in a row. **Other ground** is used where a kind is not listed; a listed kind without sounds is
silent. A step is heard every tile walked, at any speed. Characters other than the player are heard from where they are, if their sprite has an
animation for walking (a cart has no feet) and Game Settings › Sound › Footsteps of others is on.

## Sounds of animations

A clip of a sprite can have sounds on its frames (Database › Sprites › Animations › Sounds): `sounds: [{ "frame": 1, "sound": "sfx/swing" }]`. Each
is heard when that frame is shown, from where the sprite is, up to 11 tiles away.

## Events

| Command | |
|---|---|
| Play Sound | volume, pitch; from everywhere or from a node (it moves with it), how far it is heard; may wait for its end |
| Stop Sound | one sound, or all that Play Sound started |
| Node Sound | starts, stops or switches over a Node's Sound |
| Play Music, Stop Music, Play Ambience | with a fade; until the map is left |
| Map Music | back to the map's own |
| Play Jingle | the music waits for it |

A looping sound an event started ends when the map is left; a short one (a door closing behind the player) is played to its end.

## Scripts

`this.game.audio` (`AudioApi`, docs/script-api.md):

```ts
const { audio } = this.game
audio.play('sfx/door', { from: this.node, volume: 0.8, pitch: 1.1 })
const siren = audio.play('sfx/alarm')   // siren.playing, siren.stop(300), await siren.done
audio.music('music/cave', 1000)         // null = silence; audio.mapMusic() = the map's again
await audio.jingle('jingles/item')
audio.node(this.node, false)            // its Sound component off
audio.muffle(0.8, 400)
```

`prop.sound()` gives a script a field with the sound picker. In a script test `game.audio` makes no sound.

## The player's volumes

The sliders of the menu's Settings page (Everything, Music, Sounds, Ambience, Voices) are kept in the browser (`elementals.volumes`), over the
project's own from Game Settings › Sound, not in the saved game. A slider's middle sounds about half as loud (the square of its value).

## What is not there

No streaming (a long track is decoded whole), no sound around the head (only left and right, which suits a view from above), no recorded echoes and
no layered music. Battle sounds and cries belong to the plugin that needs them: it plays them with `game.audio` or the commands; the group
**Voices** is meant for cries.
