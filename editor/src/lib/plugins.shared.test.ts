import { describe, expect, it } from 'vitest'
import {
  INSTALLED_PLUGINS,
  buildPluginBundle,
  checkPlugins,
  checkRecordReferences,
  cleanFieldValue,
  dependencyOrder,
  dependentsOf,
  findHook,
  newRecord,
  normalizePluginProject,
  normalizeRecords,
  readPluginBundle,
  withPluginEnabled,
  withPluginSetting,
  type CollectionDef,
  type PluginManifest,
} from '../../../shared/plugins'
import { COMMAND_CATALOG, COMMAND_CATEGORIES, describeCondition, validateCommandParams, validateConditions } from '../../../shared/engine/commands'
import { normalizeEventProps } from '../../../shared/engine/components'
import { creaturesManifest } from '../../../shared/plugins/creatures/manifest'

const m = (id: string, extra: Partial<PluginManifest> = {}): PluginManifest => ({ id, name: id.toUpperCase(), version: '1.0.0', description: '', ...extra })

describe('installed plugins', () => {
  it('are consistent (ids, namespacing, references between collections, dependencies)', () => {
    expect(checkPlugins(INSTALLED_PLUGINS)).toEqual([])
  })

  it('their commands join the catalog tagged with the plugin, their categories the palette', () => {
    expect(COMMAND_CATALOG['creatures.giveCreature'].plugin).toBe('creatures')
    expect(COMMAND_CATALOG.showText.plugin).toBeUndefined()
    expect(COMMAND_CATEGORIES.find((c) => c.id === 'creatures')).toEqual({ id: 'creatures', label: 'Creatures', plugin: 'creatures' })
    // the engine no longer has creature commands of its own
    expect(Object.keys(COMMAND_CATALOG).filter((t) => /pokemon|battle|party/i.test(t) && !t.startsWith('creatures.'))).toEqual([])
  })
})

describe('checkPlugins', () => {
  it('reports names outside the plugin\'s namespace, bad ids and unknown collections', () => {
    const bad = m('Bad Id', {
      commands: [{ type: 'heal', label: 'Heal', category: 'x', description: '', icon: '', params: [{ key: 'who', label: 'Who', kind: 'record', collection: 'nope.things' }], defaultParams: {}, status: 'implemented', summarize: () => '' }],
      conditions: [{ kind: 'other.thing', label: '', description: '', params: [], defaultParams: {}, describe: () => '' }],
      collections: [{ id: 'Things', label: 'T', icon: '', info: '', fields: [{ key: 'id', label: 'Id', kind: 'text' }, { key: 'pos', label: 'Pos', kind: 'position' }], defaults: {} }],
    })
    const problems = checkPlugins([bad]).join('\n')
    expect(problems).toMatch(/id must be lower-case/)
    expect(problems).toMatch(/command "heal" must be named "Bad Id.<name>"/)
    expect(problems).toMatch(/condition "other.thing"/)
    expect(problems).toMatch(/unknown collection "nope.things"/)
    expect(problems).toMatch(/collection id "Things"/)
    expect(problems).toMatch(/field key "id" is reserved/)
    expect(problems).toMatch(/kind "position", which records cannot use/)
  })

  it('reports hooks outside the namespace, twice, and pick settings naming a hook it does not declare', () => {
    const problems = checkPlugins([
      m('a', {
        hooks: [{ id: 'b.ask', label: 'Ask', mode: 'first' }, { id: 'a.ask', label: 'Ask', mode: 'first' }, { id: 'a.ask', label: 'Again', mode: 'all' }],
        settings: [{ key: 'rule', kind: 'pick', pick: 'script', hook: 'a.missing', label: 'Rule', info: '', default: '' }],
      }),
    ]).join('\n')
    expect(problems).toMatch(/hook "b.ask" must be named "a.<name>"/)
    expect(problems).toMatch(/hook "a.ask" is defined twice/)
    expect(problems).toMatch(/setting "rule" picks scripts with hook "a.missing"/)
    expect(findHook(INSTALLED_PLUGINS, 'creatures.giveLevel')?.mode).toBe('first')
    expect(findHook(INSTALLED_PLUGINS, 'creatures.nope')).toBeUndefined()
  })

  it('reports missing dependencies and circles', () => {
    expect(checkPlugins([m('a', { dependsOn: ['ghost'] })]).join()).toMatch(/needs "ghost"/)
    expect(checkPlugins([m('a', { dependsOn: ['b'] }), m('b', { dependsOn: ['a'] })]).join()).toMatch(/circle/)
  })
})

describe('dependencies', () => {
  const list = [m('core'), m('battle', { dependsOn: ['core'] }), m('catching', { dependsOn: ['battle'] })]
  it('puts dependencies first and adds the missing ones', () => {
    expect(dependencyOrder(list, ['catching']).order).toEqual(['core', 'battle', 'catching'])
    expect(dependencyOrder(list, ['ghost']).problems).toEqual(['plugin "ghost" is not installed'])
  })
  it('knows who needs a plugin', () => {
    expect(dependentsOf(list, 'core', ['core', 'battle', 'catching'])).toEqual(['battle', 'catching'])
  })
  it('switching on brings the dependencies; switching off is refused while something needs it', () => {
    let project = normalizePluginProject({ enabled: [] }, list)
    project = withPluginEnabled(project, list, 'catching', true).project
    expect(project.enabled).toEqual(['core', 'battle', 'catching'])
    expect(withPluginEnabled(project, list, 'core', false).blockedBy).toEqual(['battle', 'catching'])
    expect(withPluginEnabled(project, list, 'catching', false).project.enabled).toEqual(['core', 'battle'])
  })
})

describe('normalizePluginProject', () => {
  const list = [m('a', { enabledByDefault: true, settings: [{ key: 'n', kind: 'number', label: 'N', info: '', default: 2, min: 0, max: 5, step: 1 }] }), m('b')]
  it('without a file: the plugins on by default, default settings', () => {
    expect(normalizePluginProject(null, list)).toEqual({ version: 1, enabled: ['a'], settings: { a: { n: 2 } } })
  })
  it('keeps the author\'s choice, drops unknown ids from enabled but keeps their settings, cleans values', () => {
    const p = normalizePluginProject({ enabled: ['b', 'gone', 7], settings: { a: { n: 99, junk: 1 }, gone: { x: 1, y: 'text' } } }, list)
    expect(p.enabled).toEqual(['b'])
    expect(p.settings).toEqual({ a: { n: 5 }, gone: { x: 1 } })
  })
  it('withPluginSetting cleans the new value', () => {
    const p = withPluginSetting(normalizePluginProject(null, list), list[0], 'n', -3)
    expect(p.settings.a).toEqual({ n: 0 })
  })
})

describe('collection records', () => {
  const things: CollectionDef = {
    id: 'things',
    label: 'Things',
    icon: 'Box',
    info: '',
    fields: [
      { key: 'power', label: 'Power', kind: 'number', min: 0, max: 10, step: 1 },
      { key: 'kind', label: 'Kind', kind: 'select', options: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }] },
      { key: 'tags', label: 'Tags', kind: 'select', multiple: true, options: [{ value: 'x', label: 'X' }] },
      { key: 'color', label: 'Colour', kind: 'color' },
      { key: 'friend', label: 'Friend', kind: 'record', collection: 'p.things' },
      { key: 'parts', label: 'Parts', kind: 'list', fields: [{ key: 'of', label: 'Of', kind: 'record', collection: 'p.things' }, { key: 'n', label: 'N', kind: 'number', min: 1, step: 1 }] },
    ],
    defaults: { power: 1, kind: 'a', tags: [], color: '#000000', friend: '', parts: [] },
  }

  it('cleans field values against their kind', () => {
    expect(cleanFieldValue(things.fields[0], 99)).toBe(10)
    expect(cleanFieldValue(things.fields[0], 2.6)).toBe(3)
    expect(cleanFieldValue(things.fields[1], 'z')).toBeUndefined()
    expect(cleanFieldValue(things.fields[2], ['x', 'y', 'x', 3])).toEqual(['x'])
    expect(cleanFieldValue(things.fields[3], '#ABCDEF')).toBe('#abcdef')
    expect(cleanFieldValue(things.fields[5], [{ of: 'a', n: 0, extra: 1 }, 'junk'])).toEqual([{ of: 'a', n: 1 }])
  })

  it('normalizeRecords: drops records without an id and duplicates, fills defaults, drops unknown fields', () => {
    const out = normalizeRecords(things, { version: 1, records: [{ id: 'a', power: 'lots', extra: true, folder: ' x / y/ ' }, { id: 'a' }, { name: 'none' }, { id: 'b', name: '' }] })
    expect(out).toEqual([
      { id: 'a', name: 'a', folder: 'x/y', power: 1, kind: 'a', tags: [], color: '#000000', friend: '', parts: [] },
      { id: 'b', name: 'b', power: 1, kind: 'a', tags: [], color: '#000000', friend: '', parts: [] },
    ])
    expect(newRecord(things, 'c', 'Cee')).toMatchObject({ id: 'c', name: 'Cee', power: 1 })
  })

  it('checkRecordReferences reports records that point at missing ones, inside lists too', () => {
    const records = normalizeRecords(things, [{ id: 'a', friend: 'ghost', parts: [{ of: 'a', n: 1 }, { of: 'gone', n: 1 }] }])
    expect(checkRecordReferences(things, records, { 'p.things': ['a'] })).toEqual(['a: Friend "ghost" does not exist', 'a (Parts 2): Of "gone" does not exist'])
  })
})

describe('the game bundle', () => {
  it('holds only enabled plugins, with cleaned settings and records', () => {
    const bundle = buildPluginBundle({ enabled: ['creatures'], settings: { creatures: { partySize: 3 } } }, { 'creatures.species': { records: [{ id: 'sproutle', hp: 1000 }] } }, INSTALLED_PLUGINS)
    expect(bundle.plugins).toHaveLength(1)
    expect(bundle.plugins[0].settings.partySize).toBe(3)
    expect(bundle.plugins[0].collections.species[0]).toMatchObject({ id: 'sproutle', name: 'sproutle', hp: 255 })
    expect(bundle.plugins[0].collections.moves).toEqual([])
    expect(buildPluginBundle({ enabled: [] }, {}, INSTALLED_PLUGINS).plugins).toEqual([])
  })

  it('readPluginBundle drops unknown plugins and those whose dependency is missing, dependencies first', () => {
    const list = [m('core'), m('battle', { dependsOn: ['core'] }), m('solo', { dependsOn: ['ghost'] })]
    const read = readPluginBundle({ plugins: [{ id: 'battle' }, { id: 'core' }, { id: 'unknown' }, { id: 'solo' }, 'junk'] }, list)
    expect(read?.plugins.map((p) => p.id)).toEqual(['core', 'battle'])
    expect(readPluginBundle('nope', list)).toBeNull()
  })
})

describe('plugin commands and conditions in validation', () => {
  it('a command of a plugin that is off is a warning; of one that is not installed an error', () => {
    const issues: string[] = []
    const report = (_s: string, code: string) => issues.push(code)
    validateCommandParams({ type: 'creatures.healParty', params: {} }, { enabledPlugins: [] }, report)
    validateCommandParams({ type: 'creatures.healParty', params: {} }, { enabledPlugins: ['creatures'] }, report)
    validateCommandParams({ type: 'creatures.healParty', params: {} }, {}, report)
    validateCommandParams({ type: 'farming.plant', params: {} }, {}, report)
    expect(issues).toEqual(['plugin-off', 'plugin-missing'])
  })

  it('record fields are checked against the records when they are known', () => {
    const issues: string[] = []
    validateCommandParams({ type: 'creatures.giveCreature', params: { species: 'ghost', level: 5 } }, { recordIds: { 'creatures.species': ['sproutle'] } }, (_s, code) => issues.push(code))
    validateCommandParams({ type: 'creatures.giveCreature', params: { species: 'ghost', level: 5 } }, {}, (_s, code) => issues.push(code))
    expect(issues).toEqual(['dangling-record'])
  })

  it('plugin conditions are described, validated and kept by normalisation, even when unknown', () => {
    const ctx = { recordName: (_c: string, id: string) => (id === 'sproutle' ? 'Sproutle' : undefined) }
    expect(describeCondition({ kind: 'creatures.partyHas', species: 'sproutle', count: 2 }, ctx)).toBe('Party has 2× Sproutle')
    expect(describeCondition({ kind: 'farming.ripe' })).toMatch(/plugin "farming", not installed/)
    expect(validateConditions([{ kind: 'creatures.partyHas', species: 'ghost', count: 1 }], { enabledPlugins: [], recordIds: { 'creatures.species': [] } }).map((i) => i.code)).toEqual(['plugin-off', 'dangling-record'])
    expect(validateConditions([{ kind: 'farming.ripe' }]).map((i) => i.code)).toEqual(['plugin-missing'])
    const props = normalizeEventProps({ states: [{ id: 's', conditions: [{ kind: 'farming.ripe', crop: 'corn' }, { kind: 'creatures.partyHas', count: 1 }, { kind: 'nonsense' }] }] })
    expect(props.states[0].conditions).toEqual([{ kind: 'farming.ripe', crop: 'corn' }, { kind: 'creatures.partyHas', count: 1 }])
  })

  it('the creatures manifest has Start Battle implemented with Won / Lost paths', () => {
    const battle = creaturesManifest.commands?.find((c) => c.type === 'creatures.startBattle')
    expect(battle?.status).toBe('implemented')
    expect(battle?.branches?.map((b) => b.id)).toEqual(['won', 'lost'])
  })
})
