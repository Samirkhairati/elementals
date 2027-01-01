// Shadow Bodies in the game (docs/lighting.md): the entities' boxes, what the shadow pass draws, the hour scripts move.
import { afterEach, describe, expect, it } from "vitest";
import { defineScript } from "@shared/script/index.ts";
import { DEFAULT_SHADOW_BODY, shadowBox } from "@shared/engine/shadowBody.ts";
import type { ShadowBodyProps } from "@shared/engine/types.ts";
import { defaultGameSettings } from "@shared/gameSettings.ts";
import { makeScriptRig, type ScriptRig } from "@/test/scriptRig";
import { BridgeComponent } from "@/ecs/components/BridgeComponent";
import { SpriteComponent } from "@/ecs/components/SpriteComponent";
import { TransformComponent } from "@/ecs/components/TransformComponent";
import { bridgeShadowsOf, shadowBoxesOf, shadowOvalsOf } from "./shadowBoxes";
import { boxAround, castPlan, faceMesh, pictureTurn, SOFT_MARGIN, solidMesh, VERTEX_FLOATS } from "@shared/light/mesh.ts";
import { outlinesOf, type DrawnPicture } from "./shadowPictures";
import { lampsOf, sunNodeOf } from "./lights";
import { createDefaultComponent } from "@shared/engine/components.ts";
import type { LightProps } from "@shared/engine/types.ts";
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
    expect(shadowBoxesOf(rig.world)).toEqual([{ left: 30, right: 130, back: 152, front: 192, height: 80, rise: 0, casts: true, node: { id: "house" } }]);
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

it("what walks under a bridge throws no shadow on its deck; what stands on it does", () => {
  rig = makeScriptRig();
  const deck = rig.add({ id: "bridge", col: 2, row: 5, sprite: false, collider: false, components: { Bridge: { width: 128, height: 32, offsetX: 48 } } });
  rig.world.getComponent(deck, BridgeComponent)!.deckDepth = 0;
  rig.add({ id: "below", col: 3, row: 5, components: { ShadowBody: {} } });
  expect(shadowBoxesOf(rig.world)).toHaveLength(0);
  rig.add({ id: "above", col: 4, row: 5, parent: "bridge", components: { ShadowBody: {} } });
  expect(shadowBoxesOf(rig.world)).toHaveLength(1);
  // an outline stays, with the deck cut out of it: what still shows beside the bridge has its shadow
  const half = rig.add({ id: "half", col: 3, row: 5, components: { ShadowBody: { shape: "outline" } } });
  const image: DrawnPicture = { x: 112, y: 192, originX: 0.5, originY: 1, displayWidth: 32, displayHeight: 48, flipX: false, flipY: false, depth: 1, visible: true, frame: {} as DrawnPicture["frame"] };
  const [under] = outlinesOf(rig.world, { pictures: [], spriteOf: (e) => (e === half ? image : undefined), characters: false });
  expect(under.cut).toMatchObject({ out: [[expect.any(Number), 160, expect.any(Number), 192]], in: null });
});

it("a bridge throws a shadow once it has a deck, tapering at its Ends", () => {
  rig = makeScriptRig();
  const deck = rig.add({ id: "bridge", col: 2, row: 5, sprite: false, collider: false, components: { Bridge: { width: 128, height: 32, offsetX: 48 } } });
  expect(bridgeShadowsOf(rig.world)).toEqual([]);
  rig.world.getComponent(deck, BridgeComponent)!.deckDepth = 0;
  expect(bridgeShadowsOf(rig.world)).toMatchObject([{ box: [64, 160, 192, 192], ends: ["left", "right"], on: null, out: [[64, 160, 192, 192]] }]);
});

describe("what the light passes draw", () => {
  it("reaches over every map there is", () => {
    expect(boxAround([])).toBeNull();
    expect(boxAround([{ x: 0, y: 0, width: 640, height: 448 }, { x: 128, y: -320, width: 384, height: 320 }])).toEqual({ x: 0, y: -320, width: 640, height: 768 });
  });

  it("shades only where shadows can fall, up to the height they can climb", () => {
    const mesh = faceMesh([box()], EVENING, VIEW)!;
    expect(mesh.shade).toMatchObject({ x: 68, y: 168 - 64, width: 128 });
    expect(mesh.shade.y + mesh.shade.height).toBeGreaterThanOrEqual(200);
    expect(faceMesh([box()], EVENING, VIEW, true)!.shade).toEqual(VIEW);
  });

  it("a body out of sight still throws its shadow into the view; one too far away does not", () => {
    expect(faceMesh([box({}, -50)], EVENING, VIEW)).not.toBeNull();
    expect(faceMesh([box({}, -200)], EVENING, VIEW)).toBeNull();
    expect(faceMesh([], EVENING, VIEW)).toBeNull();
    expect(faceMesh([box({ casts: false })], EVENING, VIEW)).toBeNull();
    expect(castPlan([], [box({}, -50)], EVENING, VIEW)!.boxes).toHaveLength(1);
    expect(castPlan([], [box({ casts: false })], EVENING, VIEW)).toBeNull();
  });

  it("the nearer body is drawn last among the faces, and one that casts nothing is still climbed", () => {
    const near = box({ height: 40, casts: false }, 120, 230);
    const mesh = faceMesh([near, box({ height: 100 }, 100, 200)], EVENING, VIEW)!;
    expect(mesh.faces[mesh.faces.length - 3]).toBe(230);
    expect(mesh.faces.length).toBe(4 * 6 * VERTEX_FLOATS);
  });

  it("the far side of a sloped roof shows on the picture only when flat enough", () => {
    const low = faceMesh([box({ roof: "slope", rise: 8 })], EVENING, VIEW)!;
    const steep = faceMesh([box({ roof: "slope", rise: 30 })], EVENING, VIEW)!;
    expect(low.faces.length).toBe(3 * 6 * VERTEX_FLOATS);
    expect(steep.faces.length).toBe(2 * 6 * VERTEX_FLOATS);
    expect(steep.bias).toBeGreaterThan(low.bias);
  });

  it("what throws a shadow is the whole outside of a body, up to its ridge", () => {
    const solid = solidMesh([box({ roof: "slope", rise: 30 }), box({ casts: false })]);
    const heights = [...solid].filter((_, i) => i % VERTEX_FLOATS === 2);
    expect(Math.max(...heights)).toBe(94);
    expect(Math.min(...heights)).toBe(0);
  });
});

describe("the lights of the running map", () => {
  const light = (props: Partial<LightProps>) => ({ sprite: false, collider: false, components: { Light: props } }) as const;

  it("the first shown sun is the map's; it sets where shadows fall and holds the hour unless it follows the clock", () => {
    rig = makeScriptRig();
    expect(sunNodeOf(rig.world)).toBeNull();
    rig.add({ id: "sun", col: 1, row: 1, ...light({ type: "sun", clock: false, hour: 16, tilt: 0.7 }) });
    rig.add({ id: "other", col: 2, row: 1, ...light({ type: "sun", tilt: -1 }) });
    sunState.hour = 9;
    sunState.node = sunNodeOf(rig.world);
    const settings = defaultGameSettings().sun;
    expect(sunState.hour).toBe(16);
    expect(sunState.settings(settings).tilt).toBe(0.7);
    sunState.use({ hour: 7 });
    expect(sunState.hour).toBe(7);
    sunState.use(null);
    sunState.node = createDefaultComponent("Light", { type: "sun", shines: false }) as LightProps;
    expect(sunState.hour).toBe(9);
    expect(sunState.light(settings).strength).toBe(0);
    sunState.enterMap(undefined);
    expect(sunState.node).toBeNull();
  });

  it("lamps stand where their node stands and know what they hang on; one lit at night comes on with that profile", () => {
    rig = makeScriptRig();
    rig.add({ id: "post", col: 2, row: 5 });
    rig.add({ id: "flame", col: 2, row: 5, parent: "post", ...light({ type: "point", offsetX: 4, height: 40 }) });
    rig.add({ id: "street", col: 6, row: 5, ...light({ type: "cone", lit: false, profiles: { night: { lit: true } } }) });
    expect(lampsOf(rig.world, { from: null, to: "day", t: 1 }, 0)).toMatchObject([{ x: 84, y: 192, height: 40, cone: null, node: { id: "flame", parent: "post" } }]);
    expect(lampsOf(rig.world, { from: "day", to: "night", t: 0.5 }, 0)).toHaveLength(2);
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
    expect(outlines).toEqual([{ image, left: 80, right: 120, top: 100, bottom: 205, foot: 192, casts: true, node: { id: "tree" } }]);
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

  it("None throws nothing even with characters on; an oval lies under the sprite, which stands on it", () => {
    rig = makeScriptRig();
    rig.add({ id: "none", col: 2, row: 5, components: { ShadowBody: { shape: "none" } } });
    rig.add({ id: "oval", col: 6, row: 5, components: { ShadowBody: { shape: "oval", width: 30, depth: 12 } } });
    const outlines = outlinesOf(rig.world, { ...none, spriteOf: () => drawn(), characters: true });
    expect(outlines).toMatchObject([{ casts: false, node: { id: "oval" } }]);
    expect(shadowBoxesOf(rig.world)).toEqual([]);
    expect(shadowOvalsOf(rig.world)).toMatchObject([{ x: 208, y: 192, rx: 15, ry: 6 }]);
  });

  it("the front ones are drawn last", () => {
    rig = makeScriptRig();
    rig.add({ id: "tree", col: 2, row: 5, sprite: false, collider: false, components: { ShadowBody: { shape: "outline" } } });
    const outlines = outlinesOf(rig.world, { ...none, pictures: [{ image: drawn({ depth: 21 }), parent: "tree" }, { image: drawn({ depth: 20.5 }), parent: "tree" }] });
    expect(outlines.map((o) => o.image.depth)).toEqual([20.5, 21]);
  });

  it("the map of them holds every place a shaded pixel looks up", () => {
    const tree = { left: 700, right: 760, top: 200, bottom: 460, foot: 455, casts: true };
    const cast = castPlan([tree], [], { x: 1, y: 0.5 }, VIEW)!;
    expect(cast.pictures).toEqual([tree]);
    expect(cast.top).toBe(255);
    // the top right pixel of the tree looks 255 to the right and 127 down from its foot
    expect(cast.region.x + cast.region.width).toBeGreaterThanOrEqual(760 + 255);
    expect(cast.region.y + cast.region.height).toBeGreaterThanOrEqual(455 + 127);
    expect(cast.region.x).toBeLessThanOrEqual(-SOFT_MARGIN);
  });

  it("the rays also ask the way they came from", () => {
    const tree = { left: 100, right: 160, top: 200, bottom: 460, foot: 455, casts: true };
    const [plain, behind] = [0, 120].map((n) => castPlan([tree], [], { x: 1, y: 0.5 }, VIEW, 100, n)!.region);
    expect([plain.x - behind.x, plain.y - behind.y]).toEqual([120, 180]);
    expect(behind.x + behind.width).toBe(plain.x + plain.width);
  });

  it("a person beside a lamp turns to it, a cart stays as it is drawn", () => {
    const person = { left: 84, right: 116, top: 52, foot: 100 };
    const near = (turn: { x: number; y: number }, x: number, y: number) => {
      expect(turn.x).toBeCloseTo(x);
      expect(turn.y).toBeCloseTo(y);
    };
    near(pictureTurn(person, { x: 100, y: 40 }), 1, 0);
    near(pictureTurn(person, { x: 40, y: 100 }), 0, -1);
    near(pictureTurn(person, { x: 160, y: 100 }), 0, 1);
    near(pictureTurn(person, { x: 100, y: 160 }), 1, 0);
    near(pictureTurn({ ...person, left: 40, right: 160 }, { x: 0, y: 100 }), 1, 0);
  });

  it("one whose shadow is out of sight is left out, and none in sight is nothing to do", () => {
    const far = { left: 2000, right: 2060, top: 200, bottom: 300, foot: 300, casts: true };
    expect(castPlan([far], [], EVENING, VIEW)).toBeNull();
    expect(castPlan([{ ...far, left: 100, right: 160, casts: false }], [], EVENING, VIEW)).toBeNull();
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
