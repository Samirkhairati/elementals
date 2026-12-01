import React from 'react'
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { NodePalette, paletteEntries } from './NodePalette'
import { getPluginProjectState } from '@/plugins/pluginProject'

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
})
