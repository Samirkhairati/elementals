import React from 'react'
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { NodePalette, paletteEntries } from './NodePalette'
import { getPluginProjectState } from '@/plugins/pluginProject'

// The test-only plugin stands in for one that has every extension point (shared/plugins/testing).
vi.mock('../../../../../shared/plugins/installed', () => import('../../../../../shared/plugins/testing/installed'))

function setup() {
  const onPick = vi.fn()
  render(<NodePalette x={0} y={0} onPick={onPick} onClose={vi.fn()} />)
  return { onPick, nav: screen.getByRole('navigation', { name: 'Categories' }), list: screen.getByRole('listbox', { name: 'Nodes' }) }
}

describe('NodePalette categories', () => {
  it('lists every category of the one list on the left, the first one in view', () => {
    const { nav } = setup()
    // what the project enables (an off plugin's category is not listed)
    const groups = [...new Set(paletteEntries(getPluginProjectState().project.enabled).map((e) => e.group))]
    expect(within(nav).getAllByRole('button').map((b) => b.textContent)).toEqual(groups)
    expect(within(nav).getByRole('button', { current: true })).toHaveTextContent(groups[0])
  })

  it('a category click highlights it and its first node, so Enter adds that node', () => {
    const { nav, onPick } = setup()
    const flow = paletteEntries().find((e) => e.group === 'Flow')!
    fireEvent.click(within(nav).getByRole('button', { name: 'Flow' }))
    expect(within(nav).getByRole('button', { current: true })).toHaveTextContent('Flow')
    expect(screen.getByRole('option', { selected: true })).toHaveTextContent(flow.label)
    fireEvent.keyDown(screen.getByRole('textbox', { name: 'Search nodes' }), { key: 'Enter' })
    expect(onPick).toHaveBeenCalledWith(flow.type)
  })

  it('searching keeps only the categories that still have a match', () => {
    const { nav } = setup()
    fireEvent.change(screen.getByRole('textbox', { name: 'Search nodes' }), { target: { value: 'set variable' } })
    const shown = within(nav).getAllByRole('button').map((b) => b.textContent)
    expect(shown.length).toBeGreaterThan(0)
    expect(shown.length).toBeLessThan(paletteEntries().length)
    expect(shown).toContain(paletteEntries().find((e) => e.type === 'setVar')!.group)
  })

  it('a search starts on the node named so, not on one that only mentions the words', () => {
    const { onPick } = setup()
    const search = screen.getByRole('textbox', { name: 'Search nodes' })
    fireEvent.change(search, { target: { value: 'show dia' } })
    fireEvent.keyDown(search, { key: 'Enter' })
    expect(onPick).toHaveBeenCalledWith('showDialogue')
  })

  it('the plugins come last, below a Plugins divider, each in one section of its own with its event nodes first', () => {
    const entries = paletteEntries()
    const firstPlugin = entries.findIndex((e) => e.plugin)
    expect(firstPlugin).toBeGreaterThan(0)
    expect(entries.slice(firstPlugin).every((e) => e.plugin)).toBe(true)
    const testing = entries.filter((e) => e.plugin === 'testing')
    expect(new Set(testing.map((e) => e.group))).toEqual(new Set(['Testing']))
    expect(testing.map((e) => e.type).slice(0, 2)).toEqual(['testing.onStart', 'testing.onStop'])
    expect(testing.map((e) => e.type)).toContain('testing.setOn')
    // all of a plugin's entries stand together
    const groups = entries.map((e) => e.group)
    for (const g of new Set(groups)) expect(groups.lastIndexOf(g) - groups.indexOf(g) + 1).toBe(groups.filter((x) => x === g).length)
    const { nav } = setup()
    expect(within(nav).getByRole('separator', { name: 'Plugins' })).toBeInTheDocument()
  })

  it('offers no duplicates or commands planned for a plugin (they still run where used)', () => {
    const types = paletteEntries().map((e) => e.type)
    for (const t of ['emit', 'runScript', 'tintScreen', 'setWeather', 'openShop', 'startQuest', 'completeQuest', 'loop', 'exitEvent']) expect(types).not.toContain(t)
    expect(new Set(types).size).toBe(types.length)
    expect(types).toEqual(expect.arrayContaining(['emitSignal', 'callScript', 'setLookProfile', 'end', 'junction']))
  })
})
