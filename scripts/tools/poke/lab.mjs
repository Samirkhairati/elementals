// The laboratory, in the coordinates of the older `lab.png`: its doorway (objects/lab-door, 30 x 36) is x 59..88, y 191..226.
import { hash } from '../pixelPicture.mjs'
import {
  BROWNS, METALS, SANDS, STONES, WOODS, bend, castOnDeck, chip, collar, crack, deckRoof, doors, flake, glazing, goods, letters, level, masonry, mast,
  moss, picture, planks, rust, shadow, shrub, slab, stain, steps, tone, tube, upright, wear,
} from './kit.mjs'

const NAME = [
  ['#####.#####', '..#....#.#.', '..#....#.#.', '.#.....#.#.', '.####..#.#.', '##..#.#####', '.#..#..#.#.', '.#..#..#.#.', '.####..#.#.', '.#..#.#..#.', '......#..#.'],
  ['.....#.....', '###########', '#..#...#..#', '..#.....#..', '.#...#...#.', '.....#.....', '..######...', '....#..#...', '....#..#...', '...#...#..#', '.##....####'],
  ['#####....#.', '.......##..', '.####.#....', '.#..#.#....', '.#..#.#####', '.####.#..#.', '.#....#..#.', '.#....#..#.', '#....#...#.', '#....#...#.', '#...#....#.'],
]

/** How steeply the scene is seen: a circle lying flat looks `SIN` times as high as it is wide. */
const SIN = 0.42, COS = Math.sqrt(1 - SIN * SIN)

/** The observatory: a round drum, a half sphere with an open slit on it, and the telescope looking out along the slit. */
function observatory(g, cx, cy, r, drum) {
  const { px, rect, ellipse } = g, turn = (50 * Math.PI) / 180, up = (47 * Math.PI) / 180, open = new Set()
  // the drum: its foot, its side, its rim
  ellipse(cx, cy + drum, r + 4, (r + 4) * SIN, 'out'); rect(cx - r - 4, cy, cx + r + 4, cy + drum, 'out'); ellipse(cx, cy, r + 4, (r + 4) * SIN, 'out'); ellipse(cx, cy, r + 3, (r + 3) * SIN, 'metL')
  for (let x = cx - r - 3; x <= cx + r + 3; x++) {
    const u = (x - cx) / (r + 3), low = Math.round(cy + (r + 3) * SIN * Math.sqrt(Math.max(0, 1 - u * u)))
    for (let y = low - 2; y <= low + drum; y++) px(x, y, y < low + 1 ? (u < 0.4 ? 'metHi' : 'metL') : y === low + 1 ? 'metX' : u < -0.8 ? 'met' : u < 0.1 ? 'metL' : u < 0.65 ? 'met' : 'metD')
    if ((x - cx) % 13 === 0) for (let y = low + 2; y <= low + drum; y++) px(x, y, 'metX')
  }
  // the half sphere: every pixel is a point on it, known by its height and its direction
  for (let y = cy - r - 2; y <= cy + r; y++) for (let x = cx - r - 2; x <= cx + r + 2; x++) {
    const u = (x - cx) / r, v = (cy - y) / r, q = u * u + v * v
    if (q > 1) { if (q < (1 + 1.3 / r) ** 2 && y < cy + 2) px(x, y, 'out'); continue }
    const w = Math.sqrt(1 - q), height = v * COS + w * SIN, near = w * COS - v * SIN
    if (height < 0) { if (height > -0.05) px(x, y, 'out'); continue }
    const along = u * Math.sin(turn) + near * Math.cos(turn), across = u * Math.cos(turn) - near * Math.sin(turn), wide = 0.31
    if (Math.abs(across) < wide && along > -0.12) {
      if (Math.abs(across) < wide - 0.04 && along > -0.07) open.add(`${x},${y}`)
      // the slit: we look into the dark, past the thickness of the shell on the far side
      px(x, y, Math.abs(across) > wide - 0.04 || along < -0.07 ? 'out' : across > wide - 0.12 ? 'domeX' : height < 0.16 ? 'tealX' : hash(x >> 1, y >> 1, 5) > 0.93 ? 'glassD' : 'glassX'); continue
    }
    const light = -u * 0.55 + height * 0.62 + near * 0.38, azimuth = (Math.atan2(u, near) * 180) / Math.PI, climb = (Math.asin(Math.min(1, height)) * 180) / Math.PI
    const t = light + (hash(x >> 1, y >> 1, 9) - 0.5) * 0.07
    px(x, y, t > 0.98 ? 'domeHi' : t > 0.72 ? 'domeL' : t > 0.36 ? 'dome' : t > 0.02 ? 'domeD' : 'domeX')
    if (Math.abs(across) < wide + 0.09 && along > -0.22) { px(x, y, across < 0 ? 'domeHi' : 'domeD'); continue } // the slit's frame
    const step = 1.15 / r * 57.3, meridian = ((azimuth + 360 + 14) % 36) * Math.cos((climb * Math.PI) / 180)
    if (climb < 74 && meridian < step) px(x, y, 'domeX')
    else if (climb < 74 && meridian < step * 2) tone(g, x, y, -1)
    for (const ring of [27, 52]) if (Math.abs(climb - ring) < step * 0.52) px(x, y, 'domeX')
  }
  // the telescope: a tube along (turn, up), its near end an ellipse because it points partly at us
  const X = Math.cos(up) * Math.sin(turn), Y = Math.cos(up) * Math.cos(turn), Z = Math.sin(up), sx = X, sy = -(Z * COS - Y * SIN), len = Math.hypot(sx, sy), ax = sx / len, ay = sy / len, face = Y * COS + Z * SIN
  const ox = cx, oy = cy - 1
  const barrel = (from, to, R) => {
    const reach = to + R + 3
    for (const pass of ['out', 'body']) for (let y = Math.floor(oy - reach); y <= oy + reach; y++) for (let x = Math.floor(ox - reach); x <= ox + reach; x++) {
      const a = (x - ox) * ax + (y - oy) * ay, b = -(x - ox) * ay + (y - oy) * ax, e = pass === 'out' ? 1.2 : 0, k = b / (R + e)
      if (Math.abs(k) > 1) continue
      const bow = face * (R + e) * Math.sqrt(1 - k * k)
      if (a < from - e || a > to + bow || (a < r * len + 1 && !open.has(`${x},${y}`))) continue // inside the dome it shows through the slit only
      if (pass === 'out') { px(x, y, 'out'); continue }
      px(x, y, a < from + 1.4 ? 'metD' : k < -0.86 ? 'metL' : k < -0.32 ? 'metHi' : k < 0.12 ? 'metL' : k < 0.58 ? 'met' : 'metD')
    }
  }
  barrel(4, 24, 4); barrel(17, 45, 7.4); barrel(43, 53, 8.8)
  // its glass
  const gx = ox + ax * 53, gy = oy + ay * 53
  const lens = (R, c) => { for (let y = Math.floor(gy - R - 1); y <= gy + R + 1; y++) for (let x = Math.floor(gx - R - 1); x <= gx + R + 1; x++) { const a = (x - gx) * ax + (y - gy) * ay, b = -(x - gx) * ay + (y - gy) * ax; if ((a / (R * face)) ** 2 + (b / R) ** 2 <= 1) px(x, y, typeof c === 'string' ? c : c(a, b)) } }
  lens(8.8, 'metHi'); lens(7.4, 'out'); lens(6.3, (a, b) => (b < -1.5 && a > -2 ? 'glassD' : 'glassX')); px(Math.round(gx - 2), Math.round(gy - 3), 'glassHi'); px(Math.round(gx - 1), Math.round(gy - 3), 'glassL')
}

/** A dish on a stand, looking up and to the left; its hollow is lit on the side away from the light. */
function dish(g, cx, cy, r, foot) {
  const { rect, px, line } = g, ellipse = (x, y, a, b, c) => g.ellipse(x + 0.5, y + 0.5, a, b, c)
  rect(cx + 2, cy, cx + 8, foot, 'out'); rect(cx + 3, cy, cx + 7, foot - 1, 'met'); rect(cx + 4, cy, cx + 4, foot - 1, 'metHi'); rect(cx + 7, cy, cx + 7, foot - 1, 'metD'); rect(cx - 1, foot - 3, cx + 11, foot + 1, 'out'); rect(cx, foot - 2, cx + 10, foot - 1, 'metL'); rect(cx, foot, cx + 10, foot, 'metD')
  ellipse(cx + 2, cy + 1.5, r + 0.6, r - 0.4, 'out'); ellipse(cx + 1.4, cy + 1, r, r - 1, 'metX') // the back of the bowl, seen past the rim
  ellipse(cx, cy, r + 1, r, 'out'); ellipse(cx, cy, r, r - 1, 'metHi')
  for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) {
    const u = (x - cx) / (r - 1.6), v = (y - cy) / (r - 2.6)
    if (u * u + v * v > 1) continue
    const t = u * 0.7 + v * 0.75 + (hash(x >> 1, y >> 1, 3) - 0.5) * 0.12
    px(x, y, t > 0.42 ? 'cream' : t > 0 ? 'stoneHi' : t > -0.5 ? 'metHi' : 'metL')
  }
  for (const [dx, dy] of [[-8, -7], [8, -7], [0, 10]]) line(cx + dx, cy + dy, cx, cy, 'metD')
  ellipse(cx, cy, 3, 3, 'out'); ellipse(cx, cy, 2, 2, 'met'); px(cx - 1, cy - 1, 'metHi')
}

function roofs(g) {
  const { rect } = g
  // the wing on the left: a flat roof with the machine room, the mast and the dish
  deckRoof(g, { x0: 19, x1: 53, y0: 42, y1: 92, wall: 8, side: 4, front: 5, back: 4, ramp: SANDS, joint: 40 })
  castOnDeck(g, 32, 74, 48, 80)
  slab(g, 28, 34, 47, 44, 75, BROWNS); rect(37, 34, 37, 75, 'brownD'); rect(28, 58, 47, 58, 'brownD'); rect(31, 62, 36, 74, 'out'); rect(32, 63, 35, 74, 'metD'); rect(32, 63, 32, 74, 'met'); rect(40, 49, 45, 54, 'out'); for (const y of [50, 52]) rect(41, y, 44, y, 'metD')
  rect(29, 21, 32, 40, 'out'); rect(30, 21, 31, 39, 'met'); rect(30, 21, 30, 39, 'metL'); rect(44, 21, 47, 40, 'out'); rect(45, 21, 46, 39, 'met'); rect(45, 21, 45, 39, 'metL'); level(g, 29, 47, 19, 3)
  mast(g, 38, -7, 39, { arm: 4, tip: 'lamp' })
  dish(g, 17, 66, 13, 84)
  // the tower on the right with the observatory
  deckRoof(g, { x0: 54, x1: 132, y0: 17, y1: 67, wall: 8, side: 4, front: 5, back: 4, ramp: SANDS, joint: 26 })
  for (let y = 40; y < 62; y++) for (let x = 60; x < 128; x++) if (((x - 97) / 34) ** 2 + ((y - 51) / 14) ** 2 < 1 && String(g.at(x, y)).startsWith('deck')) g.px(x, y, 'deckX')
  observatory(g, 93, 42, 29, 6)
}

function facade(g) {
  const { rect, px } = g
  // the tower's front: a stone frame round the great window
  rect(53, 67, 133, 236, 'out'); rect(54, 68, 132, 180, 'sand'); rect(54, 68, 132, 68, 'sandD'); rect(54, 69, 132, 69, 'sandHi'); rect(54, 69, 54, 172, 'sandL'); rect(132, 70, 132, 180, 'sandD'); rect(54, 79, 132, 80, 'sandD')
  for (const x of [69, 103]) rect(x, 70, x, 80, 'sandDD'); for (const y of [108, 140]) { rect(54, y, 68, y, 'sandDD'); rect(54, y + 1, 68, y + 1, 'sandL') }
  rect(69, 81, 129, 166, 'out'); rect(124, 82, 128, 165, 'glassD'); rect(125, 82, 125, 165, 'glass'); rect(128, 82, 128, 165, 'glassX')
  const bars = glazing(g, 71, 83, 122, 163, { posts: [82, 104], bars: [119], tones: ['glassL', 'glassD', 'glassX', 'tealX'] })
  // two floors of the laboratory in its own light
  rect(78, 91, 101, 92, 'glassHi'); for (const [a, b, c, d] of [[73, 105, 80, 113], [85, 105, 90, 113], [98, 103, 116, 113], [92, 127, 102, 134], [107, 127, 118, 145], [73, 127, 80, 134]]) { rect(a, b, c, d, 'glassL'); rect(a, b, c, b, 'glassHi') }
  rect(72, 114, 121, 115, 'glass'); rect(95, 129, 99, 130, 'cream'); rect(113, 130, 115, 131, 'cream'); rect(77, 109, 78, 111, 'cream'); rect(87, 107, 87, 112, 'cream')
  rect(73, 145, 121, 146, 'glassL'); goods(g, 85, 104, 144, 8, [['glass', 'glassL'], ['glassL', 'glassHi'], ['glassX', 'glassD']], 3); goods(g, 72, 82, 144, 6, [['glass', 'glassL'], ['glassL', 'glassHi']], 8)
  for (const [x, y] of [[76, 150], [92, 151], [109, 149]]) { g.ellipse(x + 2, y, 2.6, 2.6, 'glassX'); rect(x - 1, y + 3, x + 6, 162, 'glassX'); rect(x + 3, y + 3, x + 6, y + 4, 'tealX') } // people at their desks
  for (let i = 0; i < 12; i++) for (const k of [0, 1, 5]) px(119 - i + (k === 5 ? 3 : k), 93 + i + (k === 5 ? 4 : 0), 'glassL'); for (let i = 0; i < 9; i++) for (const k of [0, 1]) px(100 - i + k, 137 + i, 'glass')
  bars(); shadow(g, 71, 122, 83, 4)
  slab(g, 70, 165, 132, 168, 180, SANDS); for (const x of [96]) rect(x, 165, x, 180, 'sandD')
  // the wing's front: a cornice and the sign
  rect(18, 92, 54, 236, 'out'); rect(19, 106, 53, 173, 'sandD')
  rect(20, 107, 58, 172, 'out'); rect(21, 108, 57, 171, 'glassD'); rect(21, 108, 57, 109, 'glassX'); rect(21, 110, 21, 171, 'glassHi'); rect(22, 110, 22, 171, 'glass'); rect(56, 110, 57, 171, 'glassX'); rect(23, 168, 55, 168, 'glass'); rect(21, 171, 57, 171, 'glassX')
  for (const [x, y] of [[24, 112], [54, 112], [24, 166], [54, 166]]) px(x, y, 'glassX')
  for (let y = 112; y < 168; y++) for (let x = 24; x < 56; x++) if (hash(x >> 2, y >> 1, 17) > 0.95) px(x, y, 'glass')
  slab(g, 19, 89, 67, 93, 105, SANDS); rect(45, 89, 45, 105, 'sandD'); shadow(g, 21, 57, 110, 3); shadow(g, 59, 67, 107, 3)
}

function groundFloor(g) {
  const { rect } = g
  rect(24, 181, 131, 236, 'out')
  planks(g, 19, 187, 24, 235, WOODS, 6, 3); shadow(g, 19, 24, 187, 5)
  for (const [a, b] of [[26, 55], [92, 130]]) { rect(a, 182, b, 221, 'sand'); rect(a, 182, a, 221, 'sandHi'); rect(a + 1, 182, a + 1, 221, 'sandL'); rect(b, 182, b, 221, 'sandD'); masonry(g, a, 223, b, 235, STONES, 13, 6, 3); rect(a, 222, b, 222, 'out') }
  for (const x of [48, 99]) rect(x, 188, x, 221, 'sandD')
  const thin = glazing(g, 37, 192, 45, 213, { bars: [202] }); rect(39, 205, 43, 212, 'glassL'); thin(); slab(g, 34, 215, 48, 215, 217, SANDS)
  const pair = glazing(g, 102, 193, 118, 208, { posts: [109] }); rect(104, 200, 107, 207, 'glassL'); rect(113, 199, 116, 207, 'glassL'); pair(); slab(g, 100, 210, 120, 210, 212, SANDS)
  shadow(g, 26, 130, 182, 6, 2); shadow(g, 26, 130, 188, 3)
  rect(56, 182, 91, 236, 'out'); rect(57, 186, 90, 190, 'glassX'); tube(g, 64, 187, 84, 188, 'glassL', 'tealHi')
  rect(57, 191, 57, 226, 'metX'); rect(90, 191, 90, 226, 'metX')
  doors(g, 59, 191, 88, 226, ['glassL', 'glass', 'glassD'], 13)
  rect(99, 186, 121, 191, 'out'); rect(100, 187, 120, 190, 'brownX'); tube(g, 104, 188, 116, 188)
  slab(g, 20, 172, 96, 175, 185, SANDS); for (const x of [46, 72]) rect(x, 172, x, 185, 'sandD')
  steps(g, 58, 89, [228, 233], 238, 1)
  slab(g, 111, 213, 131, 217, 237, STONES)
}

export function lab() {
  const g = picture(160, 256, 6, 15)
  const { rect, px } = g
  // --- pipes behind the building
  bend(g, [[22, 50], [16, 50], [13, 53], [13, 60]], 3)
  upright(g, 10, 92, 204); bend(g, [[22, 109], [12, 109], [8, 112], [8, 157], [12, 161], [22, 161]], 3); collar(g, 4, 119, 11); collar(g, 4, 142, 11); slab(g, 7, 179, 13, 182, 192, STONES)
  slab(g, 15, 166, 19, 168, 226, WOODS); slab(g, 5, 203, 13, 207, 234, BROWNS)
  bend(g, [[131, 64], [140, 64], [144, 67], [144, 76]], 3); upright(g, 141, 74, 204); collar(g, 140, 88, 147); slab(g, 141, 100, 149, 104, 117, SANDS)
  upright(g, 134, 78, 230, 5); collar(g, 133, 114, 139); collar(g, 133, 150, 139); slab(g, 134, 160, 139, 163, 194, METALS)
  slab(g, 140, 203, 149, 209, 233, STONES); rect(140, 222, 149, 222, 'stoneDD')

  roofs(g); facade(g); groundFloor(g)
  bend(g, [[131, 127], [141, 127], [146, 130], [146, 176], [142, 180], [137, 180]], 2.8); collar(g, 142, 142, 149); collar(g, 142, 160, 149)
  slab(g, 11, 225, 35, 229, 238, BROWNS); rect(12, 226, 34, 228, 'brownX')

  wear(g, -6, -15, 153, 240)
  for (const [x, y, w] of [[74, 63, 2], [112, 63, 3], [30, 89, 2], [58, 89, 2], [84, 165, 3], [118, 165, 2], [38, 172, 2], [82, 172, 3], [70, 228, 2], [80, 233, 2], [122, 213, 2], [24, 60, 1]]) chip(g, x, y, w, y > 200 ? STONES : SANDS)
  for (const [x, y, w, n] of [[56, 82, 3, 24], [64, 110, 3, 22], [60, 142, 4, 20], [84, 70, 4, 8], [118, 70, 5, 9], [30, 94, 4, 9], [50, 94, 4, 10], [28, 176, 3, 7], [88, 176, 4, 8], [122, 169, 4, 9], [28, 196, 3, 18], [51, 196, 3, 20], [124, 192, 4, 16], [94, 196, 3, 18], [116, 218, 4, 14], [142, 210, 4, 14], [30, 46, 3, 18], [13, 229, 4, 8], [128, 90, 1, 40]]) stain(g, x, y, w, n)
  for (const [x, y, n] of [[38, 12, 7], [11, 96, 8], [6, 124, 9], [143, 80, 9], [135, 84, 9], [147, 146, 8], [136, 168, 9], [22, 74, 6], [62, 46, 6], [118, 47, 6]]) rust(g, x, y, n)
  crack(g, [[57, 118], [59, 122], [57, 126]]); crack(g, [[126, 170], [124, 174], [126, 177]]); crack(g, [[126, 224], [124, 229], [126, 233]]); crack(g, [[96, 210], [94, 214], [96, 217]])
  flake(g, 28, 211, ['dd..', 'dDd.', 'DDDd', 'dDd.']); flake(g, 126, 198, ['.dd', 'dDd', 'dDD', '.dd'])
  moss(g, 24, 83, ['.m..', 'mlm.', 'lhll']); moss(g, 44, 82, ['..m.', '.mlm', 'mlhl']); moss(g, 124, 58, ['..m', '.ml', 'mlh']); moss(g, 36, 233, ['..m..', '.mlm.', 'mllhl']); moss(g, 50, 233, ['.m..', 'mlmm', 'lhll']); moss(g, 91, 234, ['.m..', 'mlmm', 'lhll']); moss(g, 101, 233, ['..m..', 'mmlm.', 'lhllm'])
  moss(g, 131, 234, ['.m...', 'mlmm.', 'lhllm']); moss(g, 145, 230, ['..m..', '.mlm.', 'mllhl']); moss(g, 2, 231, ['.m..', 'mlmm', 'lhll'])

  // --- the sign: a flask over the name
  for (const [d, c] of [[1, 'glassX'], [0, 'cream']]) {
    rect(33 + d, 117 + d, 45 + d, 119 + d, c); for (const [a, b] of [[35, 28], [42, 49]]) g.strokes([[a + d, 120 + d], [a + d, 128 + d], [b + d, 140 + d], [b + d, 143 + d]], c, 2); rect(29 + d, 143 + d, 49 + d, 145 + d, c)
  }
  g.poly([[33, 137], [46, 137], [49, 142], [49, 143], [30, 143], [30, 142]], 'glassL'); rect(33, 137, 45, 137, 'glassHi'); rect(35, 139, 36, 140, 'cream'); px(42, 140, 'cream'); px(40, 133, 'glassHi'); px(38, 130, 'glassHi'); rect(41, 134, 42, 135, 'glassL')
  NAME.forEach((k, i) => letters(g, 22 + i * 12, 151, k, 'cream', null))
  tube(g, 135, 92, 136, 105)
  shrub(g, 23, 217, 12, 9, 5)
  return g
}
