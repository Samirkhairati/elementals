// Edits of the Input Map (Game Settings › Controls, shared/inputMap.ts) for its editor: each returns a new list, or the same
// list when nothing changes (a key already there, a name taken, a built-in action that cannot be renamed or removed).

import { MAX_ACTION_KEYS, MAX_INPUT_ACTIONS, cleanActionName, isBuiltInAction, keyName, type InputAction } from '../../../shared/inputMap'

export function addKey(map: readonly InputAction[], action: string, key: string): readonly InputAction[] {
  const k = keyName(key)
  const a = map.find((x) => x.name === action)
  if (!k || !a || a.keys.includes(k) || a.keys.length >= MAX_ACTION_KEYS) return map
  return map.map((x) => (x === a ? { ...x, keys: [...x.keys, k] } : x))
}

export function removeKey(map: readonly InputAction[], action: string, key: string): readonly InputAction[] {
  const a = map.find((x) => x.name === action)
  if (!a || !a.keys.includes(key)) return map
  return map.map((x) => (x === a ? { ...x, keys: x.keys.filter((k) => k !== key) } : x))
}

/** Why a name cannot be a new action's (or the renamed one's), or null when it can. */
export function actionNameProblem(map: readonly InputAction[], raw: string, except?: string): string | null {
  const name = cleanActionName(raw)
  if (!name) return 'A name needs a letter first (letters, digits and _).'
  if (name !== except && map.some((a) => a.name === name)) return `There is an action "${name}" already.`
  return null
}

/** Adds an action without keys at the end; the same list when the name is unusable or taken. */
export function addAction(map: readonly InputAction[], raw: string): readonly InputAction[] {
  if (actionNameProblem(map, raw) || map.length >= MAX_INPUT_ACTIONS) return map
  return [...map, { name: cleanActionName(raw), keys: [] }]
}

/** Renames an action of the author's (built-in ones keep their names). */
export function renameAction(map: readonly InputAction[], from: string, raw: string): readonly InputAction[] {
  const to = cleanActionName(raw)
  if (isBuiltInAction(from) || to === from || actionNameProblem(map, raw, from)) return map
  return map.map((x) => (x.name === from ? { ...x, name: to } : x))
}

export function removeAction(map: readonly InputAction[], name: string): readonly InputAction[] {
  if (isBuiltInAction(name)) return map
  return map.filter((x) => x.name !== name)
}

/** The other actions a key also presses (shown on its chip). */
export function sharedWith(map: readonly InputAction[], action: string, key: string): string[] {
  return map.filter((a) => a.name !== action && a.keys.includes(key)).map((a) => a.name)
}
