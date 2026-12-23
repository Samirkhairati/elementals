// The extension points of phase 6 on the shared side (docs/phase6-plan.md A2-A5): manifest checks, plugin script ids and
// autoloads, plugin controllers in the Movement component and their validation.
import { describe, expect, it, vi } from 'vitest'
import { createDefaultComponent, normalizeProps } from '../../../shared/engine/components'
import { validateEntity } from '../../../shared/engine/validate'
import { INSTALLED_PLUGINS, checkPlugins, controllerValues, definePlugin, isPluginController, pluginControllerType } from '../../../shared/plugins'
import { checkPluginScripts, pluginAutoloadsOf, pluginOfScript, pluginScriptId, pluginScriptsOf } from '../../../shared/plugins/scripts'
import { PLUGIN_SCRIPTS } from '../../../shared/plugins/installedScripts'

// The test-only plugin stands in for one that has every extension point (shared/plugins/testing).
vi.mock('../../../shared/plugins/installed', () => import('../../../shared/plugins/testing/installed'))
vi.mock('../../../shared/plugins/installedScripts', () => import('../../../shared/plugins/testing/installed'))

describe('manifest checks', () => {
  it('the installed plugins and their scripts are clean', () => {
    expect(checkPlugins(INSTALLED_PLUGINS)).toEqual([])
    expect(checkPluginScripts(INSTALLED_PLUGINS, PLUGIN_SCRIPTS)).toEqual([])
  })

  it('refuses controllers, node types and autoloads outside the namespace, twice, or without a size / own script', () => {
    const bad = definePlugin({
      id: 'x',
      name: 'X',
      version: '1',
      description: '',
      controllers: [
        { id: 'walk', label: 'W', description: '', icon: 'box', props: [], defaults: {} },
        { id: 'x.a', label: 'A', description: '', icon: 'box', props: [], defaults: {} },
        { id: 'x.a', label: 'A', description: '', icon: 'box', props: [], defaults: {} },
      ],
      nodeTypes: [{ kind: 'x.n', label: 'N', description: '', icon: 'box', accent: '#fff', props: [], defaults: {}, size: { width: 0, height: 1 } }],
      autoloads: [{ name: 'clock', script: 'other:clock' }],
    })
    const problems = checkPlugins([bad]).join('\n')
    expect(problems).toMatch(/controller "walk" must be named "x.<name>"/)
    expect(problems).toMatch(/controller "x.a" is defined twice/)
    expect(problems).toMatch(/node type "x.n": its size/)
    expect(problems).toMatch(/autoload "clock" must be named/)
    expect(problems).toMatch(/must name one of its own scripts/)
    expect(checkPluginScripts([bad], {}).join()).toMatch(/does not ship/)
  })
})

describe('plugin scripts', () => {
  it('ids are <pluginId>:<name>, apart from project paths', () => {
    expect(pluginScriptId('testing', 'lamp')).toBe('testing:lamp')
    expect(pluginOfScript('testing:lamp')).toBe('testing')
    expect(pluginOfScript('demo/elevator')).toBeNull()
    expect([...pluginScriptsOf(PLUGIN_SCRIPTS, ['testing']).keys()]).toEqual(['testing:ticker', 'testing:lamp'])
    expect(pluginScriptsOf(PLUGIN_SCRIPTS, ['creatures']).size).toBe(0)
    expect(pluginAutoloadsOf(INSTALLED_PLUGINS, ['testing'])).toEqual([{ name: 'testing.ticker', script: 'testing:ticker' }])
  })
})

describe('plugin controllers', () => {
  it('Movement keeps a plugin controller and its values; a core one drops them', () => {
    const m = normalizeProps('Movement', { controller: 'testing.runner', controllerProps: { range: 4 }, speed: 80 })
    expect(m).toMatchObject({ controller: 'testing.runner', controllerProps: { range: 4 }, speed: 80 })
    const core = normalizeProps('Movement', { controller: 'wander', controllerProps: { range: 4 } })
    expect(core.controller).toBe('wander')
    expect(core.controllerProps).toBeUndefined()
    expect(normalizeProps('Movement', { controller: 'nonsense' }).controller).toBe('none')
    expect(isPluginController('testing.runner')).toBe(true)
    expect(isPluginController('wander')).toBe(false)
  })

  it('values are the defaults with the stored ones over them', () => {
    expect(controllerValues('testing.runner', { range: 5 })).toEqual({ range: 5, distance: 3, rest: 600 })
    expect(pluginControllerType('testing.runner')?.plugin).toBe('testing')
  })

  it('validation: plugin-off while its plugin is off, unknown-controller when no plugin has it, fine when on', () => {
    const entity = (controller: string) => ({ id: 'e', name: 'e', x: 16, y: 32, components: { Transform: createDefaultComponent('Transform', { x: 16, y: 32 }), Movement: { ...createDefaultComponent('Movement'), controller, controllerProps: {} } } })
    const codes = (controller: string, enabledPlugins: string[]) => validateEntity(entity(controller), { enabledPlugins }).map((i) => i.code)
    expect(codes('testing.runner', [])).toContain('plugin-off')
    expect(codes('testing.runner', ['testing'])).toEqual([])
    expect(codes('gone.walker', ['testing'])).toContain('unknown-controller')
  })
})
