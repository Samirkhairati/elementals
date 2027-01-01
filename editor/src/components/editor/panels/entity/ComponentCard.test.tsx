import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { createDefaultComponent } from '../../../../../../shared/engine/components'
import type { PropBag } from '@/types/editor'
import { resetAudioProject } from '@/lib/audioProject'
import { openByDefaultInTests } from '@/lib/openState'
import { ComponentCard, componentSummary } from './ComponentCard'

const bag = (type: 'Sound' | 'SoundZone', props = {}) => createDefaultComponent(type, props) as unknown as PropBag

afterEach(() => resetAudioProject())

describe('the cards of a Sound and a Sound Zone', () => {
  it('say what they are when closed', () => {
    expect(componentSummary('Sound', bag('Sound'))).toBe('no sound')
    expect(componentSummary('Sound', bag('Sound', { sound: 'world/campfire', outer: 6 }))).toBe('campfire, 6 tiles')
    expect(componentSummary('SoundZone', bag('SoundZone', { echo: 'hall', muffle: 0.5, music: 'music/shop' }))).toBe('hall, muffled, shop')
    expect(componentSummary('SoundZone', bag('SoundZone', { echo: 'none' }))).toBe('nothing yet')
  })

  it('a Sound is picked from the sounds of the project; a pause only shows when it plays again and again', () => {
    openByDefaultInTests()
    resetAudioProject({ loaded: true, sounds: [{ id: 'world/campfire', files: [] }] })
    const onUpdateProp = vi.fn()
    const card = (mode: string) => <ComponentCard type="Sound" props={bag('Sound', { mode })} onUpdateProp={onUpdateProp} onRemove={() => {}} />
    const { rerender } = render(card('loop'))
    expect(screen.queryByLabelText('Pause')).toBeNull()
    rerender(card('repeat'))
    expect(screen.getByLabelText('Pause')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /^Sound: / }))
    fireEvent.click(screen.getByRole('option', { name: /campfire/ }))
    expect(onUpdateProp).toHaveBeenCalledWith('sound', 'world/campfire')
  })
})
