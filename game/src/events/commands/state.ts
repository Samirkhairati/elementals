import { SELF_SWITCH_KEYS, normalizeVarRef, varRefLabel, type SelfSwitchKey, type VarValue } from "@shared/engine/index.ts";
import { registerCommandHandler } from "./registry";
import { bool, num, str } from "./params";

/**
 * setVar (Set Variable): writes a node, map or game variable. Bools `set` / `toggle`; numbers do maths with a value,
 * another variable or a random integer (inclusive `min`..`max`; `div` truncates, `div`/`mod` by zero is ignored with a
 * warning); texts `set` / `append`; stages `set` (a value id) / `advance`. The value is made to fit the variable's type.
 */
registerCommandHandler("setVar", (cmd, rt) => {
  const { ctx } = rt;
  const p = cmd.params;
  const ref = normalizeVarRef(p.ref);
  if (!ref) return ctx.warn("[Event] Set Variable without a variable; skipped");
  const mapId = ctx.getMapId();
  const label = varRefLabel(ref);
  const set = (value: VarValue) => {
    if (!ctx.flags.setVar(ref, mapId, ctx.entityId, value)) ctx.warn(`[Event] Set Variable ${label}: no value "${String(value)}"; skipped`);
  };
  const op = str(p, "op", "set");
  if (ref.scope === "game") {
    const known = ref.type === "bool" ? ctx.flags.hasSwitch(ref.name) : ref.type === "number" ? ctx.flags.hasVariable(ref.name) : ref.type === "stage" ? ctx.flags.hasStage(ref.name) : true;
    if (!known) ctx.warnOnce(`var:${label}`, `[Event] game variable "${ref.name}" is not in the database${ref.type === "stage" ? "; skipped" : ""}`);
    // A stage the database does not have has no values to move through.
    if (!known && ref.type === "stage") return;
  }
  const current = ctx.flags.getVar(ref, mapId, ctx.entityId);
  if (ref.type === "bool" && op === "toggle") return set(current !== true);
  if (ref.type === "stage" && op === "advance") {
    if (ref.scope === "game") ctx.flags.advanceStage(ref.name);
    return;
  }

  let operand: VarValue;
  switch (str(p, "operand", "const")) {
    case "var": {
      const source = normalizeVarRef(p.source);
      operand = source ? ctx.flags.getVar(source, mapId, ctx.entityId) : 0;
      break;
    }
    case "random": {
      let min = Math.trunc(num(p, "min", 0));
      let max = Math.trunc(num(p, "max", 10));
      if (min > max) [min, max] = [max, min];
      operand = min + Math.floor(ctx.random() * (max - min + 1));
      break;
    }
    default:
      operand = (p.value ?? "") as VarValue;
  }

  if (ref.type === "text" && op === "append") return set(String(current) + String(operand));
  if (ref.type !== "number" || op === "set") return set(ref.type === "text" ? String(operand) : operand);
  const a = current as number;
  const b = typeof operand === "number" ? operand : Number(operand) || 0;
  switch (op) {
    case "add":
      return set(a + b);
    case "sub":
      return set(a - b);
    case "mul":
      return set(a * b);
    case "div":
      if (b === 0) return ctx.warn(`[Event] Set Variable ${label}: division by zero ignored`);
      return set(Math.trunc(a / b));
    case "mod":
      if (b === 0) return ctx.warn(`[Event] Set Variable ${label}: modulo by zero ignored`);
      return set(a % b);
    default:
      return set(b);
  }
});

registerCommandHandler("setSwitch", (cmd, rt) => {
  const id = str(cmd.params, "id");
  if (!id) {
    rt.ctx.warn("[Event] setSwitch without a switch; skipped");
    return;
  }
  if (!rt.ctx.flags.hasSwitch(id)) rt.ctx.warnOnce(`switch:${id}`, `[Event] switch "${id}" is not in the database`);
  rt.ctx.flags.setSwitch(id, bool(cmd.params, "value", true));
});

/**
 * setVariable: `set | add | sub | mul | div | mod` with a constant, another variable or a random integer
 * (inclusive `min`..`max`, swapped if reversed). `div` is an integer division (truncated towards zero) and
 * `div`/`mod` by zero leave the variable unchanged (with a warning).
 */
registerCommandHandler("setVariable", (cmd, rt) => {
  const { ctx } = rt;
  const p = cmd.params;
  const id = str(p, "id");
  if (!id) {
    ctx.warn("[Event] setVariable without a variable; skipped");
    return;
  }
  if (!ctx.flags.hasVariable(id)) ctx.warnOnce(`variable:${id}`, `[Event] variable "${id}" is not in the database`);

  let operand: number;
  switch (str(p, "operand", "const")) {
    case "variable":
      operand = ctx.flags.getVariable(str(p, "sourceId"));
      break;
    case "random": {
      let min = Math.trunc(num(p, "min", 0));
      let max = Math.trunc(num(p, "max", 10));
      if (min > max) [min, max] = [max, min];
      operand = min + Math.floor(ctx.random() * (max - min + 1));
      break;
    }
    default:
      operand = num(p, "value", 0);
  }

  const current = ctx.flags.getVariable(id);
  switch (str(p, "op", "set")) {
    case "add":
      ctx.flags.setVariable(id, current + operand);
      break;
    case "sub":
      ctx.flags.setVariable(id, current - operand);
      break;
    case "mul":
      ctx.flags.setVariable(id, current * operand);
      break;
    case "div":
      if (operand === 0) ctx.warn(`[Event] setVariable "${id}": division by zero ignored`);
      else ctx.flags.setVariable(id, Math.trunc(current / operand));
      break;
    case "mod":
      if (operand === 0) ctx.warn(`[Event] setVariable "${id}": modulo by zero ignored`);
      else ctx.flags.setVariable(id, current % operand);
      break;
    default:
      ctx.flags.setVariable(id, operand);
  }
});

/** setStage: `mode: "set"` moves the stage to `value` (a value id), `mode: "advance"` to its next value. */
registerCommandHandler("setStage", (cmd, rt) => {
  const { ctx } = rt;
  const id = str(cmd.params, "id");
  if (!id) {
    ctx.warn("[Event] setStage without a stage; skipped");
    return;
  }
  if (!ctx.flags.hasStage(id)) {
    ctx.warnOnce(`stage:${id}`, `[Event] stage "${id}" is not in the database; skipped`);
    return;
  }
  if (str(cmd.params, "mode", "set") === "advance") {
    ctx.flags.advanceStage(id);
    return;
  }
  const value = str(cmd.params, "value");
  if (!ctx.flags.setStage(id, value)) ctx.warn(`[Event] setStage: stage "${id}" has no value "${value}"; skipped`);
});

registerCommandHandler("setSelfSwitch", (cmd, rt) => {
  const key: SelfSwitchKey = str(cmd.params, "key", SELF_SWITCH_KEYS[0]).trim();
  if (!key) {
    rt.ctx.warn("[Event] setSelfSwitch without a name; skipped");
    return;
  }
  rt.ctx.flags.setSelfSwitch(rt.ctx.getMapId(), rt.ctx.entityId, key, bool(cmd.params, "value", true));
});

registerCommandHandler("giveItem", (cmd, rt) => {
  const item = str(cmd.params, "item");
  if (!item) return rt.ctx.warn("[Event] giveItem without an item; skipped");
  rt.ctx.inventory.add(item, Math.max(1, Math.trunc(num(cmd.params, "qty", 1))));
});

/** removeItem removes up to `qty` (never goes below 0). */
registerCommandHandler("removeItem", (cmd, rt) => {
  const item = str(cmd.params, "item");
  if (!item) return rt.ctx.warn("[Event] removeItem without an item; skipped");
  rt.ctx.inventory.remove(item, Math.max(1, Math.trunc(num(cmd.params, "qty", 1))));
});

registerCommandHandler("emit", (cmd, rt) => {
  const event = str(cmd.params, "event").trim();
  if (!event) return rt.ctx.warn("[Event] emit without an event name; skipped");
  rt.ctx.emit(event, { payload: str(cmd.params, "payload"), entity: rt.ctx.entityId, map: rt.ctx.getMapId() });
});
