import { describe, expect, it } from 'vitest'
import { cleanAudioFile, cleanFootsteps, cleanMapAudio, cleanSoundDef, footstepSounds, isAudioFile, isValidSoundId, readAudioManifest, renameSound, soundDefPatch, soundIdOf, soundscapeIn } from '../../../shared/audio'

describe('sound ids', () => {
  it('are the path without the extension', () => {
    expect(soundIdOf('sfx/door.ogg')).toBe('sfx/door')
    expect(soundIdOf('a.b/door.v2.mp3')).toBe('a.b/door.v2')
    expect(['sfx/door', 'Boss theme', 'a.b'].every(isValidSoundId)).toBe(true)
    expect(['', '/a', 'a/', '../a', 'a//b', '.hidden', 'a.', 5].some(isValidSoundId)).toBe(false)
    expect([isAudioFile('x.OGG'), isAudioFile('x.png'), isAudioFile('ogg')]).toEqual([true, false, false])
  })
})

describe('cleanSoundDef', () => {
  it('knows music and ambience by their folder: they loop, a jingle does not', () => {
    expect(cleanSoundDef('music/town', undefined)).toMatchObject({ group: 'music', loop: true })
    expect(cleanSoundDef('ambience/wind', null)).toMatchObject({ group: 'ambience', loop: true })
    expect(cleanSoundDef('jingles/item', {})).toMatchObject({ group: 'music', loop: false })
    expect(cleanSoundDef('cries/one', {})).toMatchObject({ group: 'voices', loop: false })
    expect(cleanSoundDef('music', {})).toMatchObject({ group: 'sounds', loop: false })
  })
  it('keeps every value in its range, and an end before the start is no end', () => {
    expect(cleanSoundDef('a', { group: 'x', volume: 9, pitchVary: -1, limit: 99.4, loopStart: 5, loopEnd: 3 })).toEqual({ group: 'sounds', volume: 2, loop: false, loopStart: 5, loopEnd: 0, pitchVary: 0, limit: 16 })
  })
  it('stores what differs only', () => {
    expect(soundDefPatch('music/town', cleanSoundDef('music/town', { volume: 0.5, loop: true }))).toEqual({ volume: 0.5 })
  })
})

describe('cleanAudioFile and renameSound', () => {
  const file = cleanAudioFile({ sounds: { 'sfx/b': { volume: 0.5 }, 'sfx/a': { volume: 1 }, '../x': { volume: 2 } }, footsteps: { kinds: { grass: ['sfx/b', 'sfx/b', 3], ' ': ['sfx/b'] }, other: ['sfx/b'] } })
  it('leaves out defaults, bad ids and doubles, and is stable', () => {
    expect(file).toEqual({ version: 1, sounds: { 'sfx/b': { volume: 0.5 } }, footsteps: { kinds: { grass: ['sfx/b'] }, other: ['sfx/b'] } })
    expect(cleanAudioFile(file)).toEqual(file)
    expect(cleanAudioFile('broken')).toEqual({ version: 1, sounds: {}, footsteps: { kinds: {}, other: [] } })
  })
  it('renames a sound everywhere and keeps how it sounded', () => {
    const moved = renameSound(file, 'sfx/b', 'music/b')
    expect(cleanSoundDef('music/b', moved.sounds['music/b'])).toEqual(cleanSoundDef('sfx/b', { volume: 0.5 }))
    expect(moved.footsteps).toEqual({ kinds: { grass: ['music/b'] }, other: ['music/b'] })
  })
  it('takes a deleted one out', () => {
    expect(renameSound(file, 'sfx/b', null)).toEqual({ version: 1, sounds: {}, footsteps: { kinds: { grass: [] }, other: [] } })
  })
})

describe('footstepSounds', () => {
  const steps = cleanFootsteps({ kinds: { Grass: ['g'], snow: [] }, other: ['o'] })
  it('goes by the kind of ground, whatever its case; a listed kind without sounds is silent', () => {
    expect([footstepSounds(steps, 'grass'), footstepSounds(steps, 'snow'), footstepSounds(steps, 'lava'), footstepSounds(steps, '')]).toEqual([['g'], [], ['o'], ['o']])
  })
})

describe('a map', () => {
  it('says nothing, silence or a sound, also per time profile', () => {
    expect(cleanMapAudio({ music: 3, profiles: { night: {}, '': { music: 'a' } }, echo: 'none' })).toBeUndefined()
    const audio = cleanMapAudio({ music: 'music/day', ambience: '', echo: 'cave', profiles: { night: { music: 'music/night' }, rain: { ambience: 'ambience/rain' } } })
    expect(audio).toMatchObject({ echo: 'cave', echoAmount: 0.5 })
    expect(soundscapeIn(audio, null)).toEqual({ music: 'music/day', ambience: '' })
    expect(soundscapeIn(audio, 'night')).toEqual({ music: 'music/night', ambience: '' })
    expect(soundscapeIn(audio, 'rain')).toEqual({ music: 'music/day', ambience: 'ambience/rain' })
    expect(soundscapeIn(undefined, 'rain')).toEqual({})
  })
})

describe('readAudioManifest', () => {
  it('leaves out what the game could not play', () => {
    const m = readAudioManifest({ sounds: [{ id: 'a', files: ['audio/a.ogg'], bytes: 3, volume: 0.2 }, { id: 'a', files: ['audio/a2.ogg'] }, { id: 'b', files: [] }, 7] })
    expect(m.sounds.map((s) => [s.id, s.volume, s.bytes])).toEqual([['a', 0.2, 3]])
    expect(readAudioManifest(undefined).sounds).toEqual([])
  })
})
