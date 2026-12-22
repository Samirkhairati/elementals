// Draws template.png from template.json: 64 px slots, pink = the parts of the tile that join.
import path from 'node:path'
import { SKILL_DIR, TEMPLATE, hex, writePng } from './lib.mjs'

const T = 64, W = 12 * T, H = 4 * T
const rgba = new Uint8Array(W * H * 4)
const names = [['nw', 'n', 'ne'], ['w', 'c', 'e'], ['sw', 's', 'se']]
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const tile = TEMPLATE.find((t) => t.x === Math.floor(x / T) && t.y === Math.floor(y / T))
  const part = names[Math.floor((y % T) / (T / 3))][Math.floor((x % T) / (T / 3))]
  const on = tile && (part === 'c' || tile.bits.includes(part))
  rgba.set(hex(x % T === 0 || y % T === 0 ? '#b040e0' : on ? '#fa3c6e' : '#ffffff'), (y * W + x) * 4)
}
writePng(path.join(SKILL_DIR, 'template.png'), W, H, rgba)
