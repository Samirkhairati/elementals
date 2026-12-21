// Keeping a scrolled panel still when what it holds gets shorter (another tile, node or record is picked, a card closes):
// the browser would pull the page down to its new end, so what was under the pointer jumps. Pure maths; the element is
// `ui/KeepScroll.tsx`.

export interface ScrollState {
  /** Where the panel is scrolled to. */
  top: number
  /** How tall its contents are, the kept room not counted. */
  content: number
}

/** At most this part of the panel is left empty: with nothing left to look at, scrolling back is right. */
export const MAX_EMPTY = 0.6

/**
 * Where a panel `view` pixels tall belongs, and how far down it must stay scrollable (`end`, 0 = no further than its
 * contents), when it was at `last` and is now at `now`. Only a panel pulled up by shrinking contents is put back: a scroll
 * by the author stands, and gives back the empty room as they scroll up.
 */
export function settleScroll(last: ScrollState, now: ScrollState, view: number): { top: number; end: number } {
  const pulled = now.content < last.content && now.top < last.top
  const lowest = Math.max(0, now.content - view * (1 - MAX_EMPTY))
  const top = pulled ? Math.max(now.top, Math.min(last.top, lowest)) : now.top
  return { top, end: top + view > now.content + 0.5 ? top + view : 0 }
}
