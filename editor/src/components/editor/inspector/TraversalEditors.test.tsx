import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import type { PropBag } from '@/types/editor'
import { DEFAULT_BRIDGE, DEFAULT_CLIMB_WALL } from '../../../../../shared/engine/traversal'
import { EventEnvProvider } from '../events/eventEnv'
import { makeEnv } from '../events/eventTestUtils'
import { BridgeCardBody, ClimbWallCardBody } from './TraversalEditors'

describe('the card of a climbable wall', () => {
  const setup = (over: PropBag = {}) => {
    const onChange = vi.fn()
    render(
      <EventEnvProvider value={makeEnv()}>
        <ClimbWallCardBody entityId="w" value={{ ...DEFAULT_CLIMB_WALL, ...over }} onChange={onChange} />
      </EventEnvProvider>,
    )
    return onChange
  }

  it('sets the way and how a climb starts', () => {
    const onChange = setup()
    fireEvent.click(within(screen.getByRole('radiogroup', { name: 'Climb' })).getByRole('radio', { name: 'Up' }))
    expect(onChange).toHaveBeenCalledWith('way', 'up')
    fireEvent.click(screen.getByRole('radio', { name: 'Press action' }))
    expect(onChange).toHaveBeenCalledWith('start', 'action')
  })

  it('asks what to say only when it needs a switch', () => {
    setup()
    expect(screen.queryByLabelText('Otherwise say')).toBeNull()
  })

  it('has the text once a switch is picked', () => {
    setup({ needs: 'gear' })
    expect(screen.getByLabelText('Otherwise say')).toBeInTheDocument()
  })
})

describe('the card of a bridge', () => {
  const setup = (over: PropBag = {}, empty = false) => {
    const onChange = vi.fn()
    const onChangeMany = vi.fn()
    render(<BridgeCardBody value={{ ...DEFAULT_BRIDGE, ...over }} onChange={onChange} onChangeMany={onChangeMany} empty={empty} />)
    return { onChange, onChangeMany }
  }

  it('Runs fills the four edges in one step', () => {
    const { onChangeMany } = setup()
    expect(screen.getByRole('radio', { name: 'Left to right' })).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(screen.getByRole('radio', { name: 'Up and down' }))
    expect(onChangeMany).toHaveBeenCalledWith({ left: 'rail', right: 'rail', top: 'end', bottom: 'end' })
  })

  it('an edge is set on its own; then the bridge may run neither way', () => {
    const { onChange } = setup({ left: 'rail' })
    expect(screen.getByRole('radio', { name: 'Left to right' })).toHaveAttribute('aria-checked', 'false')
    fireEvent.click(within(screen.getByRole('radiogroup', { name: 'Top edge' })).getByRole('radio', { name: 'Drop' }))
    expect(onChange).toHaveBeenCalledWith('top', 'drop')
  })

  it('says so while there is no art of the deck inside', () => {
    setup({}, true)
    expect(screen.getByText(/No art inside yet/)).toBeInTheDocument()
  })
})
