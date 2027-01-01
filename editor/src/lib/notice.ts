// The small message at the bottom right that goes away by itself ("Undid: Delete picture "pine""). One at a time, for every view.

import { useSyncExternalStore } from 'react'

export interface Notice {
  kind: 'info' | 'error'
  text: string
}

let notice: Notice | null = null
let timer: ReturnType<typeof setTimeout> | null = null
const listeners = new Set<() => void>()

export function showNotice(next: Notice | null): void {
  if (timer) clearTimeout(timer)
  timer = null
  notice = next
  if (next) timer = setTimeout(() => showNotice(null), next.kind === 'error' ? 9000 : 4000)
  for (const l of listeners) l()
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

export const useNotice = (): Notice | null => useSyncExternalStore(subscribe, () => notice)
