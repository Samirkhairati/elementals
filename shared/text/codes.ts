// Text codes: what an author may write inside a text the player reads (docs/dialogues.md "Text codes").
//   {player}            the player's name (Game Settings › Player, or the game's text variable `playerName`)
//   {var:coins}         a game variable, by id or name (a number, a text, on / off, the name of a stage's value)
//   {color:red}..{/color}  a colour by name or #rrggbb
//   {pause:500}         waits so many milliseconds before the rest of the page shows
//   {{                  a plain {
// Anything else in braces is left as it is written. Pure: no DOM or Node imports.

/** The named colours of `{color:...}`; they read well on the box's light paper. */
export const TEXT_COLORS: Readonly<Record<string, string>> = {
  red: '#c8323c',
  orange: '#c86414',
  yellow: '#a87a00',
  green: '#2f8a3c',
  blue: '#2b62c4',
  purple: '#8040b4',
  pink: '#c83c8c',
  gray: '#6c7284',
}

/** The longest a `{pause:...}` waits. */
export const MAX_PAUSE_MS = 10_000

/** Where codes get their values. `variable` gives undefined for a variable the game does not have. */
export interface CodeValues {
  player: string
  variable(name: string): string | undefined
}

export interface TextColorSpan {
  /** From this letter up to (not including) `end`, counted without white space, so line wrapping does not move them. */
  start: number
  end: number
  /** #rrggbb */
  color: string
}

export interface TextPause {
  /** After so many letters (white space not counted). */
  at: number
  ms: number
}

export interface RichText {
  text: string
  colors: TextColorSpan[]
  pauses: TextPause[]
}

type Token = { kind: 'text'; text: string } | { kind: 'code'; raw: string; name: string; arg: string }

const CODE = /\{\{|\{(\/?[a-z]+)(?::([^{}]*))?\}/gi

/** How many letters a text has, white space left out. */
export const letterCount = (text: string): number => text.replace(/\s/g, '').length

/** The colour of a `{color:...}`, or undefined when it names none. */
export function textColor(name: string): string | undefined {
  const key = name.trim().toLowerCase()
  if (/^#[0-9a-f]{6}$/.test(key)) return key
  return Object.hasOwn(TEXT_COLORS, key) ? TEXT_COLORS[key] : undefined
}

const pauseOf = (arg: string): number | null => (/^\s*\d+\s*$/.test(arg) ? Math.min(MAX_PAUSE_MS, Number(arg)) : null)

/** Whether a code is one of ours, written so that it does something. */
function isKnown(name: string, arg: string, hasArg: boolean): boolean {
  switch (name) {
    case 'player':
    case '/color':
      return !hasArg
    case 'var':
      return arg.trim() !== ''
    case 'color':
      return textColor(arg) !== undefined
    case 'pause':
      return pauseOf(arg) !== null
    default:
      return false
  }
}

function tokens(source: string): Token[] {
  const out: Token[] = []
  let at = 0
  const plain = (text: string) => {
    if (text) out.push({ kind: 'text', text })
  }
  for (const m of source.matchAll(CODE)) {
    plain(source.slice(at, m.index))
    at = m.index + m[0].length
    const name = (m[1] ?? '').toLowerCase()
    if (m[0] === '{{') plain('{')
    else if (isKnown(name, m[2] ?? '', m[2] !== undefined)) out.push({ kind: 'code', raw: m[0], name, arg: (m[2] ?? '').trim() })
    else plain(m[0])
  }
  plain(source.slice(at))
  return out
}

/** A text with its codes worked out: what is shown, and where its colours and pauses are. */
export function readTextCodes(source: string, values: CodeValues): RichText {
  if (!source.includes('{')) return { text: source, colors: [], pauses: [] }
  let text = ''
  let letters = 0
  let open: { start: number; color: string } | null = null
  const colors: TextColorSpan[] = []
  const pauses: TextPause[] = []
  const add = (s: string) => {
    text += s
    letters += letterCount(s)
  }
  const close = () => {
    if (open && letters > open.start) colors.push({ start: open.start, end: letters, color: open.color })
    open = null
  }
  for (const t of tokens(source)) {
    if (t.kind === 'text') add(t.text)
    else if (t.name === 'player') add(values.player)
    // A variable that does not exist stays visible as written, so the mistake is seen.
    else if (t.name === 'var') add(values.variable(t.arg) ?? t.raw)
    else if (t.name === 'color') {
      close()
      open = { start: letters, color: textColor(t.arg) as string }
    } else if (t.name === '/color') close()
    else if (t.name === 'pause') pauses.push({ at: letters, ms: pauseOf(t.arg) ?? 0 })
  }
  close()
  return { text, colors, pauses: pauses.filter((p) => p.ms > 0) }
}

/** The same, for places that show plain text only (a choice, a name). */
export const plainText = (source: string, values: CodeValues): string => readTextCodes(source, values).text

/** The codes a text uses, in order, as written in lower case (`{player}`, `{var:coins}`); pauses are left out, they are timing. */
export function codesIn(source: string): string[] {
  return tokens(source).flatMap((t) => (t.kind === 'code' && t.name !== 'pause' ? [`{${t.name}${t.arg ? `:${t.arg}` : ''}}`] : []))
}

/** The names of the variables a text reads. */
export function variablesIn(source: string): string[] {
  return [...new Set(tokens(source).flatMap((t) => (t.kind === 'code' && t.name === 'var' ? [t.arg] : [])))]
}

/** Values a text needs that its translation does not show (`{player}`, `{var:...}`; colours may differ), each once. */
export function missingCodes(source: string, translation: string): string[] {
  const has = new Set(codesIn(translation))
  return [...new Set(codesIn(source))].filter((c) => (c === '{player}' || c.startsWith('{var:')) && !has.has(c))
}
