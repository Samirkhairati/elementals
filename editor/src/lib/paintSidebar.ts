// Whether the right sidebar keeps the Properties panel above the paint panels (tiles or terrains) while a TileMap is
// painted. Off by default: painting shows only what it paints with; the button on the paint panels' header brings it back.

import { useSyncExternalStore } from 'react'

const KEY = 'elementals.editor.paintProperties'
let shown = (() => {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
})()
const listeners = new Set<() => void>()

export const paintSidebar = {
  propertiesShown: (): boolean => shown,
  setPropertiesShown(next: boolean) {
    if (next === shown) return
    shown = next
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(KEY, next ? '1' : '0')
    } catch {
      // storage blocked: the choice lasts this session
    }
    listeners.forEach((l) => l())
  },
  subscribe(listener: () => void) {
    listeners.add(listener)
    return () => void listeners.delete(listener)
  },
}

/** True while the Properties panel stays above the paint panels. */
export const usePaintProperties = (): boolean => useSyncExternalStore(paintSidebar.subscribe, paintSidebar.propertiesShown, paintSidebar.propertiesShown)
