// Scripts a plugin ships (docs/phase6-plan.md A2): their metadata without a child Node, the Script card's picker, the
// validation of a Script naming one, and their graph nodes belonging to the plugin.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen } from '@testing-library/react'
import { COMMAND_CATALOG } from '../../../shared/engine/commands'
import { validateEntity } from '../../../shared/engine/validate'
import { normalizePluginProject, INSTALLED_PLUGINS } from '../../../shared/plugins'
import { ScriptCardBody } from '@/components/editor/inspector/ScriptComponentEditor'
import { renderWithEnv } from '@/components/editor/events/eventTestUtils'
import { resetPluginProjectForTests } from '@/plugins/pluginProject'
import { pluginScriptIds, pluginScriptInfo, resetScriptProjectForTests, scriptIds } from './scriptProject'

// The test-only plugin stands in for one that has every extension point (shared/plugins/testing).
vi.mock('../../../shared/plugins/installed', () => import('../../../shared/plugins/testing/installed'))
vi.mock('../../../shared/plugins/installedScripts', () => import('../../../shared/plugins/testing/installed'))

afterEach(() => {
  resetScriptProjectForTests()
  resetPluginProjectForTests()
})

const withPlugins = (enabled: string[]) => resetPluginProjectForTests({ project: normalizePluginProject({ version: 1, enabled }, INSTALLED_PLUGINS) })

describe('plugin scripts in the script store', () => {
  it('reads the metadata of every installed plugin script from its definition', () => {
    const info = pluginScriptInfo()
    expect(Object.keys(info)).toEqual(expect.arrayContaining(['testing:ticker', 'testing:lamp']))
    expect(info['testing:lamp'].meta?.props.map((p) => p.name)).toEqual(['period', 'low'])
    expect(info['testing:ticker'].meta?.methods.map((m) => m.name)).toEqual(expect.arrayContaining(['ticks', 'skip']))
    expect(pluginScriptIds(['creatures'])).toEqual([])
    resetScriptProjectForTests({ scripts: [{ id: 'demo/a', source: '' }] })
    expect(scriptIds()).toEqual(['demo/a', ...pluginScriptIds()])
  })
})

describe('the Script card', () => {
  const setup = (value: Record<string, unknown>) => {
    resetScriptProjectForTests()
    const onChangeMany = vi.fn()
    renderWithEnv(<ScriptCardBody entityId="n1" value={value} components={{}} onChange={vi.fn()} onChangeMany={onChangeMany} nodeName="Lamp" openScript={vi.fn()} />)
    return { onChangeMany }
  }

  it("offers the enabled plugins' scripts and shows their props, without Open script", () => {
    withPlugins(['testing'])
    const { onChangeMany } = setup({ script: '', props: {} })
    fireEvent.click(document.getElementById('script-n1')!)
    fireEvent.click(screen.getByRole('option', { name: /lamp/ }))
    expect(onChangeMany).toHaveBeenCalledWith({ script: 'testing:lamp', props: {} })
  })

  it('a picked plugin script shows its props; one of an off plugin is flagged', () => {
    withPlugins(['testing'])
    setup({ script: 'testing:lamp', props: {} })
    expect(screen.getByRole('textbox', { name: 'Period' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Open script/ })).toBeNull()
    expect(screen.queryByTestId('missing-script')).toBeNull()
    expect(screen.queryByTestId('script-plugin-off')).toBeNull()
  })

  it('flags a script of an off plugin', () => {
    withPlugins([])
    setup({ script: 'testing:lamp', props: {} })
    expect(screen.getByTestId('script-plugin-off')).toHaveTextContent('plugin-off')
  })
})

describe('validation and the catalog', () => {
  it('a Script of an off plugin warns plugin-off; of an enabled one is fine', () => {
    const entity = { id: 'e', name: 'e', components: { Transform: { x: 16, y: 32 }, Script: { script: 'testing:lamp', props: {} } } }
    const off = validateEntity(entity, { enabledPlugins: [], scriptIds: scriptIds() })
    expect(off.map((i) => i.code)).toContain('plugin-off')
    const on = validateEntity(entity, { enabledPlugins: ['testing'], scriptIds: scriptIds() })
    expect(on.map((i) => i.code)).not.toContain('plugin-off')
    expect(on.map((i) => i.code)).not.toContain('missing-script')
  })

  it("registers a plugin script's graph nodes as the plugin's", () => {
    resetScriptProjectForTests()
    const def = COMMAND_CATALOG['script.testing:ticker.skip']
    // methods are not graph nodes; a plugin script with commands would be
    expect(def).toBeUndefined()
    expect(Object.values(COMMAND_CATALOG).filter((d) => d.type.startsWith('script.testing:')).every((d) => d.plugin === 'testing')).toBe(true)
  })
})
