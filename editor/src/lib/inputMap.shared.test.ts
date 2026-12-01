import { describe, expect, it } from 'vitest'
import { BUILT_IN_ACTIONS, actionKeysOf, actionsOfKey, cleanActionName, defaultInputMap, keyName, normalizeInputMap } from '../../../shared/inputMap'
import { defaultGameSettings, normalizeGameSettings, withSetting } from '../../../shared/gameSettings'
import { addAction, addKey, removeAction, removeKey, renameAction } from './inputMapEdit'

describe('the Input Map', () => {
  it('a fresh project has the built-in actions with the keys the game always used', () => {
    const map = defaultGameSettings().controls.actions
    expect(map.map((a) => a.name)).toEqual([...BUILT_IN_ACTIONS])
    expect(actionKeysOf(map, 'action')).toEqual(['C', 'SPACE', 'E', 'Z'])
    expect(actionKeysOf(map, 'up')).toEqual(['UP'])
    expect(actionKeysOf(map, 'jump')).toBeNull()
  })

  it('migrates the old single keys of controls (action, menu, run)', () => {
    const map = normalizeGameSettings({ controls: { action: 'f', menu: 'm', run: 'Shift' } }).controls.actions
    expect(actionKeysOf(map, 'action')).toEqual(['F', 'SPACE', 'ENTER', 'E', 'Z'])
    expect(actionKeysOf(map, 'menu')).toEqual(['M'])
    expect(actionKeysOf(map, 'run')).toEqual(['SHIFT'])
    expect(actionKeysOf(map, 'cancel')).toEqual(['ESCAPE', 'BACKSPACE'])
    // the old defaults: Enter opened the menu, so it was never the action key
    const old = normalizeInputMap({ action: 'C', menu: 'ENTER', run: 'X' })
    expect(old).toEqual(defaultInputMap())
    // a file without controls, or with nothing usable, gets the defaults
    expect(normalizeGameSettings({}).controls.actions).toEqual(defaultInputMap())
    expect(normalizeInputMap({ action: 3 })).toEqual(defaultInputMap())
  })

  it('cleans what it reads: names, keys, duplicates; built-in actions first and never missing', () => {
    const map = normalizeInputMap({
      actions: [
        { name: 'Open Map', keys: ['m', 'M', ' ', 3] },
        { name: 'cancel', keys: [] },
        { name: 'open-map', keys: ['x'] },
        { name: '9lives', keys: ['ArrowUp'] },
        { name: '', keys: ['Q'] },
        'junk',
      ],
    })
    expect(map.map((a) => a.name)).toEqual([...BUILT_IN_ACTIONS, 'open_map', 'lives'])
    expect(actionKeysOf(map, 'open_map')).toEqual(['M', 'SPACE'])
    expect(actionKeysOf(map, 'cancel')).toEqual([]) // rebound to nothing stays so
    expect(actionKeysOf(map, 'lives')).toEqual(['UP'])
    expect(actionsOfKey(map, ' ')).toEqual(['action', 'open_map'])
    expect(normalizeInputMap({ actions: map })).toEqual(map)
  })

  it('key and action names', () => {
    expect(keyName(' ')).toBe('SPACE')
    expect(keyName('ArrowDown')).toBe('DOWN')
    expect(keyName('Esc')).toBe('ESCAPE')
    expect(keyName('a')).toBe('A')
    expect(cleanActionName('  Use Item! ')).toBe('use_item')
    expect(cleanActionName('123')).toBe('')
  })

  it('a change of the map through withSetting is cleaned', () => {
    const s = withSetting(defaultGameSettings(), 'controls', 'actions', [{ name: 'Jump', keys: ['j'] }])
    expect(s.controls.actions.at(-1)).toEqual({ name: 'jump', keys: ['J'] })
    expect(s.controls.actions).toHaveLength(BUILT_IN_ACTIONS.length + 1)
  })

  it('editor edits: keys, adding, renaming and removing actions (built-in ones stay)', () => {
    let map: readonly ReturnType<typeof defaultInputMap>[number][] = defaultInputMap()
    map = addKey(map, 'up', 'w')
    expect(actionKeysOf(map, 'up')).toEqual(['UP', 'W'])
    expect(addKey(map, 'up', 'W')).toBe(map)
    map = removeKey(map, 'up', 'UP')
    expect(actionKeysOf(map, 'up')).toEqual(['W'])
    map = addAction(map, 'Jump')
    expect(addAction(map, 'jump')).toBe(map)
    expect(addAction(map, '!!')).toBe(map)
    map = renameAction(map, 'jump', 'hop')
    expect(actionKeysOf(map, 'hop')).toEqual([])
    expect(renameAction(map, 'hop', 'menu')).toBe(map)
    expect(renameAction(map, 'menu', 'pause')).toBe(map)
    expect(removeAction(map, 'action')).toBe(map)
    expect(removeAction(map, 'hop').map((a) => a.name)).toEqual([...BUILT_IN_ACTIONS])
  })
})
