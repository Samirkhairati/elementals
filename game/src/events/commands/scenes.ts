import { normalizeVarRef, varRefLabel } from "@shared/engine/index.ts";
import { registerCommandHandler } from "./registry";
import { bool, num, str, target } from "./params";
import { GAME_CONSTANTS } from "@/constants/game";

/**
 * spawnScene (Spawn Scene): a copy of a scene with its origin at a tile's anchor (column, row), a pixel of the map (`free`), or
 * where a node stands; `store` (a Node variable) remembers its root. Waits for the characters it draws with to load.
 */
registerCommandHandler("spawnScene", async (cmd, rt) => {
  const { ctx } = rt;
  const p = cmd.params;
  const scene = str(p, "scene");
  if (!scene) return ctx.warn("[Event] Spawn Scene without a scene; skipped");
  if (!ctx.scenes) return ctx.warnOnce("spawnScene:none", "[Event] Spawn Scene: scenes cannot be spawned here; skipped");
  let at: { x: number; y: number } | undefined;
  if (str(p, "at", "position") === "target") {
    const t = target(p, "target");
    const entity = t === null ? undefined : ctx.ops.resolve(t, ctx.entity, ctx.other);
    at = entity === undefined ? undefined : ctx.scenes.anchorOf(entity);
    if (!at) return ctx.warnOnce(`spawnScene:target:${JSON.stringify(t)}`, "[Event] Spawn Scene: the node to spawn at is not there; skipped");
  } else {
    const tile = GAME_CONSTANTS.TILE_SIZE;
    at = bool(p, "free", false) ? { x: num(p, "x", 0), y: num(p, "y", 0) } : { x: Math.trunc(num(p, "x", 0)) * tile + tile / 2, y: (Math.trunc(num(p, "y", 0)) + 1) * tile };
  }
  const made = await rt.guard(ctx.scenes.spawn(scene, at));
  if (made?.root) rt.output?.({ node: ctx.scenes.idOf(made.root) });
  const ref = normalizeVarRef(p.store);
  if (!ref || !made || made.root === null) return;
  if (ref.type !== "node") return ctx.warnOnce(`spawnScene:store:${varRefLabel(ref)}`, `[Event] Spawn Scene: ${varRefLabel(ref)} is not a Node variable; the spawned node is not remembered`);
  ctx.flags.setVar(ref, ctx.getMapId(), ctx.entityId, ctx.scenes.idOf(made.root));
});

/** destroyNode (Destroy Node): the target and everything inside it leave the world (their events and scripts end). */
registerCommandHandler("destroyNode", (cmd, rt) => {
  const { ctx } = rt;
  if (!ctx.scenes) return ctx.warnOnce("destroyNode:none", "[Event] Destroy Node: nodes cannot be destroyed here; skipped");
  const t = target(cmd.params, "target");
  const entity = t === null ? undefined : ctx.ops.resolve(t, ctx.entity, ctx.other);
  if (entity === undefined) return ctx.warnOnce(`destroyNode:target:${JSON.stringify(t)}`, "[Event] Destroy Node: target not found; skipped");
  ctx.scenes.destroy(entity);
});
