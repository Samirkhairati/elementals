import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { installElectronAPI, uninstallElectronAPI } from '@/test/helpers'
import { flushAudioProject, followSounds, getAudioProject, knownSoundIds, loadAudioProject, resetAudioProject, setFootsteps, setSoundDef, soundDefIn, soundsOfFiles } from './audioProject'
import { flushHolders, registerFileHolder, reloadHolders } from './fileHolders'

const file = (id: string, ext = 'ogg') => ({ id, ext, bytes: 10, mtimeMs: 1 })
const save = vi.fn(async (settings: unknown) => ({ success: true, settings }))
const list = vi.fn(async () => ({ success: true, files: [file('sfx/door', 'mp3'), file('music/town'), file('sfx/door')], folders: ['music', 'sfx'], settings: { sounds: { 'sfx/door': { volume: 0.5 } } }, warnings: [] }))

beforeEach(() => {
  save.mockClear()
  resetAudioProject()
  installElectronAPI({ getAudio: list, saveAudioSettings: save } as never)
})
afterEach(async () => {
  await flushAudioProject()
  uninstallElectronAPI()
})

describe('the sounds of the project', () => {
  it('groups the files of a sound, the best format first', () => {
    expect(soundsOfFiles([file('b'), file('a', 'mp3'), file('a')]).map((s) => [s.id, s.files.map((f) => f.ext)])).toEqual([['a', ['ogg', 'mp3']], ['b', ['ogg']]])
  })

  it('loads, and knows no sounds until then', async () => {
    expect(knownSoundIds(getAudioProject())).toBeUndefined()
    await loadAudioProject()
    const p = getAudioProject()
    expect(knownSoundIds(p)).toEqual(['music/town', 'sfx/door'])
    expect(knownSoundIds(p)).toBe(knownSoundIds(p))
    expect(soundDefIn(p, 'sfx/door')).toMatchObject({ group: 'sounds', volume: 0.5, loop: false })
    expect(soundDefIn(p, 'music/town')).toMatchObject({ group: 'music', loop: true })
  })

  it('saves only what differs from the defaults, once for many edits', async () => {
    await loadAudioProject()
    setSoundDef('music/town', { loopStart: 2 })
    setSoundDef('music/town', { loopStart: 4 })
    setSoundDef('sfx/door', { volume: 1 })
    setFootsteps({ kinds: { grass: ['sfx/door'] }, other: [] })
    await flushAudioProject()
    expect(save).toHaveBeenCalledTimes(1)
    expect(save).toHaveBeenCalledWith({ version: 1, sounds: { 'music/town': { loopStart: 4 } }, footsteps: { kinds: { grass: ['sfx/door'] }, other: [] } })
  })

  it('writes an edit before it reads the list again', async () => {
    await loadAudioProject()
    setSoundDef('sfx/door', { volume: 0.2 })
    await loadAudioProject(true)
    expect(save).toHaveBeenCalledTimes(1)
  })

  it('takes settings and footsteps along with a rename, and out with a delete', async () => {
    await loadAudioProject()
    setFootsteps({ kinds: {}, other: ['sfx/door'] })
    await followSounds([{ from: 'sfx/door', to: 'doors/open' }])
    expect(getAudioProject().file).toMatchObject({ sounds: { 'doors/open': { volume: 0.5 } }, footsteps: { other: ['doors/open'] } })
    await followSounds([{ from: 'doors/open', to: null }])
    expect(getAudioProject().file).toEqual({ version: 1, sounds: {}, footsteps: { kinds: {}, other: [] } })
  })

  it('says why it could not be read', async () => {
    list.mockResolvedValueOnce({ success: false, error: 'broken' } as never)
    await loadAudioProject()
    expect(getAudioProject()).toMatchObject({ loaded: true, error: 'broken' })
    expect(knownSoundIds(getAudioProject())).toBeUndefined()
  })
})

describe('file holders', () => {
  it('flushes and reloads the views that hold a file, until they are gone', async () => {
    const holder = { flush: vi.fn(async () => {}), reload: vi.fn(async () => {}) }
    const release = registerFileHolder('common-events', holder)
    await flushHolders('common-events')
    await reloadHolders('common-events')
    await reloadHolders('game-settings')
    release()
    await reloadHolders('common-events')
    expect(holder.flush).toHaveBeenCalledTimes(1)
    expect(holder.reload).toHaveBeenCalledTimes(1)
  })
})
