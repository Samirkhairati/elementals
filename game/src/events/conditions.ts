import { sameVarValue, type ComparisonOp, type Condition, type PluginCondition } from "@shared/engine/index.ts";
import type { GameFlags } from "./GameFlags";
import type { Inventory } from "./Inventory";

/** What a condition can look at. `entityId` is the editor id of the event the condition belongs to. */
export interface ConditionContext {
  flags: GameFlags;
  inventory: Inventory;
  mapId: string;
  entityId: string;
  /** Evaluates a plugin's condition (`<pluginId>.<name>`); without it (or for a plugin that is off) they are false. */
  plugin?: (condition: PluginCondition, ctx: ConditionContext) => boolean;
}

/** Plugin condition kinds are namespaced; core kinds never have a dot. */
export function isPluginCondition(condition: Condition): condition is PluginCondition {
  return typeof condition.kind === "string" && condition.kind.includes(".");
}

export function compareNumbers(a: number, op: ComparisonOp, b: number): boolean {
  switch (op) {
    case "==":
      return a === b;
    case "!=":
      return a !== b;
    case ">":
      return a > b;
    case ">=":
      return a >= b;
    case "<":
      return a < b;
    case "<=":
      return a <= b;
    default:
      return false;
  }
}

/** One condition. Malformed conditions (unknown kind, bad operator) are false; nothing throws. */
export function evaluateCondition(condition: Condition, ctx: ConditionContext): boolean {
  if (isPluginCondition(condition)) {
    try {
      return ctx.plugin?.(condition, ctx) === true;
    } catch {
      return false;
    }
  }
  switch (condition.kind) {
    case "switch":
      return ctx.flags.getSwitch(condition.id) === condition.value;
    case "variable":
      return compareNumbers(ctx.flags.getVariable(condition.id), condition.op, condition.value);
    case "stage": {
      // Compared by the order of the stage's values; an unknown stage or value never holds.
      const current = ctx.flags.stageIndex(condition.id);
      const wanted = ctx.flags.stageValueIndex(condition.id, condition.value);
      return current >= 0 && wanted >= 0 && compareNumbers(current, condition.op, wanted);
    }
    case "selfSwitch":
      return ctx.flags.getSelfSwitch(ctx.mapId, ctx.entityId, condition.key) === condition.value;
    case "hasItem":
      return ctx.inventory.get(condition.item) >= condition.qty;
    case "var": {
      const { ref, op, value } = condition;
      const current = ctx.flags.getVar(ref, ctx.mapId, ctx.entityId);
      if (ref.type === "number") return typeof value === "number" && compareNumbers(current as number, op, value);
      if (ref.scope === "game" && ref.type === "stage") {
        // Compared by the order of the stage's values; an unknown stage or value never holds.
        const at = ctx.flags.stageIndex(ref.name);
        const wanted = ctx.flags.stageValueIndex(ref.name, String(value));
        return at >= 0 && wanted >= 0 && compareNumbers(at, op, wanted);
      }
      if (op === "==") return sameVarValue(current, value);
      if (op === "!=") return !sameVarValue(current, value);
      return false;
    }
    default:
      return false;
  }
}

/** Conditions are AND-ed; an empty list holds. */
export function evaluateConditions(conditions: readonly Condition[], ctx: ConditionContext): boolean {
  return conditions.every((c) => evaluateCondition(c, ctx));
}
