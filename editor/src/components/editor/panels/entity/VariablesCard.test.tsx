import React from 'react'
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { VariablesCard } from './VariablesCard'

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
})
