import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, within } from '@testing-library/react'
import { COMMAND_CATALOG } from '../../../shared/engine/commands'
import { validateConditions, validateCommandParams } from '../../../shared/engine/commands'
import { validateEntity } from '../../../shared/engine/validate'
import { scriptMetadata } from '../../../shared/script'
import type { ScriptMeta } from '../../../shared/script'
import { paletteEntries } from '@/components/editor/events/NodePalette'
import { conditionKinds, defaultCondition } from '@/components/editor/events/ConditionsEditor'
import { ScriptCardBody } from '@/components/editor/inspector/ScriptComponentEditor'
import { ScriptMethodPicker, calledScriptId } from '@/components/editor/events/ScriptMethodPicker'
import { ParamForm } from '@/components/editor/events/ParamForm'
import { createCommand } from '../../../shared/engine/commands'
import { makeEnv, renderWithEnv } from '@/components/editor/events/eventTestUtils'
import { resourceManifests } from './resourceTables'
import { registerScriptNodes, resetScriptProjectForTests, type ScriptInfo } from './scriptProject'

const META: ScriptMeta = {
  script: true,
  props: [
    { name: 'floors', kind: 'number', default: 3, min: 1, info: 'How many floors' },
    { name: 'mode', kind: 'select', default: 'a', options: ['a', 'b'] },
    { name: 'loud', kind: 'bool', default: false },
  ],
  signals: ['arrived'],
  methods: [{ name: 'goTo', params: ['floor'] }, { name: 'currentFloor', params: [] }],
  commands: [{ name: 'goToFloor', label: 'Elevator: go to floor', description: 'Goes.', params: [{ key: 'floor', label: 'Floor', kind: 'number' }] }],
  conditions: [{ name: 'atFloor', label: 'Elevator is at floor', description: 'At.', params: [{ key: 'floor', label: 'Floor', kind: 'number' }] }],
  events: [{ name: 'moved', label: 'When it moved', description: 'Moved.', params: [] }],
  resources: [],
  processAlways: false,
  vars: [{ name: 'visits', type: 'number', initial: 0, info: 'How often' }, { name: 'open', type: 'bool', initial: false }],
}

const INFO: Record<string, ScriptInfo> = { 'demo/elevator': { meta: META, error: null }, 'demo/broken': { meta: null, error: 'SyntaxError: nope' } }
const FILES = [{ id: 'demo/elevator', source: '' }, { id: 'demo/broken', source: '' }]

afterEach(() => resetScriptProjectForTests())

describe('script nodes in the editor catalog', () => {
  it('commands, events and conditions of the loaded scripts reach the palette and the condition menu, and leave with them', () => {
    registerScriptNodes(INFO)
    const types = paletteEntries().map((e) => e.type)
    expect(types).toContain('script.demo/elevator.goToFloor')
    expect(types).toContain('script.demo/elevator.moved')
    expect(conditionKinds().map((k) => k.kind)).toContain('script.demo/elevator.atFloor')
    expect(defaultCondition('script.demo/elevator.atFloor' as never)).toEqual({ floor: 0, kind: 'script.demo/elevator.atFloor' })

    registerScriptNodes({})
    expect(COMMAND_CATALOG['script.demo/elevator.goToFloor']).toBeUndefined()
    expect(paletteEntries().map((e) => e.type)).not.toContain('script.demo/elevator.goToFloor')
    expect(conditionKinds().map((k) => k.kind)).not.toContain('script.demo/elevator.atFloor')
  })

  it('a script node of a script that is gone is a missing-script problem, only once the scripts are known', () => {
    const issues = (ctx: object) => {
      const out: string[] = []
      validateCommandParams({ type: 'script.demo/gone.run', params: {} }, ctx, (_s, code) => out.push(code))
      return out
    }
    expect(issues({})).toEqual([])
    expect(issues({ scriptIds: ['demo/elevator'] })).toEqual(['missing-script'])
    registerScriptNodes(INFO)
    expect(issues({ scriptIds: ['demo/elevator'] })).toEqual(['missing-script'])
    expect(validateConditions([{ kind: 'script.demo/elevator.atFloor', floor: 1 }], { scriptIds: ['demo/elevator'] })).toEqual([])
    expect(validateConditions([{ kind: 'script.demo/gone.x' } as never], { scriptIds: ['demo/elevator'] }).map((i) => i.code)).toEqual(['missing-script'])
  })

  it('a Script component naming no script or an unknown one is reported', () => {
    const entity = (script: string) => ({ id: 'e1', name: 'Lift', x: 16, y: 32, components: { Transform: { x: 16, y: 32 }, Script: { script, props: {} } } })
    const codes = (script: string, ctx: object) => validateEntity(entity(script), ctx).map((i) => i.code)
    expect(codes('', {})).toContain('no-script')
    expect(codes('demo/gone', {})).not.toContain('missing-script')
    expect(codes('demo/gone', { scriptIds: ['demo/elevator'] })).toContain('missing-script')
    expect(codes('demo/elevator', { scriptIds: ['demo/elevator'] })).not.toContain('missing-script')
  })

  it('the metadata of a real script has the shape the editor reads', () => {
    expect(scriptMetadata({ kind: 'script', props: {}, methods: { go(a: number) { return a } } }).methods).toEqual([{ name: 'go', params: ['a'] }])
  })
})

describe('resource tables', () => {
  const quests = { kind: 'resource' as const, id: 'demo.quests', label: 'Quests', singular: 'Quest', fields: [], defaults: {} }
  it('become collections of a made-up plugin per namespace', () => {
    const { manifests, problems } = resourceManifests([quests, { ...quests, id: 'demo.items', label: 'Items' }], ['creatures'])
    expect(problems).toEqual([])
    expect(manifests).toHaveLength(1)
    expect(manifests[0].id).toBe('demo')
    expect(manifests[0].collections?.map((c) => c.id)).toEqual(['quests', 'items'])
  })

  it('skips a namespace an installed plugin uses, a missing namespace and repeats', () => {
    const { manifests, problems } = resourceManifests([{ ...quests, id: 'creatures.x' }, { ...quests, id: 'plain' }, quests, quests], ['creatures'])
    expect(manifests.flatMap((m) => m.collections ?? [])).toHaveLength(1)
    expect(problems).toHaveLength(3)
  })
})

describe('Script component card', () => {
  const setup = (value: Record<string, unknown>, overrides = {}) => {
    resetScriptProjectForTests({ scripts: FILES, info: INFO })
    const onChange = vi.fn()
    const onChangeMany = vi.fn()
    const openScript = vi.fn()
    renderWithEnv(
      <ScriptCardBody entityId="self-1" value={value} components={{}} onChange={onChange} onChangeMany={onChangeMany} nodeName="Lift" openScript={openScript} {...overrides} />,
    )
    return { onChange, onChangeMany, openScript }
  }

  it('shows the exported properties of the picked script and stores a changed one', () => {
    const { onChange } = setup({ script: 'demo/elevator', props: {} })
    const floors = screen.getByRole('textbox', { name: 'Floors' })
    expect(floors).toHaveValue('3')
    fireEvent.change(floors, { target: { value: '5' } })
    fireEvent.blur(floors)
    expect(onChange).toHaveBeenCalledWith('props', { floors: 5 })
    expect(screen.getByRole('switch', { name: 'Loud' })).toBeInTheDocument()
  })

  it("lists the node variables the script declares", () => {
    setup({ script: 'demo/elevator', props: {} })
    expect(screen.getByTestId('script-vars')).toHaveTextContent('visits: number, open: on / off')
  })

  it('Open script reports the id; a stored value can be reset', () => {
    const { openScript, onChange } = setup({ script: 'demo/elevator', props: { loud: true } })
    fireEvent.click(screen.getByRole('button', { name: /Open script/ }))
    expect(openScript).toHaveBeenCalledWith('demo/elevator')
    fireEvent.click(screen.getByRole('button', { name: 'Reset Loud to its default' }))
    expect(onChange).toHaveBeenCalledWith('props', {})
  })

  it('names a script that does not exist, and one that does not load', () => {
    setup({ script: 'demo/gone', props: {} })
    expect(screen.getByTestId('missing-script')).toHaveTextContent('missing-script')
  })

  it('a node property shows the current name of its node, and warns when the node is gone (missing-node)', () => {
    const PANEL: ScriptMeta = { ...META, props: [{ name: 'door', kind: 'node', default: '' }] }
    resetScriptProjectForTests({ scripts: [{ id: 'demo/panel', source: '' }], info: { 'demo/panel': { meta: PANEL, error: null } } })
    const env = makeEnv({ entityId: 'self-1', entities: [{ id: 'self-1', name: 'Panel' }, { id: 'd1', name: 'Front Door' }] })
    const card = (props: Record<string, unknown>) => (
      <ScriptCardBody entityId="self-1" value={{ script: 'demo/panel', props }} components={{}} onChange={() => {}} onChangeMany={() => {}} nodeName="Panel" openScript={() => {}} />
    )
    const { unmount } = renderWithEnv(card({ door: 'd1' }), env)
    expect(screen.getByTestId('script-editor-card')).toHaveTextContent('Front Door')
    expect(screen.queryByTestId('missing-node')).toBeNull()
    unmount()
    renderWithEnv(card({ door: 'gone' }), env)
    expect(screen.getByTestId('missing-node')).toHaveTextContent('Door: the node it names is not on this map')
  })

  it('shows the load error of a broken script', () => {
    setup({ script: 'demo/broken', props: {} })
    expect(screen.getByTestId('script-error')).toHaveTextContent('SyntaxError: nope')
  })

  it('New script for this node makes a script from the node name and attaches it', async () => {
    const created: string[] = []
    window.electronAPI = {
      createScript: async (id: string) => {
        created.push(id)
        return { success: true, script: { id, source: '' } }
      },
      listScripts: async () => ({ success: true, scripts: [{ id: 'Lift', source: '' }], folders: [] }),
      getScriptMeta: async () => ({ success: true, scripts: [] }),
    } as unknown as typeof window.electronAPI
    try {
      const { onChangeMany } = setup({ script: '', props: {} })
      fireEvent.click(screen.getByRole('button', { name: /New script for this node/ }))
      await vi.waitFor(() => expect(onChangeMany).toHaveBeenCalledWith({ script: 'Lift', props: {} }))
      expect(created).toEqual(['Lift'])
    } finally {
      window.electronAPI = undefined as never
    }
  })
})

describe('Call Script method picker', () => {
  it('finds the script that will be called', () => {
    const scripts = { owner: 'demo/elevator', other: 'demo/boulder' }
    const autoloads = [{ name: 'clock', script: 'autoload/clock' }]
    expect(calledScriptId({ target: 'self' }, 'owner', scripts, autoloads)).toBe('demo/elevator')
    expect(calledScriptId({ target: { entity: 'other' } }, 'owner', scripts, autoloads)).toBe('demo/boulder')
    expect(calledScriptId({ target: 'player' }, 'owner', scripts, autoloads)).toBeNull()
    expect(calledScriptId({ target: 'self', autoload: 'clock' }, 'owner', scripts, autoloads)).toBe('autoload/clock')
    expect(calledScriptId({ autoload: 'nope' }, 'owner', scripts, autoloads)).toBeNull()
  })

  it('offers the methods of the target script, and free text when it is not known', () => {
    resetScriptProjectForTests({ scripts: FILES, info: INFO })
    const env = makeEnv({ entityId: 'self-1', entityScripts: { 'self-1': 'demo/elevator' } })
    const { unmount } = renderWithEnv(<ScriptMethodPicker value="" onChange={() => {}} params={{ target: 'self' }} />, env)
    expect(screen.getByRole('combobox')).toHaveTextContent('Choose a method')
    unmount()
    renderWithEnv(<ScriptMethodPicker value="x" onChange={() => {}} params={{ target: 'player' }} />, env)
    expect(screen.getByRole('textbox')).toHaveValue('x')
  })
})

describe('Call Script form', () => {
  const LIFT: ScriptMeta = {
    ...META,
    methods: [
      { name: 'goTo', params: ['floor', 'fast'], fields: [{ key: 'floor', label: 'Floor', kind: 'number', default: 1 }, { key: 'fast', label: 'Fast', kind: 'boolean' }] },
      { name: 'ring', params: ['times'] },
    ],
  }
  const env = () => makeEnv({ entityId: 'self-1', entityScripts: { 'self-1': 'demo/lift' } })
  const render = (params: Record<string, unknown>, onPatch = vi.fn()) => {
    resetScriptProjectForTests({ scripts: [{ id: 'demo/lift', source: '' }], info: { 'demo/lift': { meta: LIFT, error: null } } })
    const command = createCommand('callScript', { target: 'self', ...params })
    renderWithEnv(<ParamForm command={command} onPatch={onPatch} />, env())
    return onPatch
  }

  it('a method with declared params gets a field per param (stored in values) and no Arguments list', () => {
    const onPatch = render({ method: 'goTo', values: { floor: 2 } })
    const box = screen.getByTestId('script-values')
    expect(box).toHaveTextContent('Floor')
    expect(box).toHaveTextContent('Fast')
    expect(screen.queryByText('Arguments')).toBeNull()
    expect(screen.getByText('Store the result in')).toBeInTheDocument()
    fireEvent.click(within(box).getByRole('checkbox'))
    expect(onPatch).toHaveBeenCalledWith({ values: { floor: 2, fast: true } })
  })

  it('a plain method keeps the positional Arguments list; the method picker shows the declared params', () => {
    render({ method: 'ring' })
    expect(screen.queryByTestId('script-values')).toBeNull()
    expect(screen.getByText('Arguments')).toBeInTheDocument()
    expect(screen.getAllByRole('combobox').some((c) => c.textContent?.includes('ring(times)'))).toBe(true)
  })
})

describe('the Scripts page route', () => {
  it('is a main view', async () => {
    const { MAIN_VIEWS } = await import('@/lib/views')
    expect(MAIN_VIEWS.map((v) => v.url)).toContain('/scripts')
  })
})
