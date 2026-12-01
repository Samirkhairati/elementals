import React from 'react'
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { VariablesCard } from './VariablesCard'
import { pickOption } from '@/test/helpers'

describe('VariablesCard', () => {
  it('a node adds as many self switches as it wants, each a new on/off variable with a free name (no A-D)', () => {
    const onChange = vi.fn()
    const { rerender } = render(<VariablesCard scope="node" vars={undefined} entities={[]} onChange={onChange} />)
    fireEvent.click(screen.getByRole('button', { name: /Self switch/ }))
    expect(onChange).toHaveBeenLastCalledWith([{ name: 'switch', type: 'bool', initial: false }])
    const vars = [
      { name: 'switch', type: 'bool' as const, initial: false },
      { name: 'switch2', type: 'bool' as const, initial: false },
    ]
    rerender(<VariablesCard scope="node" vars={vars} entities={[]} onChange={onChange} />)
    fireEvent.click(screen.getByRole('button', { name: /Self switch/ }))
    expect(onChange).toHaveBeenLastCalledWith([...vars, { name: 'switch3', type: 'bool', initial: false }])
  })

  it('an enum variable lists its values, comma-separated, and starts at one of them', () => {
    const onChange = vi.fn()
    const vars = [{ name: 'mood', type: 'number' as const, initial: 0 }]
    const { rerender } = render(<VariablesCard scope="node" vars={vars} entities={[]} onChange={onChange} />)
    pickOption('mood type', 'enum')
    expect(onChange).toHaveBeenLastCalledWith([{ name: 'mood', type: 'enum', options: [], initial: '' }])
    rerender(<VariablesCard scope="node" vars={[{ name: 'mood', type: 'enum', options: [], initial: '' }]} entities={[]} onChange={onChange} />)
    const values = screen.getByRole('textbox', { name: 'mood values' })
    fireEvent.change(values, { target: { value: 'calm, angry , , calm' } })
    fireEvent.blur(values)
    expect(onChange).toHaveBeenLastCalledWith([{ name: 'mood', type: 'enum', options: ['calm', 'angry'], initial: 'calm' }])
    rerender(<VariablesCard scope="node" vars={[{ name: 'mood', type: 'enum', options: ['calm', 'angry'], initial: 'calm' }]} entities={[]} onChange={onChange} />)
    pickOption('mood initial value', 'angry')
    expect(onChange).toHaveBeenLastCalledWith([{ name: 'mood', type: 'enum', options: ['calm', 'angry'], initial: 'angry' }])
  })
})
