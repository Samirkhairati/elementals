// Script packs (shared/script/packs.ts, docs/scripting-v2-plan.md D5): definePack, the metadata, the packs file and what the game gets.
import { describe, expect, it } from 'vitest'
import { definePack, moduleMetadata, prop } from '../../../shared/script'
import { autoloadsWithPacks, cleanPacksFile, gamePacks, packIdOfScript, packOfScript, packScriptId, packSettings, readGamePacks } from '../../../shared/script/packs'
import { SCRIPT_TEMPLATES, scriptTemplate, templateFileId } from '../../../shared/script/templates'

const weather = definePack({
  name: 'Weather',
  description: 'Rain and sun.',
  settings: { rainChance: prop.number(0.2, { min: 0, max: 1 }), sky: prop.select(['blue', 'grey'], 'blue') },
  autoloads: [{ name: 'weather', script: 'sky' }, { name: 'clouds', script: './clouds' }],
})

describe('definePack and its metadata', () => {
  it('a pack.ts declares no script but a pack, with its settings as fields', () => {
    expect(weather.kind).toBe('pack')
    const meta = moduleMetadata({ default: weather })
    expect(meta.script).toBe(false)
    expect(meta.pack).toEqual({
      name: 'Weather',
      description: 'Rain and sun.',
      settings: [expect.objectContaining({ name: 'rainChance', kind: 'number', default: 0.2 }), expect.objectContaining({ name: 'sky', kind: 'select', default: 'blue', options: ['blue', 'grey'] })],
      autoloads: [{ name: 'weather', script: 'sky' }, { name: 'clouds', script: './clouds' }],
    })
    expect(moduleMetadata({ default: definePack({ name: 'Bare' }) }).pack).toEqual({ name: 'Bare', settings: [], autoloads: [] })
  })
})

describe('pack ids', () => {
  it('a pack is the folder of a pack.ts; a script belongs to the nearest one', () => {
    expect(packIdOfScript('weather/pack')).toBe('weather')
    expect(packIdOfScript('a/b/pack')).toBe('a/b')
    expect(packIdOfScript('pack')).toBeNull()
    expect(packIdOfScript('weather/packing')).toBeNull()
    expect(packOfScript('a/b/c', ['a', 'a/b', 'x'])).toBe('a/b')
    expect(packOfScript('ab/c', ['a'])).toBeNull()
    expect(packScriptId('weather', './sky')).toBe('weather/sky')
  })
})

describe('the packs file and the game', () => {
  const meta = moduleMetadata({ default: weather }).pack!

  it('cleans what project/packs.json holds (not a file = empty; a pack is on unless it says off)', () => {
    expect(cleanPacksFile('junk')).toEqual({ version: 1, packs: {} })
    expect(cleanPacksFile({ packs: { weather: { enabled: false, settings: { sky: 'grey' } }, other: {}, bad: 3 } })).toEqual({
      version: 1,
      packs: { weather: { enabled: false, settings: { sky: 'grey' } }, other: { enabled: true, settings: {} } },
    })
  })

  it('settings: a stored value that fits, else the default', () => {
    expect(packSettings(meta.settings, { rainChance: 0.5, sky: 'purple', junk: 1 })).toEqual({ rainChance: 0.5, sky: 'blue' })
    expect(packSettings(meta.settings, {})).toEqual({ rainChance: 0.2, sky: 'blue' })
  })

  it('the game gets every declared pack with its state, autoloads as full ids, and reads it back', () => {
    const packs = gamePacks([{ id: 'weather', meta }, { id: 'alpha', meta: { name: '', settings: [], autoloads: [] } }], cleanPacksFile({ packs: { weather: { enabled: false, settings: { rainChance: 1 } } } }))
    expect(packs).toEqual([
      { id: 'alpha', name: 'alpha', enabled: true, settings: {}, autoloads: [] },
      { id: 'weather', name: 'Weather', enabled: false, settings: { rainChance: 1, sky: 'blue' }, autoloads: [{ name: 'weather', script: 'weather/sky' }, { name: 'clouds', script: 'weather/clouds' }] },
    ])
    expect(readGamePacks({ version: 1, packs: [...packs, { id: '' }, 'x'] })).toEqual(packs)
    expect(readGamePacks(null)).toEqual([])
  })

  it("the game's autoloads: the project's, then the enabled packs' (a taken name is left out and named)", () => {
    const packs = gamePacks([{ id: 'weather', meta }], cleanPacksFile(null))
    const { autoloads, problems } = autoloadsWithPacks([{ name: 'clouds', script: 'mine/clouds' }], packs)
    expect(autoloads).toEqual([{ name: 'clouds', script: 'mine/clouds' }, { name: 'weather', script: 'weather/sky' }])
    expect(problems).toEqual(['pack "weather": the autoload name "clouds" is taken; its "weather/clouds" does not run'])
    const off = gamePacks([{ id: 'weather', meta }], cleanPacksFile({ packs: { weather: { enabled: false } } }))
    expect(autoloadsWithPacks([], off).autoloads).toEqual([])
  })
})

describe('the templates', () => {
  it('a Script pack is made as <name>/pack, a Script test as <name>.test', () => {
    expect(templateFileId(scriptTemplate('pack'), 'weather')).toBe('weather/pack')
    expect(templateFileId(scriptTemplate('pack'), 'weather/pack')).toBe('weather/pack')
    expect(templateFileId(scriptTemplate('test'), 'door')).toBe('door.test')
    expect(templateFileId(scriptTemplate('basic'), 'door')).toBe('door')
    expect(SCRIPT_TEMPLATES.filter((t) => t.pack).map((t) => t.id)).toEqual(['pack'])
  })
})
