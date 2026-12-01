// What the map editor and the event editor need from Game Settings: the size of the game's view in world pixels (Display >
// Tiles across, for a Camera's view rectangle), the player scene (Player > Player scene: the event editor offers the player
// to Set Current Camera when that scene gives it a Camera) and the Input Map (Controls: On Input offers its actions).
// The defaults until the settings were read (once, lazily) or saved.
import { useEffect, useSyncExternalStore } from 'react'
import { defaultGameSettings, normalizeGameSettings, viewSizeForTiles, type GameSettings } from '../../../shared/gameSettings'
import type { InputAction } from '../../../shared/inputMap'

let view = viewSizeForTiles(defaultGameSettings().display.visibleTilesX)
let playerScene = defaultGameSettings().player.scene
/** null until the settings were read. */
let inputMap: readonly InputAction[] | null = null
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
  if (changed) for (const l of listeners) l()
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

/** The Input Map, read from the settings on first use and kept current when they are saved; null until then. */
export function useGameInputMap(): readonly InputAction[] | null {
  useEffect(() => {
    void loadGameView()
  }, [])
  return useSyncExternalStore(subscribe, gameInputMap)
}
