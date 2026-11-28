// The size of the game's view in world pixels (Game Settings > Display > Tiles across), for what the map editor draws in
// the game's terms: a Camera's view rectangle. The defaults until the settings were read (once, lazily) or saved.
import { defaultGameSettings, normalizeGameSettings, viewSizeForTiles, type GameSettings } from '../../../shared/gameSettings'

let view = viewSizeForTiles(defaultGameSettings().display.visibleTilesX)
let loading: Promise<void> | null = null

/** The game's view (world pixels at zoom 1). */
export const gameViewSize = (): { width: number; height: number } => view

/** Takes the view size from game settings just loaded or saved. */
export function noteGameSettings(settings: GameSettings): void {
  view = viewSizeForTiles(settings.display.visibleTilesX)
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
