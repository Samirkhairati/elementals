import { describe, expect, it } from 'vitest'
import { editEcho, editSoundscape, hasOwnSoundscape, levelSoundSummary } from './levelSound'

describe('the sound of a level', () => {
  it('Default gets music, silence, or nothing again', () => {
    expect(editSoundscape(undefined, null, { music: 'music/town' })).toEqual({ music: 'music/town' })
    expect(editSoundscape({ music: 'music/town', ambience: 'a/wind' }, null, { music: '' })).toEqual({ music: '', ambience: 'a/wind' })
    expect(editSoundscape({ music: 'music/town' }, null, { music: null })).toBeUndefined()
  })

  it('a time profile has its own, and none when it is taken back', () => {
    const night = editSoundscape({ music: 'music/town' }, 'night', { music: 'music/night' })
    expect(night).toEqual({ music: 'music/town', profiles: { night: { music: 'music/night' } } })
    expect(hasOwnSoundscape(night, 'night')).toBe(true)
    expect(hasOwnSoundscape(night, 'rain')).toBe(false)
    expect(editSoundscape(night, 'night', { music: null })).toEqual({ music: 'music/town' })
  })

  it('an echo keeps its amount; None takes it away', () => {
    const cave = editEcho({ music: 'm' }, 'cave')
    expect(cave).toEqual({ music: 'm', echo: 'cave', echoAmount: 0.5 })
    expect(editEcho(editEcho(cave, 'cave', 0.8), 'hall')).toEqual({ music: 'm', echo: 'hall', echoAmount: 0.8 })
    expect(editEcho(cave, 'none')).toEqual({ music: 'm' })
  })

  it('says what it is in one line', () => {
    expect(levelSoundSummary(undefined, null)).toBe('nothing of its own')
    const audio = { music: 'music/town', ambience: 'ambience/wind', echo: 'hall' as const, profiles: { night: { music: '' } } }
    expect(levelSoundSummary(audio, null)).toBe('town, wind, hall echo')
    expect(levelSoundSummary(audio, 'night')).toBe('no music, wind, hall echo')
  })
})
