// A single value that changes often (the hovered cell, ...) held outside React state, so only the components that
// read it re-render instead of the big component that owns it.

import { useSyncExternalStore } from 'react'

export interface ValueStore<T> {
  get: () => T
  /** Replaces the value; listeners run only when it is not `equal` to the current one. */
  set: (value: T) => void
  subscribe: (listener: () => void) => () => void
}

export function createValueStore<T>(initial: T, equal: (a: T, b: T) => boolean = Object.is): ValueStore<T> {
  let value = initial
  const listeners = new Set<() => void>()
  return {
    get: () => value,
    set: (next) => {
      if (equal(value, next)) return
      value = next
      for (const l of listeners) l()
    },
    subscribe: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}

/** The store's value; re-renders when it changes. */
export function useValueStore<T>(store: ValueStore<T>): T {
  return useSyncExternalStore(store.subscribe, store.get, store.get)
}
