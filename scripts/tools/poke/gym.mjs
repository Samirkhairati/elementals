// The gym, in the coordinates of the older `gym.png`: its doorway (objects/gym-door, 35 x 37) is x 80..114, y 158..194.
// One block, even on both sides of its door (x 97): a flat roof, two corner pillars, two window bays set back behind the long
// cloths, a portal frame standing out in the middle, and in front of it all, on the ground, the troughs and the stairs.
import {
  RAMPS, SANDS, STONES, bend, castOnDeck, chip, collar, crack, deckRoof, doors, flake, fray, glazing, letters, level, masonry, mast, moss, pennant,
  picture, planks, rail, rust, shadow, shrub, slab, stain, steps, tube, upright, vent, wear,
} from './kit.mjs'

const JI = ['.......#.#.', '.##.....#.#', '..##.......', '##........#', '.##......##', '........##.', '.......##..', '.....###...', '.#####.....', '..##.......']
const MU = ['....###....', '....##.....', '...##......', '...##......', '..##...#...', '..##...##..', '.##.....##.', '.#########.', '##########.', '.........##']
const HALL = ['redHi', 'redL', 'redM', 'redD', 'redX']

/** The gym's ball: two half rings round a disc. */
function ball(g, cx, cy, r, colour, shade) {
  for (const [d, c] of shade ? [[1, shade], [0, colour]] : [[0, colour]]) for (let y = Math.floor(cy - r); y <= cy + r; y++) for (let x = Math.floor(cx - r); x <= cx + r; x++) {
    const q = Math.hypot(x - cx, y - cy)
    if (q < r * 0.33 || (q <= r && q > r * 0.55 && Math.abs(y - cy) > r * 0.11)) g.px(x + d, y + d, c)
  }
}
/** Both sides of the door at once: `draw(mirror)` gets the function that carries a column to this side. */
const both = (draw) => { draw((x) => x, 'left'); draw((x) => 194 - x, 'right') }
/** `slab` between two columns of the left half, on either side. */
const pair = (g, x0, y0, x1, yTop, y1, ramp) => both((m) => slab(g, Math.min(m(x0), m(x1)), y0, Math.max(m(x0), m(x1)), yTop, y1, ramp))

function roof(g) {
  const { rect, px } = g
  rail(g, 40, 160, -20, -8, [46, 72, 98, 122, 148])
  deckRoof(g, { x0: 23, x1: 171, y0: -10, y1: 49, wall: 10, side: 5, front: 5, back: 4, ramp: STONES, joint: 23 })
  // pipes along the far wall
  level(g, 44, 72, 3, 4); level(g, 40, 72, 11, 4); collar(g, 54, 2, 57, 5); level(g, 122, 140, 6, 4)
  // the hall's red roof between two stone fins, all of it standing on the deck
  castOnDeck(g, 78, 30, 133, 42); for (let y = 24; y < 43; y++) rect(130, y, 130 + Math.round((43 - y) / 5), y, 'deckX')
  slab(g, 77, -9, 117, 10, 34, HALL); rect(78, 12, 116, 33, 'redM'); rect(77, 12, 77, 33, 'red')
  for (const [y, off] of [[-9, 0], [1, 5], [12, 0], [23, 5]]) { if (y !== -9 && y !== 12) { rect(77, y - 1, 117, y - 1, 'redD'); rect(77, y, 117, y, y < 11 ? 'redHi' : 'red') } for (let x = 87 + off; x < 117; x += 10) rect(x, y, x, Math.min(33, y + (y === 1 ? 9 : 9)), 'redD') }
  for (let y = -9; y <= 34; y++) for (const x of [77, 78]) px(x, y, y > 10 ? 'redD' : 'redM')
  pair(g, 67, -13, 75, 10, 40, SANDS)
  mast(g, 35, -13, 34, { arm: -5, tip: 'lamp' })
  vent(g, 137, 161, -18, -8, 24, 30)
}

function front(g) {
  const { rect, px } = g
  // the wall under the roof's edge
  rect(22, 49, 172, 206, 'out'); masonry(g, 23, 50, 171, 70, STONES, 14, 7, 3); rect(23, 50, 171, 51, 'stoneX'); shadow(g, 23, 171, 52, 4)
  // window bays, set back between pillar and portal
  both((m, side) => {
    const a = Math.min(m(37), m(61)), b = Math.max(m(37), m(61))
    rect(a - 1, 62, b + 1, 206, 'out'); rect(a, 63, b, 71, 'stoneD'); rect(a, 63, b, 65, 'stoneDD')
    const bars = glazing(g, a, 73, b, 103, { posts: [a + 7, a + 16], bars: [94], tones: ['glassHi', 'glassL', 'glass', 'glassD'] })
    rect(a + 9, 80, a + 14, 93, 'glassL'); rect(a + 1, 97, b - 1, 102, 'glass'); rect(a + 1, 97, b - 1, 97, 'glassL')
    for (let i = 0; i < 9; i++) for (const k of [0, 1, 4]) if (b - 2 - i + k < b) px(b - 3 - i + k, 81 + i, 'glassHi')
    bars(); rect(a, 104, b, 206, 'out'); planks(g, a, 105, b, 205, RAMPS.brown.slice(1).concat('brownX'), 6, 5)
    if (side === 'right') tube(g, a + 9, 68, b - 6, 69)
  })
  // corner pillars: a top of their own, a front, courses
  pair(g, 22, 42, 35, 49, 206, SANDS); both((m) => { const a = Math.min(m(22), m(35)); for (const y of [84, 122, 160]) { rect(a, y, a + 13, y, 'sandDD'); rect(a, y + 1, a + 13, y + 1, 'sandL') } })
  pair(g, 20, 192, 36, 196, 216, STONES)
  // the ledges the cloths hang from
  pair(g, 36, 104, 61, 107, 112, STONES)
}

function portal(g) {
  const { rect } = g
  // its shadow on what lies to the right of it
  shadow(g, 134, 137, 66, 38); shadow(g, 134, 140, 113, 84)
  // the entrance, deep in the frame
  rect(69, 66, 125, 197, 'out'); rect(70, 128, 124, 196, 'metX')
  rect(70, 128, 124, 139, 'tealX'); rect(70, 128, 124, 129, 'out'); rect(70, 135, 124, 139, 'glassX'); for (const x of [80, 106]) { rect(x - 2, 134, x + 10, 139, 'glassD'); tube(g, x, 131, x + 8, 132) }
  slab(g, 70, 141, 124, 143, 149, STONES.slice(2)); tube(g, 82, 152, 112, 153)
  // the reveals: the inner sides of the frame, less lit
  for (const [a, b, c] of [[70, 77, 'stoneD'], [117, 124, 'stone']]) { rect(a, 128, b, 196, 'out'); rect(a, 128, b - 1 + (a > 100 ? 1 : 0), 196, c); rect(a, 128, b, 133, 'stoneDD'); fray(g, a, b, 134, 'stoneDD'); rect(a > 100 ? a : b - 1, 134, a > 100 ? a : b - 1, 196, a > 100 ? 'stoneL' : 'stoneDD'); for (const y of [150, 172]) rect(a, y, b - 1, y, 'stoneDD') }
  rect(78, 155, 116, 196, 'out'); doors(g, 80, 158, 114, 194, ['tileL', 'glassD', 'glassX'], 12)
  // the sign's field, set back in the frame
  rect(70, 69, 124, 111, 'redD'); rect(70, 69, 124, 71, 'redX'); fray(g, 70, 124, 72, 'redX'); rect(70, 69, 71, 111, 'redX'); rect(124, 72, 124, 111, 'signD')
  for (const x of [88, 106]) rect(x, 72, x, 111, 'redX')
  // the frame: two columns, a beam on top of them, a second one over the entrance
  for (const x of [61, 126]) { slab(g, x, 60, x + 7, 62, 200, STONES); for (const y of [90, 136, 164]) { rect(x, y, x + 7, y, 'stoneDD'); rect(x, y + 1, x + 7, y + 1, 'stoneL') } }
  slab(g, 59, 54, 135, 59, 68, STONES); for (const x of [78, 97, 116]) rect(x, 54, x, 68, 'stoneD')
  slab(g, 61, 111, 133, 115, 127, STONES); for (const x of [84, 110]) rect(x, 111, x, 127, 'stoneD')
}

function ground(g) {
  const { rect } = g
  // stairs between two blocks
  steps(g, 75, 119, [196, 204, 211, 218], 224, 0); for (const [x, y, z] of [[90, 197, 201], [106, 205, 208], [86, 212, 215], [101, 219, 221]]) rect(x, y, x, z, 'stoneD')
  // troughs with a low hedge: earth seen from above, then their front
  pair(g, 37, 197, 60, 210, 224, STONES); both((m) => { const a = Math.min(m(37), m(60)); rect(a + 2, 199, a + 21, 208, 'woodX'); rect(a + 2, 199, a + 21, 200, 'out2') })
  pair(g, 62, 188, 73, 198, 225, SANDS)
}

export function gym() {
  const g = picture(192, 256, -1, 29)
  const { rect } = g
  // --- pipes and plinths behind the building
  bend(g, [[24, 32], [16, 32], [13, 35], [13, 44]], 3.2); upright(g, 10, 42, 200); for (const y of [50, 74, 142]) collar(g, 9, y, 16)
  upright(g, 17, 60, 200, 4); slab(g, 8, 166, 18, 171, 214, STONES); rect(8, 192, 18, 192, 'stoneDD')
  bend(g, [[170, 30], [177, 30], [181, 33], [181, 44]], 3.2); upright(g, 178, 42, 206); for (const y of [54, 130, 152]) collar(g, 177, y, 184); upright(g, 173, 56, 206, 4)
  slab(g, 174, 86, 187, 91, 124, STONES); slab(g, 175, 180, 185, 185, 216, STONES); slab(g, 177, 208, 188, 212, 222, STONES)

  roof(g); front(g); portal(g); ground(g)
  // --- the long cloths, a hand's breadth in front of the bays
  shadow(g, 40, 61, 113, 74); shadow(g, 137, 158, 113, 74); shadow(g, 45, 58, 186, 3); shadow(g, 142, 155, 186, 3)
  both((m) => { const a = Math.min(m(38), m(58)); for (const x of [a + 1, a + 18]) { rect(x - 1, 110, x + 2, 115, 'out'); rect(x, 110, x + 1, 114, 'metL') } pennant(g, a, 114, a + 20, 170, 12, ['flame', 'flameD'], ['flameHi', 'flameL', 'flameD'], 'flameHi') })
  // --- the hanging sign
  for (const y of [88, 126]) { rect(18, y - 1, 24, y + 3, 'out'); rect(18, y, 23, y + 2, 'met'); rect(18, y, 23, y, 'metHi') }
  rect(1, 83, 21, 136, 'out'); rect(2, 84, 20, 135, 'sign'); rect(19, 88, 20, 135, 'signD'); rect(2, 84, 20, 87, 'flameL'); rect(2, 84, 20, 84, 'flameHi'); rect(2, 87, 20, 87, 'flameD'); rect(2, 88, 20, 89, 'signD'); rect(2, 90, 2, 133, 'redL'); rect(4, 131, 18, 131, 'redHi'); rect(2, 134, 20, 135, 'redD')
  slab(g, 10, 208, 29, 212, 222, SANDS); rect(11, 209, 28, 211, 'woodX')

  wear(g, 1, -29, 192, 226)
  for (const [x, y, w] of [[58, 45, 2], [104, 45, 3], [146, 45, 2], [84, 54, 2], [120, 54, 3], [74, 111, 2], [104, 111, 3], [44, 104, 2], [146, 104, 2], [26, 42, 2], [168, 42, 2], [66, 188, 2], [126, 188, 2], [94, 204, 2], [110, 211, 3], [82, 218, 2], [48, 197, 2], [150, 197, 2], [24, 0, 1]]) chip(g, x, y, w)
  for (const [x, y, w, n] of [[66, 60, 3, 8], [98, 60, 5, 8], [128, 60, 3, 8], [72, 116, 4, 9], [100, 116, 5, 9], [124, 116, 3, 10], [24, 52, 4, 26], [163, 52, 5, 30], [30, 124, 3, 24], [164, 124, 4, 24], [62, 138, 3, 22], [129, 92, 3, 18], [128, 138, 3, 22], [40, 211, 4, 10], [54, 211, 3, 9], [138, 211, 4, 10], [64, 199, 4, 14], [126, 199, 4, 16], [70, 8, 3, 20], [120, 8, 3, 20], [178, 92, 4, 18], [10, 172, 4, 14], [178, 186, 4, 14]]) stain(g, x, y, w, n)
  for (const [x, y, n] of [[84, 9, 10], [112, 9, 7], [139, -4, 9], [159, 2, 7], [11, 54, 9], [12, 146, 9], [179, 58, 9], [180, 134, 9], [36, 12, 6], [52, 5, 3]]) rust(g, x, y, n)
  crack(g, [[31, 64], [29, 69], [31, 73]]); crack(g, [[130, 176], [128, 180], [130, 184]]); crack(g, [[182, 98], [180, 103], [182, 107]])
  flake(g, 24, 170, ['dd..', 'dDd.', 'DDDd', 'dDd.', '.ld.']); flake(g, 168, 96, ['.dd', 'dDd', 'dDD', '.dd'])
  moss(g, 29, 40, ['.m...', 'mlm..', 'lhllm']); moss(g, 160, 40, ['...m.', '.mmlm', 'mllhl']); moss(g, 64, 41, ['..m.', 'mmlm', 'lhll']); moss(g, 74, 221, ['.m..', 'mlm.', 'lhll']); moss(g, 117, 214, ['.m', 'ml', 'll']); moss(g, 60, 222, ['.m.', 'mlm', 'lhl']); moss(g, 172, 214, ['..m..', '.mlm.', 'mllhl']); moss(g, 186, 220, ['.m.', 'mlm', 'lhl']); moss(g, 30, 214, ['.m..', 'mlm.', 'lhll'])

  // --- what stays crisp: the balls, the name, the light
  for (let y = 69; y <= 111; y++) for (let x = 70; x <= 124; x++) if (g.at(x, y) === 'redM') g.px(x, y, 'redD')
  ball(g, 97, 91, 15.4, 'skin', 'redX'); ball(g, 48, 143, 6.4, 'flameHi', 'flameD'); ball(g, 146, 143, 6.4, 'flameHi', 'flameD')
  letters(g, 5, 95, JI); letters(g, 6, 112, MU)
  tube(g, 18, 63, 19, 76, 'cherry', 'cherryHi')
  both((m) => { const a = Math.min(m(37), m(60)); g.clipped((x) => x >= a && x <= a + 23, () => shrub(g, a + 11.5, 203, 14, 5, 5)) })
  shrub(g, 19, 201, 12, 10, 8)
  return g
}
