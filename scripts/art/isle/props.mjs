// The isle props: still pictures into project/graphics/images/isle/. node scripts/art/isle/props.mjs [--force]
import path from 'node:path'
import { Canvas, P, REPO, guard, hash, mod } from './draw.mjs'

const OUT = path.join(REPO, 'project/graphics/images/isle')
export const props = {}
const prop = (name, w, h, draw) => {
  const c = new Canvas(w, h)
  draw(c)
  props[name] = c
}
const W = P.wood

/** Upright boards from x0 to x1, each with a lit left edge and a dark seam. */
function boards(c, x0, x1, top, bottom, ramp, width = 7, salt = 1) {
  for (let x = x0; x < x1; x++) {
    const i = Math.floor((x - x0) / width), u = (x - x0) % width
    const t = typeof top === 'function' ? top(x, i) : top, b = typeof bottom === 'function' ? bottom(x, i) : bottom
    for (let y = t; y < b; y++) {
      const tone = hash(i, 0, salt) < 0.35 ? -1 : 0
      let l = u === 0 ? 4 : u === width - 1 ? 1 : 2 + (hash(x >> 1, y >> 3, salt + 1) > 0.7 ? 1 : 0)
      if (hash(x >> 1, y >> 2, salt + 2) < 0.08) l -= 1
      c.set(x, y, ramp[Math.max(0, Math.min(ramp.length - 1, l + tone))])
    }
  }
}
/** Rows of round-ended shingles clipped to a polygon. */
function shingles(c, points, ramp, salt, shade = 0) {
  c.poly(points, (x, y) => {
    const row = Math.floor(y / 6), v = mod(y, 6), u = mod(x + row * 4 + Math.floor(hash(row, 0, salt) * 3), 8)
    let l = v === 0 ? 3 : v === 5 || (v === 4 && (u === 0 || u === 7)) ? 0 : u === 0 ? 1 : 2
    if (hash((x + row * 4) >> 3, row, salt) < 0.22) l -= 1
    if (hash((x + row * 4) >> 3, row, salt + 1) > 0.88) l += 1
    return ramp[Math.max(0, Math.min(ramp.length - 1, l + shade))]
  })
}
function paper(c, x, y) {
  c.rect(x - 1, y - 1, 14, 10, P.ink)
  c.rect(x, y, 12, 8, P.white[2])
  c.rect(x, y, 12, 1, P.white[3])
  c.rect(x + 2, y + 2, 8, 1, P.white[0]); c.rect(x + 2, y + 4, 6, 1, P.white[0]); c.rect(x + 2, y + 6, 7, 1, P.white[1])
  c.set(x + 6, y, P.red[2])
}

// ---------------------------------------------------------------- the shack
prop('shack', 128, 160, (c) => {
  // front wall and gable
  boards(c, 17, 108, (x) => Math.round(14 + Math.abs(x - 62) * 1.02), 150, P.wall, 9, 5)
  for (const y of [70, 71]) c.rect(14, y, 98, 1, y === 70 ? W[4] : W[1])
  // boards that have slipped or split
  c.rect(27, 74, 3, 26, P.wall[0]); c.rect(96, 118, 4, 30, P.wall[0])
  c.poly([[70, 126], [92, 121], [93, 126], [71, 131]], W[3]); c.line(70, 126, 92, 121, W[4]); c.set(73, 128, P.ink); c.set(89, 123, P.ink)
  // the two roof slopes over the gable
  shingles(c, [[62, 2], [6, 62], [2, 76], [18, 76], [62, 26]], P.roof, 7)
  shingles(c, [[62, 2], [120, 62], [126, 76], [108, 76], [62, 26]], P.roof, 9, -1)
  for (const [x0, y0, x1, y1] of [[62, 26, 18, 75], [62, 26, 107, 75]]) { c.line(x0, y0, x1, y1, W[1], 4); c.line(x0, y0 - 1, x1, y1 - 1, W[3]) }
  c.line(62, 3, 6, 63, P.roof[4]); c.line(62, 3, 120, 63, P.roof[3])
  c.rect(58, 0, 9, 7, P.roof[1]); c.rect(58, 0, 9, 2, P.roof[4])
  // porthole in the gable
  c.ellipse(62, 48, 11, 11, W[1]); c.ellipse(62, 48, 9, 9, W[4]); c.ellipse(62, 48, 7, 7, P.ink)
  c.ellipse(60, 46, 3, 3, P.blue[0]); c.rect(55, 47, 15, 2, W[2]); c.rect(61, 41, 2, 15, W[2])
  // door, half boarded up
  c.rect(27, 100, 30, 50, W[1]); c.rect(29, 102, 26, 48, P.ink)
  boards(c, 30, 54, 104, 150, P.warm, 8, 11)
  c.rect(33, 110, 18, 14, P.ink); c.rect(34, 111, 16, 12, P.roof[0])
  c.line(31, 112, 52, 121, W[3], 4); c.line(31, 110, 52, 119, W[4])
  c.rect(49, 129, 3, 3, P.gold[2])
  // window with a sill and a dim lamp inside
  c.rect(68, 88, 30, 27, W[1]); c.rect(70, 90, 26, 23, P.ink)
  c.rect(72, 92, 22, 19, P.roof[0]); c.ellipse(86, 105, 5, 5, P.warm[1]); c.ellipse(86, 105, 2.5, 2.5, P.gold[2])
  c.rect(82, 92, 2, 19, W[2]); c.rect(72, 100, 22, 2, W[2])
  c.rect(66, 114, 34, 4, W[4]); c.rect(66, 117, 34, 2, W[2])
  // corner posts and footing
  for (const x of [14, 106]) { c.rect(x, 66, 7, 86, W[2]); c.rect(x, 66, 2, 86, W[4]); c.rect(x + 5, 66, 2, 86, W[1]) }
  c.rect(12, 148, 103, 8, W[1])
  for (let x = 14; x < 112; x += 13) c.ball(x + 6, 153, 8, 5, P.wall.slice(0, 4), { salt: x })
  paper(c, 37, 84); paper(c, 72, 75); paper(c, 86, 128)
  // moss creeping up the foot
  for (let i = 0; i < 90; i++) {
    const x = 14 + Math.floor(hash(i, 1, 12) * 98), y = 156 - Math.floor(hash(i, 2, 12) ** 2 * 18)
    if (c.has(x, y)) c.rect(x, y, 2, 1, P.grass[hash(i, 3, 12) < 0.5 ? 0 : 1])
  }
  c.outline()
})

// ---------------------------------------------------------------- utility pole
prop('utility-pole', 56, 160, (c) => {
  const beam = (x, y, w) => { c.rect(x, y, w, 6, W[3]); c.rect(x, y, w, 2, W[5]); c.rect(x, y + 5, w, 1, W[1]) }
  c.rect(24, 4, 8, 152, (i) => [W[2], W[5], W[4], W[3], W[3], W[2], W[1], W[1]][i])
  for (let y = 40; y < 150; y += 23) { c.rect(25, y, 2, 7, W[2]); c.rect(28, y + 9, 2, 3, W[1]) }
  beam(3, 16, 50); beam(10, 40, 36)
  for (const x of [5, 13, 39, 47]) {
    c.rect(x + 1, 13, 2, 3, W[1]); c.ellipse(x + 2, 10, 3.5, 4, P.white[2]); c.ellipse(x + 1, 9, 1.5, 2, P.white[4]); c.rect(x - 1, 13, 7, 2, P.white[0])
  }
  c.line(28, 30, 15, 40, W[1], 2); c.line(28, 30, 41, 40, W[1], 2)
  c.rect(22, 66, 12, 4, P.wall[2]); c.rect(22, 96, 12, 4, P.wall[2])
  c.outline()
})

// ---------------------------------------------------------------- painted planks laid up as a lean-to
prop('plank-stack', 96, 56, (c) => {
  for (let i = 0; i < 6; i++) {
    const y = 4 + i * 8, x = 2 + Math.floor(hash(i, 1, 21) * 6), w = 86 + Math.floor(hash(i, 2, 21) * 6) - x
    const ramp = i === 1 ? P.white : P.blue
    c.rect(x, y, w, 8, (u, v) => {
      let l = v === 0 ? 4 : v === 1 ? 3 : v === 7 ? 0 : v === 6 ? 1 : 2
      if (hash((x + u) >> 3, i, 22) < 0.2 && v > 0 && v < 7) l -= 1
      return hash((x + u) >> 2, (y + v) >> 1, 23) < 0.06 ? W[3] : ramp[Math.max(0, l)]
    })
    for (const px of [x + 4, x + w - 6]) { c.rect(px, y + 3, 2, 2, P.ink); c.set(px, y + 3, P.white[1]) }
    c.rect(x + w, y + 1, 3, 6, W[3]); c.rect(x + w, y + 1, 3, 2, W[5])
  }
  c.outline()
})

// ---------------------------------------------------------------- weathered board fence
prop('board-fence', 56, 96, (c) => {
  const tops = [14, 3, 9, 1, 18, 7]
  boards(c, 4, 52, (x, i) => tops[i] + (Math.abs(((x - 4) % 8) - 3) > 2 ? 3 : 0), (x, i) => 92 - (i % 2) * 2, W, 8, 31)
  for (const y of [30, 66]) {
    c.rect(2, y, 52, 7, W[2]); c.rect(2, y, 52, 2, W[4]); c.rect(2, y + 6, 52, 1, W[1])
    for (let x = 7; x < 52; x += 8) { c.rect(x, y + 3, 2, 2, P.ink); c.set(x, y + 3, P.white[1]) }
  }
  for (const [x, y] of [[9, 45], [25, 20], [42, 54]]) { c.ellipse(x, y, 2, 3, W[0]); c.set(x, y - 1, W[1]) }
  c.outline()
})

prop('life-ring', 28, 28, (c) => {
  c.ellipse(14, 14, 12, 12, (nx, ny) => {
    const a = Math.atan2(ny, nx), stripe = Math.abs(mod(a + Math.PI / 4, Math.PI / 2) - Math.PI / 4) < 0.32
    const ramp = stripe ? [P.red[1], P.red[2], P.red[3]] : [P.white[1], P.white[2], P.white[4]]
    return ramp[nx + ny < -0.4 ? 2 : nx + ny > 0.55 ? 0 : 1]
  })
  for (let y = 0; y < 28; y++) for (let x = 0; x < 28; x++) if (Math.hypot(x + 0.5 - 14, y + 0.5 - 14) < 5.5) c.px[y][x] = null
  c.outline()
})

prop('stovepipe', 32, 80, (c) => {
  const tube = (x, y, w, h, ramp) => c.rect(x, y, w, h, (i) => ramp[Math.min(ramp.length - 1, Math.floor((i / w) * ramp.length))])
  const metal = [P.wall[2], P.wall[4], P.wall[3], P.wall[2], P.wall[1], P.wall[0]]
  tube(10, 14, 12, 62, metal)
  tube(6, 8, 20, 7, metal); tube(8, 2, 16, 4, metal); c.rect(12, 6, 3, 2, P.ink); c.rect(18, 6, 3, 2, P.ink)
  for (const y of [28, 50]) tube(8, y, 16, 5, [P.warm[1], P.warm[3], P.warm[2], P.warm[1], P.warm[0]])
  for (let i = 0; i < 26; i++) c.rect(10 + Math.floor(hash(i, 1, 41) * 11), 16 + Math.floor(hash(i, 2, 41) * 58), 1, 2, P.warm[2])
  c.ellipse(16, 76, 11, 4, W[2]); c.ellipse(16, 74, 9, 2.5, W[4])
  c.outline()
})

prop('notice', 16, 12, (c) => paper(c, 2, 2))

// ---------------------------------------------------------------- mooring stumps
;[[24, 40, 1], [24, 30, 2], [24, 22, 3]].forEach(([w, h, i]) => prop(`post-${i}`, w, h, (c) => {
  c.rect(5, 7, 14, h - 10, (u) => [W[3], W[4], W[4], W[3], W[3], W[3], W[2], W[2], W[2], W[2], W[1], W[1], W[1], W[0]][u])
  for (let k = 0; k < 8; k++) c.rect(6 + Math.floor(hash(k, i, 51) * 11), 10 + Math.floor(hash(k, i + 9, 51) * (h - 16)), 1, 3, W[1])
  c.ellipse(12, h - 4, 7, 3, W[1])
  c.ellipse(12, 7, 8, 5, W[1]); c.ellipse(12, 6, 7, 4, W[5]); c.ellipse(12, 6, 4.5, 2.5, W[3]); c.ellipse(12, 6, 2.5, 1.2, W[5])
  if (i === 1) { c.rect(5, 16, 14, 4, P.dry[0]); c.rect(5, 16, 14, 1, P.dry[2]); c.rect(5, 18, 14, 1, P.dry[1]) }
  c.outline()
}))

// ---------------------------------------------------------------- unlit campfire
export function logs(c, ox, oy) {
  const log = (x0, y0, x1, y1) => {
    c.line(ox + x0, oy + y0, ox + x1, oy + y1, W[2], 6)
    c.line(ox + x0, oy + y0 - 1, ox + x1, oy + y1 - 1, W[3], 3)
    c.line(ox + x0, oy + y0 - 2, ox + x1, oy + y1 - 2, W[4])
    c.ellipse(ox + x1, oy + y1, 3.5, 3.5, W[1]); c.ellipse(ox + x1, oy + y1, 2.5, 2.5, P.warm[4]); c.set(ox + x1, oy + y1, P.warm[2])
  }
  log(28, 18, 8, 8); log(28, 18, 48, 9); log(28, 18, 4, 22); log(28, 18, 52, 23); log(28, 16, 25, 3); log(28, 18, 16, 31); log(28, 18, 41, 31)
  c.ellipse(ox + 28, oy + 19, 7, 5, P.ink); c.ellipse(ox + 28, oy + 18, 5, 3, P.earth[1])
  for (const [x, y] of [[26, 17], [31, 19], [28, 21]]) c.rect(ox + x, oy + y, 2, 1, P.wall[4])
}
prop('campfire-unlit', 60, 40, (c) => { logs(c, 2, 2); c.outline() })

// ---------------------------------------------------------------- plants and rocks
prop('puffballs', 32, 40, (c) => {
  for (const [x, y, r] of [[10, 12, 7], [22, 19, 6], [15, 27, 3.5]]) {
    c.line(x, y, 16, 37, P.grass[0], 2)
    c.ball(x, y, r, r, P.white, { rough: 0.25, salt: x })
  }
  for (const [dx, h] of [[-7, 7], [-2, 10], [4, 8], [8, 5]]) c.line(16 + dx / 2, 38, 16 + dx, 38 - h, P.grass[1], 2)
  c.outline(P.grass[0])
})
const reedHead = (c, x, y, lean) => {
  for (let i = 0; i < 9; i++) {
    const px = x + Math.round((lean * i) / 6)
    c.rect(px, y - i, i < 6 ? 3 : 2, 1, i > 5 ? P.white[3] : P.white[2])
    if (i % 2) { c.set(px - 1 * Math.sign(lean || 1), y - i, P.white[1]) }
  }
}
;[[[12, 6, -4], [24, 14, 5]], [[20, 4, 6], [10, 16, -3], [30, 20, 4]], [[18, 12, 3]]].forEach((heads, n) => prop(`reeds-${n + 1}`, 40, 56, (c) => {
  for (const [x, y, lean] of heads) {
    c.line(20, 52, x + 1, y + 6, P.dry[0], 1); c.line(x + 1, y + 6, x + 1, y, P.dry[0])
    reedHead(c, x, y + 4, lean)
  }
  for (const [dx, h, col] of [[-16, 14, 0], [-10, 22, 1], [-3, 16, 0], [6, 24, 1], [13, 17, 0], [18, 10, 0]]) {
    c.line(20 + dx / 4, 52, 20 + dx / 2, 52 - h, col ? P.dry[1] : P.dry[0], 2)
    c.line(20 + dx / 2, 52 - h, 20 + dx, 52 - h + 4, col ? P.dry[1] : P.dry[0])
  }
  c.outline('#2b1c3c', 190)
  c.rect(8, 54, 24, 1, P.water[4], 200); c.rect(13, 55, 14, 1, P.water[3], 180)
}))
function waterline(c, y, x0, x1) {
  for (let x = x0; x < x1; x++) if (hash(x >> 2, y, 61) < 0.7) c.set(x, y + (hash(x >> 3, 1, 61) < 0.5 ? 0 : 1), P.water[5], 210)
}
const STONE = [P.wall[0], '#565a7a', '#747897', '#969ab0', '#c2c4cc']
prop('rocks-large', 72, 52, (c) => {
  c.ball(24, 30, 17, 14, STONE, { salt: 62 }); c.ball(47, 33, 15, 11, STONE, { salt: 63 }); c.ball(38, 18, 11, 10, STONE, { salt: 64 }); c.ball(58, 40, 8, 6, STONE, { salt: 65 })
  for (let y = 43; y < 52; y++) c.px[y].fill(null)
  c.outline(); waterline(c, 43, 6, 68)
})
prop('rocks-small', 32, 24, (c) => {
  c.ball(12, 13, 9, 8, STONE, { salt: 66 }); c.ball(23, 16, 6, 5, STONE, { salt: 67 })
  for (let y = 19; y < 24; y++) c.px[y].fill(null)
  c.outline(); waterline(c, 19, 2, 31)
})
prop('frost-bush', 56, 64, (c) => {
  c.line(28, 62, 28, 30, W[1], 4)
  const leaves = ['#3b4c78', '#55709a', '#7c9cba', '#a9c8d4', '#dcecee']
  for (const [x, y, rx, ry] of [[28, 48, 24, 11], [18, 37, 15, 10], [39, 36, 15, 10], [28, 24, 17, 12], [28, 12, 10, 9]]) {
    c.ball(x, y, rx, ry, leaves.slice(0, 4), { rough: 0.9, salt: x + y })
    for (let k = 0; k < rx; k++) {
      const a = Math.PI * (0.9 + (k / rx) * 1.2), px = x + Math.cos(a) * (rx + 1), py = y + Math.sin(a) * (ry + 1)
      c.line(Math.round(x + Math.cos(a) * rx * 0.6), Math.round(y + Math.sin(a) * ry * 0.6), Math.round(px), Math.round(py), leaves[k % 3 === 0 ? 4 : 3])
    }
  }
  c.outline()
})

prop('cauldron', 36, 36, (c) => {
  const iron = ['#1b1630', '#2c2646', '#403a5e', '#5b5680', '#8884a8']
  c.ball(18, 21, 15, 13, iron, { rough: 0.2 })
  c.ellipse(18, 11, 14, 6.5, iron[3]); c.ellipse(18, 10, 13, 5.5, iron[4]); c.ellipse(18, 11, 11, 4.5, P.ink); c.ellipse(18, 13, 9, 2.5, P.earth[2])
  c.rect(8, 32, 5, 3, iron[1]); c.rect(23, 32, 5, 3, iron[1])
  c.outline()
})

export function saveProps() {
  for (const [name, c] of Object.entries(props)) c.save(guard(path.join(OUT, `${name}.png`)))
  console.log(Object.keys(props).length, 'props')
}
if (process.argv[1]?.endsWith('props.mjs')) saveProps()
