// The preview tab (docs/scenes-and-maps-plan.md phase 1), as in a code editor: a click on a map or scene in the Scenes list
// opens it in a tab whose title is in italics, and the next click opens the next one in that same tab instead of adding one.
// The first edit of what it shows, a double-click on its row or on the tab, keeps it (a normal tab). One preview tab at
// most; it is not remembered across reloads (a restored layout's tabs are all kept). The dock (useDockviewLayout) decides
// where tabs go; this store only says which tab is the preview. Ids are dock panel ids (`getMapPanelId`).

import { useSyncExternalStore } from 'react'

let previewId: string | null = null
const listeners = new Set<() => void>()

function set(id: string | null): void {
  if (id === previewId) return
  previewId = id
  for (const l of listeners) l()
}

export const previewTab = {
  get: (): string | null => previewId,
  /** `id` is the preview tab now (the one it replaced is closed by the dock). */
  set: (id: string) => set(id),
  /** The tab `id` stays (no-op when it is not the preview). */
  keep: (id: string) => {
    if (previewId === id) set(null)
  },
  /** The preview tab went away (closed). */
  closed: (id: string) => {
    if (previewId === id) set(null)
  },
  subscribe: (l: () => void): (() => void) => {
    listeners.add(l)
    return () => listeners.delete(l)
  },
  /** Tests. */
  reset: () => set(null),
}

/** Whether the tab `id` is the preview tab. */
export function useIsPreviewTab(id: string): boolean {
  return useSyncExternalStore(previewTab.subscribe, () => previewId === id)
}
