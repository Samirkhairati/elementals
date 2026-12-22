import { useRef, useState } from 'react'

/**
 * The same handlers for the life of the component, always running the latest render's code: hand them to memoised rows, which
 * then draw again only when what they show changes.
 */
export function useStableHandlers<T extends object>(handlers: T): T {
  const latest = useRef(handlers)
  latest.current = handlers
  const [stable] = useState(() => {
    const call = (key: string) => (...args: unknown[]) => (latest.current as Record<string, (...a: unknown[]) => unknown>)[key](...args)
    return Object.fromEntries(Object.keys(handlers).map((key) => [key, call(key)])) as T
  })
  return stable
}
