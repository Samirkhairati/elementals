// The picture of a sound: its waveform with the part that repeats, two handles for the loop points and the line that shows
// where it plays. A click plays from there.

import { useEffect, useMemo, useRef, useState } from 'react'
import type { SoundDef } from '../../../../../shared/audio'
import { prepareCanvas } from '@/lib/canvas2d'
import { startFrameLoop } from '@/lib/frameLoop'
import { trackWindowDrag } from '@/lib/windowDrag'
import { nearestZeroCrossing, playPreview, previewPosition, useSoundPreview, wavePeaks } from '@/lib/soundPreview'

const HEIGHT = 120
/** Shortest loop, in seconds. */
const MIN_LOOP = 0.05

export const secondsText = (s: number): string => (s >= 60 ? `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}` : `${s.toFixed(2)} s`)
const round = (s: number) => Math.round(s * 10000) / 10000

interface Props {
  id: string
  buffer: AudioBuffer
  def: SoundDef
  onLoop: (patch: { loopStart?: number; loopEnd?: number }) => void
}

export function Waveform({ id, buffer, def, onLoop }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const line = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [drag, setDrag] = useState<{ edge: 'start' | 'end'; at: number } | null>(null)
  const playing = useSoundPreview().id === id
  const length = buffer.duration

  useEffect(() => {
    const el = box.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const seen = new ResizeObserver(() => setWidth(Math.floor(el.clientWidth)))
    seen.observe(el)
    setWidth(Math.floor(el.clientWidth))
    return () => seen.disconnect()
  }, [])

  const channels = useMemo(() => Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i)), [buffer])
  const peaks = useMemo(() => (width > 0 ? wavePeaks(channels, width) : null), [channels, width])
  const start = drag?.edge === 'start' ? drag.at : def.loopStart
  const end = drag?.edge === 'end' ? drag.at : def.loopEnd > def.loopStart ? Math.min(def.loopEnd, length) : length

  useEffect(() => {
    if (!canvas.current || !peaks) return
    const g = prepareCanvas(canvas.current, width, HEIGHT)
    if (!g) return
    const css = getComputedStyle(canvas.current)
    const mid = HEIGHT / 2
    const loop = [(start / length) * width, (end / length) * width]
    for (let x = 0; x < width; x++) {
      const inside = !def.loop || (x >= loop[0] && x <= loop[1])
      g.fillStyle = inside ? css.color : css.borderTopColor
      const top = mid - peaks.max[x] * (mid - 4)
      g.fillRect(x, top, 1, Math.max(1, mid - peaks.min[x] * (mid - 4) - top))
    }
  }, [peaks, width, def.loop, start, end, length])

  // The line follows the sound without drawing React again.
  useEffect(() => {
    if (!playing) {
      if (line.current) line.current.hidden = true
      return
    }
    return startFrameLoop(() => {
      const at = previewPosition()
      if (line.current) {
        line.current.hidden = at === null
        if (at !== null) line.current.style.left = `${(at / length) * 100}%`
      }
    })
  }, [playing, length])

  const secondsAt = (clientX: number): number => {
    const r = box.current?.getBoundingClientRect()
    return r && r.width > 0 ? Math.min(length, Math.max(0, ((clientX - r.left) / r.width) * length)) : 0
  }
  const limit = (edge: 'start' | 'end', at: number) => (edge === 'start' ? Math.min(at, end - MIN_LOOP) : Math.max(at, start + MIN_LOOP))
  const commit = (edge: 'start' | 'end', at: number) => {
    const value = Math.max(0, limit(edge, at))
    // The very end of the file is stored as 0: "to the end", whatever file takes its place.
    onLoop(edge === 'start' ? { loopStart: round(value) } : { loopEnd: value >= length - 0.001 ? 0 : round(value) })
  }
  const grab = (edge: 'start' | 'end') => (e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    let at = edge === 'start' ? start : end
    const move = (m: MouseEvent) => {
      at = Math.max(0, limit(edge, secondsAt(m.clientX)))
      setDrag({ edge, at })
    }
    trackWindowDrag({
      move,
      up: () => {
        setDrag(null)
        commit(edge, at >= length - 0.001 ? length : nearestZeroCrossing(channels[0], buffer.sampleRate, at))
      },
    })
  }
  const keys = (edge: 'start' | 'end') => (e: React.KeyboardEvent) => {
    const step = (e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0) * (e.shiftKey ? 0.1 : 0.01)
    if (!step) return
    e.preventDefault()
    e.stopPropagation()
    commit(edge, (edge === 'start' ? start : end) + step)
  }
  const handle = (edge: 'start' | 'end', at: number) => (
    <div
      role="slider"
      tabIndex={0}
      aria-label={`Loop ${edge}`}
      aria-valuemin={0}
      aria-valuemax={round(length)}
      aria-valuenow={round(at)}
      title={`Loop ${edge}: ${secondsText(at)} (drag; arrow keys move it by a hundredth of a second)`}
      className="group absolute inset-y-0 -ml-1.5 w-3 cursor-ew-resize outline-none"
      style={{ left: `${(at / length) * 100}%` }}
      onMouseDown={grab(edge)}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={keys(edge)}
    >
      <div className="mx-auto h-full w-0.5 bg-primary group-hover:w-1 group-focus-visible:w-1" />
    </div>
  )

  return (
    <div ref={box} className="relative w-full select-none overflow-hidden rounded-md border border-border bg-card/40" style={{ height: HEIGHT + 2 }} title="Click to play from here" onClick={(e) => void playPreview(id, secondsAt(e.clientX))} data-testid="waveform">
      <canvas ref={canvas} className="block h-full w-full border-muted-foreground/40 text-primary" />
      {def.loop && handle('start', start)}
      {def.loop && handle('end', end)}
      <div ref={line} hidden className="pointer-events-none absolute inset-y-0 w-px bg-foreground" />
    </div>
  )
}
