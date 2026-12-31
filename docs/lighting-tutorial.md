# Lighting tutorial: from a flat map to a lit forest

This walks through shadows and light in the order you would use them: shadows, the sun, a sun of its own for a map, god rays, lamps,
a Look with masks, shaders of your own, the forest art and the script calls. Each lesson says where to click and what you should see. The
reference (every field, how the shadows are computed) is [lighting.md](lighting.md); colour grading and masks are in [looks.md](looks.md).

![The Golden Forest in the game](images/lighting/golden-forest.webp)

## The features at a glance

| Feature | What it gives you | Lesson |
|---|---|---|
| **Shadow Body**, shape Sprite outline | a tree or a lamp throws a shadow of its own shape | 1, 3 |
| **Shadow Body**, shape Block | a house made of tiles throws the shadow of a building | 2 |
| **Sun and shadows** in Game Settings | shadows turn and stretch with the hour | 4 |
| **Sun** node | one map stays at a late afternoon, or has no sun at all (indoors) | 5 |
| **God rays**, **clouds**, **mist** and **dust** of the sun | shafts of light that trees and people cut off, shadows of clouds that drift over the map | 6 |
| **Lamp** and **Spotlight** nodes | lights that shine and throw shadows | 7 |
| **Look** with masks | colours and shaders for the whole map, for some of its layers, or only in the rays, the shade, the lamp light | 8 |
| Shaders of your own | your own effects | 9 |
| **Forest art** | 21 ready scenes (trees, bushes, props) and a traveller | 1, 10 |
| `game.sun` | scripts move the sun | 11 |
| All of it together | dark trees against a burning orange sun | 12 |
| **Golden Forest** | a demo map with all of it | below |

One thing was taken out: the **Ambience plugin**. For fireflies, use the shader **Fireflies** (lesson 8).

## Words used below

* **Node**: a row in the Scene panel that stands somewhere on the map. Its **anchor** (the small cross) is where it touches the ground.
* **Shadow Body**: a component of a Node that says "something solid stands here". You never see it, only its shadow.
* **Foot**: the line where a thing touches the ground. A shadow starts there.
* **Look**: a node that changes how the picture is drawn: colours, masks, shaders.
* **Light**: a component that shines: the sun of a map, or a lamp.
* **Mask**: a part of the map with colours and shaders of its own.
* **Shader**: a small program run for every pixel, such as mist or blur.
* **Hour**: the time of day from 0 to 24. 16.5 is half past four.

**Everything hangs together.** Shadow Bodies say what stands where and how tall it is. The sun, its god rays and the lamps all use them, so a
tree you set up once throws a shadow, cuts a ray and blocks a lamp.

## Before you start: look at the demo

Open the **Golden Forest** (`demo-forest`): in the game, press Enter and pick it on the menu's **Maps** page, or open the game with
`?map=demo-forest`. In the editor it is in the Scenes list under **Maps**. Select the **Sun** under **Events**, or its **Look** row, to see the values it uses.

`npm run demo:forest` builds the map again from code. That replaces your own changes to it, so try things out on a map of your own.

## Lesson 1: a tree with a shadow

1. In the Scenes panel, press **+** › **New Map…**, give it a name (here `Light Lesson`), 40 × 26 tiles, and press **Create**. A new map
   is empty.
2. Right-click the map's top row in the Scene panel › **Add Child Node** › **TileMapLayer** › **32 px cells**. Pick a grass tile and fill the
   map with the bucket.
3. Right-click the top row again › **Add Child Node** › **Node**, and name it `Things`. In Properties press **Add component** › **YSort**.
   Things further down now draw in front, so the player can walk behind a tree.
4. Right-click **Things** › **Add Child Node** › **Instance Scene**, type `pine`, pick **Pine** and click the map.

You should see the tree and its shadow at once. The scene brings its own Shadow Body and a collision at the trunk.

To place many of the same, use the place button on the scene's row in the Scenes list. It places one on every click until you press **Esc**.

## Lesson 2: a house made of tiles

Tiles are flat pictures and have no height. So you put an empty Node over them and tell it how big the house is.

1. Add another **TileMapLayer** as in lesson 1, name it `building`, and paint a house from your tileset.
2. Right-click **Things** › **Add Child Node** › **Node**.
3. Drag its anchor to the middle of the house's foot, the bottom edge of the front wall.
4. **Add component** › **Shadow Body**. A yellow outline of a block appears.
5. Drag the handles until the block fits the picture:

| Handle | Field | Drag it to |
|---|---|---|
| the squares at the sides | **Width** | the edges of the front wall |
| the square at the top of the wall | **Height** | where the roof starts |
| the topmost square | **Depth** | the far edge of the roof |
| the ridge (roof **Sloped** only) | **Rise** | the peak of the roof |
| the round one | **Foot X / Y** | the middle of the foot, if the anchor is not there |

![A Shadow Body fitted to a house, with its card](images/lighting/shadow-body.webp)

The shadow follows while you drag. **Height** matters most: a taller wall throws a longer shadow. **Depth** is how far back the house
reaches; without it the house would be a thin board.

Move **Preview hour** on the card to see another time of day. It is only a preview and is not saved. With **Casts** off, the body throws
no shadow of its own, but other shadows still climb its wall.

Shadows bend up walls and over roofs, on the canvas as in the game.

## Lesson 3: a picture of your own with a shadow

A block is wrong for a tree, a lamp or a fence. Those use the shape of the picture itself.

1. Import the PNG in **Database › Graphics**, or use one from the `forest` folder. Here it is `lamp`.
2. Right-click **Things** › **Add Child Node** › **Node**, and drag it to its place.
3. Right-click that Node › **Add Child Node** › **Sprite**, pick the picture and click the map so that its foot stands on the Node's
   anchor. Press **Esc** to stop placing.
4. Select the Node (not the Sprite) › **Add component** › **Shadow Body** › **Shape: Sprite outline**.

If the shadow starts beside the thing instead of under it, the foot is not on the anchor. Move the Sprite, or change **Foot X / Y**.

To use it again, right-click the Node › **Save Branch as Scene…**. Put the folder in the **Folder** field, not in the name.
From then on you place it like the pine in lesson 1.

**Which shape?**

| Shape | For |
|---|---|
| **Block** | houses, walls, crates |
| **Sprite outline** | anything thin or with an uneven edge |
| **Oval** | characters: a soft spot under the feet that looks the same in any light. **Width**, **Depth**, **Darkness** and **Softness** shape it |
| **None** | no shadow at all, also when the sun or a lamp has **Characters** or **Shadows** on |

## Lesson 4: the sun and the hour

Open **Game Settings** in the sidebar › **Sun and shadows**. These values are for every map without a Sun node.

| Setting | What it does |
|---|---|
| **Shadows** | all shadows on or off |
| **Hour of the day** | the hour the editor shows, and the game's start when no clock runs |
| **Darkness** | 0 is invisible, 1 is black |
| **Moon shadows** | how strong shadows are at night, next to the day's |
| **Longest shadow** | how long they may get, times the height of the thing |
| **Fall** | above 0 leans shadows toward the viewer, below 0 away from the viewer |
| **Softness** | how blurred the edges of shadows are |
| **Characters** | the player and all entities with a sprite throw a shadow |

If the player (or anyone) has a Shadow Body of their own, that one is used instead of the automatic shadow. With the shape **None** they
throw none.

The sun is up from **6 to 18**. Morning shadows fall to the left, afternoon ones to the right, and at noon they are shortest. At 6 and at
18 they fade out, and from 18 to 6 the moon takes over.

In this project the **clock** script moves the sun: the game starts at 8:00 and a minute passes every second. So the game does not
start at the hour set here; that hour is then only what the editor shows.

## Lesson 5: a sun of its own for a map

Your forest should always look like a late afternoon, even when the clock says noon.

1. Right-click the map's top row › **Add Child Node** › **Light** › **Sun**. Where it stands does not matter.
2. On the **Light** card set **Hour** to **Fixed** (the other choice is **Follow the clock**).
3. Drag the end of the **arrow** on the map. It is a shadow: shadows, and later the rays, fall the way it points. The arrow sets **Hour** and
   **Lean** together.
4. Open **Light level** and pull **Light level** down to about `0.6`. Go darker than feels right: rays and lamps add light, and on a bright map
   they wash everything out.

![The Sun node with its arrow and its card](images/lighting/sun-node.webp)

* **Off for a moment**: the eye of the node. A hidden light is off in the game too.
* **Indoors**: add **Indoor light** instead of Sun. It is a Sun with **Sun shines** off: no sun shadows, a dim light level, and lamps do the rest.
* **The same sun in many maps**: right-click the node › **Save Branch as Scene…**, and place that scene in each map. Change the scene and
  every map follows.
* **Without a Sun node** a map uses the Game Settings of lesson 4.

A map that had **Own light** in its settings before now has a Sun node with the same values.

## Lesson 6: god rays, clouds, mist and dust

1. Select the Sun › **God rays** › **Shown**.
2. Put a tree in a ray: it cuts the ray off, and a dark gap runs on behind it.

| Slider | What it does |
|---|---|
| **Count** | how many rays there are across a screen |
| **Thickness** | how wide a ray is next to the gap: `0.1` thin threads, `1` they touch, more and they flow together |
| **Softness** | how soft their edges are |
| **Intensity** | how bright the rays are. The rest of the picture stays as it is |
| **Height** | how high above the ground they begin: high for long shafts, low for short ones |
| **Offset X / Y** | moves all rays sideways or up and down, to put one exactly where you want it |
| **Follow the sun** | on: they run in the direction of the sun, along the shadows, and turn with them through the day. Off: **Slant** sets their direction |
| **Breaks** | cuts them into separate shafts, as if through leaves |
| **Pools** | how bright the ground is where a ray lands |
| **Glow** | a soft haze close around each ray |
| **Animate**, **Speed** | they sway and pulse slowly |

The other sections of the Sun:

* **Clouds**: raise **Cover** and soft shadows drift over the ground, up walls and trees, and cut the god rays off. **Sunny patches** lights up
  the gaps between them.
* **Mist and dust**: mist lies low, and tall things stand out of it. Dust shows in rays and lamp light and is gone in the shade.
* **Edges**: **Rim light** is the bright edge toward the light, and **Rim bloom** makes it glow. **Backlight** says how much the light
  is behind things: their low parts light up, their tops get none of it. It never makes anything darker than the **Light level**. Lamps have them
  too.

To see it move on the canvas, press the play button (**Preview animation**) in the top toolbar. Pause it when you want a still picture. The
game always plays it.

## Lesson 7: lamps

1. Right-click a Node, for example your lamp post, › **Add Child Node** › **Light** › **Lamp**. Or select the post and **Add component** ›
   **Light**.
2. Drag the handles: the round one above is the bulb (**Height**), the square one the edge of the light (**Radius**).
3. Stand a tree beside it: its shadow falls away from the lamp, and gets longer the further away the tree is. Put the lamp **behind** a tree:
   the ground lights up around it, the tree gets only a little of that near its foot (**Backlight**) and a bright edge (**Rim light**).
4. **Shadows › By height**: off, only the distance counts. On, the height of the lamp counts too, as in the real world: a low lamp throws
   long shadows, a high one short ones.

5. **Shadows › Over daylight**: raise it when the lamp's shadows are too faint on a bright map. Near the lamp the sun's shadows fade away by
   themselves.

If the light shines somewhere else than the lamp stands, its foot was moved: set **Place › Foot X / Y** back to 0.

A **Spotlight** (kind **Cone**) shines one way; its handles aim and open it. **Flicker** makes a flame, and **Halo** the glow around the bulb.

The post itself throws no shadow from its own lamp, because it is in the same node. A lamp is hard to see on a bright map: lower the Sun's
**Light level**.

### Day, sunset, night: time profiles

The top of every Light card has the list of **time profiles**: Default, Day, Sunset, Night and your own. They are the same for all lights and
looks of the project.

1. Pick **Night** there (or in the top toolbar). The map now shows the middle of the night.
2. Change the Sun: a lower **Light level**, a bluer **Map tint**, no god rays. These changes belong to Night only. Each one gets a coloured label and
   an arrow that makes it the same as in Default again.
3. **A street lamp**: in **Default** switch **Lit** off, in **Night** switch it on.
4. Pick **Day** and **Sunset** and see that they stayed as they were. What a profile does not change is as in Default.

Below the list you set when the picked profile **comes on**: **By hour**, from an hour on and fading in over some, or **By event**, for example rain,
with the event command **Set Time Profile**. In the game the clock goes from one to the next by itself.

## Lesson 8: a Look with masks

1. Right-click the map's top row › **Add Look**. Its settings are in Properties.

![The Look panel](images/lighting/look-panel.webp)

* **Time profile**: the same list as on a light. Each can have a look of its own.
* **Masks**: **Global** is the whole map and always there. **New** adds a mask, a part of the map, with a small picture of what it selects.
* What you pick there, Global or a mask, has the same two things below it: **Colour grading** and **Shaders**.
* A mask is made of **parts**, as in Lightroom. Pick the mask and press **Add** (this too), **Subtract** (but not this) or **Intersect** (only
  where both are). The half-filled circle turns a part, or the whole mask, inside out.

2. With **Global** picked, choose a preset beside **Colour grading** (you can search the list), or open **Light** and **Color** and move the
   sliders. As soon as you change something, the preset's name turns to **Custom**. Every slider has a number field: type a value, or use the
   up and down keys, with Shift for bigger steps.
3. Under **Shaders** press **Add** and pick **Forest mist**.

**Which layers it colours**

The Look is a row in the Scene panel, and it colours **the rows above it**. A new one is at the bottom, so it colours everything. Drag it up,
for example above your ground, and the ground keeps its own colours while the trees and the player are still coloured. Dropped on the middle of
a Node it goes into that Node and colours only what is in there.

**Colours only where the rays fall**

4. **New** › **God rays**, and raise **Temp**: only the rays get warmer.
5. Under its **Shaders** add **Fireflies**: they fly only in the rays.
6. **Subtract** › **Linear gradient**, and drag it on the map from one side to the other: the effect now fades out toward that side.

| Mask by | Selects | For example |
|---|---|---|
| **God rays**, **Lamp light** | what they light | warmer colours, dust |
| **Shadow** | what lies in the shade | a colder tint |
| **Height map**: High up, Low down, Everything that stands, The ground | what lies between two heights | darker or blurred treetops, mist only on the ground |
| **Colour**, **Brightness** | what has that colour, or is that bright | only the grass |
| **Brush**, gradients, **Marquee** | the part you draw | **Blur** on the far edge of a map; **Water ripple** on open water, but not on the shore |

A gradient or a marquee follows your mouse while the button is down and stays where you let go. **Esc** puts the handles away, and picking
another node does too. **Show mask** paints what the mask selects red, or in black and white.

**Three shaders made for this:** **Dust in the light** (specks and soft discs in rays and lamp light), **Blur** (put it on a mask), and
**Tilt-shift** (the middle of the screen stays sharp, the edges blur).

Shaders run from top to bottom; keep **Bloom** last, so that it makes everything above it glow.

Now press **Export to Game** in the Level card and open the game with `?map=light-lesson`.

## Lesson 9: a shader of your own

The rays of the Sun node know what stands in them. A shader draws freely over the picture. There are three ways, from easy to free:

1. **Other values.** Add one of the shaders in the list and move its sliders.
2. **A changed copy.** In **Database › Shaders**, pick one and press **Duplicate**. Change the code; the preview shows it as you type.
3. **From nothing.** Press **New shader**, replace the code with this, and press **Save**:

```glsl
// @name My sunbeams
// @description Even beams of light.
// @animated
uniform float angle;    // @param 0 90 24 Direction (degrees)
uniform float width;    // @param 10 200 60 Beam width (map px)
uniform float strength; // @param 0 1 0.4 Strength
uniform vec3 colour;    // @color #ffd08a Colour

void main() {
  vec4 base = texture2D(uMainSampler, outTexCoord);  // the picture so far
  vec2 p = worldAt(outTexCoord);                     // where this pixel is on the map
  float r = radians(angle);
  float across = dot(p, vec2(-sin(r), cos(r)));      // how far across the beams it is
  float beam = 0.5 + 0.5 * sin(across / width * 6.28 + uTime * 0.3);
  beam = pow(beam, 4.0);                             // a higher number = thinner beams
  gl_FragColor = vec4(base.rgb + colour * beam * strength * base.a, base.a);
}
```

![The shader page with this shader](images/lighting/shader-page.webp)

It is then in the **Add** list under Shaders of every Look.

How it works: `across` measures how far a pixel lies from a line that runs in the light's direction. All pixels at the same distance get
the same brightness, and that makes a stripe. `sin` repeats the stripes, and `uTime` slides them slowly.

The comments are not decoration, they build the sliders:

| You write | You get |
|---|---|
| `// @name …` | the name in the lists |
| `// @animated` | it is redrawn every frame; needed when you use `uTime` |
| `uniform float x; // @param 0 1 0.4 Label` | a slider from 0 to 1 that starts at 0.4 |
| `uniform vec3 c; // @color #ffd08a Label` | a colour field |

Use `worldAt(outTexCoord)` for positions. It is a place on the map, so the beams stay where they are when the camera moves.

A shader can also ask what the light does at a place on the map: `lightRays(p)`, `lightShadow(p)` and `lightLamps(p)` give 0 to 1,
`lightHeight(p)` the height in pixels. Put `* (1.0 - lightShadow(p))` behind `strength` above and the beams stay out of the shade.
`project/shaders/samples/dust.frag` is a full example.

These beams are perfectly even. **Forest sunlight** uses random noise instead of `sin`, so no two of its beams are alike; read
`project/shaders/forest/sunlight.frag` when you want that.

## Lesson 10: the forest art

* **Scenes** (`project/scenes/forest`): Pine, Tall pine, Wide pine, Young pine, Oak, Autumn oak, bushes, grasses, fern, reeds, rocks, a log,
  a stump, a bench, a lamp, a signpost and a fence. Each has its shadow set up. Place them as in lesson 1.
* **Pictures without a shadow** (`project/graphics/forest`): flowers, mushrooms, lilies and the bridge. Add them as a **Sprite**.
* **The traveller** (`characters/traveller`): a character in the same style, for the player or for others.
* **The ground** of the Golden Forest is one big painting, not tiles. Its path and stream are changed in
  `scripts/tools/forest/layout.mjs`; `node scripts/tools/draw-forest.mjs` draws the pictures again.

**Moving water:** put a picture of water on the map as a Sprite, right-click it › **Add Child Node** › **Look**, and add the shader
**Stream** there. A Look on a
Sprite changes only that Sprite.

## Lesson 11: moving the sun from a script

Make a script on the **Scripts** page and add it to a Node with **Add component** › **Script**. This one gives a map a dim early morning for
as long as the player is on it:

```ts
import { defineScript, prop } from 'elementals'

export default defineScript({
  props: {
    hour: prop.number(6.5, { info: 'The hour the sun stands at here.', min: 0, max: 24, step: 0.25 }),
  },
  enterTree() {
    this.game.sun.use({ hour: this.props.hour, darkness: 0.3 })
  },
  exitTree() {
    this.game.sun.use(null)
  },
})
```

| Call | What it does |
|---|---|
| `this.game.sun.use({ … })` | puts values over the map's sun: `hour`, `darkness`, `maxLength`, `tilt` (Lean), `softness`, `characters` |
| `this.game.sun.use(null)` | takes it away again; leaving the map does too |
| `this.game.sun.night` | true while the moon is up |
| `this.game.sun.hour` | the hour; you can set it, **but the clock sets it again every frame** |

To change the time of day while the clock runs, tell the clock (the import path is for a script in a folder of its own, such as
`scripts/light/evening.ts`):

```ts
import { defineScript } from 'elementals'
import type Clock from '../autoload/clock'

export default defineScript({
  ready() {
    this.game.autoload<typeof Clock>('clock')?.set(18, 30)
  },
})
```

## Lesson 12: dark trees against a burning sun

The look of a forest at sunset: thick orange rays, trees as dark shapes with glowing edges. Start with a map with trees (lesson 1), a Sun node
(lesson 5) and a Look (lesson 8).

**On the Sun**

| Section | Set | Why |
|---|---|---|
| Sun | **Hour** 15, **Sunlight colour** a strong orange (`#ff8a30`) | long shadows, warm light |
| Light level | about 0.4, **Map tint** a dull orange (`#e09868`) | the rays need a dim map to stand out, and **this makes the treetops dark** |
| God rays | **Count** 7, **Thickness** 0.45, **Breaks** 0.35 | few, thick rays with dark gaps |
| God rays | **Intensity** 1, **Pools** 0.6, **Glow** 0.4 | very bright air, and bright ground where they land |
| God rays | **Height** 170 | a little higher than the trees, so the trees cut them off |
| Edges | **Backlight** 0.85 | the rays light the low parts and leave the treetops alone |
| Edges | **Rim light** 1, **Rim bloom** 0.8 | the glowing edge |
| Mist and dust | **Mist** 0.6, **Dust** 0.7 | hides the feet of the trees, specks in the light |

**On the Look**, with Global picked

1. **Color**: **Temp** +20. **Light**: a little **Contrast**, **Shadows** up a little, so the dark trees keep some detail.
2. **Color wheels**: shadows a dark red, highlights yellow. That is what makes it look like fire and not like an orange filter.
3. **Vignette**: soft and dark.
4. **Shaders**: **Bloom** with a high threshold (about 0.7), so only the rays glow; **Fireflies** in orange for the sparks.

If the trees are not dark enough, lower the **Light level**. To darken only them, give the Look a mask **Height map › High up** and lower its
**Exposure**.

## When something looks wrong

| What you see | Why |
|---|---|
| No shadows at all | **Shadows** is off, the Sun's **Sun shines** is off, the hour is close to 6 or 18, or the game runs with `?renderer=canvas` (shadows need WebGL) |
| One thing has no shadow | **Casts** is off, or the Node or its Sprite is hidden |
| A Sprite outline shadow stays empty | the picture is not inside the Node with the Shadow Body, or it is see-through (only pixels at least three quarters solid count) |
| The shadow floats beside the thing | its foot is not on the Node's anchor (lesson 3) |
| It shows in the editor, but not in the game | the ground has a higher **z** than the Node it is in. Put it in a Node with **YSort**, or lower the ground's z |
| The whole map has a colour you did not choose | the Sun's **Light level › Map tint**: white leaves the map as it is painted. **Mist** in the sunlight colour tints it too, and so does a Look |
| Bushes, logs and feet are too dark | raise the Sun's **Light level › Low glow**; **Glow height** is how far up it reaches |
| A character's shadow does not touch its feet | the picture has empty rows under the feet. Open the character's scene, **Add component** › **Shadow Body**, shape **Sprite outline**, and lower **Foot Y** (the player has -3) |
| The house's shadow is a thin strip | **Depth** is too small |
| The player walks in front of a tree they stand behind | the **YSort** component is missing on the Node they are in (lesson 1) |
| God rays do not show | the map is too bright (lower **Light level**), the hour is close to 6 or 18, or **View › Light and shadows** in the top toolbar is off |
| Something keeps its colours though the map has a Look | it is below the Look in the Scene panel: drag the Look below it |
| A second Sun does nothing | a map has one sun: the first shown one from the top of the Scene panel |
| A lamp does not show | the map is too bright, or its **Lit** is off in the time profile you see |
| Something does not show in the editor, but it does in the game | it is switched off in the top toolbar's **View** menu: **Show everything** |
| Rays, clouds, dust and shaders do not move in the editor | press **Preview animation** (the play button in the top toolbar) |
| A lamp shines beside its post | **Place › Foot X / Y** is not 0 |
| The game still shows the old map | press **Export to Game** again |
| The sun jumps back after a script sets it | the clock did it; use `use({ hour })` or the clock's `set` (lesson 11) |

## How it works, in short

1. For every frame the sun's hour becomes one number pair: how far a shadow reaches per pixel of height.
2. Everything with a Shadow Body is laid on the ground along that direction, into a hidden map that remembers how tall it was. Every lamp
   gets such a map too.
3. A pixel is in shadow when something taller than itself lies on its spot. A ray is asked the same all the way up through the air, which
   is how trees cut it.
4. Shadows, light level, lamps and rays are drawn over the map, then the Look (colours, masks, shaders) over all of it.

The long version is in [lighting.md](lighting.md) "How it is drawn".
