import { describe, expect, it } from 'vitest'
import type { PickSetting } from '../../../shared/gameSettings'
import { scriptMetadata, defineScript } from '../../../shared/script'
import { pickSettingOptions } from './pickSettingOptions'

const scriptField: PickSetting = { key: 'rule', kind: 'pick', pick: 'script', hook: 'creatures.giveLevel', label: 'Rule', info: '', default: '' }
const sceneField: PickSetting = { key: 'player', kind: 'pick', pick: 'scene', label: 'Player', info: '', default: '' }

const withHook = scriptMetadata(defineScript({ hooks: { 'creatures.giveLevel': (input) => input.level } }))
const without = scriptMetadata(defineScript({}))

describe('pickSettingOptions', () => {
  it('lists the scripts implementing the hook after None', () => {
    const scripts = { 'b/rule': { meta: withHook }, 'a/plain': { meta: without }, 'a/rule': { meta: withHook }, 'x/broken': { meta: null } }
    expect(pickSettingOptions(scriptField, '', { scenes: [], scripts }).map((o) => o.value)).toEqual(['', 'a/rule', 'b/rule'])
    // without a hook every script is offered
    expect(pickSettingOptions({ ...scriptField, hook: undefined }, '', { scenes: [], scripts }).map((o) => o.value)).toEqual(['', 'a/plain', 'a/rule', 'b/rule'])
  })

  it('lists scenes by id with their names', () => {
    const scenes = [{ id: 'actors/player', name: 'Hero' }, { id: 'chest', name: 'chest' }]
    expect(pickSettingOptions(sceneField, '', { scenes, scripts: {} })).toEqual([
      { value: '', label: 'None' },
      { value: 'actors/player', label: 'Hero (actors/player)' },
      { value: 'chest', label: 'chest' },
    ])
  })

  it('keeps a value that is gone, marked missing', () => {
    expect(pickSettingOptions(sceneField, 'old/one', { scenes: [], scripts: {} }).at(-1)).toEqual({ value: 'old/one', label: 'old/one (missing)' })
  })

  it('lists the look profiles by name (Ambience Day look / Night look)', () => {
    const field = { key: 'nightLook', kind: 'pick' as const, pick: 'lookProfile' as const, label: 'Night look', info: '', none: 'Leave the looks alone', default: '' }
    expect(pickSettingOptions(field, 'night', { scenes: [], scripts: {}, lookProfiles: [{ id: 'day', name: 'Day' }, { id: 'night', name: 'Night' }] })).toEqual([
      { value: '', label: 'Leave the looks alone' },
      { value: 'day', label: 'Day' },
      { value: 'night', label: 'Night' },
    ])
  })
})
