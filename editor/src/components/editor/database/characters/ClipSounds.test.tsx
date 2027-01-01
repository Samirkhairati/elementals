import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import type { ClipDef } from '../../../../../../shared/engine/characters'
import { ClipSounds, clipLength } from './ClipSounds'

const clip = (over: Partial<ClipDef> = {}): ClipDef => ({ sheet: 's', fps: 8, loop: false, directional: false, frames: [4, 5, 6], ...over })

describe('ClipSounds', () => {
  it('counts the frames of the longest direction', () => {
    expect(clipLength(clip())).toBe(3)
    expect(clipLength(clip({ directional: true, byFacing: { down: [0], left: [1, 2, 3, 4] } }))).toBe(4)
  })

  it('adds a sound at the first frame and removes the last one with the whole field', () => {
    const onChange = vi.fn()
    const { rerender } = render(<ClipSounds clip={clip()} onChange={onChange} />)
    fireEvent.click(screen.getByRole('button', { name: /Add a sound/ }))
    expect(onChange).toHaveBeenCalledWith([{ frame: 0, sound: '' }])
    rerender(<ClipSounds clip={clip({ sounds: [{ frame: 0, sound: 'sfx/swing' }] })} onChange={onChange} />)
    fireEvent.click(screen.getByRole('button', { name: 'Remove sound 1' }))
    expect(onChange).toHaveBeenLastCalledWith(undefined)
  })

  it('shows frames from 1, stores them from 0, and leaves a volume of 100% out', () => {
    const onChange = vi.fn()
    render(<ClipSounds clip={clip({ sounds: [{ frame: 1, sound: 'sfx/swing', volume: 0.5 }] })} onChange={onChange} />)
    const type = (name: string, value: string) => {
      const field = screen.getByLabelText(name)
      fireEvent.change(field, { target: { value } })
      fireEvent.keyDown(field, { key: 'Enter' })
    }
    expect(screen.getByLabelText('Frame of sound 1')).toHaveValue('2')
    type('Frame of sound 1', '3')
    expect(onChange).toHaveBeenLastCalledWith([{ frame: 2, sound: 'sfx/swing', volume: 0.5 }])
    type('Volume of sound 1', '100')
    expect(onChange).toHaveBeenLastCalledWith([{ frame: 1, sound: 'sfx/swing' }])
  })

  it('says when a sound is past the last frame', () => {
    render(<ClipSounds clip={clip({ sounds: [{ frame: 5, sound: 'sfx/swing' }] })} onChange={() => {}} />)
    expect(screen.getByText(/Never heard: the animation has 3 frames/)).toBeInTheDocument()
  })
})
