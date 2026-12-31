// The pictures of the Sound Garden (scripts/demos/audio.mjs), drawn here: a campfire (4 frames) and a machine that thumps (4 frames),
// 32 px each. Written only when they are missing, so an author may draw their own over them.

import path from 'node:path'
import zlib from 'node:zlib'
import { encodePng } from '../../../shared/pngEncode.ts'
import { PROJECT, json } from '../kit.mjs'

const S = 32
const FRAMES = 4

function sheet(draw) {
  const px = new Uint8Array(S * FRAMES * S * 4)
  for (let f = 0; f < FRAMES; f++) {
    const put = (x, y, hex) => {
      if (x < 0 || y < 0 || x >= S || y >= S) return
      px.set([parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16), 255], (y * S * FRAMES + f * S + x) * 4)
    }
    const box = (x0, y0, x1, y1, hex) => {
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) put(x, y, hex)
    }
    draw({ put, box }, f)
  }
  return Buffer.from(encodePng(S * FRAMES, S, px, zlib.deflateSync))
}

const campfire = sheet(({ put, box }, f) => {
  // stones around it, two crossed logs, then three flames inside each other that lean from side to side
  for (const [x, y] of [[6, 27], [10, 29], [15, 30], [20, 29], [24, 27]]) {
    box(x - 1, y - 2, x + 2, y, '#7d8494')
    box(x - 1, y - 2, x + 1, y - 2, '#a6adbb')
  }
  for (let i = 0; i < 16; i++) {
    box(8 + i, 25 - (i >> 2), 8 + i, 27 - (i >> 2), i % 5 === 0 ? '#5a3820' : '#7a4e2c')
    box(8 + i, 22 + (i >> 2), 8 + i, 24 + (i >> 2), i % 5 === 2 ? '#4a2d19' : '#6b4325')
  }
  const lean = [0, 1, 0, -1][f]
  const flame = (height, width, hex) => {
    for (let i = 0; i < height; i++) {
      const t = i / height
      const half = width * Math.sin(Math.PI * (0.35 + 0.65 * t)) ** 0.8 * (1 - t * 0.35)
      const mid = 15.5 + lean * t * 3 + Math.sin(i * 0.9 + f * 1.6) * t
      for (let x = Math.ceil(mid - half); x <= Math.floor(mid + half); x++) put(x, 25 - i, hex)
    }
  }
  const high = [0, 2, 1, 3][f]
  flame(18 + high, 6.5, '#e8541e')
  flame(13 + high, 4.5, '#ff9a2e')
  flame(8 + (high >> 1), 2.6, '#ffe27a')
})

const machine = sheet(({ box }, f) => {
  // a boiler with a piston that goes down on the second frame
  box(4, 14, 27, 30, '#39404f')
  box(5, 15, 26, 29, '#566176')
  box(5, 15, 26, 16, '#7f8ba3')
  for (const x of [7, 24]) for (const y of [18, 27]) box(x, y, x, y, '#c9d2e2')
  box(11, 20, 20, 26, '#22262f')
  box(12, 21, 12 + [2, 7, 5, 3][f], 25, ['#d9822b', '#ffd35a', '#f2a83a', '#d9822b'][f])
  const down = [0, 5, 3, 1][f]
  box(14, 4 + down, 17, 14, '#a6adbb')
  box(10, 2 + down, 21, 5 + down, '#c9d2e2')
  box(10, 5 + down, 21, 5 + down, '#7f8ba3')
})

const animated = (name, image, clip, fps, extra = {}) => ({
  version: 2,
  name,
  tags: [],
  pivot: { x: 0.5, y: 1 },
  facing: 'none',
  sheets: { sheet: { image, frameWidth: S, frameHeight: S, margin: 0, spacing: 0 } },
  clips: { [clip]: { sheet: 'sheet', fps, loop: true, directional: false, frames: [0, 1, 2, 3], ...extra } },
  bindings: { idle: clip },
})

const picture = (name) => path.join(PROJECT, 'graphics', 'sprites', 'objects', name, 'sheet.png')
const character = (name) => path.join(PROJECT, 'database', 'characters', 'objects', `${name}.json`)

export const soundGardenFiles = [
  [picture('campfire'), campfire, { once: true }],
  [picture('machine'), machine, { once: true }],
  [character('campfire'), json(animated('Campfire', 'sprites/objects/campfire/sheet.png', 'burn', 8)), { once: true }],
  // The sound of an animation: heard each time its second frame is shown, when the piston hits.
  [character('machine'), json(animated('Machine', 'sprites/objects/machine/sheet.png', 'pump', 4, { sounds: [{ frame: 1, sound: 'sfx/bump', volume: 0.7 }] })), { once: true }],
]
