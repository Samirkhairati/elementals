import { registerCommandHandler } from "./registry";
import { bool, str, target } from "./params";

/** One argument of Call Script: numbers and true / false are read from text, the rest stays text (values already typed are kept). */
export function parseScriptArg(value: unknown): unknown {
  if (typeof value !== "string") return value;
  const text = value.trim();
  if (text === "true") return true;
  if (text === "false") return false;
  if (text !== "" && Number.isFinite(Number(text))) return Number(text);
  return value;
}

/** The arguments list of Call Script (`[{ value }]`, or bare values) as values for the method. */
export function scriptArgs(raw: unknown): unknown[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((entry) => parseScriptArg(entry !== null && typeof entry === "object" && "value" in entry ? (entry as { value: unknown }).value : entry));
}

/**
 * callScript: calls a method of the script on the target node (or of an autoload) with the arguments; with `wait` (default)
 * the event goes on when the method, which may be async, is done.
 */
registerCommandHandler("callScript", async (cmd, rt) => {
  const { ctx } = rt;
  const method = str(cmd.params, "method").trim();
  if (!method) return ctx.warnOnce(`callScript:empty:${ctx.entityId}`, `[Event] ${ctx.entityId}: Call Script has no method`);
  if (!ctx.scripts) return ctx.warnOnce("callScript:unsupported", "[Event] Call Script: scripts are not available here");

  const autoload = str(cmd.params, "autoload").trim();
  let who: { entity: number } | { autoload: string };
  if (autoload) who = { autoload };
  else {
    const t = target(cmd.params, "target");
    const entity = t === null ? undefined : ctx.ops.resolve(t, ctx.entity, ctx.other);
    if (entity === undefined) return ctx.warnOnce(`callScript:target:${ctx.entityId}:${method}`, `[Event] Call Script ${method}: the target was not found; skipped`);
    who = { entity };
  }

  const promise = ctx.scripts.call(who, method, scriptArgs(cmd.params.args));
  if (!promise) return ctx.warnOnce(`callScript:missing:${autoload || ctx.entityId}:${method}`, `[Event] Call Script: no script method "${method}" on ${autoload ? `autoload "${autoload}"` : "the target"}; skipped`);
  if (bool(cmd.params, "wait", true)) await rt.guard(promise);
  else void promise;
});
