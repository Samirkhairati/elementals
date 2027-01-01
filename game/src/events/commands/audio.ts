import type { AudioService, CommandRuntime } from "../types";
import type { Entity } from "@/ecs/Entity";
import { bool, num, str, target, type Params } from "./params";
import { registerCommandHandler } from "./registry";

/** The game's sound, or a warning when there is none (a browser without Web Audio, a headless rig). */
function audioOf(rt: CommandRuntime, type: string): AudioService | undefined {
  const { audio } = rt.ctx;
  if (!audio) rt.ctx.warnOnce(`audio:${type}`, `[Event] ${type}: the game has no sound; skipped`);
  return audio;
}

const fadeOf = (p: Params, fallback: number) => Math.max(0, num(p, "fadeMs", fallback));

function nodeOf(rt: CommandRuntime, p: Params, type: string): Entity | undefined {
  const t = target(p, "target");
  const entity = t === null ? undefined : rt.ctx.ops.resolve(t, rt.ctx.entity, rt.ctx.other);
  if (entity === undefined) rt.ctx.warnOnce(`target:${type}:${JSON.stringify(t)}`, `[Event] ${type}: target not found; skipped`);
  return entity;
}

registerCommandHandler("playSound", async (cmd, rt) => {
  const audio = audioOf(rt, "playSound");
  const p = cmd.params;
  const sound = str(p, "sound");
  if (!audio || !sound) return;
  const placed = str(p, "from") === "node";
  const from = placed ? nodeOf(rt, p, "playSound") : undefined;
  if (placed && from === undefined) return;
  const playing = audio.play(sound, { volume: Math.max(0, num(p, "volume", 1)), pitch: num(p, "pitch", 1), ...(from === undefined ? {} : { from, radius: num(p, "radius", 12) }) });
  // One that repeats without end is not waited for.
  if (bool(p, "wait", false) && !audio.loops(sound)) await rt.guard(playing.done);
});

registerCommandHandler("stopSound", (cmd, rt) => {
  audioOf(rt, "stopSound")?.stop(str(cmd.params, "sound"), fadeOf(cmd.params, 100));
});

registerCommandHandler("nodeSound", (cmd, rt) => {
  const audio = audioOf(rt, "nodeSound");
  const entity = audio && nodeOf(rt, cmd.params, "nodeSound");
  if (!audio || entity === undefined) return;
  const mode = str(cmd.params, "mode", "start");
  if (!audio.node(entity, mode === "toggle" ? undefined : mode !== "stop")) rt.ctx.warnOnce(`nodeSound:${entity}`, "[Event] nodeSound: the node has no Sound; skipped");
});

registerCommandHandler("playMusic", (cmd, rt) => {
  const track = str(cmd.params, "track");
  if (track) audioOf(rt, "playMusic")?.music(track, fadeOf(cmd.params, 500));
});

registerCommandHandler("stopMusic", (cmd, rt) => {
  audioOf(rt, "stopMusic")?.music("", fadeOf(cmd.params, 500));
});

registerCommandHandler("mapMusic", (cmd, rt) => {
  audioOf(rt, "mapMusic")?.mapMusic(fadeOf(cmd.params, 500));
});

registerCommandHandler("playAmbience", (cmd, rt) => {
  audioOf(rt, "playAmbience")?.ambience(str(cmd.params, "sound"), fadeOf(cmd.params, 1000));
});

registerCommandHandler("playJingle", async (cmd, rt) => {
  const sound = str(cmd.params, "sound");
  const audio = sound ? audioOf(rt, "playJingle") : undefined;
  if (!audio) return;
  const done = audio.jingle(sound);
  if (bool(cmd.params, "wait", true)) await rt.guard(done);
});
