// The texts of the dialogue box and the menus without Phaser. How a text is laid out is shared/text/layout.ts, which the editor's
// preview uses too.

import type { TextColorSpan, TextPause } from "@shared/text/codes.ts";

export { breakLongWords, dialogueBoxMetrics, dialogueTextArea, marksOfPages, paginateLines, wrapWords, type PageMarks } from "@shared/text/layout.ts";

/** The payload of `Events.SHOW_DIALOGUE`: a plain string (legacy callers) or speaker + text. */
export type DialoguePayload =
  | string
  | {
      speaker?: string;
      text: string;
      /** The name's colour, #rrggbb. */
      speakerColor?: string;
      /** A graphic of the library, shown at the left of the text. */
      portrait?: string;
      colors?: readonly TextColorSpan[];
      pauses?: readonly TextPause[];
    };

/** What the dialogue box shows. */
export interface DialogueContent {
  speaker: string;
  text: string;
  speakerColor: string;
  portrait: string;
  colors: readonly TextColorSpan[];
  pauses: readonly TextPause[];
}

export function normalizeDialogue(payload: DialoguePayload | undefined | null): DialogueContent {
  const p = typeof payload === "string" ? { text: payload } : (payload ?? { text: "" });
  const str = (v: unknown): string => (typeof v === "string" ? v : "");
  return {
    speaker: str(p.speaker).trim(),
    text: str(p.text),
    speakerColor: /^#[0-9a-f]{6}$/i.test(str(p.speakerColor)) ? str(p.speakerColor) : "",
    portrait: str(p.portrait),
    colors: p.colors ?? [],
    pauses: p.pauses ?? [],
  };
}

/** Index of the next/previous menu entry with wrap-around. */
export function moveCursor(current: number, delta: number, count: number): number {
  if (count <= 0) return 0;
  return (((current + delta) % count) + count) % count;
}
