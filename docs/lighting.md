# Lights and shadows

Any Node can carry a **Shadow Body**: an invisible block the sun shines on. The game works out where its shadow falls for the hour
of the day, also on the walls and roofs of other bodies. The art is flat pictures, so the height comes from the author, not from
the picture.

The common use for now is an **empty Node** laid over something that has no size of its own: a house painted with tiles, a cliff.
Tiles and tilesets have no height labels yet (docs/future-issues.md).

New to it? [lighting-tutorial.md](lighting-tutorial.md) walks through every feature step by step.

What shines is a component too: a **Light** on a Node is the map's sun or a lamp ("Lights" below).

## Shadow Bodies

1. Scene panel › Add Child Node › **Node**, and drag it to the foot of the thing (its anchor = the middle of the foot).
2. Properties › Add component › **Shadow Body**.
3. Fit the yellow outline to the art with the handles: the sides (**Width**), the top of the wall (**Height**), the far edge of the
   roof (**Depth**), the ridge (**Rise**, sloped roofs), the round one moves the foot. The magnet snaps to 4 px. A drag is one undo
   step.
4. The map shows the shadow at once. **Preview hour** on the card shows another hour; it is not saved.

| Field | What it is | On a picture of a house |
|---|---|---|
| Shape | Block (the sizes below), Sprite outline (next section), Oval (a soft spot under the foot, the same in any light, with its own Darkness and Softness) or None (no shadow, whatever the lights say) | Block |
| Casts | throws a shadow; off = only other shadows climb it | |
| Width | left to right | the front wall's width |
| Height | foot to top of the wall; a taller body throws a longer shadow | ground to where the roof starts |
| Depth | how far back it reaches over the ground | how much roof shows above the wall |
| Roof, Rise | flat, or a ridge left to right across the middle, `Rise` above the wall | the peak of a gable |
| Foot X / Y | where the middle of the foot is, from the node's anchor | |

A body travels with its node, is part of a scene like any component, and has no shadow while the node's sprite (or its parent) is
hidden. Turning a node does not turn its body.

## Outlines

With **Shape: Sprite outline** the node's own sprites throw the shadow: a tree's has its branches, a lamp's its hook. The sprites stand
upright on the node's anchor (moved by Foot Y): a pixel 40 rows above the foot is 40 px high. Good for trees, bushes, rocks, posts and
people; a house wants a block, because an outline has no depth. Put the sprite so that its foot is on the anchor; a soft dark spot
painted under the foot is not part of the outline (only pixels more than three quarters opaque are).

Shadows (of blocks too) have soft edges: sharp at the foot, softer the higher the part that throws them (**Softness** of the light; 0 =
sharp everywhere). They fall on the ground, on other outlines and up the walls of blocks. Set the node up once and save it as a scene: `project/scenes/forest/*` are trees, plants and props
ready to place.

**Characters** throw their outline without a component when the light says so (off by default: most maps are indoors). A character with a
Shadow Body anywhere inside it throws that one instead; the shape None = no shadow.

At bridges the shadows keep to the level of who throws them (`ShadowCut`, worked out by `shadowCutOf` in `game/src/ecs/bridges.ts`, cut per
picture in the shaders): what stands on the ground throws none onto a deck above it, and from a deck none falls past its rails.

## Bridges

A bridge with art of its own throws a shadow on the ground (or water) and on every lower bridge it crosses, `BRIDGE_HEIGHT` px higher per
level: along its lower side, longer on the side away from the sun, and nothing at its Ends, where the deck is as high as the ground. It is
as dark and soft as the sun's other shadows. `shared/light/bridgeShadow.ts` works out what it falls on, `DECK_FRAG` draws it into the light map.

## Lights

**Add Child Node › Light** offers four ready ones (`LIGHT_NODES`: Sun, Indoor light, Lamp, Spotlight); any Node can take a **Light** from Add component. The fields are in
[node-reference.md](node-reference.md) "Light", their sections in `shared/engine/light.ts`.

| Kind | What it is | On the map |
|---|---|---|
| **Sun** | the light of the whole map: shadows, light level, god rays | an arrow: the way shadows fall. Dragging it sets the hour and the lean |
| **Point** | a lamp that shines all around (Colour, Strength, Radius, Height, Halo, Flicker, Lit) | the bulb (Height), the edge (Radius), the foot |
| **Cone** | a lamp that shines one way | the same, and where it points and how wide it opens |

* **One sun per map**: the first shown one in the tree. None = the Game Settings' sun. Where its node stands does not matter. **Follow the
  clock** off = it stands still at its own Hour. **Sun shines** off = indoors: no sun or moon, only the Light level and the lamps.
* **To share a sun** between maps, save the node as a scene (Save Branch as Scene…) and place an instance in each; an instance may
  override single fields.
* **The eye switches a light off**, on the canvas and in the game (a hidden light is not exported).
* **Lamps show where the map is dark**: lower the sun's Light level. A lamp's shadows go away from it and grow with the distance (up to Shadow
  length at the edge of its light); **By height** on = by the lamp's height too, as in the real world: a low lamp throws long ones. What hangs
  in the same node as the lamp (its own post) throws none. People and trees **turn toward the lamp** to throw their shadow (`pictureTurn`), so it
  shows from every side; what is much wider than tall stays as drawn.
* **A lamp and the sun**: lamp light clears the sun's shadows where it falls, and the lamp's own shadows take over. **Over daylight** (0 to 1) is how
  much those also darken what the sun lights: raise it when they hardly show on a bright map, 0 = they only take away the lamp's own light.
* **Edges** (every kind of light): **Rim light** brightens the edge of things that faces the light, most where a god ray touches it, and **Rim
  bloom** lets that edge glow past itself. **Backlight** is for what stands between the light and the viewer: **the higher up, the less** of the
  light (rays, sunny patches, a lamp) it gets (the height of the light map), and its foot catches what the bright ground throws back, more on a dim
  map (**Light level › Low glow**, how much, and **Glow height**, how far up; the same height the rays reach). It only shares out what is added: nothing gets darker than the light level, so dark treetops come from a low **Light level**.
* A lamp shines where its foot is: the node's anchor moved by **Place › Foot X / Y** (0 for a new one), its bulb Height above that.
* A map's old own light (`settings.sun`) becomes a Sun node when the editor loads it (`shared/ownSun.ts`); nothing is written until you
  edit. A map not opened since is exported with the old setting, which the game still reads.
* The top toolbar's **View › Light and shadows** switches the light on the canvas off, to see the art as it is; **View › Lights** puts a mark on
  every Node with a Light.

### Time profiles

Every value of a light but its Kind can be different per **time profile**: the project's one list of times of day and weathers, which the looks
use too (docs/looks.md "Time profiles"). The list is on top of the Light card. In **Default** you set the light itself; with a profile picked, a
change belongs to that profile alone (`LightProps.profiles[id]`, only the changed fields), its label turns coloured and its arrow gives it
Default's value again. `lightIn(props, profile)` is the light in a profile. A new Sun comes with a dimmer, blue **Night**; a street lamp is **Lit** off
in Default and on in Night.

From one profile to the next the game blends the two finished lights (`crossDaylight` for the sun, `crossLamp` for a lamp), so anything may
differ, also whether a lamp is lit or rays are shown. Before there were time profiles a light had a Night level, a Night tint and *Lit: At night*:
`lightWithProfiles` (`shared/engine/light.ts`) reads those as values of the profile `night` (a sun that stands still keeps the light it had at its
hour); nothing is written until you change that light.

A script puts another light over the sun's: `this.game.sun.use({ hour: 6.5 })`, `use(null)` takes it away; leaving the map ends it too.

### God rays, clouds, mist and dust

Sections of a Sun. All of them are in the map, not a picture over it: what stands there (every Shadow Body and character) cuts them off.

* **God rays**: shafts in the air. **Offset X / Y** moves them over the map, to put one where you want it. **Count** (per 32 tiles), **Thickness** (a ray's width as a part of the way to the next one, so it means the
  same for any count), Softness, **Intensity** (adds light in the rays only; the rest of the picture stays), **Height** (how far up they begin,
  so how long they are), Breaks (holes along a ray), **Pools** (light where they land), **Glow** (a haze close around each ray), Animate and
  Speed. **Follow the sun** (on for a new one) runs them along the shadows on the picture, at any hour (`raysAlong` in `frame.ts`); off = a Slant of their own. They want a dim map: Light level around 0.6.
  What stands in a ray **cuts it off**: no ray shows on the thing itself, and a gap runs on behind it along the ray, longer the taller it is
  (`HOLD_MIN`, `HOLD_MAX`, `HOLD_OWN` in `shaders.ts`: a picture is flat, what it shows is not). The Height counts as at least 60 px (`RAY_HEIGHT_MIN`): below that there would be no air to be cut.
* **Clouds**: Cover, Darkness, Sunny patches (the gaps light up), Size, Softness, Speed, Drift to. Their shadows fall on the ground and up what
  stands on it, and they cut the rays off.
* **Mist and dust**: puffs of low fog with a height (tall things stand out of it, light and shadow show in it), and specks that are bright in
  rays and lamp light and gone in the shade.

**Preview animation** (the play button in the top toolbar, also on the cards: `lookView.animate`) moves all of it, shaders and flickering lamps
on the canvas; the game always does.

### Connected maps

The maps of a group (docs/maps.md "Map groups and connections") are lit together, by the sun of the map the player is in. Lamps, Shadow Bodies and
characters of the maps next door count before the player crosses (`game/src/world/stillMap.ts`); they go by
the same time profile. When the player walks across, the light goes over from one map's sun to the other's in 1.5 seconds
(`shared/light/daylight.ts` `crossDaylight`, started by `MapLighting.crossing`): numbers blend; rays, clouds, mist and dust that lie or move
differently fade out and then in, instead of sweeping over the screen. Clouds, rays, mist and dust count their places from the group's first
tile (`LightFrame.origin`), so they do not jump at the edge, and no light falls beside the maps (`LightFrame.grounds`). A warp shows the new
light at once.

### Looks that read the light

The renderer leaves a **light map** behind: shadow, rays, height and lamp light of every map pixel. Masks of a Look can select by it
(New mask › Light: **God rays, Shadow, Lamp light**; New mask › **Height map**; each a range), so colours *and shaders* apply only there; shaders read it with
`lightRays(world)`, `lightShadow(world)`, `lightLamps(world)` (0 to 1) and `lightHeight(world)` (map pixels). `samples/dust` does. A map's own
look sees this frame's light, a layer's or picture's the frame before.

## The sun's hour

`shared/sun.ts` `sunAt(hour, settings)` is the one source: the shadow's offset per pixel of height and its strength. The sun is up
from 6 to 18: it rises on the right (morning shadows fall left), stands highest at 12 and sets on the left; the moon does the same
from 18 to 6, weaker. Shadows fade out at the horizon, so nothing jumps from one side to the other.

**Game Settings › Sun and shadows** (`shared/gameSettings.ts`, category `sun`): Shadows on / off, Hour of the day (the editor's and
the game's start), Darkness, Moon shadows, Longest shadow (times the height), Fall (which way shadows lean on top of left and right:
negative = away from the viewer, so front walls stay lit; positive = toward the viewer, front walls in the shade).

**Scripts** read and set `this.game.sun.hour` (0 to 24) and read `game.sun.night`. The `clock` autoload
(`project/scripts/autoload/clock.ts`) sets it every frame, so with it the shadows follow the in-game time (it starts at 8:00) and
the settings' hour only shows in the editor. Without the clock the hour stays the settings' one.

## How it is drawn

`shared/light/` draws the light for the game and the editor alike, in plain WebGL, so the canvas shows what the game shows:

* `frame.ts` (pure): a **`LightFrame`** = the area, the boxes, pictures and ovals that stand, the sun, the sky (clouds, mist, dust), the rays,
  the lamps, the light level.
  The game fills it from its world (`game/src/lighting/`: `shadowBoxes.ts`, `shadowPictures.ts`, `lights.ts`, `MapLighting.ts`, one Phaser
  `Extern` at depth 99), the editor from the open tree (`editor/src/lib/look/mapLight.ts`, drawn by the map's look pass).
* `mesh.ts` (pure): the triangles of the bodies, and which of them matter for an area (`castPlan`).
* `shaders.ts`, `renderer.ts`: the passes, one texel per map pixel, only where light can change something.

1. **Faces**: every wall, roof and outline where it is on the picture, with its height. The view is oblique: a point `z` above the ground at
   map row `y` is drawn at row `y - z`, so a pixel of a wall belongs to the ground at the wall's foot.
2. **A cast map per light**: everything that throws, drawn on the ground along that light, keeping the height of what throws (the higher
   wins). A pixel at height `z` over the ground point `p` looks at `p + sun * z` and is in shadow when something higher than itself is there;
   samples around it, spread by the height difference, make the soft edge. A lamp's map is the same with its perspective.
3. **Rays**: 20 steps up through the air over each pixel, closer together near the ground where the air is thicker, ask the cast map whether the
   light gets there, after 16 back along the way it came. Each pixel of a 4 x 4 square starts elsewhere in its first step; `SMOOTH_FRAG`
   makes one of them, within one thing only. It is by far the heaviest pass, so it is worked out for every second pixel across
   (`BEAM_SHRINK`) and `SMOOTH_FRAG` fills in the others. (Every second one down as well makes the edges of rays lumpy, more steps instead
   change how bright they are.)
4. **Edges**: the bright edges of every light in one map; what should bloom is blurred in a smaller one and added on top.
5. **The light map** (above), then the picture: shadows as a dark blue, the light level times lamps and pools, the rays added on top.

`shared/engine/shadowBody.ts` has the shadow rules without WebGL (`inShadow`, `heightAt`), for tests. In the Golden Forest (262 outlines, 3
lamps, rays) all of it took about 3.1 ms per frame on an Apple M3, about a third of it the rays; that was before the rays lost their arrays
and branches (below), which took a quarter off on a map of 75 outlines.

What keeps it cheap, and should stay so:

* Pictures that follow each other with the same texture are one draw (`pictureVertices`; what differs per picture is in its vertices).
* Nothing is asked back from the graphics card in a frame (`gl.getParameter` of the scissor's box or the clear colour waits for it).
* A pass over one lamp draws only the square it reaches.
* No arrays and no branches in the inner loops of the rays (`BEAMS_FRAG`): the four rays around a pixel are the components of a `vec4`, and
  `castAt` multiplies what lies beside the map away. What a pixel belongs to goes along in the rays' alpha (`THING`), so smoothing them
  reads one texture, not two.
* The same light twice is worked out once: `prepare` keeps its maps while `sameLight` holds and they cover the view, so a pan or zoom in the
  editor only lays them over the picture again. The editor gives it the map as `room`: from the second step of a pan on more than the view
  is worked out (`roomier`). Rays and clouds that move make every frame new.

**Nothing may depend on where the view begins**, or shadows and rays jitter while the camera moves: the area is grown to a grid of the map
(`steadyArea`: the pattern of the rays repeats every 8 x 4 texels), the cast maps' ground and the unit of their heights come in steps of 32
(`CAST_STEP`, `castTop`).

## The Golden Forest

`demo-forest` (`npm run demo:forest`; the game menu's Maps page, or `?map=demo-forest`) puts all of it together: a Sun node with god rays
over a dim forest, lantern posts with a Light in their scene, and a map Look for the mood (a warm grade, a mask on the god rays with
fireflies in it, `forest/mist`, dust, a slight tilt-shift, bloom; the stream's surface has `forest/water`). Its pictures are drawn by
`scripts/tools/draw-forest.mjs`: single trees, plants and props in `project/graphics/forest`, and the ground as one painting
(`ground/`), so its path and stream are changed in `scripts/tools/forest/layout.mjs`, not with tiles.

## Limits

WebGL only (`?renderer=canvas` has no lights or shadows). A character standing in front of a shaded piece of ground is darkened with it. More
in docs/future-issues.md "Sun and shadows".
