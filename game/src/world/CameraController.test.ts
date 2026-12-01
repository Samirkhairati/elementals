import { describe, expect, it } from "vitest";
import { DEFAULT_CAMERA } from "@shared/engine/camera.ts";
import type { CameraProps } from "@shared/engine/types.ts";
import { CameraController, type CameraWorld } from "./CameraController";

const PLAYER = 1;
const ROOM = 2;
const NPC = 3;

function fakeWorld() {
  const anchors = new Map<number, { x: number; y: number }>([
    [PLAYER, { x: 100, y: 200 }],
    [ROOM, { x: 500, y: 300 }],
    [NPC, { x: 300, y: 100 }],
  ]);
  const cameras = new Map<number, CameraProps>();
  let current: number | null = null;
  const world: CameraWorld = {
    anchorOf: (e) => anchors.get(e) ?? null,
    defaultTarget: () => current ?? (anchors.has(PLAYER) ? PLAYER : null),
    cameraOf: (e) => cameras.get(e) ?? null,
    setCurrent: (e) => {
      if (e !== null && !cameras.has(e)) return false;
      current = e;
      return true;
    },
  };
  return { world, anchors, cameras, setCurrent: (e: number | null) => (current = e) };
}

describe("CameraController", () => {
  it("looks at the player's body by default, at the game's zoom, with the game's lag, inside the map", () => {
    const w = fakeWorld();
    const cam = new CameraController(w.world);
    expect(cam.update(16)).toEqual({ look: { x: 100, y: 176 }, zoom: 1, lag: null, limits: null, following: PLAYER, pan: null });
  });

  it("the map's current Camera wins: its offset, zoom, own lag and box limits", () => {
    const w = fakeWorld();
    const room: CameraProps = { ...DEFAULT_CAMERA, offsetX: 16, offsetY: -16, zoom: 2, ownLag: true, lag: 0, limit: "box", limitX: 10, limitY: 5, limitW: 20, limitH: 10 };
    w.cameras.set(ROOM, room);
    w.setCurrent(ROOM);
    const cam = new CameraController(w.world);
    const f = cam.update(16);
    expect(f.look).toEqual({ x: 516, y: 284 });
    expect(f.zoom).toBe(2);
    expect(f.lag).toBe(0);
    expect(f.limits).toBe(room);
    expect(f.following).toBe(ROOM);
  });

  it("follow glides to another node over ms (eased), then follows it as it moves; null goes back", async () => {
    const w = fakeWorld();
    const cam = new CameraController(w.world);
    cam.update(16);
    let arrived = false;
    void cam.follow(NPC, 100).then(() => (arrived = true));
    const half = cam.update(50);
    expect(half.lag).toBe(0);
    expect(half.look!.x).toBeCloseTo((100 + 300) / 2);
    cam.update(50);
    await Promise.resolve();
    expect(arrived).toBe(true);
    w.anchors.set(NPC, { x: 320, y: 100 });
    expect(cam.update(16)).toMatchObject({ look: { x: 320, y: 76 }, lag: null, following: NPC });
    await cam.follow(null);
    expect(cam.update(16).following).toBe(PLAYER);
  });

  it("following a node with a Camera of its own glides its zoom with the look, and says where the glide ends", async () => {
    const w = fakeWorld();
    w.cameras.set(NPC, { ...DEFAULT_CAMERA, zoom: 3, limit: "box", limitX: 0, limitY: 0, limitW: 10, limitH: 10 });
    const cam = new CameraController(w.world);
    cam.update(16);
    void cam.follow(NPC, 100);
    const half = cam.update(50);
    expect(half.zoom).toBeCloseTo(2);
    expect(half.pan).toEqual({ t: 0.5, destination: { x: 300, y: 76 } });
    const end = cam.update(50);
    expect(end.zoom).toBe(3);
    expect(end.pan).toBeNull();
    // and back: the zoom glides down with the reset
    void cam.reset(100);
    expect(cam.update(50).zoom).toBeCloseTo(2);
    expect(cam.update(50).zoom).toBe(1);
  });

  it("panTo holds a point; a followed node that is gone hands back to the default", async () => {
    const w = fakeWorld();
    const cam = new CameraController(w.world);
    cam.update(16);
    await cam.panTo({ x: 640, y: 320 });
    expect(cam.update(16)).toMatchObject({ look: { x: 640, y: 320 }, following: null });
    void cam.follow(NPC);
    w.anchors.delete(NPC);
    expect(cam.update(16).following).toBe(PLAYER);
  });

  it("zoomTo tweens and stays; reset glides back to the map camera's zoom and offset", async () => {
    const w = fakeWorld();
    const cam = new CameraController(w.world);
    cam.update(16);
    const zoomed = cam.zoomTo(3, 200);
    expect(cam.update(100).zoom).toBeCloseTo(2);
    cam.update(100);
    await zoomed;
    expect(cam.update(16).zoom).toBe(3);
    cam.setOffset({ x: 0, y: 0 });
    expect(cam.update(16).look).toEqual({ x: 100, y: 200 });
    const back = cam.reset(100);
    cam.update(100);
    await back;
    expect(cam.update(16)).toMatchObject({ zoom: 1, look: { x: 100, y: 176 } });
    expect(cam.zoomTo(99).then(() => cam.update(0).zoom)).resolves.toBe(4);
  });

  it("clear (a new map) resolves what is running and starts from the map's camera", async () => {
    const w = fakeWorld();
    const cam = new CameraController(w.world);
    cam.update(16);
    const pan = cam.panTo({ x: 0, y: 0 }, 10_000);
    const zoom = cam.zoomTo(2, 10_000);
    cam.clear();
    await Promise.all([pan, zoom]);
    expect(cam.update(16)).toMatchObject({ zoom: 1, following: PLAYER });
  });
});
