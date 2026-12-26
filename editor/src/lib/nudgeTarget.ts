// What the arrow keys move on the map besides the selected node itself: the handle clicked last (the foot of a Shadow Body, the
// eye of a Sight, the corner of a camera box, a lamp...) or the part of a mask being edited. Whoever draws the handle offers how it is moved
// while it is the picked one (`useNudge`); MapCanvas asks `nudgePicked` first and moves the node when nothing is picked.
import { useEffect, useRef, useSyncExternalStore } from 'react'

type Nudge = (dx: number, dy: number) => void

let picked: string | null = null
const offers: { key: string; run: { current: Nudge } }[] = []
const listeners = new Set<() => void>()

/** Picks a handle by its key (`shadow:<node>:height`); null = none, the arrow keys move the node again. */
export function pickHandle(key: string | null): void {
  if (key === picked) return
  picked = key
  for (const l of listeners) l()
}

export const pickedHandle = (): string | null => picked

export function usePickedHandle(): string | null {
  return useSyncExternalStore((l) => {
    listeners.add(l)
    return () => listeners.delete(l)
  }, pickedHandle)
}

/** Offers how `key` moves while it is the picked handle; `always`: also when no handle is picked (a mask being edited). */
export function useNudge(key: string | null, nudge: Nudge, always = false): void {
  const run = useRef(nudge)
  run.current = nudge
  useEffect(() => {
    if (key === null) return
    const offer = { key: always ? '' : key, run }
    offers.push(offer)
    return () => {
      offers.splice(offers.indexOf(offer), 1)
      if (picked === key) pickHandle(null)
    }
  }, [key, always])
}

/** Moves the picked handle; false = there is none to move. */
export function nudgePicked(dx: number, dy: number): boolean {
  const offer = offers.find((o) => o.key !== '' && o.key === picked) ?? offers.find((o) => o.key === '')
  offer?.run.current(dx, dy)
  return offer !== undefined
}
