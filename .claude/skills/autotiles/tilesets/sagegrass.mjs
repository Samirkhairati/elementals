// Grass: a transparent overlay (fits inside the cliffs' rim) whose middle tile is the ground fill, with variants in row 4
// that the terrain brush mixes in by weight. node <this file> [--force]
import { CLIFF_MARGINS, S, TEMPLATE, hash, hex, isFull, newImage, shapeMask, writeTileset } from '../lib.mjs'

const C = { base: '#a9bf86', light: '#b2c78f', dark: '#9db47c', blade: '#88a06a', deep: '#758e5b', tip: '#c3d59c', stub: '#f3e9c4', stubDk: '#cfa274', stone: '#b9b9a0', stoneLt: '#d5d4bc', stoneDk: '#8a8c74' }
const WOB_H = [0,1,2,0,-1,1,3,1,0,0,2,1,-1,0,1,2,0,-1,2,1,0,3,1,0,-1,1,2,0,0,1,-1,0]
const WOB_V = [1,0,-1,2,1,0,0,3,1,-1,0,2,1,0,-1,1,0,2,3,0,-1,1,0,0,2,1,-1,0,1,2,0,0]

// details stay 3 px clear of the tile's edges, so variants join anything
const paint = (img, x, y, c) => { if (x >= 0 && x < S && y >= 0 && y < S && img[y][x]) img[y][x] = hex(c) }
const tuft = (img, x, y, height, colour = C.blade) => {
  for (const [dx, h, lean] of [[-3, height - 2, -1], [-1, height, -1], [1, height - 1, 1], [3, height - 3, 1]]) {
    for (let i = 0; i < Math.max(2, h); i++) paint(img, x + dx + (i >= h / 2 ? lean : 0), y - i, i === 0 ? C.deep : colour)
  }
  for (let dx = -3; dx <= 3; dx++) paint(img, x + dx, y + 1, C.dark)
}
const stub = (img, x, y) => {
  for (const [dx, dy, c] of [[0,0,C.stub],[1,0,C.stub],[0,1,C.stub],[1,1,C.stubDk],[0,2,C.stubDk],[1,2,C.stubDk],[-1,3,C.dark],[0,3,C.blade],[1,3,C.blade],[2,3,C.dark]]) paint(img, x + dx, y + dy, c)
}
const stone = (img, x, y, r) => {
  for (let dy = -r; dy <= r; dy++) for (let dx = -r - 1; dx <= r + 1; dx++) {
    if ((dx / (r + 1)) ** 2 + (dy / r) ** 2 > 1.15) continue
    paint(img, x + dx, y + dy, dy < 0 ? C.stoneLt : dy > 0 ? C.stoneDk : C.stone)
  }
}

const VARIANTS = [
  { weight: 6, draw: (img) => { for (const [x, y] of [[6, 7], [21, 12], [11, 23], [26, 25]]) { paint(img, x, y, C.light); paint(img, x + 1, y, C.light); paint(img, x, y + 1, C.dark) } } },
  { weight: 2, draw: (img) => tuft(img, 13, 20, 5) },
  { weight: 1.5, draw: (img) => { tuft(img, 9, 12, 5); tuft(img, 22, 25, 4) } },
  { weight: 1, draw: (img) => { tuft(img, 16, 24, 10, C.deep); tuft(img, 11, 26, 7); tuft(img, 22, 26, 6) } },
  { weight: 0.6, draw: (img) => { stone(img, 11, 13, 2); stone(img, 18, 17, 1); stone(img, 23, 24, 2) } },
  { weight: 0.6, draw: (img) => { stub(img, 17, 9); stub(img, 21, 11); tuft(img, 10, 23, 4) } },
  { weight: 1, draw: (img) => { tuft(img, 23, 11, 4); tuft(img, 8, 26, 6) } },
]

function draw(bits) {
  const top = shapeMask(bits, { side: CLIFF_MARGINS.side + 1, north: CLIFF_MARGINS.north, south: CLIFF_MARGINS.south + 1, round: 9, wobH: WOB_H, wobV: WOB_V })
  const img = newImage()
  const edge = (x, y, r) => !top(x - r, y) || !top(x + r, y) || !top(x, y - r) || !top(x, y + r)
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    if (top(x, y)) img[y][x] = hex(edge(x, y, 1) ? (hash(x, y, 2) < 0.6 ? C.blade : C.dark) : edge(x, y, 2) && hash(x, y, 3) < 0.5 ? C.tip : C.base)
    else if (top(x, y + 2) && hash(x, 1, 4) < 0.3) img[y][x] = hex(C.blade) // stray blades above an edge
  }
  return img
}

const tiles = TEMPLATE.map(({ x, y, bits }) => ({ col: x, row: y, bits, img: draw(bits), weight: isFull(bits) ? 14 : 1 }))
const full = TEMPLATE.find((t) => isFull(t.bits)).bits
VARIANTS.forEach((v, i) => {
  const img = draw(full)
  v.draw(img)
  tiles.push({ col: i, row: 4, bits: full, img, weight: v.weight })
})
writeTileset({ name: 'sagegrass', terrain: { set: 'Sage Grass', id: 'sage', name: 'Sage Grass', color: '#a9bf86' }, tiles })
