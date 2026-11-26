// Whether the main view a component sits in is the one on screen. The Map Editor stays mounted while another view is
// shown (routes/__root.tsx: hidden, inert, its size kept so the dock and the canvas stay as they were), so its window
// keyboard handlers ask this before acting: Delete, Ctrl+Z or a tool key typed in the Database must not edit the map.

import { createContext, useContext, useRef } from 'react'

/** True outside any kept view (the sidebar, the view shortcuts) and in the view on screen. */
export const ViewActiveContext = createContext(true)

/** Whether this component's view is on screen. */
export const useViewActive = (): boolean => useContext(ViewActiveContext)

/** The same as a ref, always current: for window listeners set up once. */
export function useViewActiveRef(): { readonly current: boolean } {
  const active = useContext(ViewActiveContext)
  const ref = useRef(active)
  ref.current = active
  return ref
}
