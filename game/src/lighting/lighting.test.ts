// Shadow Bodies in the game (docs/lighting.md): the entities' boxes, what the shadow pass draws, the hour scripts move.
import { afterEach, describe, expect, it } from "vitest";
import { defineScript } from "@shared/script/index.ts";
import { DEFAULT_SHADOW_BODY, shadowBox } from "@shared/engine/shadowBody.ts";
import type { ShadowBodyProps } from "@shared/engine/types.ts";
import { defaultGameSettings } from "@shared/gameSettings.ts";
import { makeScriptRig, type ScriptRig } from "@/test/scriptRig";
import { SpriteComponent } from "@/ecs/components/SpriteComponent";
import { TransformComponent } from "@/ecs/components/TransformComponent";
import { shadowBoxesOf } from "./shadowBoxes";
import { buildShadowMesh, VERTEX_FLOATS } from "./shadowMesh";
import { castMap, outlinesOf, SOFT_MARGIN, type DrawnPicture } from "./shadowPictures";
import { readMapProps } from "@/world/mapProps";
import { sunState } from "./sunState";

let rig: ScriptRig;
afterEach(() => rig?.dispose());

const box = (over: Partial<ShadowBodyProps> = {}, x = 100, y = 200) => shadowBox({ ...DEFAULT_SHADOW_BODY, ...over }, x, y);
const VIEW = { x: 0, y: 0, width: 800, height: 450 };
const EVENING = { x: 1, y: 0 };

describe("the bodies of the map", () => {
  it("an empty node with a Shadow Body has one, and it moves with the node", () => {
    rig = makeScriptRig();
    const house = rig.add({ id: "house", col: 2, row: 5, sprite: false, collider: false, components: { ShadowBody: { width: 100, height: 80, depth: 40 } } });
    expect(shadowBoxesOf(rig.world)).toEqual([{ left: 30, right: 130, back: 152, front: 192, height: 80, rise: 0, casts: true }]);
    rig.world.getComponent(house, TransformComponent)!.x += 32;
    expect(shadowBoxesOf(rig.world)[0].left).toBe(62);
  });

  it("one whose sprite is hidden has no shadow", () => {
    rig = makeScriptRig();
    const tree = rig.add({ id: "tree", collider: false, components: { ShadowBody: {} } });
    expect(shadowBoxesOf(rig.world)).toHaveLength(1);
    rig.world.getComponent(tree, SpriteComponent)!.visible = false;
    expect(shadowBoxesOf(rig.world)).toEqual([]);
  });
});

describe("what the shadow pass draws", () => {
  it("shades only where shadows can fall, up to the height they can climb", () => {
    const mesh = buildShadowMesh([box()], EVENING, VIEW)!;
    expect(mesh.shade).toMatchObject({ x: 68, y: 168 - 64, width: 128 });
    expect(mesh.shade.y + mesh.shade.height).toBeGreaterThanOrEqual(200);
    expect(mesh.ground).toEqual({ x: 68, y: 168, width: 64, height: 32 });
    expect(mesh.top).toBe(64);
  });

  it("a body out of sight still throws its shadow into the view; one too far away does not", () => {
    expect(buildShadowMesh([box({}, -50)], EVENING, VIEW)).not.toBeNull();
    expect(buildShadowMesh([box({}, -200)], EVENING, VIEW)).toBeNull();
    expect(buildShadowMesh([], EVENING, VIEW)).toBeNull();
    expect(buildShadowMesh([box({ casts: false })], EVENING, VIEW)).toBeNull();
  });

  it("the taller body is drawn last among the casters, the nearer one last among the faces", () => {
    const tall = box({ height: 100 }, 100, 200);
    const near = box({ height: 40 }, 120, 230);
    const mesh = buildShadowMesh([tall, near], EVENING, VIEW)!;
    expect(mesh.casters[mesh.casters.length - 2]).toBe(100);
    expect(mesh.faces[mesh.faces.length - 3]).toBe(230);
    // one roof strip each; roof and wall each
    expect(mesh.casters.length).toBe(2 * 6 * VERTEX_FLOATS);
    expect(mesh.faces.length).toBe(4 * 6 * VERTEX_FLOATS);
  });

  it("a body that casts nothing is still climbed", () => {
    const mesh = buildShadowMesh([box(), box({ casts: false }, 170)], EVENING, VIEW)!;
    expect(mesh.casters.length).toBe(6 * VERTEX_FLOATS);
    expect(mesh.faces.length).toBe(4 * 6 * VERTEX_FLOATS);
  });

  it("a sloped roof has two sides seen from above; its far side shows on the picture only when flat enough", () => {
    const low = buildShadowMesh([box({ roof: "slope", rise: 8 })], EVENING, VIEW)!;
    const steep = buildShadowMesh([box({ roof: "slope", rise: 30 })], EVENING, VIEW)!;
    expect(low.casters.length).toBe(2 * 6 * VERTEX_FLOATS);
    expect(low.faces.length).toBe(3 * 6 * VERTEX_FLOATS);
    expect(steep.faces.length).toBe(2 * 6 * VERTEX_FLOATS);
    expect(steep.top).toBe(94);
    expect(steep.bias).toBeGreaterThan(low.bias);
  });
});

describe("the sun of the running game", () => {
  it("scripts read and move the hour; past midnight it starts again", async () => {
    sunState.hour = 9;
    let seen = 0;
    const script = defineScript({
      ready() {
        seen = this.game.sun.hour;
        this.game.sun.hour = 26;
      },
    });
    rig = makeScriptRig({ scripts: { "t/sun": script }, autoloads: [{ name: "sun", script: "t/sun" }] });
    await rig.frames(1);
    expect(seen).toBe(9);
    expect(sunState.hour).toBe(2);
    expect(sunState.light(defaultGameSettings().sun).night).toBe(true);
  });
});

describe("the shadows of sprite outlines", () => {
  const drawn = (over: Partial<DrawnPicture> = {}): DrawnPicture => ({ x: 100, y: 205, originX: 0.5, originY: 1, displayWidth: 40, displayHeight: 105, flipX: false, flipY: false, depth: 20, visible: true, frame: {} as DrawnPicture["frame"], ...over });
  const none = { pictures: [], spriteOf: () => undefined, characters: false };

  it("are thrown by the pictures of a node whose body has that shape, standing on the node's anchor", () => {
    rig = makeScriptRig();
    rig.add({ id: "tree", col: 2, row: 5, sprite: false, collider: false, components: { ShadowBody: { shape: "outline" } } });
    rig.add({ id: "house", col: 6, row: 5, sprite: false, collider: false, components: { ShadowBody: {} } });
    const image = drawn();
    const outlines = outlinesOf(rig.world, { ...none, pictures: [{ image, parent: "tree" }, { image: drawn(), parent: "house" }, { image: drawn() }] });
    expect(outlines).toEqual([{ image, left: 80, right: 120, top: 100, bottom: 205, foot: 192, casts: true }]);
    // and such a body is no block
    expect(shadowBoxesOf(rig.world)).toHaveLength(1);
  });

  it("characters throw theirs only when the light says so", () => {
    rig = makeScriptRig();
    rig.add({ id: "npc", col: 2, row: 5 });
    expect(outlinesOf(rig.world, { ...none, spriteOf: () => drawn() })).toEqual([]);
    expect(outlinesOf(rig.world, { ...none, spriteOf: () => drawn(), characters: true })).toHaveLength(1);
  });

  it("a Shadow Body on a character, or on a node of it, replaces the automatic one", () => {
    rig = makeScriptRig();
    rig.add({ id: "own", col: 2, row: 5, components: { ShadowBody: {} } });
    rig.add({ id: "parent", col: 4, row: 5 });
    rig.add({ id: "part", col: 4, row: 5, parent: "parent", sprite: false, collider: false, components: { ShadowBody: {} } });
    rig.add({ id: "root", col: 6, row: 5, sprite: false, collider: false, components: { ShadowBody: { casts: false } } });
    rig.add({ id: "body", col: 6, row: 5, parent: "root" });
    expect(outlinesOf(rig.world, { ...none, spriteOf: () => drawn(), characters: true })).toEqual([]);
  });

  it("the front ones are drawn last", () => {
    rig = makeScriptRig();
    rig.add({ id: "tree", col: 2, row: 5, sprite: false, collider: false, components: { ShadowBody: { shape: "outline" } } });
    const outlines = outlinesOf(rig.world, { ...none, pictures: [{ image: drawn({ depth: 21 }), parent: "tree" }, { image: drawn({ depth: 20.5 }), parent: "tree" }] });
    expect(outlines.map((o) => o.image.depth)).toEqual([20.5, 21]);
  });

  it("the map of them holds every place a shaded pixel looks up", () => {
    const tree = { image: null, left: 700, right: 760, top: 200, bottom: 460, foot: 455, casts: true };
    const cast = castMap([tree], { x: 1, y: 0.5 }, VIEW)!;
    expect(cast.faces).toEqual([tree]);
    expect(cast.top).toBe(255);
    // the top right pixel of the tree looks 255 to the right and 127 down from its foot
    expect(cast.region.x + cast.region.width).toBeGreaterThanOrEqual(760 + 255);
    expect(cast.region.y + cast.region.height).toBeGreaterThanOrEqual(455 + 127);
    expect(cast.region.x).toBeLessThanOrEqual(-SOFT_MARGIN);
  });

  it("one whose shadow is out of sight is left out, and none in sight is nothing to do", () => {
    const far = { image: null, left: 2000, right: 2060, top: 200, bottom: 300, foot: 300, casts: true };
    expect(castMap([far], EVENING, VIEW)).toBeNull();
    expect(castMap([{ ...far, left: 100, right: 160, casts: false }], EVENING, VIEW)).toBeNull();
  });
});

describe("a map's own light", () => {
  const settings = defaultGameSettings().sun;
  afterEach(() => sunState.enterMap(undefined));

  it("wins over the game settings and holds the hour; leaving the map ends it", () => {
    sunState.hour = 8;
    sunState.enterMap(readMapProps({ properties: [{ name: "sun", type: "string", value: '{"hour":16.5,"tilt":0.45,"characters":true,"darkness":7,"odd":1}' }] }).sun);
    expect(sunState.hour).toBe(16.5);
    expect(sunState.settings(settings)).toEqual({ ...settings, tilt: 0.45, characters: true, darkness: 1 });
    sunState.hour = 9;
    expect(sunState.hour).toBe(16.5);
    sunState.enterMap(undefined);
    expect(sunState.hour).toBe(9);
    expect(sunState.settings(settings)).toEqual(settings);
  });

  it("a script's light goes over the map's until null", () => {
    sunState.enterMap({ hour: 16, tilt: 0.4 });
    sunState.use({ hour: 6.5 });
    expect(sunState.hour).toBe(6.5);
    expect(sunState.settings(settings).tilt).toBe(0.4);
    sunState.use(null);
    expect(sunState.hour).toBe(16);
  });

  it("a broken property is no light", () => {
    expect(readMapProps({ properties: [{ name: "sun", type: "string", value: "{" }] }).sun).toBeUndefined();
  });
});
