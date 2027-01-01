import { registerCommandHandler } from "./registry";
import { bool, facing, num, str, target, type Params } from "./params";
import type { CommandRuntime } from "../types";
import { GAME_CONSTANTS } from "@/constants/game";
import { SCREEN_COVERS } from "@shared/engine/commands.ts";
import { lookState } from "@/look/lookState";
import { CLOCK_PROFILE } from "@shared/timeProfiles.ts";

/** warp: map id = map file base name; x,y are tile coordinates, or pixels (the player's feet) when `free`; `facing` '' keeps the current one. */
registerCommandHandler("warp", async (cmd, rt) => {
  const p = cmd.params;
  const map = str(p, "map");
  if (!map) return rt.ctx.warn("[Event] warp without a map; skipped");
  if (!rt.ctx.maps.hasMap(map)) return rt.ctx.warn(`[Event] warp: unknown map "${map}"; skipped`);
  const free = bool(p, "free", false);
  await rt.guard(
    rt.ctx.maps.warp({
      map,
      // pixels may be fractions of a pixel in the data; whole pixels are enough for a position
      x: free ? Math.round(num(p, "x", 0)) : Math.trunc(num(p, "x", 0)),
      y: free ? Math.round(num(p, "y", 0)) : Math.trunc(num(p, "y", 0)),
      ...(free ? { free: true } : {}),
      facing: facing(p, "facing"),
      fade: bool(p, "fade", true),
    }),
  );
});

registerCommandHandler("fadeScreen", async (cmd, rt) => {
  const mode = str(cmd.params, "mode", "out") === "in" ? "in" : "out";
  const ms = Math.max(0, num(cmd.params, "ms", 400));
  const { ui } = rt.ctx;
  const style = SCREEN_COVERS.find((c) => c === str(cmd.params, "style"));
  // Without a style the map alone fades; coming back, the windows' cover goes too, whoever closed it.
  const over = mode === "in" ? ui.effects.covered : style !== undefined;
  await rt.guard(Promise.all([over ? ui.effects.wipe(mode, style ?? "fade", ms, "#000000", rt.signal) : undefined, over && style ? undefined : ui.fadeScreen(mode, ms, rt.signal)]).then(() => undefined));
});

registerCommandHandler("shakeScreen", async (cmd, rt) => {
  const power = Math.min(10, Math.max(1, num(cmd.params, "power", 3)));
  const ms = Math.max(0, num(cmd.params, "ms", 500));
  const { ui } = rt.ctx;
  await rt.guard(Promise.all([ui.shakeScreen(power, ms, rt.signal), bool(cmd.params, "windows", false) ? ui.effects.shake(power, ms, rt.signal) : undefined]).then(() => undefined));
});

/** setLookProfile: every look and light follows the time profile (docs/looks.md), or the clock again; `wait` holds the event until the fade ends. */
registerCommandHandler("setLookProfile", async (cmd, rt) => {
  const profile = str(cmd.params, "profile");
  if (!profile) return rt.ctx.warn("[Event] setLookProfile without a profile; skipped");
  const ms = Math.max(0, num(cmd.params, "ms", 1000));
  const done = profile === CLOCK_PROFILE ? lookState.followClock(ms) : lookState.setProfile(profile, ms);
  if (bool(cmd.params, "wait", false)) await rt.guard(done);
});

// ── camera (world/CameraController, docs/engine-design.md "Camera") ──────────────────────────────

/** The camera, or a warning when the game has none (tests, a headless rig). */
function cameraOf(rt: CommandRuntime, type: string) {
  const camera = rt.ctx.camera;
  if (!camera) rt.ctx.warnOnce(`camera:${type}`, `[Event] ${type}: the game has no camera; skipped`);
  return camera;
}

const msOf = (p: Params) => Math.max(0, num(p, "ms", 0));

/** Waits for the camera when the command says so (`wait`, default on). */
async function settle(rt: CommandRuntime, p: Params, done: Promise<void>) {
  if (bool(p, "wait", true)) await rt.guard(done);
}

registerCommandHandler("cameraFollow", async (cmd, rt) => {
  const camera = cameraOf(rt, "cameraFollow");
  if (!camera) return;
  const t = target(cmd.params, "target");
  const entity = t === null ? undefined : rt.ctx.ops.resolve(t, rt.ctx.entity, rt.ctx.other);
  if (entity === undefined) return rt.ctx.warnOnce(`target:cameraFollow:${JSON.stringify(t)}`, "[Event] cameraFollow: target not found; skipped");
  await settle(rt, cmd.params, camera.follow(entity, msOf(cmd.params)));
});

registerCommandHandler("cameraPan", async (cmd, rt) => {
  const camera = cameraOf(rt, "cameraPan");
  if (!camera) return;
  const p = cmd.params;
  const tile = GAME_CONSTANTS.TILE_SIZE;
  // a tile's middle, or a pixel of the map
  const point = bool(p, "free", false) ? { x: num(p, "x", 0), y: num(p, "y", 0) } : { x: (Math.trunc(num(p, "x", 0)) + 0.5) * tile, y: (Math.trunc(num(p, "y", 0)) + 0.5) * tile };
  await settle(rt, p, camera.panTo(point, msOf(p)));
});

registerCommandHandler("cameraZoom", async (cmd, rt) => {
  const camera = cameraOf(rt, "cameraZoom");
  if (camera) await settle(rt, cmd.params, camera.zoomTo(num(cmd.params, "zoom", 1), msOf(cmd.params)));
});

registerCommandHandler("cameraMakeCurrent", async (cmd, rt) => {
  const camera = cameraOf(rt, "cameraMakeCurrent");
  if (!camera) return;
  const t = target(cmd.params, "target");
  // The player's Camera comes from its scene; a player without one (the built-in player) = no Camera is current, the player is followed.
  const entity = t === null ? undefined : rt.ctx.ops.resolve(t, rt.ctx.entity, rt.ctx.other);
  if (entity === undefined) return rt.ctx.warnOnce(`target:cameraMakeCurrent:${JSON.stringify(t)}`, "[Event] cameraMakeCurrent: target not found; skipped");
  const player = t === "player";
  let made = camera.makeCurrent(entity, msOf(cmd.params));
  if (!made.ok && player) made = camera.makeCurrent(null, msOf(cmd.params));
  if (!made.ok) return rt.ctx.warnOnce(`nocamera:cameraMakeCurrent:${JSON.stringify(t)}`, "[Event] Set Current Camera: that node has no Camera; skipped");
  await settle(rt, cmd.params, made.done);
});

registerCommandHandler("cameraReset", async (cmd, rt) => {
  const camera = cameraOf(rt, "cameraReset");
  if (camera) await settle(rt, cmd.params, camera.reset(msOf(cmd.params)));
});
