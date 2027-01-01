# Looks: colour grading, masks, profiles and shaders

Lightroom-style grading of the whole map, a tile or image layer, or one picture. The editor and the game use the same
code (`shared/look/`) and the same GLSL, so what the editor's canvas shows is what the game draws.

## Model (`shared/look/types.ts`)

* A **`LookSet`** is held by a **Look node** (`type: 'look'`): one at the top level of the map's tree (the **map's look**), one in a TileMap, a
  Node or a Sprite. It holds a `default` look and `profiles: { [profileId]: Look }`. While a profile is active,
  its look replaces the default; a subject without one uses its default (`resolveLook`). A look with `enabled: false` is kept
  but not applied.
* A **`Look`** has global adjustments (`adjust`), up to 4 **masks** (each with its own `adjust` and `shaders`), `vignette`, `grain` and
  user **shaders**. Every number is optional (absent = neutral).
* **Adjustments** (`LookAdjust`): Light (exposure, contrast, highlights, shadows, whites, blacks), Color (temperature, tint,
  vibrance, saturation), the 8-band **colour mixer** (`hsl`), **colour grading** wheels (shadows / midtones / highlights /
  global, blending, balance), **curves** (RGB, R, G, B), Effects (texture, clarity, dehaze, fade, a coloured light `overlay`). Each section
  has an eye (`off`). Texture, clarity and dehaze (`DETAIL_KEYS`) look at the neighbouring pixels, so they are a separate
  pass (below) and global only: masks do not offer them.
* **Masks**: components combine top to bottom: `add` (max), `subtract` (m·(1−v)), `intersect` (m·v); each has invert,
  visibility and strength; the mask has amount, invert and visibility. Types: `all`, `linear`, `radial`, `rect`
  (marquee, corner radius + soft edge), `brush` (strokes with size / feather / flow / erase), `color` (Lab ΔE of the
  original pixel, range + softness) `luminance` (a brightness range), and four read from the light map (docs/lighting.md): `rays`, `shadow`, `lamps`, `height` (the add menus have a **Height map** group: High up, Low down, Everything that stands, The ground; also where nothing shines).
  A mask's shaders run on the whole picture and are blended in by the mask (`maskedShaderSource`), so any shader can be masked. Limits: 4 masks, 16 components, 4 brush
  components per look (one per channel of the brush texture). `compileLooks` drops what does not fit and warns.
* **Mask space**: a picture's own look is in the picture's own pixels (unscaled, unflipped; `pictureSubject`); a layer's
  or the map's look is in map pixels.
* **Drop shadow** (`Look.shadow`, `LookShadow`): offset `x/y` (map pixels), `softness` (blur radius, map pixels),
  `opacity` (darkness 0..100, default 50), `color`, `blend` (`normal`, `multiply` (default), `screen`, `add`), `off`. It is
  part of a profile's look, so it changes with the profile and crossfades in transitions, but it is not part of the grade
  (`isNeutralLook` ignores it; presets never carry it). A picture uses its own look's shadow, else its layer's
  (`shadowFor`, inner first); `off: true` on the picture removes the layer's. The map's look has none.
* **Time profiles** live in `project/looks.json` (`LooksFile`: `profiles`, `start`, the author's `presets`), copied to
  `game/public/data/looks.json` by the asset sync. Ids are stable; renaming changes only the name. See below.

## Time profiles

One list for the whole project (morning, night, rain...), followed by every look **and every light** (docs/lighting.md "Time profiles").
`shared/timeProfiles.ts` is the one place that says which is on:

* A profile **begins at an hour** (`begins`, 0 to 23.75) and lasts until the next one begins; it fades in over `fade` hours of the day (absent = 1).
  The three every project starts with are Day (6), Sunset (16) and Night (18); a file saved before there were hours gets these for them.
* One **by event** (`begins: null`, or absent for a profile of your own) is left out by the clock and comes on with **Set Time Profile** or
  `game.look.setProfile`. The game then stays in it until the event picks *By the clock again* (`CLOCK_PROFILE`) or a script calls
  `game.look.followClock(ms)`.
* The clock is `sunState.clock` (the hour the clock script moves), also on a map whose own sun stands still. `lookState.setHour` follows it in 128
  steps per fade, since every step grades the looks again.
* `start` is only used while no profile goes by the clock.
* **In the editor** one profile is in view (`lookView.profile`, `lib/timeProfile.ts`): the canvas shows it, and the Look panel and the Light card
  change it. Picking one moves the previewed sun to the middle of its time (`profileHour`); a **Preview hour** goes on to the profile of that hour.

## What a Look reaches

**A Look colours the rows above it in the Scene panel; the rows below it keep their colours** (schema 13). It is a node like any other, dragged
between the rows (`lookDropWhere` in `lib/sceneOps.ts`: near a row's edge = beside it, over its middle = into it):

* **The map's look** (a Look at the top level, one per map) reaches everything above it, characters included. A new one goes to the bottom, so it
  reaches the whole map; drag it above the ground and the ground stays as painted. The player, whatever is spawned while playing, and the
  light (shadows, rays) over the map are always reached.
* **A Node's look** reaches the sprites and TileMaps of that Node above it.
* A hidden Look does nothing. Dropped where there is one already, the two trade places.

`shared/sceneTree.ts` has the rules, for the editor and the export alike: `mapLookNode`, `mapLookOf`, `outsideMapLook` (the top-level nodes the
map's look leaves alone), `inheritedLook`, `effectiveLook`. Maps and scenes saved before schema 13 kept the map's look in a field (`look`,
`level.look`) and put a Node's Look anywhere; loading puts each at the back of its list (`looksToBack`), so they look as they did.

## How a look is drawn

`shared/look/bake.ts` turns adjustments into a colour function (white balance → exposure → contrast → tone zones →
curves → mixer → vibrance / saturation → grading → overlay → fade). `compile.ts` bakes it into a **32³ LUT**
(a 1024 × 32·(1+masks) atlas: strip 0 global, one strip per mask), packs the mask components into uniforms and
rasterises brush strokes into an RGBA texture. A picture's stack is [its own look (subject space), its layer's look
(world space)]: global adjustments chain, then every mask applies in order; vignette and grain come from the first look
that sets them (frame: the picture's box, or the camera view for layer and map looks). `shader.ts` holds the GLSL
(`lookGrade`) and `lookUniforms`. Any amount of adjustment costs one LUT lookup per pixel (two-strip trilinear) plus the
masks.

**Detail pass** (`LOOK_DETAIL_FRAG`, `lookDetailUniforms`): Lightroom-style texture, clarity and dehaze run after the
grade on the graded image, only when one of them is set (`CompiledLook.detail`, `hasDetail()`; the LUT hash leaves them
out). Texture boosts the difference to a small blur (2 px radius: fine detail), clarity to a wide one (10 px) weighted
to the midtones, both limited (±0.12, ±0.15) so pixel-art edges do not ring; dehaze estimates the haze with the dark
channel prior (the mean of the darkest channel over 5×5 taps 4 px apart, counted where bright and grey:
`smoothstep(0.3, 0.9, dark)`) and removes it (`(c − A) / t + A`, A = 0.95, `t = 1 − 0.45·k·haze`) plus a little
contrast and saturation everywhere, or lays a light haze over it when negative. Keep it gentle: the first version
divided by up to 3.3 and made the map look over-processed. The editor runs it as its own WebGL pass (`lookGL.ts`); the game as the `LookDetail` post pipeline on the
camera (`game/src/look/pipelines.ts`).

**Game** (`game/src/look/`): `LookRuntime` builds the subjects from the `look` properties of the exported map
(`readLooks.ts`). Pictures and tile layers are graded inline by `LookGradePipeline` (a SinglePipeline: no extra
framebuffer); the map's look is one camera PostFX pass (`LookPassPipeline`), so it covers characters too; each user
shader is its own PostFX pipeline. `lookState` holds the active profile and blends between profiles (`mixCompiled`). Walking into a
connected map blends the old map's look into the new one's the same way (`LookRuntime.crossing`; `movedLook` keeps the old one's masks where they
were).
What lies below the map's look is exported with `mapLook: false` (tile layers, picture groups, entities) and noted in `outsideLook.ts` by whatever
draws it. While there is any, `LookReach.ts` puts two passes around the look: the picture is kept as it was, and laid back wherever the look
does not reach; where it reaches is drawn once more as a mask, in the scene's own order, so a tree over the ground covers it and ground over a
tree uncovers it.
Event command **Set Time Profile** `{profile, ms, wait}` (type `setLookProfile`) (the palette's Screen & look section) and the scripts' `game.look` (`profile`, `setProfile(id | null, ms)`, `followClock(ms)`); `?look=<profileId>` starts and stays in a profile, `?look=off` turns looks
off. The UI scene is never graded.

**Editor** (`editor/src/lib/look/`): one WebGL1 canvas (`lookGL.ts`) runs the same `LOOK_PASS_FRAG` and user shaders.
Pictures are graded once per look + placement and cached (`lookDraw.ts`); tile layers grade the visible area at one
pixel per map pixel; the map's look grades the canvas's content Konva layer right after it draws (`lookMapPass.ts`,
`useMapLookPass.ts`). Grid, handles and overlays are on a second Konva layer and stay ungraded.
The canvas draws what lies below the map's look in a group of its own (`below-look`; the `bare` segments of `drawPlan`), and the graded picture is
laid only where the group above it has drawn something.

What an open map costs, above all while Animation (the toolbar's switch, `lookView.animate`) is on. It moves plants in the wind, animated
tiles, shaders and the light; off, as at first, a map is only drawn when something changes:

* **Only what is on screen draws.** A map tab behind another, or the Map Editor behind another view, holds its layers back
  (`hooks/editor/canvas/useStageShown.ts`) and draws once, before the first paint, when it is shown again. In a split view both maps draw.
* **Only what moves is drawn again.** The drawn map stays on the graphics card (`LookGL.keepScene`); when nothing but its light or its
  map look moves, a frame is those passes over it (`gradeMapLayer` with `still`), and the layer itself is not drawn. Light and look go from
  one texture to the next there and back to the canvas once.
* **A drag changes the map once.** While a slider, a curve point or a mask's handle is dragged the new values are a draft
  (`lib/look/lookDraft.ts`): only the canvas and the look's own panel follow it, and the map (with everything that renders from it) gets
  the result when the mouse is let go. The layers it reaches stay on the graphics card meanwhile (`draggedTiles` in `lookDraw.ts`).
* **Brush textures are kept** by what was painted (`shared/look/brush.ts`), so a new look with the same strokes does not paint them again.
  In the game that is most of what opening a map with painted masks cost.
* **Still tile layers are pictures.** A tile layer without an animated tile that is drawn twice alike is kept as a picture
  (`lib/stillDrawing.ts`, up to 48 million pixels, given back after 10 s) that reaches 192 pixels past the view, so a pan slides it along.
* **Light is worked out only when it changes.** Shadows and rays are the costly part; `LookGL.renderLight` keeps them while the frame says the
  same (`sameFrame`): a brush stroke, plants in the wind and animated tiles leave them as they are. A panned map is lit for 160 pixels
  more on every side, and one zoomed out no finer than the screen shows it (`grain` of `LightRenderer.prepare`).
* The canvas of `LookGL` only grows (`drawTo` takes the part drawn on): pictures and the whole map take turns on it, and each new size
  was a new buffer.

**Drop shadows** (`shared/look/shadow.ts`): both renderers draw the subject's silhouette into a canvas and blur its
alpha with the same three-pass box blur (≈ gaussian, `shadowMask`), coloured (`maskPixels`), then draw it just below the
subject, offset, faded and blended. A picture's silhouette is its own frame (blurred by softness ÷ scale, so it is drawn
scaled with it); a tile layer's is baked in chunks of 16 × 16 tiles (`shadowChunk`), each drawn with the tiles around it
so the blur crosses chunk edges, and clipped to its own cells (`chunkShadowMask`), so the chunks tile into exactly the
blur of the whole layer. Shadows fall on what is drawn below the subject; layers above cover them. **Game**:
`LookShadows` (images at the subject's depth, moved just below it; canvas renderer too). **Editor**: `lib/look/shadowDraw.ts`
(cached per picture and crop, and per chunk keyed by the tiles it is made of, so painting rebakes only the touched chunks).

## Editor UI

* **Look panel** (Alt+G, View › Look; `components/editor/look/LookPanel.tsx`): edits the map, the active layer or the
  picked picture (follows the selection; the pin keeps one). The **time profiles** are a list (`TimeProfileList`, also on the Light card; Default + profiles
  with the hour they begin at; the dot = this subject has its own look for that profile; + adds one, ⋯ renames or deletes; below it, when the picked one comes on). Editing a profile without its
  own look copies the default first ("= Default" badge). Below it the look is a **list of masks with Global on top**, as in Lightroom
  (`look/LookMasksEditor.tsx`): Global is the whole picture and cannot be deleted; every mask shows a small picture of what it selects
  (`lib/look/maskThumbs.ts`, white = selected) and is made of parts: **Add**, **Subtract** and **Intersect** each offer every kind of part, a part or the whole
  mask can be inverted, and the picked mask opens its parts. Each entry has the same two things, **colours** (a preset picked from a searchable menu, then the
  adjustment sections; any change turns the preset's name into Custom) and **shaders**. Vignette, grain and shadow belong to Global.
  Sliders have a number field beside them: type, or arrow keys for one step, Shift for ten. Every slider
  commits one undo step on release (`setLook(ref, set, commit)` in `routes/editor.tsx`).
* **Drop shadow**: right-click a tile or image layer, a picture in the Scene panel or a picture on the canvas › **Add
  drop shadow** (in every profile; then the Look panel opens on it, pinned). The Look panel's **Shadow** section sets
  direction, distance, softness, darkness, colour and blend; a picture shows its layer's shadow and can take its own or
  switch it off.
* **Masks on the canvas** (`konva/KonvaMaskEditor.tsx`): the selected component shows handles (linear: start / middle /
  end; radial: centre, width + rotation, height; marquee: corners + move); a brush component paints with left-drag (size / feather / flow in the
  panel). While one is picked the top toolbar has the mask's own **brush** (B), **eraser** (E) and size in place of the map's tools; holding Alt
  swaps the two. A drag listens on the whole window and ends where the button is let go; Esc puts the handles away,
  and so does picking another node. **Show mask**: off, red, black and white, on all the look reaches (the
  mask of a Node's Look shows on the TileMaps and sprites in it, `maskedLook`). A Colour part has an eyedropper
  (looks are hidden while picking, so it samples the original colours).
* **Top toolbar**: the **time profile** menu picks the profile the canvas shows and the panels edit; **View** switches Looks and Shaders off
  (`lookView.enabled`, `lookView.shaders`: off = the colours alone); **Animation** beside it (`look/PreviewAnimation.tsx`) moves all that moves by itself: plants in the wind, animated tiles, shaders, grain and the light. It redraws the canvas only while something shown moves (an animated shader or grain), at 30 fps at most, 8 while the window is not focused, and not at all while it is hidden (`editor/src/lib/frameLoop.ts`, also used by the sprite, GIF and shader previews).
* **Database › Shaders** (`database/ShadersPage.tsx`): write, preview and check user shaders.

## User shaders (`project/shaders/<id>.frag`)

Fragment shaders with a prepended header (`SHADER_HEADER`): `uMainSampler`, `outTexCoord`, `uTime`, `uResolution`,
`uWorld` (uv → map pixels), `uWorldPixel`, `worldAt(uv)`, `uvAt(world)`, and the light at a map pixel: `lightRays(world)`,
`lightShadow(world)`, `lightLamps(world)`, `lightHeight(world)`. Annotations: `// @name`, `// @description`,
`// @animated`, `// @pad N` (room around a picture for glows / outlines), `uniform float x; // @param min max default Label`,
`uniform vec3 c; // @color #hex Label`. The asset sync copies them to `game/public/shaders/` with `data/shaders.json`.
15 samples are in `project/shaders/samples/`.

## Known gaps

See docs/future-issues.md (Looks).
