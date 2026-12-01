// The camera commands (Camera Follow / Pan / Zoom / Reset) and the Camera component, on the Game scene's CameraController.
import { describe, expect, it } from "vitest";
import { createCommand } from "@shared/engine/index.ts";
import { makeRig } from "@/test/rig";

describe("the Camera component", () => {
  it("the first current Camera of the map is followed instead of the player, with its offset, zoom and box", async () => {
    const rig = makeRig();
    rig.addPlayer(5, 5);
    rig.add({ id: "off", col: 1, row: 1, sprite: false, collider: false, camera: { current: false } });
    const room = rig.add({ id: "room", col: 20, row: 10, sprite: false, collider: false, camera: { offsetY: 0, zoom: 2, limit: "box", limitX: 15, limitY: 5, limitW: 10, limitH: 10 } });
    await rig.advance(16);
    const f = rig.camera.frame;
    expect(f.following).toBe(room);
    expect(f.look).toEqual({ x: 20 * 32 + 16, y: 11 * 32 });
    expect(f.zoom).toBe(2);
    expect(rig.camera.frame).toMatchObject({ limits: { limit: "box", limitX: 15, limitW: 10 } });
  });

  it("without one the player's body is in the middle", async () => {
    const rig = makeRig();
    const player = rig.addPlayer(5, 5);
    await rig.advance(16);
    expect(rig.camera.frame).toMatchObject({ following: player, look: { x: 5 * 32 + 16, y: 6 * 32 - 24 }, zoom: 1 });
  });
});

describe("camera commands", () => {
  it("Camera Follow glides to a node and waits; Camera Reset brings it back", async () => {
    const rig = makeRig();
    const player = rig.addPlayer(5, 5);
    const npc = rig.add({ id: "npc", col: 15, row: 5, sprite: false, collider: false });
    await rig.advance(16);
    const run = rig.runCommands([createCommand("cameraFollow", { target: { entity: "npc" }, ms: 400 })]);
    let done = false;
    void run!.done.then(() => (done = true));
    await rig.advance(208);
    expect(done).toBe(false);
    expect(rig.camera.frame.look!.x).toBeGreaterThan(5 * 32 + 16);
    expect(rig.camera.frame.look!.x).toBeLessThan(15 * 32 + 16);
    await rig.advance(240);
    expect(done).toBe(true);
    expect(rig.camera.frame.following).toBe(npc);
    await rig.runCommands([createCommand("cameraReset", { ms: 0 })])!.done;
    await rig.advance(16);
    expect(rig.camera.frame.following).toBe(player);
  });

  it("Set Current Camera makes a node's Camera current (Camera Reset comes back to it); Player = none, the player again", async () => {
    const rig = makeRig();
    const player = rig.addPlayer(5, 5);
    const room = rig.add({ id: "room", col: 20, row: 10, sprite: false, collider: false, camera: { current: false, offsetY: 0, zoom: 2 } });
    rig.add({ id: "npc", col: 15, row: 5, sprite: false, collider: false });
    await rig.advance(16);
    expect(rig.camera.frame.following).toBe(player);
    await rig.runCommands([createCommand("cameraMakeCurrent", { target: { entity: "room" }, ms: 0 })])!.done;
    await rig.advance(16);
    expect(rig.camera.frame).toMatchObject({ following: room, zoom: 2 });
    await rig.runCommands([createCommand("cameraFollow", { target: { entity: "npc" }, ms: 0 })])!.done;
    await rig.runCommands([createCommand("cameraReset", { ms: 0 })])!.done;
    await rig.advance(16);
    expect(rig.camera.frame.following).toBe(room);
    // a node without a Camera: nothing changes
    await rig.runCommands([createCommand("cameraMakeCurrent", { target: { entity: "npc" }, ms: 0 })])!.done;
    await rig.advance(16);
    expect(rig.camera.frame.following).toBe(room);
    await rig.runCommands([createCommand("cameraMakeCurrent", { target: "player", ms: 0 })])!.done;
    await rig.advance(16);
    expect(rig.camera.frame).toMatchObject({ following: player, zoom: 1 });
  });

  it("Set Current Camera › Player makes the player's own Camera (from its scene) current, with its zoom", async () => {
    const rig = makeRig();
    const player = rig.addPlayer(5, 5, "down", { current: false, zoom: 1.5 });
    const room = rig.add({ id: "room", col: 20, row: 10, sprite: false, collider: false, camera: { offsetY: 0, zoom: 2 } });
    await rig.advance(16);
    // a map's current Camera wins over the player's, which is not current
    expect(rig.camera.frame).toMatchObject({ following: room, zoom: 2 });
    await rig.runCommands([createCommand("cameraMakeCurrent", { target: "player", ms: 0 })])!.done;
    await rig.advance(16);
    expect(rig.camera.frame).toMatchObject({ following: player, zoom: 1.5 });
    await rig.runCommands([createCommand("cameraReset", { ms: 0 })])!.done;
    await rig.advance(16);
    expect(rig.camera.frame.following).toBe(player);
  });

  it("Camera Pan looks at a tile's middle (or a pixel) and stays; Camera Zoom zooms; wait off goes on at once", async () => {
    const rig = makeRig();
    rig.addPlayer(5, 5);
    await rig.advance(16);
    await rig.runCommands([createCommand("cameraPan", { x: 10, y: 3, ms: 0 })])!.done;
    await rig.advance(16);
    expect(rig.camera.frame).toMatchObject({ look: { x: 336, y: 112 }, following: null });
    await rig.runCommands([createCommand("cameraPan", { x: 100, y: 50, free: true, ms: 0 })])!.done;
    await rig.advance(16);
    expect(rig.camera.frame.look).toEqual({ x: 100, y: 50 });
    const zoom = rig.runCommands([createCommand("cameraZoom", { zoom: 3, ms: 1000, wait: false })])!;
    await zoom.done;
    await rig.advance(500);
    expect(rig.camera.frame.zoom).toBeGreaterThan(1);
    expect(rig.camera.frame.zoom).toBeLessThan(3);
    await rig.advance(600);
    expect(rig.camera.frame.zoom).toBe(3);
  });

  it("without a camera the commands are skipped with a warning", async () => {
    const rig = makeRig();
    rig.runtime.camera = null;
    await rig.runCommands([createCommand("cameraZoom", { zoom: 2 })])!.done;
    expect(rig.warnings.some((w) => w.includes("cameraZoom: the game has no camera"))).toBe(true);
  });
});
