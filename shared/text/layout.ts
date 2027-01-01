// How a text is laid out in the dialogue box: the box's size, lines and pages. The game's box and the editor's preview
// both use it, so the preview breaks where the game does. Pure: the letters' widths come in as a function.

import { CLASSIC_THEME, frameOf, type Sides, type UiTheme } from '../uiTheme.ts'
import type { TextColorSpan, TextPause } from './codes.ts'

/** The size the UI font's pixels are drawn at (game/src/ui/font.ts). */
export const FONT_DESIGN_SIZE = 16

/** Splits already word-wrapped text (lines separated by "\n") into pages of at most `linesPerPage` lines. */
export function paginateLines(wrapped: string, linesPerPage: number): string[] {
  const per = Math.max(1, Math.floor(linesPerPage))
  const lines = wrapped.split('\n')
  const pages: string[] = []
  for (let i = 0; i < lines.length; i += per) pages.push(lines.slice(i, i + per).join('\n'))
  return pages.length > 0 ? pages : ['']
}

/**
 * `text` with every word wider than `maxWidth` (a file path, a URL) cut into pieces that fit, joined by spaces, so word wrapping
 * (which breaks only at spaces) can fold it instead of letting it run out of the box. A piece ends after the last `/ - . _`
 * in what fits, else where the width runs out. Line breaks are kept; nothing changes when every word fits.
 */
export function breakLongWords(text: string, maxWidth: number, measure: (s: string) => number): string {
  if (!(maxWidth > 0)) return text
  return text
    .split('\n')
    .map((line) =>
      line
        .split(' ')
        .map((word) => (word.length > 1 && measure(word) > maxWidth ? splitWord(word, maxWidth, measure).join(' ') : word))
        .join(' '),
    )
    .join('\n')
}

function splitWord(word: string, maxWidth: number, measure: (s: string) => number): string[] {
  const pieces: string[] = []
  let rest = word
  while (rest.length > 1 && measure(rest) > maxWidth) {
    let fit = 1
    while (fit < rest.length && measure(rest.slice(0, fit + 1)) <= maxWidth) fit++
    let cut = fit
    for (let i = fit; i > 1; i--) {
      if ('/-._'.includes(rest[i - 1])) {
        cut = i
        break
      }
    }
    pieces.push(rest.slice(0, cut))
    rest = rest.slice(cut)
  }
  if (rest) pieces.push(rest)
  return pieces
}

/** Word wrapping at spaces. */
export function wrapWords(text: string, maxWidth: number, measure: (s: string) => number): string {
  return breakLongWords(text, maxWidth, measure)
    .split('\n')
    .map((line) => {
      const lines: string[] = []
      let current = ''
      for (const word of line.split(' ')) {
        const next = current === '' ? word : `${current} ${word}`
        if (current !== '' && measure(next) > maxWidth) {
          lines.push(current)
          current = word
        } else current = next
      }
      return [...lines, current].join('\n')
    })
    .join('\n')
}

/** What a UI theme says about the dialogue box (shared/uiTheme.ts). `padding`: its frame's own, in pixels of the font; null = by the text. */
export interface DialogueStyle {
  lines: number
  wide: boolean
  padding: Sides | null
}

export const dialogueStyleOf = (theme: UiTheme): DialogueStyle => {
  const frame = frameOf(theme, 'dialogue')
  return { lines: theme.layout.lines, wide: theme.layout.dialogue === 'screen', padding: frame.kind === 'plain' ? null : frame.padding }
}

/** The size of the letters for a screen: it grows with the window in the steps the font is sharp at (ui/font.ts). */
export const uiLineSize = (width: number, height: number): number => [64, 48].find((size) => size * 14 <= height && size * 18 <= width) ?? 32

/**
 * Geometry of the dialogue box for a screen size (shared by the dialogue box and the choice menu): `line` is the size of the text
 * and the height of a line. Three lines always fit in about a third of the window. `insets`: from the box's edges to what is in it.
 */
export function dialogueBoxMetrics(width: number, height: number, style: DialogueStyle = dialogueStyleOf(CLASSIC_THEME)) {
  const line = uiLineSize(width, height)
  const padding = Math.round(line * 0.55)
  const inset = Math.round(padding * 1.3)
  const px = line / FONT_DESIGN_SIZE
  const p = style.padding
  const insets: Sides = p ? { top: p.top * px, right: p.right * px, bottom: p.bottom * px, left: p.left * px } : { top: padding, right: inset, bottom: padding, left: inset }
  const margin = Math.round(line * (style.wide ? 0.2 : 0.4))
  const w = Math.min(style.wide ? width : line * 21, width - margin * 2)
  const h = insets.top + insets.bottom + style.lines * line
  return { line, padding, insets, maxLines: style.lines, x: Math.round((width - w) / 2), y: height - h - margin, w, h }
}

/** Where the text goes inside the box: its left edge from the box's, its width, and the portrait's square (null without one). */
export function dialogueTextArea(box: { line: number; padding: number; insets: Sides; w: number; h: number }, hasPortrait: boolean) {
  const { top, right, bottom, left: edge } = box.insets
  const size = box.h - top - bottom
  const portrait = hasPortrait ? { x: edge, y: top, size } : null
  const left = portrait ? edge + size + Math.round(box.padding * 0.9) : edge
  // the last stretch of the line is the arrow's
  return { left, top, width: box.w - left - right - box.line * 0.6, portrait }
}

/** One page's own colours and pauses, as positions in the page's string. */
export interface PageMarks {
  colors: { start: number; length: number; color: string }[]
  /** `at`: how much of the page (its string) shows before the wait. */
  pauses: { at: number; ms: number }[]
}

/**
 * Where the colours and pauses of a text land on its pages. They are counted in letters (codes.ts), so the line breaks wrapping
 * put in do not matter. A pause at the very start of a page belongs to that page, one after the last letter is dropped.
 */
export function marksOfPages(pages: readonly string[], colors: readonly TextColorSpan[], pauses: readonly TextPause[]): PageMarks[] {
  let first = 0
  return pages.map((page) => {
    const at: number[] = []
    for (let i = 0; i < page.length; i++) if (!/\s/.test(page[i])) at.push(i)
    const from = first
    const to = (first += at.length)
    const marks: PageMarks = { colors: [], pauses: [] }
    for (const c of colors) {
      const start = Math.max(c.start, from)
      const end = Math.min(c.end, to)
      if (start < end) marks.colors.push({ start: at[start - from], length: at[end - 1 - from] - at[start - from] + 1, color: c.color })
    }
    for (const p of pauses) if (p.at >= from && p.at < to) marks.pauses.push({ at: p.at === from ? 0 : at[p.at - 1 - from] + 1, ms: p.ms })
    return marks
  })
}
