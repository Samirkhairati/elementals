// The Input Map (Game Settings › Controls), as in Godot: named actions, each bound to any number of keys. The game moves
// the player with up / down / left / right, talks and confirms with action, closes with cancel, opens the menu with menu
// and runs while run is held; the author adds actions of their own (`jump`, `inventory`) that scripts (`game.input.on`)
// and the event node On Input listen to by name. Stored in `project/game-settings.json` as `controls.actions`.
// Pure: no DOM or Node imports.

import { isRecord } from './engine/util.ts'

export interface InputAction {
  /** Lower case, letters, digits and `_`, starting with a letter (`jump`, `open_map`). */
  name: string
  /** Key names (`keyName`): `SPACE`, `UP`, `E`, `1`, `SHIFT`... A key may be in several actions. */
  keys: string[]
}

/** The actions the game itself uses, in this order; they are always in the map (their keys can change). */
export const BUILT_IN_ACTIONS = ['up', 'down', 'left', 'right', 'action', 'cancel', 'menu', 'run'] as const
export type BuiltInAction = (typeof BUILT_IN_ACTIONS)[number]

/** What each built-in action does, for the editor. */
export const BUILT_IN_ACTION_INFO: Record<BuiltInAction, string> = {
  up: 'Walk up; moves up in menus and choices.',
  down: 'Walk down; moves down in menus and choices.',
  left: 'Walk left.',
  right: 'Walk right.',
  action: 'Talk, interact, confirm a choice, go on with a dialogue.',
  cancel: 'Close or go back.',
  menu: 'Open and close the menu.',
  run: 'Run while held.',
}

/** The keys of a fresh project (what the game always used). */
const DEFAULT_KEYS: Record<BuiltInAction, string[]> = {
  up: ['UP'],
  down: ['DOWN'],
  left: ['LEFT'],
  right: ['RIGHT'],
  action: ['C', 'SPACE', 'E', 'Z'],
  cancel: ['ESCAPE', 'BACKSPACE'],
  menu: ['ENTER'],
  run: ['X'],
}

/** At most this many keys per action and this many actions. */
export const MAX_ACTION_KEYS = 8
export const MAX_INPUT_ACTIONS = 64

export function isBuiltInAction(name: string): name is BuiltInAction {
  return (BUILT_IN_ACTIONS as readonly string[]).includes(name)
}

export function defaultInputMap(): InputAction[] {
  return BUILT_IN_ACTIONS.map((name) => ({ name, keys: [...DEFAULT_KEYS[name]] }))
}

const KEY_ALIASES: Record<string, string> = {
  ' ': 'SPACE',
  SPACEBAR: 'SPACE',
  ARROWUP: 'UP',
  ARROWDOWN: 'DOWN',
  ARROWLEFT: 'LEFT',
  ARROWRIGHT: 'RIGHT',
  RETURN: 'ENTER',
  ESC: 'ESCAPE',
}

/** The name of a key: `KeyboardEvent.key` (or a name typed by hand) in upper case, ' ' = SPACE, the arrows UP / DOWN / LEFT / RIGHT. */
export function keyName(key: string): string {
  if (key === ' ') return 'SPACE'
  const k = key.trim().toUpperCase()
  return KEY_ALIASES[k] ?? k
}

/** A key name as people read it (`SPACE` -> `Space`, `UP` -> `↑`). */
export function keyLabel(name: string): string {
  const arrows: Record<string, string> = { UP: '↑', DOWN: '↓', LEFT: '←', RIGHT: '→' }
  if (arrows[name]) return arrows[name]
  return name.length <= 1 ? name : name.charAt(0) + name.slice(1).toLowerCase()
}

/** An action name from what an author typed: lower case, spaces and dashes become `_`, other signs go; '' when nothing is left. */
export function cleanActionName(raw: string): string {
  const s = raw.trim().toLowerCase().replace(/[\s-]+/g, '_').replace(/[^a-z0-9_]/g, '').replace(/^[^a-z]+/, '')
  return s.slice(0, 32)
}

function cleanKeys(raw: unknown): string[] {
  const out: string[] = []
  for (const k of Array.isArray(raw) ? raw : []) {
    if (typeof k !== 'string' || !k) continue
    const name = keyName(k)
    if (name && !out.includes(name)) out.push(name)
    if (out.length >= MAX_ACTION_KEYS) break
  }
  return out
}

/**
 * The Input Map from what `controls` holds: `{ actions: [...] }`, cleaned (names cleaned and unique, keys named and unique,
 * the built-in actions first in their order and never missing), or the old single keys `{ action, menu, run }`, which become
 * the built-in actions they were (the action key kept its fixed companions Space / Enter / E / Z, as the game had them).
 */
export function normalizeInputMap(controls: unknown): InputAction[] {
  const src = isRecord(controls) ? controls : {}
  if (!Array.isArray(src.actions)) return migrateOldControls(src)
  const byName = new Map<string, string[]>()
  for (const a of src.actions) {
    if (!isRecord(a) || typeof a.name !== 'string') continue
    const name = cleanActionName(a.name)
    if (!name || byName.has(name)) continue
    byName.set(name, cleanKeys(a.keys))
  }
  const builtIn = BUILT_IN_ACTIONS.map((name) => ({ name, keys: byName.get(name) ?? [...DEFAULT_KEYS[name]] }))
  const custom = [...byName].filter(([name]) => !isBuiltInAction(name)).map(([name, keys]) => ({ name, keys }))
  return [...builtIn, ...custom].slice(0, MAX_INPUT_ACTIONS)
}

/** `controls` of the game before the Input Map: one configurable key for action, menu and run. */
function migrateOldControls(old: Record<string, unknown>): InputAction[] {
  const map = defaultInputMap()
  const one = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? keyName(v) : null)
  const action = one(old.action)
  const menu = one(old.menu)
  const run = one(old.run)
  if (!action && !menu && !run) return map
  const set = (name: BuiltInAction, keys: string[]) => {
    const a = map.find((x) => x.name === name)
    if (a) a.keys = cleanKeys(keys)
  }
  const menuKey = menu ?? DEFAULT_KEYS.menu[0]
  // The game checked the menu key first, so a key that was both opened the menu only.
  if (action) set('action', [action, 'SPACE', 'ENTER', 'E', 'Z'].filter((k) => k !== menuKey))
  if (menu) set('menu', [menu])
  if (run) set('run', [run])
  return map
}

/** The keys of an action (case-insensitive name); null when the map has no such action. */
export function actionKeysOf(map: readonly InputAction[], name: string): string[] | null {
  const n = name.toLowerCase()
  return map.find((a) => a.name === n)?.keys ?? null
}

/** The actions a key belongs to, in map order. */
export function actionsOfKey(map: readonly InputAction[], key: string): string[] {
  const k = keyName(key)
  return map.filter((a) => a.keys.includes(k)).map((a) => a.name)
}

/** A label for an action (`open_map` -> `Open map`). */
export function actionLabel(name: string): string {
  const s = name.replace(/_/g, ' ')
  return s.charAt(0).toUpperCase() + s.slice(1)
}
