// Hearing a sound in the editor: one audio context, one sound at a time, decoded once and kept. It plays with the sound's own
// volume and loop points (the game's mixer does the same over data/audio.json), so what is heard here is what the game plays
// with every volume at full. Also the peaks of the waveform (Database › Audio).

import { useSyncExternalStore } from 'react'
import type { SoundDef } from '../../../shared/audio'
import { getAudioProject, soundDefIn } from '@/lib/audioProject'

export interface PreviewState {
  /** The sound that plays (or is being loaded), null = none. */
  id: string | null
  loading: boolean
  /** Why the last one could not be played. */
  error: { id: string; text: string } | null
}

let state: PreviewState = { id: null, loading: false, error: null }
const listeners = new Set<() => void>()
const set = (next: PreviewState) => {
  state = next
  for (const l of listeners) l()
}
export const getPreview = (): PreviewState => state
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}
export const useSoundPreview = (): PreviewState => useSyncExternalStore(subscribe, getPreview)

let ctx: AudioContext | null = null
function context(): AudioContext {
  if (!ctx) {
    if (typeof AudioContext === 'undefined') throw new Error('This browser cannot play sounds')
    ctx = new AudioContext()
  }
  return ctx
}

/** Decoded sounds, the last used last: a music track is tens of megabytes decoded, so only a few are kept. */
const decoded = new Map<string, Promise<AudioBuffer>>()
const KEPT = 12

/** The sound's samples; read again when its file changed. */
export function loadSoundBuffer(id: string): Promise<AudioBuffer> {
  const file = getAudioProject().sounds.find((s) => s.id === id)?.files[0]
  const key = `${id}.${file?.ext ?? ''}@${file?.mtimeMs ?? 0}`
  let buffer = decoded.get(key)
  decoded.delete(key)
  buffer ??= (async () => {
    if (!file) throw new Error(`There is no sound “${id}”`)
    const r = await window.electronAPI?.readAudio(id, file.ext)
    if (!r?.success) throw new Error(r?.error ?? 'The editor API is not available')
    const bytes = Uint8Array.from(atob(r.base64), (c) => c.charCodeAt(0))
    return context().decodeAudioData(bytes.buffer)
  })()
  decoded.set(key, buffer)
  buffer.catch(() => decoded.delete(key))
  for (const old of [...decoded.keys()].slice(0, Math.max(0, decoded.size - KEPT))) decoded.delete(old)
  return buffer
}

interface Playing {
  source: AudioBufferSourceNode
  gain: GainNode
  /** Context time at which second 0 of the file would have played. */
  startedAt: number
  def: SoundDef
  length: number
}
let playing: Playing | null = null
let turn = 0

function silence(): void {
  const p = playing
  playing = null
  if (!p) return
  p.source.onended = null
  // A short fade instead of a click.
  p.gain.gain.setTargetAtTime(0, context().currentTime, 0.01)
  p.source.stop(context().currentTime + 0.06)
}

export function stopPreview(): void {
  turn++
  silence()
  if (state.id !== null) set({ ...state, id: null, loading: false })
}

const loopEndOf = (def: SoundDef, length: number): number => (def.loopEnd > def.loopStart ? Math.min(def.loopEnd, length) : length)

/** Plays a sound from `from` seconds, instead of what plays now. */
export async function playPreview(id: string, from = 0): Promise<void> {
  const mine = ++turn
  silence()
  set({ id, loading: true, error: null })
  try {
    const buffer = await loadSoundBuffer(id)
    const audio = context()
    if (audio.state === 'suspended') await audio.resume()
    if (mine !== turn) return
    const def = soundDefIn(getAudioProject(), id)
    const source = audio.createBufferSource()
    source.buffer = buffer
    const gain = audio.createGain()
    gain.gain.value = def.volume
    source.connect(gain).connect(audio.destination)
    playing = { source, gain, startedAt: audio.currentTime - from, def, length: buffer.duration }
    applyLoop(playing)
    source.onended = () => {
      if (mine !== turn) return
      playing = null
      set({ ...state, id: null, loading: false })
    }
    source.start(0, Math.min(from, buffer.duration))
    set({ id, loading: false, error: null })
  } catch (e) {
    if (mine === turn) set({ id: null, loading: false, error: { id, text: e instanceof Error && e.message ? e.message : 'It could not be played' } })
  }
}

export const togglePreview = (id: string): void => (state.id === id ? stopPreview() : void playPreview(id))

function applyLoop(p: Playing): void {
  p.source.loop = p.def.loop
  p.source.loopStart = p.def.loop ? p.def.loopStart : 0
  p.source.loopEnd = p.def.loop ? loopEndOf(p.def, p.length) : 0
}

/** The sound that plays takes a changed volume or loop at once. */
export function updatePreview(id: string, def: SoundDef): void {
  if (!playing || state.id !== id) return
  const at = previewPosition() ?? 0
  playing.def = def
  playing.startedAt = context().currentTime - at
  playing.gain.gain.setTargetAtTime(def.volume, context().currentTime, 0.02)
  applyLoop(playing)
}

/** Where in a looping (or plain) sound it is after `elapsed` seconds. */
export function positionAfter(elapsed: number, def: Pick<SoundDef, 'loop' | 'loopStart' | 'loopEnd'>, length: number): number {
  if (!def.loop) return Math.min(elapsed, length)
  const end = loopEndOf(def as SoundDef, length)
  return elapsed < end ? elapsed : def.loopStart + ((elapsed - def.loopStart) % Math.max(0.001, end - def.loopStart))
}

/** The second of the file that is heard now, or null. */
export function previewPosition(): number | null {
  return playing && ctx ? positionAfter(Math.max(0, ctx.currentTime - playing.startedAt), playing.def, playing.length) : null
}

/** The highest and lowest sample in each of `count` equal parts, over all channels: what the waveform draws. */
export function wavePeaks(channels: readonly Float32Array[], count: number): { min: Float32Array; max: Float32Array } {
  const min = new Float32Array(count)
  const max = new Float32Array(count)
  const length = channels[0]?.length ?? 0
  for (let i = 0; i < count; i++) {
    const from = Math.floor((i * length) / count)
    const to = Math.max(from + 1, Math.floor(((i + 1) * length) / count))
    for (const data of channels) {
      for (let s = from; s < to && s < length; s++) {
        if (data[s] < min[i]) min[i] = data[s]
        if (data[s] > max[i]) max[i] = data[s]
      }
    }
  }
  return { min, max }
}

/**
 * A loop point moved to the nearest place where the wave crosses zero going up (within 10 ms): a jump there does not click.
 * Without one near it stays.
 */
export function nearestZeroCrossing(data: Float32Array, rate: number, seconds: number): number {
  const at = Math.round(seconds * rate)
  const reach = Math.round(rate * 0.01)
  for (let d = 0; d <= reach; d++) {
    for (const i of d === 0 ? [at] : [at - d, at + d]) if (i > 0 && i < data.length && data[i - 1] <= 0 && data[i] > 0) return i / rate
  }
  return seconds
}
