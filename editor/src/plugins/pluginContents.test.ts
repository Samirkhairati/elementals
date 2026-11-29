import { describe, expect, it } from 'vitest'
import { INSTALLED_PLUGINS, findManifest } from '../../../shared/plugins'
import { pluginContents } from './pluginContents'

describe('pluginContents', () => {
  it('lists what the Ambience plugin adds, event nodes apart from commands, its scripts and autoloads', () => {
    const rows = pluginContents(findManifest(INSTALLED_PLUGINS, 'ambience')!, ['ambience:daycycle', 'ambience:lantern'])
    const byLabel = Object.fromEntries(rows.map((r) => [r.label, r.items]))
    expect(byLabel['Event nodes']).toEqual(['On Nightfall', 'On Daybreak'])
    expect(byLabel['Event commands']).toEqual(['Set Night'])
    expect(byLabel.Scripts).toEqual(['daycycle', 'lantern'])
    expect(byLabel.Autoloads).toEqual(['ambience.daycycle'])
    expect(byLabel['Map layers']).toBeUndefined()
  })

  it('counts planned commands and lists hooks, components and layers (Creatures)', () => {
    const rows = pluginContents(findManifest(INSTALLED_PLUGINS, 'creatures')!)
    const labels = rows.map((r) => r.label)
    expect(labels).toEqual(expect.arrayContaining(['Event commands', 'Conditions', 'Map layers', 'Components', 'Script hooks']))
  })
})
