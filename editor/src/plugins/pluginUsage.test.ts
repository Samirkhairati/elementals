import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { INSTALLED_PLUGINS, findManifest } from '../../../shared/plugins'
import { findPluginUsage, pluginThings } from './pluginUsage'

// The test-only plugin stands in for one that has every extension point (shared/plugins/testing).
vi.mock('../../../shared/plugins/installed', () => import('../../../shared/plugins/testing/installed'))

const creatures = findManifest(INSTALLED_PLUGINS, 'creatures')!
const testing = findManifest(INSTALLED_PLUGINS, 'testing')!

describe('pluginThings', () => {
  it('names every id the plugin brings', () => {
    const things = pluginThings(creatures)
    expect(things.get('creatures.encounters')).toBe('Encounters layer')
    expect(things.get('creatures.trainerTeam')).toMatch(/component$/)
    expect(things.get('creatures.trainer')).toMatch(/prefab$/)
    expect(things.get('prefabs/creatures.trainer')).toMatch(/prefab$/)
    expect(pluginThings(testing, ['testing:lamp']).get('testing:lamp')).toBe('lamp script')
  })
})

describe('findPluginUsage', () => {
  it('finds ids as values and as keys, once per place, and nothing in a place that does not use the plugin', () => {
    const uses = findPluginUsage(creatures, [
      { place: 'Map a', data: { nodes: [{ type: 'pluginLayer', kind: 'creatures.encounters' }, { type: 'pluginLayer', kind: 'creatures.encounters' }] } },
      { place: 'Scene b', data: { root: { components: { 'creatures.trainerTeam': { team: [] } } } } },
      { place: 'Map c', data: { nodes: [{ type: 'tile', name: 'creatures', note: 'creatures.png' }] } },
    ])
    expect(uses).toEqual([
      { place: 'Map a', things: ['Encounters layer'] },
      { place: 'Scene b', things: [expect.stringMatching(/component$/)] },
    ])
  })

  it('does not count another plugin', () => {
    expect(findPluginUsage(testing, [{ place: 'Map a', data: { kind: 'creatures.encounters' } }])).toEqual([])
  })

  it('finds what the project itself uses', () => {
    const grove = JSON.parse(readFileSync(resolve(process.cwd(), '../project/scenes/maps/demo-plugins.json'), 'utf8'))
    expect(findPluginUsage(creatures, [{ place: 'Map demo-plugins', data: grove }])).toEqual([
      { place: 'Map demo-plugins', things: expect.arrayContaining(['Encounters layer', 'Trainer Team component', 'Start Battle command']) },
    ])
  })
})
