# Sun and shadows

Any Node can carry a **Shadow Body**: an invisible block the sun shines on. The game works out where its shadow falls for the hour
of the day, also on the walls and roofs of other bodies. The art is flat pictures, so the height comes from the author, not from
the picture.

The common use for now is an **empty Node** laid over something that has no size of its own: a house painted with tiles, a cliff.
Tiles and tilesets have no height labels yet (docs/future-issues.md).

New to it? [lighting-tutorial.md](lighting-tutorial.md) walks through every feature step by step, from the first shadow to sunbeams of your own.

## Using it

1. Scene panel › Add Child Node › **Node**, and drag it to the foot of the thing (its anchor = the middle of the foot).
2. Properties › Add component › **Shadow Body**.
3. Fit the yellow outline to the art with the handles: the sides (**Width**), the top of the wall (**Height**), the far edge of the
   roof (**Depth**), the ridge (**Rise**, sloped roofs), the round one moves the foot. The magnet snaps to 4 px. A drag is one undo
   step.
4. The map shows the shadow at once. **Preview hour** on the card shows another hour; it is not saved.

| Field | What it is | On a picture of a house |
|---|---|---|
| Shape | Block (the sizes below) or Sprite outline (next section) | Block |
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

Outline shadows have soft edges: sharp at the foot, softer the higher the part that throws them (**Softness**). They fall on the
ground and on other outlines. Set the node up once and save it as a scene: `project/scenes/forest/*` are trees, plants and props
ready to place.

**Characters** throw their outline without a component when the light says so (off by default: most maps are indoors).

## A map's own light

Level card › Settings… › **Own light** (`settings.sun`, exported as the map property `sun`): the hour, darkness, longest shadow, fall,
softness and characters of this map only, on the canvas and in the game. The clock goes on, but the sun stands still here. A script
can put another light over it: `this.game.sun.use({ hour: 6.5 })`, `use(null)` takes it away; leaving the map ends it too.

## The sun

`shared/sun.ts` `sunAt(hour, settings)` is the one source: the shadow's offset per pixel of height and its strength. The sun is up
from 6 to 18: it rises on the right (morning shadows fall left), stands highest at 12 and sets on the left; the moon does the same
from 18 to 6, weaker. Shadows fade out at the horizon, so nothing jumps from one side to the other.

**Game Settings › Sun and shadows** (`shared/gameSettings.ts`, category `sun`): Shadows on / off, Hour of the day (the editor's and
the game's start), Darkness, Moon shadows, Longest shadow (times the height), Fall (which way shadows lean on top of left and right:
negative = away from the viewer, so front walls stay lit; positive = toward the viewer, front walls in the shade).

**Scripts** read and set `this.game.sun.hour` (0 to 24) and read `game.sun.night`. The `clock` autoload
(`project/scripts/autoload/clock.ts`) sets it every frame, so with it the shadows follow the in-game time (it starts at 8:00) and
the settings' hour only shows in the editor. Without the clock the hour stays the settings' one.

## How the game draws it

`game/src/lighting/`: `shadowBoxes.ts` reads the bodies from the world every frame, `shadowMesh.ts` turns them into triangles (pure),
`SunShadows.ts` is one Phaser `Extern` object (depth 99: over every layer and character, under the debug grid, emotes and UI) that
runs four small WebGL passes, at one texel per map pixel, only over the part of the view shadows can reach:

1. **The height map**: the casting bodies seen from above, their height as the colour (two bytes, 1/32 px).
2. **The faces**: every body's wall and roof, and every outline, where they are on the picture, with their height. The view is oblique: a point `z`
   above the ground at map row `y` is drawn at row `y - z`, so a pixel of a wall belongs to the ground at the wall's foot.
3. **The walk**: from what each pixel shows, step toward the sun; if the height map is higher than the ray, the pixel is in shadow.
   Outlines are looked up instead of walked to: their shadows are drawn on the ground into a map of their own that keeps the height
   of what throws them (the higher wins); a pixel at height `z` over the ground point `p` looks at `p + sun * z` and is in shadow
   when something higher than itself is there. 28 samples around it, spread by the height difference, make the soft edge.
4. **The overlay**: the result in a dark blue over the view. The map's Look grades it with the rest.

`shared/engine/shadowBody.ts` has the same rules without WebGL (`inShadow`, `heightAt`), for tests; the two agree but for pixels on
the edges. About 1 ms per frame on an Apple M3 with 60 bodies in view.

The editor (`konva/KonvaShadowBodies.tsx`, `lib/shadowBodyHandles.ts`) draws the exact outline on flat ground (`shadowPolygon`) and
leaves out the bodies themselves; it does not show a shadow climbing another body.

## The Golden Forest

`demo-forest` (`npm run demo:forest`; the game menu's Maps page, or `?map=demo-forest`) puts all of it together: outline shadows under
an own light, and a map Look for the mood (a warm grade, masks where the lanterns shine, the shaders `forest/sunlight` = light
patches and beams, `forest/mist`, fireflies and bloom; the stream's surface has `forest/water`). Its pictures are drawn by
`scripts/tools/draw-forest.mjs`: single trees, plants and props in `project/graphics/forest`, and the ground as one painting
(`ground/`), so its path and stream are changed in `scripts/tools/forest/layout.mjs`, not with tiles. About 6 ms per frame on an Apple
M3 at 1600 x 900, 1.3 of them shadows.

## Limits

WebGL only (`?renderer=canvas` has no shadows). A character standing in front of a shaded piece of ground is darkened with it. More
in docs/future-issues.md "Sun and shadows".
