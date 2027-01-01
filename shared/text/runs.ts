// A page of a text cut where its colours change (the game's dialogue box and the editor's preview of it). Pure.

export interface TextRun {
  text: string
  /** '' = the theme's own. */
  color: string
}

/** The first `shown` characters of a page as runs of one colour. */
export function textRuns(page: string, colors: readonly { start: number; length: number; color: string }[], shown: number): TextRun[] {
  const runs: TextRun[] = []
  const add = (from: number, to: number, color: string) => {
    const text = page.slice(from, Math.min(to, shown))
    if (text) runs.push({ text, color })
  }
  let at = 0
  for (const c of [...colors].sort((a, b) => a.start - b.start)) {
    const start = Math.max(at, c.start)
    add(at, start, '')
    add(start, c.start + c.length, c.color)
    at = Math.max(at, c.start + c.length)
  }
  add(at, page.length, '')
  return runs
}
