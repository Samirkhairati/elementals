/** Splits already word-wrapped text (lines separated by "\n") into pages of at most `linesPerPage` lines. */
export function paginateLines(wrapped: string, linesPerPage: number): string[] {
  const per = Math.max(1, Math.floor(linesPerPage));
  const lines = wrapped.split("\n");
  const pages: string[] = [];
  for (let i = 0; i < lines.length; i += per) pages.push(lines.slice(i, i + per).join("\n"));
  return pages.length > 0 ? pages : [""];
}

/**
 * `text` with every word wider than `maxWidth` (a file path, a URL) cut into pieces that fit, joined by spaces, so word wrapping
 * (which breaks only at spaces) can fold it instead of letting it run out of the box. A piece ends after the last `/ - . _`
 * in what fits, else where the width runs out. Line breaks are kept; nothing changes when every word fits.
 */
export function breakLongWords(text: string, maxWidth: number, measure: (s: string) => number): string {
  if (!(maxWidth > 0)) return text;
  return text
    .split("\n")
    .map((line) =>
      line
        .split(" ")
        .map((word) => (word.length > 1 && measure(word) > maxWidth ? splitWord(word, maxWidth, measure).join(" ") : word))
        .join(" "),
    )
    .join("\n");
}

function splitWord(word: string, maxWidth: number, measure: (s: string) => number): string[] {
  const pieces: string[] = [];
  let rest = word;
  while (rest.length > 1 && measure(rest) > maxWidth) {
    let fit = 1;
    while (fit < rest.length && measure(rest.slice(0, fit + 1)) <= maxWidth) fit++;
    let cut = fit;
    for (let i = fit; i > 1; i--) {
      if ("/-._".includes(rest[i - 1])) {
        cut = i;
        break;
      }
    }
    pieces.push(rest.slice(0, cut));
    rest = rest.slice(cut);
  }
  if (rest) pieces.push(rest);
  return pieces;
}

/** The payload of `Events.SHOW_DIALOGUE`: a plain string (legacy callers) or speaker + text. */
export type DialoguePayload = string | { speaker?: string; text: string };

export function normalizeDialogue(payload: DialoguePayload | undefined | null): { speaker: string; text: string } {
  if (typeof payload === "string") return { speaker: "", text: payload };
  if (payload && typeof payload === "object") {
    return { speaker: typeof payload.speaker === "string" ? payload.speaker.trim() : "", text: typeof payload.text === "string" ? payload.text : "" };
  }
  return { speaker: "", text: "" };
}

/** Index of the next/previous menu entry with wrap-around. */
export function moveCursor(current: number, delta: number, count: number): number {
  if (count <= 0) return 0;
  return (((current + delta) % count) + count) % count;
}

/** Lines a page of the dialogue box shows. */
const PAGE_LINES = 3;

/**
 * Geometry of the dialogue box for a screen size (shared by the dialogue box and the choice menu): `line` is the size of the text
 * and the height of a line. It grows with the window in steps the
 * font is sharp at (ui/font.ts), so three lines always fit in about a third of it.
 */
export function dialogueBoxMetrics(width: number, height: number) {
  const line = [64, 48].find((size) => size * 14 <= height && size * 18 <= width) ?? 32;
  const padding = Math.round(line * 0.55);
  const margin = Math.round(line * 0.4);
  const w = Math.min(line * 21, width - margin * 2);
  const h = padding * 2 + PAGE_LINES * line;
  return { line, padding, maxLines: PAGE_LINES, x: Math.round((width - w) / 2), y: height - h - margin, w, h };
}
