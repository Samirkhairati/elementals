import { describe, expect, it } from 'vitest'
import { CLASSIC_THEME, normalizeTheme, normalizeThemes, type UiTheme } from '../../../shared/uiTheme'
import { copyTheme, frameKindOf, pictureFrame, renameThemePictures, withFrame } from './uiThemeEdit'

const pixel = normalizeTheme({ id: 'pixel', name: 'Pixel', frames: { window: { kind: 'cut', picture: 'ui/a.png', cut: 8 }, battler: { kind: 'whole', picture: 'ui/hp.png', width: 90, height: 30 } }, cursorPicture: 'ui/arrow.png' }) as UiTheme

describe('copies', () => {
  it('get a name and an id of their own, and do not share anything', () => {
    const one = copyTheme(CLASSIC_THEME, [])
    const two = copyTheme(CLASSIC_THEME, [one])
    expect([one, two].map((t) => [t.id, t.name])).toEqual([['my-theme', 'My theme'], ['my-theme-2', 'My theme 2']])
    expect(copyTheme(pixel, [pixel]).name).toBe('Pixel copy')
    one.colors.ink = '#123456'
    expect(CLASSIC_THEME.colors.ink).not.toBe('#123456')
    expect(normalizeThemes([one, two])).toEqual([one, two])
  })
})

describe('frames', () => {
  it('take their lengths from the picture, and keep the cuts when only the picture changes', () => {
    expect(pictureFrame('cut', { id: 'x.png', width: 9, height: 30 })).toMatchObject({ cut: { top: 2, left: 2 } })
    expect(pictureFrame('cut', { id: 'x.png', width: 90, height: 90 }, pixel.frames.window)).toEqual({ ...pixel.frames.window, picture: 'x.png' })
    expect(pictureFrame('whole', { id: 'x.png', width: 90, height: 31 })).toMatchObject({ width: 90, height: 31 })
  })
  it('a slot goes back to looking like the menus; the menus always have their own', () => {
    expect(frameKindOf(pixel, 'battler')).toBe('whole')
    expect(frameKindOf(withFrame(pixel, 'battler', null), 'battler')).toBe('same')
    expect(withFrame(pixel, 'window', null)).toEqual(pixel)
  })
})

it('pictures that got another id are followed, in frames and arrows', () => {
  const themes = [pixel]
  expect(renameThemePictures(themes, [{ from: 'other.png', to: 'b.png' }])).toBe(themes)
  const [next] = renameThemePictures(themes, [{ from: 'ui/a.png', to: 'skin/a.png' }, { from: 'ui/arrow.png', to: 'skin/arrow.png' }])
  expect(next).toMatchObject({ cursorPicture: 'skin/arrow.png', frames: { window: { picture: 'skin/a.png' }, battler: { picture: 'ui/hp.png' } } })
  expect(next).not.toHaveProperty('morePicture')
})
