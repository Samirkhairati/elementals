// A UI theme as CSS (docs/ui.md). Windows carry no look of their own: an element of the class `ui-frame` says which kind it is
// (`data-frame`), and the rules made here draw it. The game and the editor's previews both use it. Pure, so it is tested without a page.

import { FRAME_SLOTS, frameOf, type FrameSlot, type Sides, type UiFrame, type UiTheme } from './uiTheme.ts'

/** A picture the theme draws with, once it is loaded. */
export interface ThemePicture {
  url: string
  width: number
  height: number
}

export type ThemePictures = ReadonlyMap<string, ThemePicture>

/** `n` font pixels: `--px` is what one of them measures on the screen. */
const px = (n: number): string => (n === 0 ? '0px' : `calc(${n} * var(--px))`)
const sides = (s: Sides): string => [s.top, s.right, s.bottom, s.left].map(px).join(' ')
const url = (picture: ThemePicture | undefined): string => (picture ? `url(${JSON.stringify(picture.url)})` : 'none')
const rule = (selector: string, lines: readonly string[]): string => `${selector} { ${lines.map((l) => `${l};`).join(' ')} }`

const borderImage = (f: Extract<UiFrame, { kind: 'cut' }>, pictures: ThemePictures): string =>
  `${url(pictures.get(f.picture))} ${f.cut.top} ${f.cut.right} ${f.cut.bottom} ${f.cut.left} fill / ${sides(f.cut)} ${f.repeat ? 'repeat' : 'stretch'}`

/** The rules of one kind of window. The frame is the element's ::before, so what is in it is placed from the window's own edges. */
function frameRules(slot: FrameSlot, f: UiFrame, pictures: ThemePictures): string[] {
  const at = `.ui-frame[data-frame="${slot}"]`
  if (f.kind === 'cut') return [rule(at, [`padding: ${sides(f.padding)}`]), rule(`${at}::before`, ['border: 0 solid transparent', `border-image: ${borderImage(f, pictures)}`])]
  if (f.kind === 'whole') {
    return [
      rule(at, [`width: ${px(f.width)}`, `height: ${px(f.height)}`, `padding: ${sides(f.padding)}`]),
      rule(`${at}::before`, [`background: ${url(pictures.get(f.picture))} 0 0 / 100% 100% no-repeat`]),
    ]
  }
  return [
    rule(at, ['padding: var(--plain-padding)']),
    rule(`${at}::before`, [
      `border: ${f.borderWidth}px solid ${f.border}`,
      `border-radius: ${f.radius}px`,
      `background: var(--fill, ${f.fill})`,
      ...(f.shadow ? ['box-shadow: 1px 5px 0 rgb(0 0 0 / 0.14), 2px 8px 0 rgb(0 0 0 / 0.14)'] : []),
    ]),
    ...(f.inner ? [rule(`${at}::after`, [`inset: ${f.borderWidth + 4}px`, `border: 2px solid ${f.inner}`, `border-radius: ${Math.max(2, f.radius - 8)}px`])] : []),
  ]
}

const arrowRule = (selector: string, picture: ThemePicture | undefined): string[] =>
  picture ? [rule(selector, [`width: ${px(picture.width)}`, `height: ${px(picture.height)}`, 'clip-path: none', `background: ${url(picture)} 0 0 / 100% 100% no-repeat`])] : []

/** The whole theme. The game menu has rows and columns of its own; it takes the frame of `window`. */
export function themeCss(theme: UiTheme, pictures: ThemePictures): string {
  const vars = Object.entries(theme.colors).map(([name, color]) => `--${name}: ${color}`)
  const window = frameOf(theme, 'window')
  const menu =
    window.kind === 'plain'
      ? [rule('.menu-panel', [`--line: ${window.borderWidth}px`, `border-color: ${window.border}`, `border-radius: ${window.radius + 2}px`])]
      : window.kind === 'cut'
        ? [rule('.menu-panel', ['border-style: solid', 'border-color: transparent', `border-width: ${sides(window.cut)}`, `border-image: ${borderImage(window, pictures)}`, 'border-radius: 0', 'background: none', 'box-shadow: none'])]
        : []
  return [
    rule('.ui-layer', vars),
    ...FRAME_SLOTS.flatMap((slot) => frameRules(slot, frameOf(theme, slot), pictures)),
    ...arrowRule('.ui-cursor', pictures.get(theme.cursorPicture ?? '')),
    ...arrowRule('.ui-more:not(.is-last)', pictures.get(theme.morePicture ?? '')),
    ...menu,
  ].join("\n")
}
