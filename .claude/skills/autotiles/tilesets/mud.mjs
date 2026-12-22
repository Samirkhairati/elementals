// Mud: a transparent overlay with rounded lobes and a see-through fringe, so it blends into whatever is under it.
// node <this file> [--force]
import { CLIFF_MARGINS, S, TEMPLATE, hex, isFull, newImage, noise, shapeMask, writeTileset } from '../lib.mjs'

const C = { core: '#dca67b', mid: '#d59d73', light: '#dfab82', rim: '#c8966c', halo: '#c2a070', wet: '#c98f69', stone: '#eac7a0', stoneDk: '#b98460' }
// two scallops to a tile
const lobe = (i, phase) => Math.round(2.4 - 3.2 * Math.abs(Math.sin(((i + phase) / 16) * Math.PI)) + [0, 0, 1, 0, -1, 0, 0, 1][(i >> 2) % 8] * 0.8)
const WOB_H = Array.from({ length: 32 }, (_, i) => lobe(i, 3))
const WOB_V = Array.from({ length: 32 }, (_, i) => lobe(i, 9))

const paint = (img, x, y, c) => { img[y][x] = hex(c) }
const blob = (img, cx, cy, rx, ry, c) => {
  for (let y = cy - ry; y <= cy + ry; y++) for (let x = cx - rx; x <= cx + rx; x++) if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1) paint(img, x, y, c)
}
const pebble = (img, x, y) => { paint(img, x, y, C.stone); paint(img, x + 1, y, C.stone); paint(img, x, y + 1, C.stoneDk); paint(img, x + 1, y + 1, C.stoneDk) }
const VARIANTS = [
  { weight: 1.5, draw: (img) => { pebble(img, 9, 11); pebble(img, 21, 22) } },
  { weight: 1, draw: (img) => { blob(img, 15, 17, 8, 5, C.wet); blob(img, 16, 16, 5, 3, C.mid) } },
  { weight: 1, draw: (img) => { blob(img, 14, 13, 7, 5, C.light); pebble(img, 23, 24) } },
]

function draw(bits) {
  const top = shapeMask(bits, { side: CLIFF_MARGINS.side + 2, north: CLIFF_MARGINS.north + 1, south: CLIFF_MARGINS.south + 2, round: 11, wobH: WOB_H, wobV: WOB_V })
  const img = newImage()
  const reach = (x, y, r, inside) => {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (dx * dx + dy * dy <= r * r && top(x + dx, y + dy) === inside) return true
    return false
  }
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    if (top(x, y)) {
      const f = noise(x, y, 4, 41)
      img[y][x] = hex(reach(x, y, 2, false) ? C.rim : reach(x, y, 5, false) ? C.mid : f > 0.78 ? C.light : C.core)
    } else {
      for (const [r, a] of [[1, 190], [3, 110], [5, 50]]) if (reach(x, y, r, true)) { img[y][x] = hex(C.halo, a); break }
    }
  }
  return img
}

const tiles = TEMPLATE.map(({ x, y, bits }) => ({ col: x, row: y, bits, img: draw(bits), weight: isFull(bits) ? 8 : 1 }))
const full = TEMPLATE.find((t) => isFull(t.bits)).bits
VARIANTS.forEach((v, i) => {
  const img = draw(full)
  v.draw(img)
  tiles.push({ col: i, row: 4, bits: full, img, weight: v.weight })
})
writeTileset({ name: 'mud', terrain: { set: 'Mud', id: 'mud', name: 'Mud', color: '#d59d73' }, tiles })
