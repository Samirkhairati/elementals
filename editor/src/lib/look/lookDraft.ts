// The look being changed by a drag (a slider, a curve, a mask's handle): drawn and shown instead of the one in the map until the
// drag ends. Writing every step of a drag into the map rendered the whole editor again each time; this way only the canvas and the
// look's own panel follow, and the map gets the result.

import { useSyncExternalStore } from 'react'
import type { LookSet } from '../../../../shared/look/types'

interface LookDraft {
  /** The look set in the map it stands for. */
  of: LookSet
  set: LookSet
}

let draft: LookDraft | null = null
const listeners = new Set<() => void>()

export const getLookDraft = (): LookDraft | null => draft

export function setLookDraft(next: LookDraft | null): void {
  if (next === draft) return
  draft = next
  listeners.forEach((l) => l())
}

export function onLookDraft(l: () => void): () => void {
  listeners.add(l)
  return () => void listeners.delete(l)
}

/** A look set of the map as it is right now: the draft while it is dragged. */
export const currentLook = <T extends LookSet | undefined>(set: T): T | LookSet => (draft && draft.of === set ? draft.set : set)

/** The draft, for what shows the values being dragged. */
export const useLookDraft = (): LookDraft | null => useSyncExternalStore(onLookDraft, getLookDraft)
