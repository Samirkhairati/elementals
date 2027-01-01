// Changing UI themes (Game Settings › Windows, docs/ui.md): copies, frames of another kind, pictures that got another id. Pure.

import { allThemes, CLASSIC_THEME, frameOf, type CutFrame, type FrameSlot, type PlainFrame, type Sides, type UiFrame, type UiTheme, type WholeFrame } from '../../../shared/uiTheme'

/** An id for a theme of this name that no other has. */
export function themeIdFor(name: string, themes: readonly UiTheme[]): string {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32) || 'theme'
  const taken = new Set(allThemes({ themes: [...themes] }).map((t) => t.id))
  let id = base
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`
  return id
}

/** A copy of a theme under a name of its own. */
export function copyTheme(theme: UiTheme, themes: readonly UiTheme[]): UiTheme {
  const names = new Set(allThemes({ themes: [...themes] }).map((t) => t.name))
  let name = theme.id === CLASSIC_THEME.id ? 'My theme' : `${theme.name} copy`
  for (let n = 2, base = name; names.has(name); n++) name = `${base} ${n}`
  return { ...structuredClone(theme), id: themeIdFor(name, themes), name }
}

const same = (n: number): Sides => ({ top: n, right: n, bottom: n, left: n })

/** A plain frame in the theme's own colours. */
export const plainFrameOf = (theme: UiTheme): PlainFrame => ({ kind: 'plain', fill: theme.colors.paper, border: theme.colors.ink, borderWidth: 4, inner: theme.colors.paperEdge, radius: 16, shadow: true })

/** A frame from a picture just chosen; what the frame had is kept when it was of the same kind. */
export function pictureFrame(kind: 'cut' | 'whole', picture: { id: string; width: number; height: number }, before?: UiFrame): CutFrame | WholeFrame {
  if (kind === 'whole') return { kind, picture: picture.id, width: picture.width, height: picture.height, padding: before?.kind === 'whole' ? before.padding : same(4) }
  if (before?.kind === 'cut') return { ...before, picture: picture.id }
  // a third from each side, as far as a middle is left
  const cut = Math.max(1, Math.min(8, Math.floor((Math.min(picture.width, picture.height) - 1) / 3)))
  return { kind, picture: picture.id, cut: same(cut), repeat: false, padding: same(cut) }
}

/** The theme with another frame for a slot; null = like the menus (`window`, which always has one of its own). */
export function withFrame(theme: UiTheme, slot: FrameSlot, frame: UiFrame | null): UiTheme {
  const frames = { ...theme.frames }
  if (frame) frames[slot] = frame
  else if (slot !== 'window') delete frames[slot]
  return { ...theme, frames }
}

/** What a slot's own choice is: a kind of frame, or none of its own. */
export const frameKindOf = (theme: UiTheme, slot: FrameSlot): UiFrame['kind'] | 'same' => (theme.frames[slot] ? frameOf(theme, slot).kind : 'same')

/** The themes after graphics got other ids; the same list when none of them is used. */
export function renameThemePictures(themes: readonly UiTheme[], changes: readonly { from: string; to: string }[]): readonly UiTheme[] {
  const to = new Map(changes.map((c) => [c.from, c.to]))
  let changed = false
  const id = (old: string) => {
    const next = to.get(old)
    if (next === undefined) return old
    changed = true
    return next
  }
  const next = themes.map((theme) => ({
    ...theme,
    frames: Object.fromEntries(Object.entries(theme.frames).map(([slot, f]) => [slot, f.kind === 'plain' ? f : { ...f, picture: id(f.picture) }])) as UiTheme['frames'],
    ...(theme.cursorPicture ? { cursorPicture: id(theme.cursorPicture) } : {}),
    ...(theme.morePicture ? { morePicture: id(theme.morePicture) } : {}),
  }))
  return changed ? next : themes
}
