import { describe, expect, it, vi } from 'vitest'
import { INSTALLED_PLUGINS, findManifest } from '../../../shared/plugins'
import { pluginContents } from './pluginContents'

// The test-only plugin stands in for one that has every extension point (shared/plugins/testing).
vi.mock('../../../shared/plugins/installed', () => import('../../../shared/plugins/testing/installed'))

describe('pluginContents', () => {
  it('lists what the Testing plugin adds, event nodes apart from commands, its scripts and autoloads', () => {
    const rows = pluginContents(findManifest(INSTALLED_PLUGINS, 'testing')!, ['testing:ticker', 'testing:lamp'])
    const byLabel = Object.fromEntries(rows.map((r) => [r.label, r.items]))
    expect(byLabel['Event nodes']).toEqual(['On Start', 'On Stop'])
    expect(byLabel['Event commands']).toEqual(['Set On'])
    expect(byLabel.Scripts).toEqual(['ticker', 'lamp'])
    expect(byLabel.Autoloads).toEqual(['testing.ticker'])
    expect(byLabel['Map layers']).toBeUndefined()
  })

  it('lists hooks, components and layers (Creatures)', () => {
    const rows = pluginContents(findManifest(INSTALLED_PLUGINS, 'creatures')!)
    const labels = rows.map((r) => r.label)
    expect(labels).toEqual(expect.arrayContaining(['Event commands', 'Conditions', 'Map layers', 'Components', 'Script hooks']))
  })
})
