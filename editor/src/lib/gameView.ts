// What the map editor and the event editor need from Game Settings: the size of the game's view in world pixels (Display >
// Tiles across, for a Camera's view rectangle) and the player scene (Player > Player scene: the event editor offers the player
// to Set Current Camera when that scene gives it a Camera). The defaults until the settings were read (once, lazily) or saved.
import { useEffect, useSyncExternalStore } from 'react'
import { defaultGameSettings, normalizeGameSettings, viewSizeForTiles, type GameSettings } from '../../../shared/gameSettings'

let view = viewSizeForTiles(defaultGameSettings().display.visibleTilesX)
let playerScene = defaultGameSettings().player.scene
let loading: Promise<void> | null = null
const listeners = new Set<() => void>()

/** The game's view (world pixels at zoom 1). */
export const gameViewSize = (): { width: number; height: number } => view

/** The id of the scene the player is made from ('' = the built-in player). */
export const gamePlayerScene = (): string => playerScene

/** Takes the view size and the player scene from game settings just loaded or saved. */
export function noteGameSettings(settings: GameSettings): void {
  view = viewSizeForTiles(settings.display.visibleTilesX)
  if (settings.player.scene !== playerScene) {
    playerScene = settings.player.scene
    for (const l of listeners) l()
  }
}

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
