// The game's text box in the editor: its font, how wide a text is in it, and the pages a text takes. The sizes and the
// wrapping are the game's own (shared/text/layout.ts), so a preview breaks where the game does.

import { useSyncExternalStore } from 'react'
import fontUrl from '../../../game/public/fonts/CyborgSister.ttf?url'
import { readTextCodes, type CodeValues } from '../../../shared/text/codes'
import type { UiTheme } from '../../../shared/uiTheme'
import { dialogueBoxMetrics, dialogueStyleOf, dialogueTextArea, FONT_DESIGN_SIZE, marksOfPages, paginateLines, wrapWords, type PageMarks } from '../../../shared/text/layout'

/** The font's family here (the game calls it GameFont; game/src/ui/font.ts). */
export const GAME_FONT = 'ElementalsGameFont'

let state: 'idle' | 'loading' | 'ready' = 'idle'
const listeners = new Set<() => void>()

function loadFont(): void {
  if (state !== 'idle' || typeof FontFace === 'undefined' || typeof document === 'undefined' || !document.fonts) return
  state = 'loading'
  const done = () => {
    widths.clear()
    state = 'ready'
    for (const l of listeners) l()
  }
  new FontFace(GAME_FONT, `url(${fontUrl})`).load().then((face) => {
    document.fonts.add(face)
    done()
  }, done)
}

/** Loads the font on first use; true once texts are measured with it. */
export function useGameFont(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      loadFont()
      return () => listeners.delete(l)
    },
    () => state === 'ready',
  )
}

const widths = new Map<string, number>()
let measuring: CanvasRenderingContext2D | null | undefined

/** How far a letter moves the pen, in the font's own pixels (whole ones, like the game's bitmap font). */
function letterAdvance(char: string): number {
  let w = widths.get(char)
  if (w === undefined) {
    measuring ??= typeof document === 'undefined' ? null : (document.createElement('canvas').getContext?.('2d') ?? null)
    if (measuring) measuring.font = `${FONT_DESIGN_SIZE}px ${GAME_FONT}, monospace`
    w = measuring ? Math.round(measuring.measureText(char).width) : FONT_DESIGN_SIZE / 2
    widths.set(char, w)
  }
  return w
}

/** The box of a theme on a screen of the usual shape; every size grows with it, so the lines break the same on all of them. */
const textBoxOf = (theme: UiTheme) => dialogueBoxMetrics(1280, 720, dialogueStyleOf(theme))

const textWidth = (text: string, line: number): number => {
  let w = 0
  for (const c of text) w += letterAdvance(c)
  return (w * line) / FONT_DESIGN_SIZE
}

export interface LaidOutText {
  pages: string[]
  marks: PageMarks[]
}

/** The pages of a text as written (codes and all) in the box of a theme. */
export function layOutText(source: string, values: CodeValues, hasPortrait: boolean, theme: UiTheme): LaidOutText {
  const read = readTextCodes(source, values)
  const box = textBoxOf(theme)
  const pages = paginateLines(wrapWords(read.text, dialogueTextArea(box, hasPortrait).width, (s) => textWidth(s, box.line)), box.maxLines)
  return { pages, marks: marksOfPages(pages, read.colors, read.pauses) }
}

/** What the codes show in a preview: the player's name of the settings, a variable's name in brackets. */
export const previewValues = (player: string): CodeValues => ({ player, variable: (name) => `‹${name}›` })
