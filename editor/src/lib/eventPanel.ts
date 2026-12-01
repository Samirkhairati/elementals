// The event editor of the map editor is one dock panel (`events`, under the canvas). Which entity it edits lives here, outside
// React: the entity's Event card (inspector) asks for it with `open`, the dock adds the panel while there is an owner and
// closes it when there is none, and the panel hands back the element the card renders the editor into (a portal, so the
// editor keeps the card's context). Deselecting the entity unmounts its card, which closes the panel.

import { useSyncExternalStore } from 'react'

export interface EventPanelState {
  /** The entity whose event is being edited; null = the panel is closed. */
  owner: string | null
  /** The panel's tab title. */
  title: string
  /** The panel's body, once it is shown. */
  host: HTMLElement | null
}

let state: EventPanelState = { owner: null, title: '', host: null }
const listeners = new Set<() => void>()

function set(next: Partial<EventPanelState>) {
  const merged = { ...state, ...next }
  if (merged.owner === state.owner && merged.title === state.title && merged.host === state.host) return
  state = merged
  for (const l of listeners) l()
}

export const eventPanel = {
  get: (): EventPanelState => state,
  subscribe(listener: () => void): () => void {
    listeners.add(listener)
    return () => listeners.delete(listener)
  },
  /** Edit `owner`'s event in the panel (replaces what it showed). */
  open: (owner: string, title: string) => set({ owner, title }),
  /** Close the panel if it still shows `owner` (no argument: whatever it shows). */
  close(owner?: string) {
    if (owner === undefined || state.owner === owner) set({ owner: null, title: '' })
  },
  setHost: (host: HTMLElement | null) => set({ host }),
}

export function useEventPanel(): EventPanelState {
  return useSyncExternalStore(eventPanel.subscribe, eventPanel.get, eventPanel.get)
}
