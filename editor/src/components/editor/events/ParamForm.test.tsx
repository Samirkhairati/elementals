import { resetAudioProject } from '@/lib/audioProject'
import React from 'react'
import { describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, screen, within } from '@testing-library/react'
import type { Command, FieldKind } from '../../../../../shared/engine/types'
import { COMMAND_CATALOG } from '../../../../../shared/engine/commands'
import { ParamForm } from './ParamForm'
import { resetTexts } from '@/lib/textProject'
import { chooseOption } from '@/test/helpers'
import { cmd, makeEnv, renderWithEnv } from './eventTestUtils'

function setup(command: Command, env = makeEnv()) {
  const onPatch = vi.fn()
  renderWithEnv(<ParamForm command={command} onPatch={onPatch} />, env)
  return { onPatch, env }
}

const field = (label: string) => document.querySelector(`[data-field="${label}"]`) as HTMLElement

describe('ParamForm: every FieldKind has a real control', () => {
  it('covers every kind used by the catalog', () => {
    const kinds = new Set<FieldKind>()
    for (const def of Object.values(COMMAND_CATALOG)) for (const f of def.params) kinds.add(f.kind)
    const covered: FieldKind[] = ['number', 'text', 'textarea', 'boolean', 'select', 'color', 'sprite', 'character', 'clip', 'facing', 'map', 'commonEvent', 'switch', 'variable', 'stage', 'stageValue', 'target', 'position', 'sound', 'item', 'route', 'choices', 'conditions', 'lookProfile', 'signal', 'signalSender', 'area', 'group', 'terrain', 'record', 'list', 'varRef', 'varValue', 'scriptValues', 'scene', 'anyValue', 'listValue', 'functionArgs', 'flags', 'inputAction', 'dialogue', 'speaker']
    expect([...kinds].filter((k) => !covered.includes(k))).toEqual([])
    // and no command renders raw JSON or crashes with its defaults
    for (const def of Object.values(COMMAND_CATALOG)) {
      const { unmount } = renderWithEnv(<ParamForm command={cmd('x', def.type)} onPatch={() => {}} />)
      expect(document.body.textContent).not.toMatch(/\[object Object\]/)
      unmount()
    }
  })

  it('flags: a row of toggles (On Interact From sides), reading and replacing the old one `side`', () => {
    const { onPatch } = setup(cmd('i', 'onInteract', { sides: ['down'] }))
    const row = within(field('From sides')).getByRole('group', { name: 'From sides' })
    expect(within(row).getByRole('button', { name: 'Below' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(within(row).getByRole('button', { name: 'Left' }))
    expect(onPatch).toHaveBeenLastCalledWith({ sides: ['down', 'left'] })
    cleanup()
    const before = cmd('i', 'onInteract', { side: 'up' })
    delete before.params.sides // a node saved before `sides`
    const old = setup(before)
    const row2 = within(field('From sides')).getByRole('group', { name: 'From sides' })
    expect(within(row2).getByRole('button', { name: 'Above' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(within(row2).getByRole('button', { name: 'Above' }))
    expect(old.onPatch).toHaveBeenLastCalledWith({ sides: [], side: undefined })
  })

  it('number: commits on blur, ignores garbage, shows the unit', () => {
    const { onPatch } = setup(cmd('w', 'wait', { ms: 500 }))
    expect(within(field('Duration')).getByText('(ms)')).toBeInTheDocument()
    const input = within(field('Duration')).getByRole('spinbutton')
    expect(input).toHaveValue('500')
    fireEvent.change(input, { target: { value: '750' } })
    expect(onPatch).not.toHaveBeenCalled()
    fireEvent.blur(input)
    expect(onPatch).toHaveBeenCalledTimes(1)
    expect(onPatch).toHaveBeenCalledWith({ ms: 750 })
    fireEvent.change(input, { target: { value: '' } })
    fireEvent.blur(input)
    expect(onPatch).toHaveBeenCalledTimes(1)
  })

  it('number: Enter commits as well', () => {
    const { onPatch } = setup(cmd('w', 'wait', { ms: 500 }))
    const input = screen.getByRole('spinbutton')
    fireEvent.change(input, { target: { value: '100' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onPatch).toHaveBeenCalledWith({ ms: 100 })
  })

  it('text: commits on blur', () => {
    const { onPatch } = setup(cmd('e', 'emit', { event: '', payload: '' }))
    const input = within(field('Event name')).getByPlaceholderText('e.g. OPEN_CHEST_01')
    fireEvent.change(input, { target: { value: 'OPEN_DOOR' } })
    fireEvent.blur(input)
    expect(onPatch).toHaveBeenCalledWith({ event: 'OPEN_DOOR' })
  })

  it('text: Escape discards the draft', () => {
    const { onPatch } = setup(cmd('e', 'emit', { event: 'A' }))
    const input = within(field('Event name')).getByRole('textbox')
    fireEvent.change(input, { target: { value: 'B' } })
    fireEvent.keyDown(input, { key: 'Escape' })
    fireEvent.blur(input)
    expect(onPatch).not.toHaveBeenCalled()
    expect(input).toHaveValue('A')
  })

  it('textarea: live character count, commit on blur', () => {
    const { onPatch } = setup(cmd('t', 'showText', { text: 'Hi' }))
    const area = within(field('Text')).getByRole('textbox')
    expect(screen.getByText('2 characters')).toBeInTheDocument()
    fireEvent.change(area, { target: { value: 'Hello there' } })
    expect(screen.getByText('11 characters')).toBeInTheDocument()
    expect(onPatch).not.toHaveBeenCalled()
    fireEvent.blur(area)
    expect(onPatch).toHaveBeenCalledTimes(1)
    expect(onPatch).toHaveBeenCalledWith({ text: 'Hello there' })
  })

  it('textarea: an edit that is still being typed is committed when the form goes away', () => {
    const onPatch = vi.fn()
    const { unmount } = renderWithEnv(<ParamForm command={cmd('t', 'showText', { text: 'Hi' })} onPatch={onPatch} />)
    fireEvent.change(within(field('Text')).getByRole('textbox'), { target: { value: 'Unsaved' } })
    unmount()
    expect(onPatch).toHaveBeenCalledWith({ text: 'Unsaved' })
  })

  it('boolean: toggles', () => {
    const { onPatch } = setup(cmd('s', 'setSwitch', { id: 'met', value: true }))
    const box = screen.getByRole('checkbox', { name: 'Value' })
    expect(box).toBeChecked()
    fireEvent.click(box)
    expect(onPatch).toHaveBeenCalledWith({ value: false })
  })

  it('select: changes the value; unknown stored values stay visible', () => {
    const { onPatch } = setup(cmd('v', 'setVariable', { id: 'badges', op: 'set', operand: 'const', value: 1 }))
    const select = within(field('Operation')).getByRole('combobox')
    expect(select).toHaveTextContent('Set')
    chooseOption(select, 'mul')
    expect(onPatch).toHaveBeenCalledWith({ op: 'mul' })
  })

  it('visibleWhen shows only the matching fields', () => {
    const { onPatch } = setup(cmd('v', 'setVariable', { id: 'badges', op: 'set', operand: 'const' }))
    expect(field('Value')).toBeTruthy()
    expect(field('Minimum')).toBeNull()
    expect(field('Source variable')).toBeNull()
    chooseOption(within(field('Operand')).getByRole('combobox'), 'random')
    expect(onPatch).toHaveBeenCalledWith({ operand: 'random' })
  })

  it('shows random range fields when the operand is random', () => {
    setup(cmd('v', 'setVariable', { id: 'badges', operand: 'random', min: 2, max: 9 }))
    expect(within(field('Minimum')).getByRole('spinbutton')).toHaveValue('2')
    expect(within(field('Maximum')).getByRole('spinbutton')).toHaveValue('9')
    expect(field('Value')).toBeNull()
  })

  it('color: themed picker and hex text', () => {
    const { onPatch } = setup(cmd('t', 'tintScreen', { color: '#112233' }))
    const picker = screen.getByRole('button', { name: 'Colour picker' })
    expect(picker).toHaveTextContent('#112233')
    fireEvent.click(picker)
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Colour picker' })).getByRole('button', { name: 'Use #ef4444' }))
    expect(onPatch).toHaveBeenCalledWith({ color: '#ef4444' })
    fireEvent.pointerDown(document.body)
    const hex = screen.getByLabelText('Colour hex')
    fireEvent.change(hex, { target: { value: '#00ff00' } })
    fireEvent.blur(hex)
    expect(onPatch).toHaveBeenLastCalledWith({ color: '#00ff00' })
  })

  it('sprite: searchable picker with names, required sprites cannot be cleared', () => {
    const { onPatch } = setup(cmd('c', 'changeSprite', { target: 'self', asset: '' }))
    fireEvent.click(within(field('Sprite')).getByRole('button', { name: /Choose sprite/ }))
    expect(screen.getByRole('option', { name: /Hero/ })).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: /No sprite/ })).not.toBeInTheDocument()
    fireEvent.change(screen.getByRole('textbox', { name: 'Search' }), { target: { value: 'chest' } })
    // the form's own selects (e.g. Lasts) also expose options, so count only the picker's results
    expect(within(screen.getByRole('dialog', { name: 'Choose a sprite' })).getAllByRole('option')).toHaveLength(1)
    fireEvent.click(screen.getByRole('option', { name: /Chest/ }))
    expect(onPatch).toHaveBeenCalledWith({ asset: 'objects/chest' })
    expect(screen.queryByRole('dialog', { name: 'Choose a sprite' })).not.toBeInTheDocument()
  })

  it('sprite: shows the name of the stored sprite and flags a missing one', () => {
    setup(cmd('c', 'changeSprite', { asset: 'objects/chest' }))
    expect(within(field('Sprite')).getByRole('button', { name: /Chest/ })).toBeInTheDocument()
  })

  it('sprite: a missing asset is marked as such', () => {
    setup(cmd('c', 'changeSprite', { asset: 'objects/gone' }))
    expect(within(field('Sprite')).getByRole('button', { name: /Missing: objects\/gone/ })).toBeInTheDocument()
  })

  it('facing: four buttons, the current one is checked', () => {
    const { onPatch } = setup(cmd('f', 'setFacing', { target: 'self', facing: 'down' }))
    expect(screen.getByRole('radio', { name: 'Down' })).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(screen.getByRole('radio', { name: 'Left' }))
    expect(onPatch).toHaveBeenCalledWith({ facing: 'left' })
    expect(screen.getAllByRole('radio')).toHaveLength(4)
  })

  it('map: picks by name and stores the id', () => {
    const { onPatch } = setup(cmd('w', 'warp', { map: '' }))
    fireEvent.click(within(field('Map')).getByRole('button', { name: /Choose map/ }))
    fireEvent.click(screen.getByRole('option', { name: /Cave/ }))
    expect(onPatch).toHaveBeenCalledWith({ map: 'cave' })
  })

  it('target with a component (Set Current Camera): only the nodes with a Camera and the player; one without is flagged', () => {
    const env = makeEnv({
      entities: [
        { id: 'self-1', name: 'Old man', components: ['Transform'] },
        { id: 'room', name: 'Room camera', components: ['Transform', 'Camera'] },
        { id: 'e2', name: 'Guard', components: ['Transform', 'Movement'] },
      ],
    })
    const { onPatch } = setup(cmd('c', 'cameraMakeCurrent', { target: 'self' }), env)
    expect(within(field('Camera')).getByRole('button', { name: /This event/ })).toHaveAttribute('title', 'It has no Camera component')
    fireEvent.click(within(field('Camera')).getByRole('button', { name: /This event/ }))
    const options = screen.getAllByRole('option').map((o) => o.textContent ?? '')
    expect(options.some((o) => o.includes('Room camera'))).toBe(true)
    expect(options.some((o) => o.includes('Player'))).toBe(true)
    expect(options.some((o) => o.includes('Guard') || o.includes('This event') || o.includes('Other'))).toBe(false)
    fireEvent.click(screen.getByRole('option', { name: /Room camera/ }))
    expect(onPatch).toHaveBeenCalledWith({ target: { entity: 'room' } })
  })

  it('target with a component: the player only when its scene gives it one', () => {
    const entities = [{ id: 'room', name: 'Room camera', components: ['Transform', 'Camera'] }]
    const options = (playerComponents: string[]) => {
      setup(cmd('c', 'cameraMakeCurrent', { target: 'player' }), makeEnv({ entities, playerComponents }))
      const button = within(field('Camera')).getByRole('button', { name: /Player/ })
      const title = button.getAttribute('title')
      fireEvent.click(button)
      const list = screen.getAllByRole('option').map((o) => o.textContent ?? '')
      cleanup()
      return { title, player: list.some((o) => o.includes('Player')) }
    }
    expect(options(['Transform', 'Camera'])).toEqual({ title: null, player: true })
    expect(options(['Transform'])).toEqual({ title: 'The player scene has no Camera component', player: false })
  })

  it('map: an unknown map id is flagged', () => {
    setup(cmd('w', 'warp', { map: 'atlantis' }))
    expect(within(field('Map')).getByRole('button', { name: /Missing: atlantis/ })).toBeInTheDocument()
  })

  it('commonEvent: picks by name and flags an unknown id', () => {
    const env = makeEnv({ commonEvents: [{ id: 'heal', name: 'Heal party' }] })
    const { onPatch } = setup(cmd('c', 'callCommonEvent', { id: '' }), env)
    fireEvent.click(within(field('Common event')).getByRole('button', { name: /Choose common event/ }))
    fireEvent.click(screen.getByRole('option', { name: /Heal party/ }))
    expect(onPatch).toHaveBeenCalledWith({ id: 'heal' })
  })

  it('commonEvent: a missing id is shown as missing', () => {
    setup(cmd('c', 'callCommonEvent', { id: 'gone' }), makeEnv({ commonEvents: [] }))
    expect(within(field('Common event')).getByRole('button', { name: /Missing: gone/ })).toBeInTheDocument()
  })

  it('speaker: any name can be typed; the one of a speaker is stored as its id', () => {
    resetTexts({ loaded: true, speakers: [{ id: 'oak', name: 'Prof. Oak' }] })
    const { onPatch } = setup(cmd('t', 'showText', { speaker: 'oak', text: 'Hi' }))
    const input = within(field('Speaker')).getByRole('combobox')
    expect(input).toHaveValue('Prof. Oak')
    fireEvent.change(input, { target: { value: 'May' } })
    fireEvent.blur(input)
    expect(onPatch).toHaveBeenLastCalledWith({ speaker: 'May' })
    fireEvent.change(input, { target: { value: 'prof. oak' } })
    fireEvent.blur(input)
    expect(onPatch).toHaveBeenLastCalledWith({ speaker: 'oak' })
    resetTexts()
  })

  it('dialogue: a missing id is shown as missing', () => {
    resetTexts({ loaded: true })
    setup(cmd('d', 'showDialogue', { dialogue: 'gone' }))
    expect(within(field('Dialogue')).getByRole('button', { name: /Missing: gone/ })).toBeInTheDocument()
    resetTexts()
  })

  it('scene: picks a scene of the library by name and flags an unknown one', () => {
    const env = makeEnv({ scenes: [{ id: 'demo/camp', name: 'Camp' }] })
    const { onPatch } = setup(cmd('s', 'spawnScene', { scene: '', at: 'position', x: 0, y: 0 }), env)
    fireEvent.click(within(field('Scene')).getByRole('button', { name: /Choose a scene/ }))
    fireEvent.click(screen.getByRole('option', { name: /Camp/ }))
    expect(onPatch).toHaveBeenCalledWith({ scene: 'demo/camp' })
    cleanup()
    setup(cmd('s', 'spawnScene', { scene: 'gone', at: 'position' }), env)
    expect(within(field('Scene')).getByRole('button', { name: /Missing: gone/ })).toBeInTheDocument()
  })

  it('switch: picks by name', () => {
    const { onPatch } = setup(cmd('s', 'setSwitch', { id: '' }))
    fireEvent.click(within(field('Switch')).getByRole('button', { name: /Choose switch/ }))
    expect(screen.getByRole('option', { name: /Door open/ })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('option', { name: /Door open/ }))
    expect(onPatch).toHaveBeenCalledWith({ id: 'door' })
  })

  it('switch: creates a new one inline and selects it', () => {
    const { onPatch, env } = setup(cmd('s', 'setSwitch', { id: '' }))
    fireEvent.click(within(field('Switch')).getByRole('button', { name: /Choose switch/ }))
    fireEvent.click(screen.getByRole('button', { name: /New switch/ }))
    const name = screen.getByRole('textbox', { name: 'New switch name' })
    fireEvent.change(name, { target: { value: 'Rain started' } })
    fireEvent.keyDown(name, { key: 'Enter' })
    expect(env.addSwitch).toHaveBeenCalledWith('Rain started')
    expect(onPatch).toHaveBeenCalledTimes(1)
    expect(onPatch).toHaveBeenCalledWith({ id: 'sw_rain_started' })
  })

  it('switch: prefills the new name from the search text', () => {
    const { env } = setup(cmd('s', 'setSwitch', { id: '' }))
    fireEvent.click(within(field('Switch')).getByRole('button', { name: /Choose switch/ }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Search' }), { target: { value: 'Boss beaten' } })
    expect(screen.getByText('Nothing matches.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /New switch/ }))
    expect(screen.getByRole('textbox', { name: 'New switch name' })).toHaveValue('Boss beaten')
    fireEvent.click(screen.getByRole('button', { name: 'Create' }))
    expect(env.addSwitch).toHaveBeenCalledWith('Boss beaten')
  })

  it('switch: a deleted switch is shown as missing', () => {
    setup(cmd('s', 'setSwitch', { id: 'ghost' }))
    const button = within(field('Switch')).getByRole('button', { name: /Missing: ghost/ })
    expect(button).toHaveAttribute('title', 'Switch "ghost" does not exist')
  })

  it('variable: picks and creates', () => {
    const { onPatch, env } = setup(cmd('v', 'setVariable', { id: '' }))
    fireEvent.click(within(field('Variable')).getByRole('button', { name: /Choose variable/ }))
    fireEvent.click(screen.getByRole('option', { name: /Badges earned/ }))
    expect(onPatch).toHaveBeenCalledWith({ id: 'badges' })
    fireEvent.click(within(field('Variable')).getByRole('button', { name: /Choose variable/ }))
    fireEvent.click(screen.getByRole('button', { name: /New variable/ }))
    fireEvent.change(screen.getByRole('textbox', { name: 'New variable name' }), { target: { value: 'Coins' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create' }))
    expect(env.addVariable).toHaveBeenCalledWith('Coins')
    expect(onPatch).toHaveBeenLastCalledWith({ id: 'var_coins' })
  })

  it('stage: picks, creates, and resets the dependent value when the stage changes', () => {
    const { onPatch, env } = setup(cmd('t', 'setStage', { id: 'cat', mode: 'set', value: 'found' }))
    fireEvent.click(within(field('Stage')).getByRole('button', { name: /Lost cat/ }))
    fireEvent.click(screen.getByRole('option', { name: /Lost cat/ }))
    expect(onPatch).toHaveBeenLastCalledWith({ id: 'cat' }) // same stage: the value stays
    fireEvent.click(within(field('Stage')).getByRole('button', { name: /Lost cat/ }))
    fireEvent.click(screen.getByRole('button', { name: /New stage/ }))
    fireEvent.change(screen.getByRole('textbox', { name: 'New stage name' }), { target: { value: 'Gym' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create' }))
    expect(env.addStage).toHaveBeenCalledWith('Gym')
    // the old value belonged to the old stage, so it is cleared with the stage
    expect(onPatch).toHaveBeenLastCalledWith({ id: 'stage_gym', value: '' })
  })

  it('stage value: lists the values of the chosen stage, in order', () => {
    const { onPatch } = setup(cmd('t', 'setStage', { id: 'cat', mode: 'set', value: '' }))
    fireEvent.click(within(field('Value')).getByRole('button', { name: /Choose value/ }))
    expect(within(screen.getByRole('listbox')).getAllByRole('option').map((o) => o.textContent)).toEqual([expect.stringContaining('Not started'), expect.stringContaining('Found'), expect.stringContaining('Done')])
    fireEvent.click(screen.getByRole('option', { name: /Found/ }))
    expect(onPatch).toHaveBeenCalledWith({ value: 'found' })
  })

  it('stage value: marks a value the stage no longer has, and waits for a stage', () => {
    setup(cmd('t', 'setStage', { id: 'cat', mode: 'set', value: 'ghost' }))
    expect(within(field('Value')).getByRole('button', { name: /Missing: ghost/ })).toHaveAttribute('title', 'Stage "Lost cat" has no value "ghost"')
  })

  it('stage value is hidden while advancing', () => {
    setup(cmd('t', 'setStage', { id: 'cat', mode: 'advance', value: '' }))
    expect(field('Value')).toBeNull()
  })

  it('branchStage: adds values one by one or all at once, and removes them', () => {
    const { onPatch } = setup(cmd('b', 'branchStage', { id: 'cat', cases: ['found'] }))
    const cases = screen.getByTestId('stage-cases')
    expect(within(cases).getByText('Found')).toBeInTheDocument()
    fireEvent.click(within(cases).getByRole('button', { name: 'Remove Found' }))
    expect(onPatch).toHaveBeenLastCalledWith({ cases: [] })
    fireEvent.click(within(cases).getByRole('button', { name: 'Add all' }))
    expect(onPatch).toHaveBeenLastCalledWith({ cases: ['found', 'none', 'done'] })
    fireEvent.click(within(cases).getByRole('button', { name: /Choose value/ }))
    fireEvent.click(screen.getByRole('option', { name: /Done/ }))
    expect(onPatch).toHaveBeenLastCalledWith({ cases: ['found', 'done'] })
  })

  it('branchStage: asks for a stage first', () => {
    setup(cmd('b', 'branchStage', { id: '', cases: [] }))
    expect(screen.getByText('Choose a stage first.')).toBeInTheDocument()
  })

  it('creation does nothing when the database is not loaded (addSwitch returns "")', () => {
    const env = makeEnv({ addSwitch: vi.fn(() => '') })
    const { onPatch } = setup(cmd('s', 'setSwitch', { id: '' }), env)
    fireEvent.click(within(field('Switch')).getByRole('button', { name: /Choose switch/ }))
    fireEvent.click(screen.getByRole('button', { name: /New switch/ }))
    fireEvent.change(screen.getByRole('textbox', { name: 'New switch name' }), { target: { value: 'X' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create' }))
    expect(onPatch).not.toHaveBeenCalled()
  })

  it('target: this event, player and other entities by name (never the owner twice)', () => {
    const { onPatch } = setup(cmd('f', 'setFacing', { target: 'self', facing: 'down' }))
    fireEvent.click(within(field('Target')).getByRole('button', { name: /This event/ }))
    expect(screen.getByRole('option', { name: /This event/ })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: /Player/ })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: /Guard/ })).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: /Old man/ })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('option', { name: /Guard/ }))
    expect(onPatch).toHaveBeenCalledWith({ target: { entity: 'e2' } })
    fireEvent.click(within(field('Target')).getByRole('button', { name: /This event/ }))
    fireEvent.click(screen.getByRole('option', { name: /Player/ }))
    expect(onPatch).toHaveBeenLastCalledWith({ target: 'player' })
  })

  it('target: Other is whoever started the run', () => {
    const { onPatch } = setup(cmd('f', 'setFacing', { target: 'self', facing: 'down' }))
    fireEvent.click(within(field('Target')).getByRole('button', { name: /This event/ }))
    fireEvent.click(screen.getByRole('option', { name: /Other \(who started it\)/ }))
    expect(onPatch).toHaveBeenLastCalledWith({ target: 'other' })
    cleanup()
    setup(cmd('f', 'setFacing', { target: 'other', facing: 'down' }))
    expect(within(field('Target')).getByRole('button', { name: /Other \(who started it\)/ })).toBeInTheDocument()
  })

  it('area: any of its Areas, or one Area of a Node with several', () => {
    const { onPatch } = setup(cmd('e', 'onEnter'), makeEnv({ areas: [{ id: 'a1', name: 'Front' }, { id: 'a2', name: 'Back' }], hasArea: true }))
    const area = within(field('Area')).getByRole('combobox')
    expect(area).toHaveTextContent('Any of its Areas')
    chooseOption(area, 'a2')
    expect(onPatch).toHaveBeenLastCalledWith({ area: 'a2' })
  })

  it('area: says when the node has no Area yet', () => {
    setup(cmd('e', 'onEnter'), makeEnv({ areas: [], hasArea: false }))
    expect(within(field('Area')).getByRole('combobox')).toHaveTextContent('Any of its Areas (it has none yet)')
  })

  it('group: shown for "Someone in a group", offers the groups of the map and takes a new name', () => {
    const { onPatch } = setup(cmd('e', 'onEnter', { who: 'group', group: '' }), makeEnv({ groups: ['guards', 'npc'] }))
    fireEvent.click(within(field('Group')).getByRole('button', { name: /Choose or type a group/ }))
    expect(screen.getByRole('option', { name: /guards/ })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('option', { name: /npc/ }))
    expect(onPatch).toHaveBeenLastCalledWith({ group: 'npc' })
    fireEvent.click(within(field('Group')).getByRole('button', { name: /Choose or type a group/ }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Search' }), { target: { value: 'boulders' } })
    fireEvent.click(screen.getByRole('button', { name: /Use “boulders”/ }))
    expect(onPatch).toHaveBeenLastCalledWith({ group: 'boulders' })
  })

  it('group: hidden unless Who is a group', () => {
    setup(cmd('e', 'onEnter', { who: 'player' }))
    expect(field('Group')).toBeNull()
  })

  it('signal sender: anyone, this node, or one entity', () => {
    const { onPatch } = setup(cmd('s', 'onSignal', { signal: 'open', from: '' }))
    fireEvent.click(within(field('From')).getByRole('button', { name: /Anyone/ }))
    fireEvent.click(screen.getByRole('option', { name: /Guard/ }))
    expect(onPatch).toHaveBeenLastCalledWith({ from: 'e2' })
  })

  it('target: shows entity names and flags removed entities', () => {
    setup(cmd('f', 'setFacing', { target: { entity: 'e2' } }))
    expect(within(field('Target')).getByRole('button', { name: /Guard/ })).toBeInTheDocument()
  })

  it('target: a removed entity is flagged', () => {
    setup(cmd('f', 'setFacing', { target: { entity: 'gone' } }))
    expect(within(field('Target')).getByRole('button', { name: /Missing: gone/ })).toBeInTheDocument()
  })

  it('position: column and row fields, and the Snap to tiles switch with its hint', () => {
    const { onPatch } = setup(cmd('w', 'warp', { map: 'town', x: 1, y: 2 }))
    expect(screen.queryByText(/On: the player arrives on a tile/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'About Snap to tiles' }))
    expect(screen.getByRole('tooltip')).toHaveTextContent('On: the player arrives on a tile.')
    expect(screen.getByRole('checkbox', { name: 'Snap to tiles' })).toBeChecked()
    const col = screen.getByRole('spinbutton', { name: 'Tile column' })
    const row = screen.getByRole('spinbutton', { name: 'Tile row' })
    expect(col).toHaveValue('1')
    expect(row).toHaveValue('2')
    fireEvent.change(col, { target: { value: '7' } })
    fireEvent.blur(col)
    expect(onPatch).toHaveBeenCalledWith({ x: 7 })
    fireEvent.change(row, { target: { value: '9.4' } })
    fireEvent.blur(row)
    expect(onPatch).toHaveBeenLastCalledWith({ y: 9 })
  })

  it('position: Snap to tiles off turns the tile into the pixel of its anchor', () => {
    const tile = setup(cmd('w', 'warp', { map: 'town', x: 3, y: 4 }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Snap to tiles' }))
    expect(tile.onPatch).toHaveBeenCalledWith({ x: 3 * 32 + 16, y: 5 * 32, free: true })
  })

  it('position: a free position shows pixels, and Snap to tiles on turns it into the tile that holds it', () => {
    const free = setup(cmd('w', 'warp', { map: 'town', x: 117, y: 141, free: true }))
    expect(screen.getByRole('checkbox', { name: 'Snap to tiles' })).not.toBeChecked()
    expect(screen.getByRole('spinbutton', { name: 'Pixel x' })).toHaveValue('117')
    expect(screen.getByRole('spinbutton', { name: 'Pixel y' })).toHaveValue('141')
    fireEvent.click(screen.getByRole('checkbox', { name: 'Snap to tiles' }))
    expect(free.onPatch).toHaveBeenCalledWith({ x: 3, y: 4, free: false })
  })

  it('sound: picked from the project\'s sounds; one that is gone is marked', () => {
    resetAudioProject({ loaded: true, sounds: ['sfx/ding', 'music/town'].map((id) => ({ id, files: [] })) })
    const sound = setup(cmd('p', 'playSound', { sound: 'sfx/gone' }))
    const button = within(field('Sound')).getByRole('button', { name: /gone/, expanded: false })
    expect(button).toHaveTextContent('Missing: sfx/gone')
    fireEvent.click(button)
    fireEvent.click(screen.getByRole('option', { name: /ding/ }))
    expect(sound.onPatch).toHaveBeenCalledWith({ sound: 'sfx/ding' })
    resetAudioProject()
  })

  it('item: single value', () => {
    const { onPatch } = setup(cmd('g', 'giveItem', { item: '', qty: 1 }))
    const i = within(field('Item')).getByRole('textbox')
    expect(i).toHaveAttribute('placeholder', expect.stringContaining('potion'))
    fireEvent.change(i, { target: { value: 'ether' } })
    fireEvent.blur(i)
    expect(onPatch).toHaveBeenCalledWith({ item: 'ether' })
  })

  it('item (multiple): add and remove list entries', () => {
    const { onPatch } = setup(cmd('o', 'openShop', { items: ['potion'] }))
    const input = screen.getByRole('textbox', { name: 'Items for sale: add' })
    fireEvent.change(input, { target: { value: 'ether' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onPatch).toHaveBeenCalledWith({ items: ['potion', 'ether'] })
    fireEvent.click(screen.getByRole('button', { name: 'Remove potion' }))
    expect(onPatch).toHaveBeenLastCalledWith({ items: [] })
    // duplicates and blanks are ignored
    fireEvent.change(input, { target: { value: 'potion' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onPatch).toHaveBeenCalledTimes(2)
  })

  it('route: embeds the route editor', () => {
    const { onPatch } = setup(cmd('m', 'moveRoute', { target: 'self', steps: [{ type: 'up' }], wait: true }))
    expect(screen.getByTestId('route-editor')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Add step: Move left' }))
    expect(onPatch).toHaveBeenCalledWith({ steps: [{ type: 'up' }, { type: 'left' }] })
  })

  it('choices: embeds the choices editor; removing an option just patches the list (its wire goes with it)', () => {
    const c = cmd('q', 'showChoices', {}, { opt1: [cmd('x', 'wait')], opt2: [] })
    const { onPatch } = setup(c)
    fireEvent.click(screen.getByRole('button', { name: 'Remove option 1' }))
    expect(onPatch).toHaveBeenCalledTimes(1) // no confirmation: removing an option deletes no nodes
    expect(onPatch.mock.calls[0][0]).toEqual({ options: [{ id: 'opt2', label: 'No' }] })
  })

  it('conditions: embeds the conditions builder', () => {
    const c = cmd('i', 'conditional', { conditions: [{ kind: 'switch', id: 'met', value: true }] })
    const { onPatch } = setup(c)
    chooseOption(screen.getByRole('combobox', { name: 'Condition 1 value' }), 'off')
    expect(onPatch).toHaveBeenCalledWith({ conditions: [{ kind: 'switch', id: 'met', value: false }] })
  })

  it('marks required fields and shows help text', () => {
    setup(cmd('t', 'showText'))
    expect(within(field('Text')).getByTitle('Required')).toBeInTheDocument()
    setup(cmd('s', 'setSwitch', { id: 'met' }))
    expect(screen.queryByText('On when checked.')).toBeNull()
    fireEvent.click(within(field('Value')).getByRole('button', { name: /^About / }))
    expect(screen.getByRole('tooltip')).toHaveTextContent('On when checked.')
  })

  it('commands without parameters and unknown commands say so', () => {
    const { unmount } = renderWithEnv(<ParamForm command={cmd('l', 'loop')} onPatch={() => {}} />)
    expect(screen.getByText('This command has no parameters.')).toBeInTheDocument()
    unmount()
    renderWithEnv(<ParamForm command={{ id: 'u', type: 'mystery', params: {} }} onPatch={() => {}} />)
    expect(screen.getByText(/Unknown command type “mystery”/)).toBeInTheDocument()
  })
})

describe('ParamForm: animation (clip) picker', () => {
  const clips = { 'objects/chest': [{ id: 'open', loop: false }, { id: 'idle', loop: true }], 'characters/hero': [{ id: 'wave', loop: false }] }
  const withClips = () => makeEnv({ characterClips: (id: string) => (clips as Record<string, { id: string; loop: boolean }[]>)[id], entityCharacters: { 'self-1': 'objects/chest', e2: 'characters/hero' } })

  it('Play Animation lists the animations of what the target shows and marks one-shot ones', () => {
    const { onPatch } = setup(cmd('p', 'playAnimation', { target: 'self', animation: '' }), withClips())
    const trigger = within(field('Animation')).getByRole('combobox')
    fireEvent.click(trigger)
    const list = within(document.body).getByRole('listbox')
    expect([...list.querySelectorAll('[role="option"]')].map((o) => o.textContent)).toEqual(['Choose an animation…', 'open (plays once)', 'idle', 'Other name…'])
    fireEvent.click(list.querySelector('[data-value="open"]') as HTMLElement)
    expect(onPatch).toHaveBeenCalledWith({ animation: 'open' })
  })

  it('follows the target: another entity offers its own sprite\'s animations', () => {
    setup(cmd('p', 'playAnimation', { target: { entity: 'e2' }, animation: '' }), withClips())
    fireEvent.click(within(field('Animation')).getByRole('combobox'))
    expect([...within(document.body).getByRole('listbox').querySelectorAll('[role="option"]')].map((o) => o.getAttribute('data-value'))).toEqual(['', 'wave', '__other__'])
  })

  it('Change Sprite offers the animations of the chosen sprite, none when the sprite is empty', () => {
    const { onPatch } = setup(cmd('c', 'changeSprite', { target: 'self', asset: 'characters/hero', animation: '' }), withClips())
    chooseOption(within(field('Animation')).getByRole('combobox'), 'wave')
    expect(onPatch).toHaveBeenCalledWith({ animation: 'wave' })
  })

  it('is a free text box when the sprite is not known (the player, no sprite lists)', () => {
    setup(cmd('p', 'playAnimation', { target: 'player', animation: 'cheer' }), withClips())
    expect(within(field('Animation')).queryByRole('combobox')).toBeNull()
    expect(within(field('Animation')).getByRole('textbox')).toHaveValue('cheer')
  })

  it('keeps a name the sprite does not list as text, with a way back to the list', () => {
    const { onPatch } = setup(cmd('p', 'playAnimation', { target: 'self', animation: 'slam' }), withClips())
    expect(within(field('Animation')).getByRole('textbox')).toHaveValue('slam')
    fireEvent.click(within(field('Animation')).getByRole('button', { name: 'Pick from the list' }))
    expect(onPatch).toHaveBeenCalledWith({ animation: '' })
  })

  it('"Other name…" switches the list to a text box', () => {
    setup(cmd('p', 'playAnimation', { target: 'self', animation: '' }), withClips())
    chooseOption(within(field('Animation')).getByRole('combobox'), '__other__')
    expect(within(field('Animation')).getByRole('textbox')).toBeInTheDocument()
  })
})

describe('ParamForm: lookProfile', () => {
  it('lists the library profiles by name and keeps a missing one visible', async () => {
    const { cleanLooksFile } = await import('../../../../../shared/look/schema')
    const { resetLookLibrary } = await import('@/lib/look/lookLibrary')
    const file = cleanLooksFile(null)
    file.profiles = [{ id: 'night', name: 'Night' }, { id: 'day', name: 'Day' }] as never
    resetLookLibrary({ loaded: true, file })
    const { onPatch } = setup(cmd('l', 'setLookProfile', { profile: 'gone', ms: 0, wait: false }))
    const trigger = within(field('Profile')).getByRole('combobox')
    expect(trigger).toHaveTextContent('(missing) gone')
    chooseOption(trigger, 'night')
    expect(onPatch).toHaveBeenCalledWith({ profile: 'night' })
    resetLookLibrary()
  })
})

describe('ParamForm: inputAction (On Input)', () => {
  it('lists the actions of the Input Map with their keys, custom ones too, and keeps a missing one visible', async () => {
    const { noteGameSettings } = await import('@/lib/gameView')
    const { defaultGameSettings, normalizeGameSettings } = await import('../../../../../shared/gameSettings')
    noteGameSettings(normalizeGameSettings({ controls: { actions: [{ name: 'jump', keys: ['J', ' '] }] } }))
    const { onPatch } = setup(cmd('i', 'onInput', { input: 'dash', blocks: true }))
    const trigger = within(field('Action')).getByRole('combobox')
    expect(trigger).toHaveTextContent('(missing) dash')
    fireEvent.click(trigger)
    expect(within(document.body).getByRole('listbox')).toHaveTextContent('Jump (J / Space)')
    fireEvent.click(trigger)
    chooseOption(trigger, 'jump')
    expect(onPatch).toHaveBeenCalledWith({ input: 'jump' })
    noteGameSettings(defaultGameSettings())
  })
})


describe('ParamForm: a value from a variable or the signal (E1)', () => {
  const openSources = (label: string) => fireEvent.pointerDown(screen.getByRole('button', { name: `${label}: value from` }), { button: 0, ctrlKey: false })

  it('a field of one plain value takes it from a variable: the picker replaces the control', async () => {
    const { onPatch } = setup(cmd('w', 'wait', { ms: 500 }))
    openSources('Duration')
    fireEvent.click(await screen.findByRole('menuitem', { name: /^A variable/ }))
    expect(onPatch).toHaveBeenCalledWith({ ms: { $var: { scope: 'node', type: 'number', name: '' } } })
    cleanup()
    setup(cmd('w', 'wait', { ms: { $var: { scope: 'game', type: 'number', name: 'v1' } } }))
    expect(within(field('Duration')).getByTestId('var-ref-picker')).toBeInTheDocument()
    expect(within(field('Duration')).queryByRole('spinbutton')).toBeNull()
    expect(screen.getByRole('button', { name: 'Duration: value from' })).toHaveAttribute('data-source', 'var')
  })

  it("the signal's data: a data field name, cleaned; back to a value gives the default", async () => {
    const { onPatch } = setup(cmd('w', 'wait', { ms: { $signal: 'delay' } }))
    const input = within(field('Duration')).getByRole('combobox', { name: 'Duration: data field' })
    expect(input).toHaveValue('delay')
    fireEvent.change(input, { target: { value: ' at . ms ' } })
    fireEvent.blur(input)
    expect(onPatch).toHaveBeenLastCalledWith({ ms: { $signal: 'at.ms' } })
    openSources('Duration')
    fireEvent.click(await screen.findByRole('menuitem', { name: /^A value/ }))
    expect(onPatch).toHaveBeenLastCalledWith({ ms: COMMAND_CATALOG.wait.defaultParams.ms })
  })

  it('booleans, Call Script values and targets (phase 5) offer it too; lists and event nodes do not', () => {
    setup(cmd('t', 'showText', { speaker: '', text: 'hi' }))
    expect(screen.getByRole('button', { name: 'Text: value from' })).toBeInTheDocument()
    cleanup()
    setup(cmd('c', 'showChoices'))
    expect(screen.queryByRole('button', { name: 'Options: value from' })).toBeNull()
    cleanup()
    setup(cmd('f', 'setFacing', { target: 'self', facing: 'up' }))
    expect(screen.getByRole('button', { name: 'Target: value from' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Direction: value from' })).toBeInTheDocument()
    cleanup()
    setup(cmd('o', 'onTimer', { ms: 1000 }))
    expect(screen.queryByRole('button', { name: /: value from$/ })).toBeNull()
  })
})
