// What the Properties panel knows about the overrides of the node it shows: a node of a scene instance keeps only what
// differs from its scene (shared/sceneInstance.ts `overriddenPaths`), and each such property gets a revert arrow.
// `propOverrides` narrows the paths of the node to one group of properties (the node's own, one component's, a child node's `props`).

export interface PropOverrides {
  /** Whether the property `key` of the group is overridden. */
  has(key: string): boolean
  /** The overridden keys of the group. */
  keys: readonly string[]
  /** How many properties of the group are overridden. */
  count: number
  /** Puts these properties (all of the group's when none are given) back to the scene's values, one undo step. */
  revert(keys?: readonly string[]): void
}

/**
 * The overrides among `paths` (dot paths from the node, `x`, `components.Movement.speed`) that sit under `prefix` (`''`, `'components.Movement.'`,
 * `'props.'`), by the first key after it; undefined when there are none. `revertPaths` removes full paths from the instance.
 */
export function propOverrides(paths: readonly string[], prefix: string, revertPaths: (paths: string[]) => void): PropOverrides | undefined {
  const mine = paths.filter((p) => p.startsWith(prefix) && p.length > prefix.length)
  if (mine.length === 0) return undefined
  const keyOf = (p: string) => p.slice(prefix.length).split('.')[0]
  const keys = [...new Set(mine.map(keyOf))]
  return {
    has: (key) => keys.includes(key),
    keys,
    count: keys.length,
    revert: (which) => revertPaths(mine.filter((p) => !which || which.includes(keyOf(p)))),
  }
}

/** "· 2 overridden" for a card summary (empty without overrides). */
export const overriddenSummary = (o: PropOverrides | undefined): string => (o && o.count > 0 ? `${o.count} overridden` : '')

/** Joins the parts of a card summary with " · " (empty ones are left out). */
export const joinSummary = (...parts: (string | undefined | false)[]): string => parts.filter(Boolean).join(' · ')
