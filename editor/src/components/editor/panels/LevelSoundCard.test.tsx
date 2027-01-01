import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { openByDefaultInTests } from '@/lib/openState'
import { cleanLooksFile } from '../../../../../shared/look/schema'
import { resetAudioProject } from '@/lib/audioProject'
import { resetLookLibrary } from '@/lib/look/lookLibrary'
import { setLookView } from '@/lib/look/lookView'
import { LevelSoundCard } from './LevelSoundCard'

beforeEach(() => {
  openByDefaultInTests()
  resetAudioProject({ loaded: true, sounds: ['music/town', 'music/night', 'ambience/wind'].map((id) => ({ id, files: [] })) })
  resetLookLibrary({ loaded: true, file: cleanLooksFile({ profiles: [{ id: 'night', name: 'Night', begins: null }] }) })
  setLookView({ profile: null })
})

const pick = (field: string, option: RegExp) => {
  fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${field}: `) }))
  fireEvent.click(screen.getByRole('option', { name: option }))
}

describe('LevelSoundCard', () => {
  it('picks the music of the map, silence, or nothing', () => {
    const onChange = vi.fn()
    const { rerender } = render(<LevelSoundCard audio={undefined} onChange={onChange} />)
    pick('Music', /town/)
    expect(onChange).toHaveBeenLastCalledWith({ music: 'music/town' })
    pick('Music', /Silence/)
    expect(onChange).toHaveBeenLastCalledWith({ music: '' })
    rerender(<LevelSoundCard audio={{ music: 'music/town' }} onChange={onChange} />)
    pick('Music', /Goes on as before/)
    expect(onChange).toHaveBeenLastCalledWith(undefined)
  })

  it('in a time profile the change belongs to it; the arrow takes it back', () => {
    const onChange = vi.fn()
    setLookView({ profile: 'night' })
    const { rerender } = render(<LevelSoundCard audio={{ music: 'music/town' }} onChange={onChange} />)
    expect(screen.getByText('As in Default (town)')).toBeInTheDocument()
    pick('Music', /night/)
    const night = { music: 'music/town', profiles: { night: { music: 'music/night' } } }
    expect(onChange).toHaveBeenLastCalledWith(night)
    rerender(<LevelSoundCard audio={night} onChange={onChange} />)
    fireEvent.click(screen.getByTitle('The same as in Default again'))
    expect(onChange).toHaveBeenLastCalledWith({ music: 'music/town' })
  })
})
