// What the map editor and the event editor need from Game Settings: the size of the game's view in world pixels (Display >
// Tiles across, for a Camera's view rectangle), the player scene (Player > Player scene: the event editor offers the player
// to Set Current Camera when that scene gives it a Camera) and the Input Map (Controls: On Input offers its actions).
// Also the sun (Sun and shadows): the shadows of Shadow Bodies on the map, at the settings' hour or the one being previewed.
// The defaults until the settings were read (once, lazily) or saved.
import { useEffect, useSyncExternalStore } from 'react'
import { sunSettingsOf } from '../../../shared/light/frame'
import type { LightProps } from '../../../shared/engine/types'
import { defaultGameSettings, normalizeGameSettings, viewSizeForTiles, type GameSettings, type SunSettings } from '../../../shared/gameSettings'
import type { InputAction } from '../../../shared/inputMap'
import { DEFAULT_LANGUAGES, type Language } from '../../../shared/text/languages'
import { CLASSIC_THEME, themeById, type UiTheme } from '../../../shared/uiTheme'
import { renameThemePictures } from './uiThemeEdit'
import { profileHour } from '../../../shared/timeProfiles'
import { getLookLibrary, subscribeLookLibrary } from './look/lookLibrary'
import { getLookView, subscribeLookView } from './look/lookView'

let view = viewSizeForTiles(defaultGameSettings().display.visibleTilesX)
let playerScene = defaultGameSettings().player.scene
/** The languages of the game (Languages; the first is the author's) and the name `{player}` stands for. */
let languages: readonly Language[] = DEFAULT_LANGUAGES
let playerName = defaultGameSettings().player.name
/** The theme the game's windows start with (Windows). */
let uiTheme: UiTheme = CLASSIC_THEME
/** The project's own themes (without Classic). */
let uiThemes: readonly UiTheme[] = []
/** null until the settings were read. */
let inputMap: readonly InputAction[] | null = null
/** The sun's settings and the hour the shadows are drawn for: the one being previewed, the map's own, the time profile's in view or the settings'. */
export interface SunPreview {
  settings: SunSettings
  hour: number
  previewing: boolean
}
let sunSettings = defaultGameSettings().sun
/** The shown map's Light of the kind Sun and the previewed hour. */
let mapSun: LightProps | null = null
let previewHour: number | null = null
const sunNow = (): SunPreview => ({
  settings: mapSun ? sunSettingsOf(sunSettings, mapSun) : sunSettings,
  hour: previewHour ?? (mapSun && !mapSun.clock ? mapSun.hour : (profileHour(getLookLibrary().file.profiles, getLookView().profile) ?? sunSettings.startHour)),
  previewing: previewHour !== null,
})
let sun: SunPreview = sunNow()
let loading: Promise<void> | null = null
const listeners = new Set<() => void>()

/** The game's view (world pixels at zoom 1). */
export const gameViewSize = (): { width: number; height: number } => view

/** The id of the scene the player is made from ('' = the built-in player). */
export const gamePlayerScene = (): string => playerScene

/** Takes the view size and the player scene from game settings just loaded or saved. */
export function noteGameSettings(settings: GameSettings): void {
  view = viewSizeForTiles(settings.display.visibleTilesX)
  let changed = false
  if (settings.player.scene !== playerScene) {
    playerScene = settings.player.scene
    changed = true
  }
  if (JSON.stringify(settings.controls.actions) !== JSON.stringify(inputMap)) {
    inputMap = settings.controls.actions
    changed = true
  }
  if (JSON.stringify(settings.text.languages) !== JSON.stringify(languages)) {
    languages = settings.text.languages
    changed = true
  }
  const theme = themeById(settings.ui, settings.ui.theme)
  if (JSON.stringify(theme) !== JSON.stringify(uiTheme)) {
    uiTheme = theme
    changed = true
  }
  if (JSON.stringify(settings.ui.themes) !== JSON.stringify(uiThemes)) {
    uiThemes = settings.ui.themes
    changed = true
  }
  if (settings.player.name !== playerName) {
    playerName = settings.player.name
    changed = true
  }
  if (JSON.stringify(settings.sun) !== JSON.stringify(sunSettings)) {
    sunSettings = settings.sun
    sun = sunNow()
    changed = true
  }
  if (changed) for (const l of listeners) l()
}

export const gameLanguages = (): readonly Language[] => languages
export const gamePlayerName = (): string => playerName

export const sunPreview = (): SunPreview => sun

/** Another time profile is in view, or its hours were changed. */
function profileChanged(): void {
  const next = sunNow()
  if (next.hour === sun.hour) return
  sun = next
  for (const l of listeners) l()
}
subscribeLookView(profileChanged)
subscribeLookLibrary(profileChanged)

/** Shows the map's shadows for another hour (null = the settings' hour again). Not saved. */
export function setSunPreviewHour(hour: number | null): void {
  previewHour = hour
  sun = sunNow()
  for (const l of listeners) l()
}

/** The sun of the map on the canvas, as it is or as it is being dragged (null = none of its own: the game settings'). */
export function setMapSun(own: LightProps | null): void {
  if (JSON.stringify(own) === JSON.stringify(mapSun)) return
  mapSun = own
  sun = sunNow()
  for (const l of listeners) l()
}

/** The Input Map's actions (Game Settings › Controls); null until the settings were read. */
export const gameInputMap = (): readonly InputAction[] | null => inputMap

/** Reads the project's game settings once (the map editor draws with the defaults until then). */
export function loadGameView(): Promise<void> {
  loading ??= (async () => {
    try {
      const result = await window.electronAPI?.getGameSettings?.()
      if (result && result.success) noteGameSettings(normalizeGameSettings(result.settings))
    } catch {
      /* the defaults stay */
    }
  })()
  return loading
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

/** The player scene's id, read from the settings on first use and kept current when they are saved. */
export function useGamePlayerScene(): string {
  useEffect(() => {
    void loadGameView()
  }, [])
  return useSyncExternalStore(subscribe, gamePlayerScene)
}

/** The theme of the game's windows, read from the settings on first use and kept current when they are saved. */
export function useGameUiTheme(): UiTheme {
  useEffect(() => {
    void loadGameView()
  }, [])
  return useSyncExternalStore(subscribe, () => uiTheme)
}

/** The project's own themes, kept current the same way. */
export function useGameUiThemes(): readonly UiTheme[] {
  useEffect(() => {
    void loadGameView()
  }, [])
  return useSyncExternalStore(subscribe, () => uiThemes)
}

/** Graphics got other ids: the themes that draw with them follow. Returns why that could not be saved ('' = done, or nothing to do). */
export async function moveThemePictures(changes: readonly { from: string; to: string }[]): Promise<string> {
  const api = window.electronAPI
  if (!api?.getGameSettings || !api.saveGameSettings || changes.length === 0) return ''
  const read = await api.getGameSettings()
  if (!read.success) return read.error
  const settings = normalizeGameSettings(read.settings)
  const themes = renameThemePictures(settings.ui.themes, changes)
  if (themes === settings.ui.themes) return ''
  const next = { ...settings, ui: { ...settings.ui, themes: [...themes] } }
  const saved = await api.saveGameSettings(next)
  if (!saved.success) return saved.error
  noteGameSettings(next)
  return ''
}

/** The Input Map, read from the settings on first use and kept current when they are saved; null until then. */
export function useGameInputMap(): readonly InputAction[] | null {
  useEffect(() => {
    void loadGameView()
  }, [])
  return useSyncExternalStore(subscribe, gameInputMap)
}

/** The sun the map's shadows are drawn by, kept current when the settings or the previewed hour change. */
export function useSunPreview(): SunPreview {
  useEffect(() => {
    void loadGameView()
  }, [])
  return useSyncExternalStore(subscribe, sunPreview)
}

/** The languages of the game, the author's first, kept current when the settings are saved. */
export function useGameLanguages(): readonly Language[] {
  useEffect(() => {
    void loadGameView()
  }, [])
  return useSyncExternalStore(subscribe, gameLanguages)
}

/** The player's name of the settings. */
export function useGamePlayerName(): string {
  useEffect(() => {
    void loadGameView()
  }, [])
  return useSyncExternalStore(subscribe, gamePlayerName)
}
