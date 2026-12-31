import { describe, expect, it } from 'vitest'
import { defaultGameSettings, normalizeGameSettings } from '../../../shared/gameSettings'
import { CLASSIC_THEME, frameOf, normalizeTheme, normalizeThemes, themeById, themePictures } from '../../../shared/uiTheme'
import { pickSettingOptions } from './pickSettingOptions'

describe('UI themes', () => {
  it('fills in what a theme leaves out and clamps the rest', () => {
    const t = normalizeTheme({ id: 'blue', colors: { ink: '#0000AA', paper: 'red' }, layout: { lines: 99, cursor: 'none' }, frames: { choice: { kind: 'cut', picture: '' }, plate: { kind: 'cut', picture: 'a.png', cut: 6 } } })!
    expect(t).toMatchObject({ name: 'blue', colors: { ink: '#0000aa', paper: CLASSIC_THEME.colors.paper }, layout: { lines: 6, cursor: 'bar' } })
    // a plain window in the theme's own colours stands in; a cut frame without a padding keeps clear of its cut
    expect(frameOf(t, 'choice')).toMatchObject({ kind: 'plain', border: '#0000aa' })
    expect(t.frames.plate).toMatchObject({ cut: { top: 6 }, padding: { left: 6 } })
    expect(themePictures(t)).toEqual(['a.png'])
  })

  it('drops what is no theme, a second one of an id, and one that takes the place of Classic', () => {
    expect(normalizeThemes([{ id: 'a' }, { id: 'a' }, { id: 'classic' }, { id: 'No Good' }, 3]).map((t) => t.id)).toEqual(['a'])
    expect(themeById({ themes: [] }, 'gone')).toBe(CLASSIC_THEME)
  })

  it('are part of the game settings, Classic without any, and cleaning is stable', () => {
    expect(defaultGameSettings().ui).toEqual({ theme: 'classic', playerPicks: false, themes: [] })
    const once = normalizeGameSettings({ ui: { theme: 'a', playerPicks: true, themes: [{ id: 'a' }] } })
    expect(normalizeGameSettings(once)).toEqual(once)
  })

  it('are offered by name, Classic first', () => {
    const field = { key: 'theme', kind: 'pick', pick: 'uiTheme', label: '', info: '', default: 'classic', none: 'Classic' } as const
    expect(pickSettingOptions(field, 'gone', { scenes: [], scripts: {}, uiThemes: [{ id: 'a', name: 'Blue' }] })).toEqual([
      { value: 'classic', label: 'Classic' },
      { value: 'a', label: 'Blue' },
      { value: 'gone', label: 'gone (missing)' },
    ])
  })
})
