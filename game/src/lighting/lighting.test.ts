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
