#!/usr/bin/env node
// Makes the project's own sounds (project/audio) from nothing but maths: music, ambience, effects, footsteps, the menu.
// They are original, so the project may use them freely. Needs ffmpeg with libopus (OGG files).
//   node scripts/tools/make-sounds.mjs [--out project/audio] [--only sfx/door]
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

const RATE = 48000
const TAU = Math.PI * 2
const { values } = parseArgs({ options: { out: { type: 'string' }, only: { type: 'string' } } })
const OUT = path.resolve(values.out ?? path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'project', 'audio'))

/** The same numbers every run. */
function randomFrom(seed) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const make = (seconds, fn) => Float32Array.from({ length: Math.round(seconds * RATE) }, (_, i) => fn(i / RATE, i))
const decay = (t, seconds) => Math.exp((-t * 5) / seconds)
const attack = (t, seconds) => Math.min(1, t / seconds)
const midi = (n) => 440 * 2 ** ((n - 69) / 12)

function noise(seconds, seed) {
  const r = randomFrom(seed)
  return make(seconds, () => r() * 2 - 1)
}

/** A resonant filter (RBJ biquad) whose frequency may move: `freq` is a number or t => Hz. */
function filter(buf, type, freq, q = 0.7) {
  const out = new Float32Array(buf.length)
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0
  let b0 = 1, b1 = 0, b2 = 0, a1 = 0, a2 = 0
  for (let i = 0; i < buf.length; i++) {
    if (i % 32 === 0) {
      const w = (TAU * Math.min(RATE * 0.45, typeof freq === 'function' ? freq(i / RATE) : freq)) / RATE
      const alpha = Math.sin(w) / (2 * q)
      const c = Math.cos(w)
      const a0 = 1 + alpha
      ;[b0, b1, b2] = type === 'low' ? [(1 - c) / 2, 1 - c, (1 - c) / 2] : type === 'high' ? [(1 + c) / 2, -(1 + c), (1 + c) / 2] : [alpha, 0, -alpha]
      b0 /= a0; b1 /= a0; b2 /= a0
      a1 = (-2 * c) / a0
      a2 = (1 - alpha) / a0
    }
    const x = buf[i]
    const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2
    x2 = x1; x1 = x; y2 = y1; y1 = y
    out[i] = y
  }
  return out
}

const shape = (buf, fn) => buf.map((v, i) => v * fn(i / RATE))
function mix(seconds, ...parts) {
  const out = new Float32Array(Math.round(seconds * RATE))
  for (const [buf, gain = 1, at = 0] of parts) {
    const start = Math.round(at * RATE)
    for (let i = 0; i < buf.length && start + i < out.length; i++) out[start + i] += buf[i] * gain
  }
  return out
}
/** Loops without a seam: what is past the end is faded into the beginning. */
function seamless(buf, seconds) {
  const n = Math.round(seconds * RATE)
  const over = buf.length - n
  const out = buf.slice(0, n)
  for (let i = 0; i < over; i++) {
    const t = (i / over) * (Math.PI / 2)
    out[i] = buf[i] * Math.sin(t) + buf[n + i] * Math.cos(t)
  }
  return out
}
function peak(channels, level) {
  let max = 0
  for (const c of channels) for (const v of c) max = Math.max(max, Math.abs(v))
  return channels.map((c) => c.map((v) => (v / (max || 1)) * level))
}

// ── instruments ─────────────────────────────────────────────────────────────

/** A soft pulse wave with few overtones, so it does not alias. */
function pulse(t, hz, width = 0.5) {
  let v = 0
  for (let k = 1; k * hz < 9000 && k < 14; k++) v += (Math.sin(Math.PI * k * width) / k) * Math.cos(TAU * k * hz * t)
  return v * 0.6
}
const pluck = (hz, seconds) => make(seconds, (t) => attack(t, 0.004) * decay(t, seconds) * (pulse(t, hz, 0.25) + 0.3 * Math.sin(TAU * hz * 2 * t) * decay(t, 0.2)))
const bell = (hz, seconds) => make(seconds, (t) => attack(t, 0.003) * decay(t, seconds) * (Math.sin(TAU * hz * t) + 0.4 * Math.sin(TAU * hz * 2.76 * t) * decay(t, seconds * 0.4) + 0.2 * Math.sin(TAU * hz * 5.4 * t) * decay(t, seconds * 0.2)))
const bass = (hz, seconds) => make(seconds, (t) => attack(t, 0.008) * Math.min(1, (seconds - t) / 0.05) * (0.8 * Math.sin(TAU * hz * t) + 0.25 * Math.sin(TAU * 2 * hz * t)) * (0.4 + 0.6 * decay(t, seconds * 1.5)))
const pad = (hz, seconds) => make(seconds, (t) => Math.min(1, t / 0.3, (seconds - t) / 0.3) * (Math.sin(TAU * hz * t) + 0.5 * Math.sin(TAU * hz * 1.004 * t) + 0.18 * Math.sin(TAU * hz * 2 * t)) * 0.5)

/**
 * A tune: `bars` of 4 beats, `[beat, note, length, instrument, gain, pan]`. Notes that ring past `loopEnd` are put on the start
 * of the loop, so the second time through sounds like the first.
 */
function tune({ bpm, bars, intro, notes }) {
  const beat = 60 / bpm
  const total = bars * 4 * beat
  const loopStart = intro * 4 * beat
  const n = Math.round(total * RATE)
  const from = Math.round(loopStart * RATE)
  const left = new Float32Array(n)
  const right = new Float32Array(n)
  for (const [at, note, length, instrument, gain, pan = 0] of notes) {
    const buf = instrument(midi(note), length * beat)
    const start = Math.round(at * beat * RATE)
    for (let i = 0; i < buf.length; i++) {
      let to = start + i
      if (to >= n) to = from + (to - n)
      if (to >= n) break
      left[to] += buf[i] * gain * Math.cos(((pan + 1) * Math.PI) / 4)
      right[to] += buf[i] * gain * Math.sin(((pan + 1) * Math.PI) / 4)
    }
  }
  return { channels: peak([left, right], 0.6), loopStart, loopEnd: total }
}

function chordTune({ bpm, intro, chords, melody, lead, comp, leadGain = 0.5, compGain = 0.16 }) {
  const notes = []
  chords.forEach((chord, bar) => {
    const at = bar * 4
    notes.push([at, chord[0] - 24, 1.8, bass, 0.5], [at + 2, chord[0] - 24 + (bar % 2 ? 7 : 0), 1.8, bass, 0.42])
    if (comp === pad) for (const [i, note] of chord.entries()) notes.push([at, note, 4.3, pad, compGain, (i - 1) * 0.4])
    else for (let i = 0; i < 8; i++) notes.push([at + i / 2, chord[[0, 1, 2, 1][i % 4]] + (i > 3 ? 12 : 0), 0.9, comp, compGain, i % 2 ? 0.45 : -0.45])
  })
  for (const [at, note, length] of melody) notes.push([intro * 4 + at, note, length * 1.6, lead, leadGain, 0.1])
  return tune({ bpm, bars: chords.length, intro, notes })
}

const C = [60, 64, 67], G = [55, 59, 62], Am = [57, 60, 64], F = [53, 57, 60], Em = [52, 55, 59], Dm = [50, 53, 57]
const village = () =>
  chordTune({
    bpm: 104, intro: 2, chords: [C, G, C, G, Am, F, C, G, F, C], lead: pluck, comp: pluck,
    melody: [[0, 76, 1], [1, 79, 1], [2, 84, 1.5], [3.5, 83, 0.5], [4, 79, 2], [6, 74, 1], [7, 76, 1], [8, 72, 1.5], [9.5, 74, 0.5], [10, 76, 2], [12, 77, 1], [13, 76, 1], [14, 74, 1], [15, 72, 1], [16, 79, 1.5], [17.5, 76, 0.5], [18, 72, 2], [20, 74, 1.5], [21.5, 76, 0.5], [22, 74, 2], [24, 77, 1], [25, 81, 1], [26, 79, 1], [27, 77, 1], [28, 76, 3]],
  })
const night = () =>
  chordTune({
    bpm: 72, intro: 1, chords: [Am, Am, Em, F, C, Dm, Am], lead: bell, comp: pad, leadGain: 0.3, compGain: 0.2,
    melody: [[0, 76, 2], [2, 72, 1], [3, 71, 1], [4, 67, 3], [8, 69, 1], [9, 72, 1], [10, 77, 2], [12, 76, 3], [16, 74, 1], [17, 77, 1], [18, 74, 2], [20, 72, 3]],
  })
const cave = () =>
  chordTune({
    bpm: 60, intro: 0, chords: [Dm, Dm, Am, Em, Dm, Am], lead: bell, comp: pad, leadGain: 0.22, compGain: 0.24,
    melody: [[1, 81, 2], [6.5, 77, 2], [10, 76, 1], [11, 72, 2], [13.5, 71, 2], [18, 74, 3], [21, 69, 2]],
  })
const shop = () =>
  chordTune({
    bpm: 126, intro: 0, chords: [F, C, Dm, G, F, C, G, C], lead: pluck, comp: pluck, compGain: 0.2,
    melody: [[0, 81, 0.5], [0.5, 84, 0.5], [1.5, 81, 0.5], [2, 77, 1], [4, 79, 0.5], [4.5, 76, 0.5], [5.5, 79, 0.5], [6, 84, 1], [8, 86, 0.5], [8.5, 84, 0.5], [9.5, 81, 0.5], [10, 77, 1], [12, 79, 1.5], [14, 74, 1], [16, 81, 0.5], [16.5, 84, 0.5], [17.5, 81, 0.5], [18, 77, 1], [20, 79, 0.5], [20.5, 76, 0.5], [21.5, 72, 1], [24, 74, 0.5], [24.5, 76, 0.5], [25, 77, 0.5], [25.5, 79, 0.5], [26, 83, 1], [28, 84, 2]],
  })

// ── ambience and things on the map ──────────────────────────────────────────

const stereo = (fn) => ({ channels: [fn(1), fn(2)] })
const wind = () => stereo((s) => seamless(shape(filter(noise(14, 40 + s), 'band', (t) => 420 + 180 * Math.sin((TAU * t) / 6 + s), 0.8), (t) => 0.55 + 0.45 * Math.sin((TAU * t) / 12 + s * 1.3)), 12))
const crickets = () =>
  stereo((s) => {
    const r = randomFrom(90 + s)
    const parts = [[filter(noise(9, 70 + s), 'band', 300, 0.6), 0.05]]
    for (let at = 0.1; at < 8.2; at += 0.45 + r() * 0.5) {
      const hz = 4100 + r() * 500
      parts.push([make(0.28, (t) => Math.sin(TAU * hz * t) * Math.max(0, Math.sin(TAU * 27 * t)) * Math.sin((Math.PI * t) / 0.28)), 0.16 + r() * 0.2, at])
    }
    return seamless(mix(9, ...parts), 8)
  })
const underwater = () => stereo((s) => seamless(filter(shape(noise(11, 130 + s), (t) => 0.7 + 0.3 * Math.sin((TAU * t) / 5 + s)), 'low', (t) => 190 + 60 * Math.sin((TAU * t) / 5), 1.2), 10))
const rain = () => stereo((s) => seamless(mix(7, [filter(noise(7, 150 + s), 'high', 1800), 0.35], [filter(noise(7, 160 + s), 'band', 600, 0.5), 0.3]), 6))

const mono = (buf) => ({ channels: [buf] })
const river = () => mono(seamless(mix(7, [filter(noise(7, 11), 'band', (t) => 700 + 250 * Math.sin((TAU * t) / 2.3), 0.7), 0.7], [filter(noise(7, 12), 'band', (t) => 1700 + 600 * Math.sin((TAU * t) / 0.9), 1.5), 0.35], [filter(noise(7, 13), 'low', 260), 0.5]), 6))
const campfire = () => {
  const r = randomFrom(21)
  const parts = [[filter(noise(7, 22), 'low', 240), 0.5], [filter(noise(7, 23), 'band', 900, 0.5), 0.06]]
  for (let at = 0; at < 6.9; at += 0.03 + r() * 0.16) {
    const hz = 1200 + r() * 3200
    parts.push([shape(filter(noise(0.03, 1000 + Math.floor(at * 977)), 'band', hz, 2), (t) => decay(t, 0.02)), 0.3 + r() * 1.1, at])
  }
  return mono(seamless(mix(7, ...parts), 6))
}
const machine = () => mono(seamless(make(2.5, (t) => (0.5 * pulse(t, 55) + 0.25 * pulse(t, 110.5, 0.2)) * (0.75 + 0.25 * Math.sin(TAU * 4 * t))), 2))
const bird = () => mono(mix(0.9, ...[0, 0.16, 0.32, 0.55].map((at, i) => [make(0.13, (t) => Math.sin(TAU * ((2600 + i * 160) * t + 5200 * t * t * (i % 2 ? -1 : 1))) * Math.sin((Math.PI * t) / 0.13)), 0.7, at])))
const towerBell = () => mono(mix(4, [bell(196, 4), 1], [bell(294, 3), 0.35], [shape(noise(0.02, 5), (t) => decay(t, 0.02)), 0.3]))
const thunder = () => mono(mix(4, [shape(filter(noise(4, 31), 'low', (t) => 900 * decay(t, 2) + 90, 0.9), (t) => attack(t, 0.02) * decay(t, 3.4) * (0.7 + 0.3 * Math.sin(TAU * 3.1 * t))), 1]))

// ── effects ─────────────────────────────────────────────────────────────────

const thump = (hz, seconds) => make(seconds, (t) => Math.sin(TAU * (hz * t + hz * 0.06 * (1 - Math.exp(-t * 40)))) * attack(t, 0.002) * decay(t, seconds))
const burst = (seconds, seed, type, hz, q) => shape(filter(noise(seconds, seed), type, hz, q), (t) => attack(t, 0.002) * decay(t, seconds))
const door = () => mono(mix(0.6, [burst(0.08, 41, 'band', 1400, 3), 0.8], [filter(make(0.3, (t) => pulse(t, 90 + 60 * t, 0.2) * Math.sin((Math.PI * t) / 0.3)), 'band', 900, 2), 0.25, 0.06], [thump(85, 0.22), 1, 0.33], [burst(0.1, 42, 'low', 500), 0.8, 0.33]))
const pickup = () => mono(mix(0.5, [bell(midi(84), 0.25), 0.6], [bell(midi(91), 0.4), 0.7, 0.08]))
const lever = () => mono(mix(0.25, [burst(0.03, 43, 'band', 2400, 4), 1], [burst(0.05, 44, 'band', 1100, 3), 1, 0.09], [thump(140, 0.1), 0.6, 0.09]))
const swing = () => mono(shape(filter(noise(0.28, 45), 'band', (t) => 500 + 5200 * Math.sin((Math.PI * t) / 0.28), 1.6), (t) => Math.sin((Math.PI * t) / 0.28) ** 2))
const bump = () => mono(mix(0.16, [thump(110, 0.15), 1], [burst(0.04, 46, 'low', 700), 0.5]))
const alarm = () => mono(make(1, (t) => pulse(t, t % 0.5 < 0.25 ? 880 : 660) * Math.min(1, (t % 0.25) / 0.005, (0.25 - (t % 0.25)) / 0.005)))
const item = () => ({ channels: tune({ bpm: 150, bars: 2, intro: 1, notes: [[0, 72, 0.6, pluck, 0.5], [0.5, 76, 0.6, pluck, 0.5], [1, 79, 0.6, pluck, 0.5], [1.5, 84, 3.6, pluck, 0.6], [1.5, 60, 3, bass, 0.5], [1.5, 76, 3.4, pluck, 0.3], [1.5, 79, 3.4, pluck, 0.3]] }).channels })
const cry = (hz, wobble) => mono(shape(filter(make(0.6, (t) => pulse(t, hz * (1 + 0.5 * Math.sin((Math.PI * t) / 0.6)) + wobble * Math.sin(TAU * 18 * t) * t, 0.3)), 'band', 1300, 0.7), (t) => attack(t, 0.02) * Math.min(1, (0.6 - t) / 0.15)))

const step = {
  grass: (n) => mono(mix(0.16, [burst(0.12, 200 + n, 'high', 2600 + n * 250), 0.55], [burst(0.07, 210 + n, 'band', 900, 1), 0.5, 0.015])),
  stone: (n) => mono(mix(0.1, [burst(0.03, 220 + n, 'band', 1900 + n * 180, 2.5), 1], [thump(170 + n * 14, 0.06), 0.7])),
  sand: (n) => mono(shape(filter(noise(0.17, 230 + n), 'band', 1500 + n * 150, 0.6), (t) => Math.sin((Math.PI * t) / 0.17) ** 1.5)),
  water: (n) => mono(mix(0.3, [shape(filter(noise(0.3, 240 + n), 'band', (t) => 700 + 1500 * t, 1.6), (t) => attack(t, 0.02) * decay(t, 0.28)), 1], [make(0.1, (t) => Math.sin(TAU * (420 + n * 40) * t * (1 + 3 * t)) * decay(t, 0.09)), 0.3, 0.07])),
  wood: (n) => mono(mix(0.13, [thump(200 + n * 22, 0.1), 1], [burst(0.03, 250 + n, 'band', 850, 2), 0.7])),
}
const blip = (hz, seconds, to = hz) => mono(make(seconds, (t) => pulse(t, hz + ((to - hz) * t) / seconds / 2) * attack(t, 0.002) * Math.min(1, (seconds - t) / 0.02)))

/** `[seconds of loop marks are printed]` id -> [make, peak level, kbit/s]. */
const SOUNDS = {
  'music/village': [village, 0.6, 80],
  'music/night': [night, 0.55, 80],
  'music/cave': [cave, 0.55, 80],
  'music/shop': [shop, 0.6, 80],
  'jingles/item': [item, 0.7, 80],
  'ambience/wind': [wind, 0.35, 56],
  'ambience/night': [crickets, 0.3, 56],
  'ambience/rain': [rain, 0.4, 64],
  'ambience/underwater': [underwater, 0.5, 48],
  'world/river': [river, 0.6, 56],
  'world/campfire': [campfire, 0.7, 56],
  'world/machine': [machine, 0.45, 48],
  'world/bird': [bird, 0.5, 48],
  'world/bell': [towerBell, 0.8, 56],
  'world/thunder': [thunder, 0.9, 56],
  'sfx/door': [door, 0.7, 48],
  'sfx/pickup': [pickup, 0.6, 48],
  'sfx/lever': [lever, 0.6, 48],
  'sfx/swing': [swing, 0.5, 48],
  'sfx/bump': [bump, 0.6, 48],
  'sfx/alarm': [alarm, 0.4, 48],
  'voices/squeak': [() => cry(620, 40), 0.6, 48],
  'voices/growl': [() => cry(170, 60), 0.7, 48],
  'ui/move': [() => blip(660, 0.05), 0.3, 48],
  'ui/pick': [() => blip(660, 0.11, 1320), 0.35, 48],
  'ui/close': [() => blip(880, 0.11, 330), 0.35, 48],
  'ui/text': [() => blip(520, 0.03), 0.22, 48],
  ...Object.fromEntries(Object.entries(step).flatMap(([kind, fn]) => [1, 2, 3].map((n) => [`steps/${kind}-${n}`, [() => fn(n), 0.5, 48]]))),
}

function wav(channels) {
  const frames = channels[0].length
  const buf = Buffer.alloc(44 + frames * channels.length * 2)
  buf.write('RIFF', 0); buf.writeUInt32LE(buf.length - 8, 4); buf.write('WAVEfmt ', 8)
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(channels.length, 22)
  buf.writeUInt32LE(RATE, 24); buf.writeUInt32LE(RATE * channels.length * 2, 28); buf.writeUInt16LE(channels.length * 2, 32); buf.writeUInt16LE(16, 34)
  buf.write('data', 36); buf.writeUInt32LE(buf.length - 44, 40)
  let at = 44
  for (let i = 0; i < frames; i++) for (const c of channels) { buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, c[i])) * 32767), at); at += 2 }
  return buf
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'make-sounds-'))
try {
  for (const [id, [fn, level, kbps]] of Object.entries(SOUNDS)) {
    if (values.only && !id.startsWith(values.only)) continue
    const { channels, loopStart, loopEnd } = fn()
    const source = path.join(tmp, 'a.wav')
    const target = path.join(OUT, `${id}.ogg`)
    fs.writeFileSync(source, wav(peak(channels, level)))
    fs.mkdirSync(path.dirname(target), { recursive: true })
    // bitexact: the same file every run
    const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', source, '-c:a', 'libopus', '-b:a', `${kbps}k`, '-fflags', '+bitexact', '-flags:a', '+bitexact', '-map_metadata', '-1', target], { encoding: 'utf8' })
    if (r.status !== 0) throw new Error(`ffmpeg: ${r.stderr || r.error?.message}`)
    console.log(`${id}.ogg  ${(channels[0].length / RATE).toFixed(2)} s, ${Math.round(fs.statSync(target).size / 1024)} KB${loopStart === undefined ? '' : `, loop ${loopStart.toFixed(3)} to ${loopEnd.toFixed(3)}`}`)
  }
} finally {
  fs.rmSync(tmp, { recursive: true, force: true })
}
