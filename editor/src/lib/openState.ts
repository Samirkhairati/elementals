// What the author has opened in the editor's collapsible things (a Properties card, a Database group, a folder of a
// tree): closed by default, remembered in this browser (localStorage, every access guarded, memory when it is not
// there) and shared by everything that uses the same key, so opening Transform once keeps it open for every node.

import { useCallback, useState, useSyncExternalStore, type Dispatch, type SetStateAction } from 'react'

const PREFIX = 'elementals.open.'
const memory = new Map<string, boolean>()
const listeners = new Set<() => void>()
/** How often something under a prefix changed (`useRememberedPaths`): one tree's folders do not redraw the other trees. */
const versions = new Map<string, number>()
/** Tells the listeners; `key` = what changed (absent: everything). */
const notify = (key?: string) => {
  for (const [prefix, n] of versions) if (key === undefined || key.startsWith(`${prefix}.`)) versions.set(prefix, n + 1)
  for (const l of [...listeners]) l()
}

function stored(key: string): boolean | undefined {
  try {
    const raw = globalThis.localStorage?.getItem(PREFIX + key)
    return raw === '1' ? true : raw === '0' ? false : undefined
  } catch {
    return undefined
  }
}

/** Tests that look inside cards and folders ask for them open until the author's choice says otherwise (`openByDefaultInTests`). */
let openEverything = false

/** The remembered state of `key`, `defaultOpen` when the author never touched it. */
export function getRememberedOpen(key: string, defaultOpen = false): boolean {
  const known = memory.get(key)
  if (known !== undefined) return known
  return stored(key) ?? (openEverything || defaultOpen)
}

/** Test helper: every card and folder that was never touched starts open (reset by `resetRememberedOpen`). */
export function openByDefaultInTests(): void {
  openEverything = true
  notify()
}

export function setRememberedOpen(key: string, open: boolean): void {
  memory.set(key, open)
  try {
    globalThis.localStorage?.setItem(PREFIX + key, open ? '1' : '0')
  } catch {
    // No storage: the choice lives for this session only.
  }
  notify(key)
}

/** Forgets everything remembered in memory (tests). Storage is left to the caller. */
export function resetRememberedOpen(): void {
  openEverything = false
  memory.clear()
  notify()
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => void listeners.delete(l)
}

/**
 * `[open, setOpen]` of a place identified by `key`; closed until opened. A `null` key is plain local state (not
 * remembered), so a component can offer remembering only when it is given a place.
 */
export function useRememberedOpen(key: string | null, defaultOpen = false): [boolean, (open: boolean) => void] {
  const [local, setLocal] = useState(defaultOpen)
  const open = useSyncExternalStore(
    subscribe,
    () => (key === null ? local : getRememberedOpen(key, defaultOpen)),
    () => (key === null ? local : defaultOpen)
  )
  const set = useCallback((next: boolean) => (key === null ? setLocal(next) : setRememberedOpen(key, next)), [key])
  return [open, set]
}

/**
 * The open / closed state of a whole tree of folders: one remembered flag per path under `prefix` (`tree.graphics` + `a/b`).
 * `open` opens several at once (the folders above a picked item).
 */
export function useRememberedPaths(prefix: string): { isOpen: (path: string) => boolean; toggle: (path: string) => void; open: (paths: readonly string[]) => void } {
  // The version only exists so the component re-renders when any path of this tree changes.
  const version = () => {
    if (!versions.has(prefix)) versions.set(prefix, 0)
    return versions.get(prefix)!
  }
  useSyncExternalStore(subscribe, version, () => 0)
  const isOpen = (path: string) => getRememberedOpen(`${prefix}.${path}`, false)
  const toggle = (path: string) => setRememberedOpen(`${prefix}.${path}`, !isOpen(path))
  const open = (paths: readonly string[]) => {
    for (const p of paths) if (!isOpen(p)) setRememberedOpen(`${prefix}.${p}`, true)
  }
  return { isOpen, toggle, open }
}

/** A `useState<Set<string>>` of open folders that is kept in this browser under `key` (a plain set when there is no storage). */
export function usePersistedSet(key: string): [Set<string>, Dispatch<SetStateAction<Set<string>>>] {
  const [set, setSet] = useState<Set<string>>(() => {
    try {
      const raw = JSON.parse(globalThis.localStorage?.getItem(PREFIX + key) ?? 'null') as unknown
      if (Array.isArray(raw)) return new Set(raw.filter((v): v is string => typeof v === 'string'))
    } catch {
      // Unreadable: every folder starts closed.
    }
    return new Set()
  })
  const write = useCallback(
    (next: SetStateAction<Set<string>>) =>
      setSet((prev) => {
        const value = typeof next === 'function' ? next(prev) : next
        try {
          if (value.size === 0) globalThis.localStorage?.removeItem(PREFIX + key)
          else globalThis.localStorage?.setItem(PREFIX + key, JSON.stringify([...value]))
        } catch {
          // No storage: kept for this session only.
        }
        return value
      }),
    [key]
  )
  return [set, write]
}
