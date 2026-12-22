import { useRef } from 'react'
import { useLocation, useSearch } from '@tanstack/react-router'

/**
 * The URL search of the main view at `path`. The views stay mounted while another one is shown (routes/__root.tsx), and the
 * address is then the other view's: this one keeps the search it was left with, so leaving it neither changes nor redraws it.
 */
export function useViewSearch<T extends object>(path: string): T {
  const live = useSearch({ strict: false }) as unknown as T
  const here = useLocation({ select: (l) => l.pathname === path })
  const kept = useRef(live)
  if (here) kept.current = live
  return kept.current
}
