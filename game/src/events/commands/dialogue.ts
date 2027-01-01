import type { ChoiceOption } from "@shared/engine/index.ts";
import { registerCommandHandler } from "./registry";
import { str, type Params } from "./params";
import { eventTextScope, inlineText, playDialogue, textRequest } from "@/text/say";

function choiceOptions(p: Params): ChoiceOption[] {
  if (!Array.isArray(p.options)) return [];
  const out: ChoiceOption[] = [];
  for (const o of p.options) {
    if (o && typeof o === "object" && typeof (o as ChoiceOption).id === "string") {
      const opt = o as ChoiceOption;
      out.push({ id: opt.id, label: typeof opt.label === "string" ? opt.label : opt.id });
    }
  }
  return out;
}

/** showText: speaker plate + text, waits for the player to dismiss it. Empty speaker = no plate. */
registerCommandHandler("showText", async (cmd, rt) => {
  const text = str(cmd.params, "text");
  const speaker = str(cmd.params, "speaker").trim();
  if (text.trim() === "" && speaker === "") return;
  await rt.guard(rt.ctx.ui.showText(textRequest(eventTextScope(rt.ctx), speaker, rt.ctx.texts.inline(text, str(cmd.params, "context"))), rt.signal));
});

/** showDialogue: plays a dialogue of the database; its choices are the node's outputs. A missing one is skipped with a warning. */
registerCommandHandler("showDialogue", async (cmd, rt) => {
  const id = str(cmd.params, "dialogue");
  const dialogue = rt.ctx.texts.dialogue(id);
  if (!dialogue) {
    rt.ctx.warn(id ? `[Event] Show Dialogue: there is no dialogue "${id}"; skipped` : "[Event] Show Dialogue has no dialogue; skipped");
    return;
  }
  const choice = await rt.guard(playDialogue(eventTextScope(rt.ctx), dialogue, rt.signal));
  if (choice !== null) return { port: choice };
});

/**
 * showChoices: one output port per option id (plus `cancel`).
 *  - cancel 'none': the menu cannot be cancelled;
 *  - cancel 'last': cancelling picks the last option;
 *  - cancel 'branch': cancelling runs the `cancel` branch.
 * No options: warning, nothing happens (the node has no ports, so the run ends there).
 */
registerCommandHandler("showChoices", async (cmd, rt) => {
  const options = choiceOptions(cmd.params);
  if (options.length === 0) {
    rt.ctx.warn(`[Event] showChoices has no options; skipped`);
    return;
  }
  const cancel = str(cmd.params, "cancel", "none");
  const allowCancel = cancel === "last" || cancel === "branch";
  const scope = eventTextScope(rt.ctx);
  const note = str(cmd.params, "context");
  const index = await rt.guard(rt.ctx.ui.showChoices({ options: options.map((o) => inlineText(scope, o.label, note)), allowCancel }, rt.signal));

  if (index >= 0 && index < options.length) return { port: options[index].id };
  if (cancel === "last") return { port: options[options.length - 1].id };
  if (cancel === "branch") return { port: "cancel" };
  // 'none' but the UI still reported a cancel: fall back to the first option rather than hanging.
  return { port: options[0].id };
});
