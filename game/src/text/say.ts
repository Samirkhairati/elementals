// Puts texts on the screen for events and scripts: the language, the text codes, the speaker's look, whole dialogues.

import { plainText, readTextCodes, type CodeValues } from "@shared/text/codes.ts";
import { DIALOGUE_CANCEL, linesToPlay, type Dialogue } from "@shared/text/dialogues.ts";
import { dialogueChoiceKey, dialogueLineKey } from "@shared/text/languages.ts";
import { varValueText } from "@shared/engine/variables.ts";
import { settingsStore } from "@/core/SettingsStore";
import type { GameFlags } from "@/events/GameFlags";
import type { EventContext, EventUI, TextRequest } from "@/events/types";
import type { GameTexts } from "./GameTexts";

/** Who says something and where: what the codes of a text read. */
export interface TextScope {
  texts: GameTexts;
  flags: GameFlags;
  ui: EventUI;
  mapId: string;
  /** The node whose variables `{var:self.name}` reads and whose turns a dialogue counts ('' = none). */
  entityId: string;
  random(): number;
}

/** The scope of a running event's commands. */
export const eventTextScope = (ctx: EventContext): TextScope => ({ texts: ctx.texts, flags: ctx.flags, ui: ctx.ui, mapId: ctx.getMapId(), entityId: ctx.entityId, random: () => ctx.random() });

/** The game variable (a text) that replaces the player's name of the settings once it holds something. */
export const PLAYER_NAME_VARIABLE = "playerName";

export function codeValues({ flags, mapId, entityId }: Pick<TextScope, "flags" | "mapId" | "entityId">): CodeValues {
  return {
    get player() {
      return flags.textOf(PLAYER_NAME_VARIABLE) || settingsStore.player.name;
    },
    variable(name) {
      const scoped = /^(self|map|game)\.(.+)$/.exec(name);
      if (!scoped || scoped[1] === "game") return flags.textOf(scoped?.[2] ?? name);
      const value = flags.peekVar(scoped[1] === "self" ? "node" : "map", mapId, entityId, scoped[2]);
      return value === undefined ? undefined : varValueText(value);
    },
  };
}

/** What the text box is asked to show for a text already in the player's language. */
export function textRequest(scope: TextScope, speaker: string, text: string): TextRequest {
  const values = codeValues(scope);
  const who = scope.texts.speaker(speaker.trim());
  const rich = readTextCodes(text, values);
  return {
    speaker: plainText(who.name, values),
    text: rich.text,
    ...(who.color ? { speakerColor: who.color } : {}),
    ...(who.portrait ? { portrait: who.portrait } : {}),
    ...(rich.colors.length > 0 ? { colors: rich.colors } : {}),
    ...(rich.pauses.length > 0 ? { pauses: rich.pauses } : {}),
  };
}

/** A text written in place, with its translation note, in the player's language and with its codes worked out. */
export const inlineText = (scope: TextScope, text: string, note = ""): string => plainText(scope.texts.inline(text, note), codeValues(scope));

/**
 * Plays a dialogue: the lines of this time, then its choices. Gives the id of the choice picked (`DIALOGUE_CANCEL` when it was
 * cancelled), null without choices or when `signal` ended it.
 */
export async function playDialogue(scope: TextScope, dialogue: Dialogue, signal: AbortSignal): Promise<string | null> {
  const { texts, flags, ui } = scope;
  const turn = flags.takeDialogueTurn(scope.entityId ? `${scope.mapId}/${scope.entityId}/${dialogue.id}` : dialogue.id, dialogue.play === "next" || dialogue.play === "nextStay");
  for (const line of linesToPlay(dialogue, turn, scope.random)) {
    if (signal.aborted) return null;
    if (line.text.trim() === "") continue;
    await ui.showText(textRequest(scope, line.speaker, texts.translate(dialogueLineKey(dialogue.id, line.id), line.text)), signal);
  }
  if (signal.aborted || dialogue.choices.length === 0) return null;
  const values = codeValues(scope);
  const options = dialogue.choices.map((c) => plainText(texts.translate(dialogueChoiceKey(dialogue.id, c.id), c.label), values));
  const index = await ui.showChoices({ options, allowCancel: dialogue.cancel === true }, signal);
  if (signal.aborted) return null;
  return dialogue.choices[index]?.id ?? (dialogue.cancel ? DIALOGUE_CANCEL : dialogue.choices[0].id);
}
