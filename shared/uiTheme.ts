// UI themes (docs/ui.md): how the game's windows look. A theme has colours, a frame for each kind of window and a few choices of
// layout. A frame is plain (colours and corners), cut (a picture in nine parts, its corners kept and the rest stretched or repeated)
// or whole (a picture at its own size), so one theme may mix them. Stored in the game settings (`ui`); "Classic" is always there.
// Pictures are graphics of the library, one pixel of them being one pixel of the UI font. Pure: no DOM or Node imports.

import { isRecord } from './engine/util.ts'

/** Lengths of the four sides, in CSS order. */
export interface Sides {
  top: number
  right: number
  bottom: number
  left: number
}

/** Drawn from colours; its lengths are screen pixels, the same at every text size. */
export interface PlainFrame {
  kind: 'plain'
  fill: string
  border: string
  borderWidth: number
  /** A thin line inside the border; '' = none. */
  inner: string
  radius: number
  shadow: boolean
}

/** A picture cut in nine; its lengths are pixels of the picture. */
export interface CutFrame {
  kind: 'cut'
  picture: string
  /** How far from each side the picture is cut. */
  cut: Sides
  /** Repeat the edges and the middle instead of stretching them. */
  repeat: boolean
  /** Room between the frame's edge and what is in it. */
  padding: Sides
}

/** A picture as it is; a window with one takes the picture's size. */
export interface WholeFrame {
  kind: 'whole'
  picture: string
  width: number
  height: number
  padding: Sides
}

export type UiFrame = PlainFrame | CutFrame | WholeFrame

/** The kinds of windows a theme gives a frame; one it leaves out looks like `window`. */
export const FRAME_SLOTS = ['window', 'dialogue', 'plate', 'choice', 'toast', 'battler'] as const
export type FrameSlot = (typeof FRAME_SLOTS)[number]

export interface UiColors {
  /** Texts and outlines. */
  ink: string
  paper: string
  /** Lines between parts, the menu's footer. */
  paperEdge: string
  /** What is picked, and a speaker's name plate. */
  plate: string
  muted: string
  /** Behind letters, one font pixel right and down (`#rrggbb` or `#rrggbbaa`). */
  textShadow: string
}

export interface UiLayout {
  /** Lines a page of the dialogue box shows. */
  lines: number
  /** The dialogue box: as wide as reads well, or the whole screen. */
  dialogue: 'text' | 'screen'
  /** What marks the picked row: a coloured bar, or an arrow alone. */
  cursor: 'bar' | 'arrow'
  /** Milliseconds from one letter to the next; 0 = a page shows at once. */
  letterMs: number
  /** The game menu: a window in the middle, or a list of its pages at the right that opens the one picked. */
  menu: 'center' | 'side'
}

export interface UiTheme {
  id: string
  name: string
  colors: UiColors
  layout: UiLayout
  frames: { window: UiFrame } & Partial<Record<FrameSlot, UiFrame>>
  /** Pictures of the arrow beside the picked row and of the one under a text that goes on; without them they are drawn. */
  cursorPicture?: string
  morePicture?: string
}

export interface UiSettings {
  /** The theme the game starts with. */
  theme: string
  /** The player may pick another in the game menu. */
  playerPicks: boolean
  /** The project's own themes; Classic comes before them. */
  themes: UiTheme[]
}

const PAPER = '#fffaf0'
const INK = '#1f2433'
const PAPER_EDGE = '#d8c9a0'
const PLATE = '#ffd978'

const plain = (radius: number, fill = PAPER, inner = PAPER_EDGE): PlainFrame => ({ kind: 'plain', fill, border: INK, borderWidth: 4, inner, radius, shadow: true })

/** The look the game always had. */
export const CLASSIC_THEME: UiTheme = {
  id: 'classic',
  name: 'Classic',
  colors: { ink: INK, paper: PAPER, paperEdge: PAPER_EDGE, plate: PLATE, muted: '#6b6450', textShadow: '#1f243338' },
  layout: { lines: 3, dialogue: 'text', cursor: 'bar', letterMs: 0, menu: 'center' },
  frames: { window: plain(16), dialogue: plain(18), plate: plain(12, PLATE), toast: plain(12), battler: plain(12) },
}

export const DEFAULT_UI: UiSettings = { theme: CLASSIC_THEME.id, playerPicks: false, themes: [] }

const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')
const oneOf = <T extends string>(v: unknown, all: readonly T[], fallback: T): T => (all.includes(v as T) ? (v as T) : fallback)
const whole = (v: unknown, min: number, max: number, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.round(Math.min(max, Math.max(min, v))) : fallback)
const color = (v: unknown, fallback: string): string => (/^#([0-9a-f]{6}|[0-9a-f]{8})$/i.test(text(v)) ? text(v).toLowerCase() : fallback)

/** Four lengths, given one by one, or as one number for all. */
function sides(v: unknown, fallback: number): Sides {
  const at = (key: keyof Sides) => whole(isRecord(v) ? v[key] : v, 0, 256, fallback)
  return { top: at('top'), right: at('right'), bottom: at('bottom'), left: at('left') }
}

function normalizeFrame(v: unknown, fallback: PlainFrame): UiFrame | undefined {
  if (!isRecord(v)) return undefined
  const picture = text(v.picture)
  if (v.kind === 'cut' && picture) {
    const cut = sides(v.cut, 8)
    return { kind: 'cut', picture, cut, repeat: v.repeat === true, padding: isRecord(v.padding) || typeof v.padding === 'number' ? sides(v.padding, 8) : cut }
  }
  if (v.kind === 'whole' && picture) return { kind: 'whole', picture, width: whole(v.width, 1, 1024, 64), height: whole(v.height, 1, 1024, 32), padding: sides(v.padding, 4) }
  if (v.kind !== 'plain') return undefined
  return {
    kind: 'plain',
    fill: color(v.fill, fallback.fill),
    border: color(v.border, fallback.border),
    borderWidth: whole(v.borderWidth, 0, 16, fallback.borderWidth),
    inner: v.inner === '' ? '' : color(v.inner, fallback.inner),
    radius: whole(v.radius, 0, 64, fallback.radius),
    shadow: typeof v.shadow === 'boolean' ? v.shadow : fallback.shadow,
  }
}

export const isThemeId = (id: unknown): id is string => typeof id === 'string' && /^[a-z0-9][a-z0-9-]{0,39}$/.test(id)

/** A usable theme from anything; null without an id. What is missing or wrong is Classic's, in the theme's own colours. */
export function normalizeTheme(raw: unknown): UiTheme | null {
  if (!isRecord(raw) || !isThemeId(raw.id)) return null
  const c = isRecord(raw.colors) ? raw.colors : {}
  const l = isRecord(raw.layout) ? raw.layout : {}
  const f = isRecord(raw.frames) ? raw.frames : {}
  const base = CLASSIC_THEME
  const colors = Object.fromEntries(Object.entries(base.colors).map(([key, value]) => [key, color(c[key], value)])) as unknown as UiColors
  const standard: PlainFrame = { ...plain(16, colors.paper, colors.paperEdge), border: colors.ink }
  const frames: UiTheme['frames'] = { window: normalizeFrame(f.window, standard) ?? standard }
  for (const slot of FRAME_SLOTS) {
    const frame = slot === 'window' ? undefined : normalizeFrame(f[slot], standard)
    if (frame) frames[slot] = frame
  }
  const cursorPicture = text(raw.cursorPicture)
  const morePicture = text(raw.morePicture)
  return {
    id: raw.id,
    name: text(raw.name) || raw.id,
    colors,
    layout: {
      lines: whole(l.lines, 1, 6, base.layout.lines),
      dialogue: oneOf(l.dialogue, ['text', 'screen'], base.layout.dialogue),
      cursor: oneOf(l.cursor, ['bar', 'arrow'], base.layout.cursor),
      letterMs: whole(l.letterMs, 0, 500, base.layout.letterMs),
      menu: oneOf(l.menu, ['center', 'side'], base.layout.menu),
    },
    frames,
    ...(cursorPicture ? { cursorPicture } : {}),
    ...(morePicture ? { morePicture } : {}),
  }
}

/** The project's own themes, cleaned: no id twice, and none that takes Classic's. */
export function normalizeThemes(raw: unknown): UiTheme[] {
  const seen = new Set<string>([CLASSIC_THEME.id])
  const out: UiTheme[] = []
  for (const item of Array.isArray(raw) ? raw : []) {
    const theme = normalizeTheme(item)
    if (!theme || seen.has(theme.id)) continue
    seen.add(theme.id)
    out.push(theme)
  }
  return out
}

/** Every theme of the game, Classic first. */
export const allThemes = (ui: Pick<UiSettings, 'themes'>): UiTheme[] => [CLASSIC_THEME, ...ui.themes]

/** The theme with this id; Classic when there is none. */
export const themeById = (ui: Pick<UiSettings, 'themes'>, id: string): UiTheme => ui.themes.find((t) => t.id === id) ?? CLASSIC_THEME

/** The frame of a kind of window. */
export const frameOf = (theme: UiTheme, slot: FrameSlot): UiFrame => theme.frames[slot] ?? theme.frames.window

/** The graphics a theme draws with. */
export function themePictures(theme: UiTheme): string[] {
  const ids = Object.values(theme.frames).flatMap((f) => (f && f.kind !== 'plain' ? [f.picture] : []))
  return [...new Set([...ids, ...(theme.cursorPicture ? [theme.cursorPicture] : []), ...(theme.morePicture ? [theme.morePicture] : [])])]
}

/** The theme without the pictures that are not there (`has`): their frames are plain, their arrows drawn. */
export function withoutMissingPictures(theme: UiTheme, has: (id: string) => boolean): UiTheme {
  if (themePictures(theme).every(has)) return theme
  const standard: PlainFrame = { ...plain(16, theme.colors.paper, theme.colors.paperEdge), border: theme.colors.ink }
  const frames = Object.fromEntries(Object.entries(theme.frames).map(([slot, f]) => [slot, f.kind === 'plain' || has(f.picture) ? f : standard])) as UiTheme['frames']
  const { cursorPicture, morePicture, ...rest } = theme
  return { ...rest, frames, ...(cursorPicture && has(cursorPicture) ? { cursorPicture } : {}), ...(morePicture && has(morePicture) ? { morePicture } : {}) }
}
