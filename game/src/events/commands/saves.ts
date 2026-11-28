import { registerCommandHandler } from "./registry";
import { str } from "./params";
import { slotName } from "@/core/saveGame";

/** saveGame: writes the slot (core/saveGame.ts); waits until it is written. */
registerCommandHandler("saveGame", async (cmd, rt) => {
  const saves = rt.ctx.saves;
  if (!saves) return rt.ctx.warnOnce("saveGame:unsupported", "[Event] Save Game: saving is not available here; skipped");
  const slot = slotName(str(cmd.params, "slot"));
  const ok = await rt.guard(saves.save(slot));
  if (!ok) rt.ctx.warn(`[Event] Save Game: the slot "${slot}" could not be written`);
});

/** loadGame: restores the slot; the map changes, which ends this event (and every other). An empty slot does nothing. */
registerCommandHandler("loadGame", async (cmd, rt) => {
  const saves = rt.ctx.saves;
  if (!saves) return rt.ctx.warnOnce("loadGame:unsupported", "[Event] Load Game: loading is not available here; skipped");
  const slot = slotName(str(cmd.params, "slot"));
  if (!saves.exists(slot)) return rt.ctx.warn(`[Event] Load Game: the slot "${slot}" is empty; skipped`);
  await rt.guard(saves.load(slot));
});
