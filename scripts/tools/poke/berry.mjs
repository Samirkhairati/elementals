// The berry shop, in the coordinates of the older `berry.png`: its doorway (objects/berry-door, 27 x 41) is x 70..96, y 164..204.
import {
  BLUE, CHARS, RAMPS, SAGES, SANDS, STONES, WOODS, bend, board, castOnDeck, chip, clothAwning, collar, crack, crate, creeper, deckRoof, doors, duct,
  fruit, glazing, goods, leanTo, letters, mast, masonry, moss, pennant, picture, planks, roofing, rust, shadow, shrub, slab, stain, steps, upright,
  vent, wear,
} from './kit.mjs'

const BE = ['.......#.#.', '...##...#.#', '..####.....', '.##..##....', '##....##...', '.......##..', '........##.', '.........##']
const RI = ['##...##', '##...##', '##...##', '##...##', '##...##', '.....##', '....##.', '..###..']
const FOOD = [['cherry', 'cherryHi'], ['glowD', 'glowL'], ['goods', 'glowL'], ['creamD', 'cream'], ['red', 'redHi'], ['grape', 'grapeHi']]
const APPLE = ['cherry', 'cherryD', 'cherryHi'], GRAPE = ['grape', 'grapeD', 'grapeHi']

function roof(g) {
  const { rect } = g
  deckRoof(g, { x0: 24, x1: 127, y0: -6, y1: 32, wall: 9, side: 5, front: 5, back: 4, ramp: SANDS, joint: 24 })
  castOnDeck(g, 54, 16, 104, 21); castOnDeck(g, 103, 14, 126, 22)
  // the plant-room duct, a chimney post and the air unit, all standing on the flat part
  duct(g, 53, 96, -9, -2, 12, 16, BLUE.slice(0, 5), [63, 73, 83])
  mast(g, 37, -17, 19); slab(g, 43, -9, 47, -7, 14, WOODS)
  vent(g, 98, 121, -19, -12, 15, 20)
  // the green slope hung in front of the roof wall
  rect(23, 33, 128, 64, 'out')
  leanTo(g, { x0: 21, x1: 130, y0: 34, y1: 58, lip: 4, ends: [7, 7], drop: 12, board: 11, salt: 7, tones: roofing(SAGES) })
  shadow(g, 28, 123, 35, 3)
}

function upperFloor(g) {
  const { rect } = g
  rect(23, 63, 128, 137, 'out'); planks(g, 24, 64, 127, 136, WOODS, 6, 4)
  rect(35, 64, 117, 97, 'woodX'); rect(35, 64, 37, 96, 'woodL'); rect(35, 64, 35, 96, 'woodHi'); rect(117, 64, 117, 96, 'out')
  // the long window: a room with shelves in the evening light
  const bars = glazing(g, 40, 68, 115, 90, { posts: [43, 57, 91, 103], shine: [[86, 71, 8]], tones: ['glassL', 'char', 'charD', 'charX'] })
  rect(60, 78, 90, 79, 'goods'); rect(66, 78, 88, 78, 'glowL'); goods(g, 61, 89, 88, 8, [['glassD', 'glass'], ['goods', 'creamD'], ['glassX', 'glassD']], 4); rect(94, 78, 102, 84, 'goods'); rect(95, 78, 102, 79, 'glowL'); goods(g, 94, 102, 88, 5, [['glassD', 'glass']], 6)
  rect(107, 70, 114, 76, 'goods'); rect(107, 76, 114, 76, 'glowL'); rect(46, 80, 56, 88, 'charL'); rect(47, 82, 51, 87, 'glassD'); rect(107, 81, 114, 88, 'goods'); rect(110, 83, 113, 88, 'glassD')
  bars(); for (const [a, b] of [[45, 57], [105, 115]]) { rect(a, 78, b, 79, 'out'); rect(a, 78, b, 78, 'metX') }
  slab(g, 33, 91, 117, 93, 96, SANDS)
  // the band behind the sign: darker boards between a beam and a stone ledge
  planks(g, 24, 98, 116, 130, [...WOODS.slice(1), 'woodX'], 6, 8)
  for (const x of [118, 123]) { rect(x - 1, 64, x + 4, 163, 'out'); planks(g, x, 64, x + 3, 163, WOODS, 6, x) }
  slab(g, 24, 107, 116, 109, 114, WOODS); slab(g, 24, 130, 116, 132, 136, STONES); for (const x of [36, 104]) rect(x, 130, x, 136, 'stoneD')
  shadow(g, 24, 127, 64, 3, 2); shadow(g, 24, 127, 67, 2); shadow(g, 24, 116, 98, 3); shadow(g, 24, 116, 116, 2)
}

function groundFloor(g) {
  const { rect } = g
  rect(23, 137, 121, 224, 'out'); planks(g, 24, 138, 120, 222, CHARS, 6, 3); planks(g, 25, 164, 30, 222, WOODS, 6, 2); rect(31, 164, 31, 222, 'out'); planks(g, 111, 164, 119, 222, WOODS, 5, 5); rect(110, 164, 110, 222, 'out')
  const bars = glazing(g, 34, 166, 66, 189, { posts: [44] })
  goods(g, 36, 43, 176, 8, FOOD, 3); goods(g, 48, 65, 176, 9, FOOD, 5); goods(g, 36, 43, 187, 7, FOOD, 7); goods(g, 48, 56, 187, 6, FOOD, 11); rect(58, 181, 65, 187, 'glowL'); rect(59, 182, 60, 187, 'creamD'); rect(62, 182, 65, 183, 'cream')
  rect(34, 177, 66, 177, 'glassL'); rect(34, 178, 66, 178, 'glassX'); bars(); for (let i = 0; i < 8; i++) if (g.at(64 - i, 168 + i) !== 'out') g.px(64 - i, 168 + i, 'glassHi')
  rect(33, 190, 67, 191, 'stoneL'); rect(33, 192, 67, 192, 'out')
  const small = glazing(g, 100, 166, 109, 188, {}); goods(g, 101, 109, 187, 7, [['goods', 'glowL'], ['creamD', 'cream']], 2); rect(100, 177, 109, 177, 'glassL'); small()
  rect(68, 162, 98, 224, 'out'); rect(69, 164, 69, 222, 'brown'); rect(97, 164, 97, 222, 'brownD')
  doors(g, 70, 164, 96, 204, ['tileL', 'glassD', 'glassX'], 15)
  steps(g, 71, 96, [206, 212, 218], 223, 0)
}

export function berry() {
  const g = picture(160, 256, -3, 30)
  const { rect, px } = g
  // --- behind the building, left: stone column, pipes and a small tank
  bend(g, [[28, 14], [23, 14], [20, 17], [20, 30]], 2.6); bend(g, [[24, 24], [17, 24], [14, 27], [14, 38]], 3); upright(g, 11, 36, 200); slab(g, 18, 40, 23, 43, 204, STONES)
  slab(g, 8, 83, 17, 86, 110, RAMPS.glass); rect(10, 88, 10, 107, 'glassHi'); rect(8, 101, 17, 101, 'glassX')
  collar(g, 10, 114, 17); bend(g, [[17, 124], [10, 124], [7.5, 127], [7.5, 142], [10, 146], [17, 146]], 2.8); collar(g, 10, 154, 17)
  // --- behind the building, right
  upright(g, 131, 30, 194); bend(g, [[127, 26], [131, 26], [134, 28], [134, 34]], 2.8); for (const y of [84, 98, 124]) collar(g, 130, y, 137); slab(g, 130, 46, 138, 53, 74, STONES)
  rect(120, 128, 126, 220, 'out'); rect(121, 128, 125, 219, 'stone'); rect(121, 128, 121, 219, 'stoneL'); rect(125, 128, 125, 219, 'stoneD'); shadow(g, 121, 125, 180, 6); slab(g, 127, 192, 137, 197, 219, STONES)

  roof(g); upperFloor(g); groundFloor(g)
  clothAwning(g, { x0: 24, x1: 117, y0: 138, y1: 154, val: 9, ends: 5, drop: 7, stripe: 10, a: RAMPS.sage })
  shadow(g, 24, 120, 164, 3, 2); shadow(g, 24, 120, 167, 2); shadow(g, 46, 100, 141, 3)
  shadow(g, 96, 99, 104, 32); board(g, 43, 97, 94, 139, 7, WOODS, ['slate', 'slateD'])

  // --- in front: crates of fruit, a shelf, the planter
  crate(g, 25, 191, 47, 223, 14, 6); crate(g, 50, 191, 68, 223, 14, 6)
  slab(g, 100, 189, 119, 193, 223, WOODS); rect(102, 196, 117, 221, 'out')
  for (const y of [196, 209]) { rect(103, y, 116, y + 9, 'tealX'); rect(103, y, 116, y + 1, 'out2'); goods(g, 104, 115, y + 9, 7, [['glowD', 'glowL'], ['creamD', 'cream'], ['tealL', 'tealHi'], ['red', 'redHi']], y); rect(102, y + 10, 117, y + 11, 'woodL'); rect(102, y + 10, 117, y + 10, 'woodHi') }
  slab(g, 7, 201, 22, 205, 220, STONES); rect(8, 202, 21, 204, 'woodX'); masonry(g, 8, 207, 21, 219, STONES, 9, 5, 2); rect(8, 206, 21, 206, 'stoneHi')

  wear(g, 3, -30, 162, 225)
  for (const [x, y, w] of [[60, 28, 2], [104, 28, 3], [24, 12, 1], [80, 93, 2], [36, 93, 3], [110, 130, 2], [74, 206, 2], [90, 212, 2], [130, 197, 2]]) chip(g, x, y, w, y < 100 ? SANDS : STONES)
  for (const [x, y, w, n] of [[42, 97, 3, 8], [100, 97, 4, 9], [26, 80, 3, 20], [124, 80, 3, 26], [20, 60, 3, 30], [20, 130, 3, 26], [132, 54, 4, 14], [128, 199, 4, 14], [10, 207, 4, 10], [26, 170, 3, 16], [113, 170, 3, 12], [121, 184, 4, 20]]) stain(g, x, y, w, n)
  for (const [x, y, n] of [[58, 2, 7], [90, 0, 6], [100, -8, 9], [118, -3, 6], [133, 62, 7], [132, 101, 8], [12, 117, 9], [13, 170, 9], [83, 40, 9], [112, 46, 7]]) rust(g, x, y, n)
  crack(g, [[22, 150], [20, 155], [22, 160]]); crack(g, [[134, 202], [132, 207], [134, 211]]); crack(g, [[78, 213], [80, 216]])
  moss(g, 30, 23, ['.m...', 'mlm..', 'lhllm']); moss(g, 117, 24, ['..m.', '.mlm', 'mlhl']); moss(g, 72, 220, ['.m..', 'mlm.', 'lhll']); moss(g, 90, 214, ['.m', 'ml', 'll']); moss(g, 134, 217, ['..m.', 'mllm', 'lhll']); moss(g, 121, 217, ['.m..', 'mlmm', 'lhll']); moss(g, 4, 218, ['.m.', 'mlm', 'lhl'])

  // --- the sign's picture and name
  for (const [x, y, r] of [[65, 106, 3.4], [72, 106, 3.4], [68.5, 109, 3.6], [62.5, 112, 3.9], [75, 112, 3.9], [68.5, 117.5, 4.7]]) fruit(g, x, y, r, APPLE, 'slateD')
  rect(65, 102, 65, 103, 'leafL'); rect(72, 102, 72, 103, 'leafL'); px(66, 101, 'leafHi'); px(73, 101, 'leafHi')
  letters(g, 53, 124, BE, 'cream', 'slateD'); letters(g, 66, 124, RI, 'cream', 'slateD'); rect(76, 128, 85, 129, 'slateD'); rect(75, 127, 84, 128, 'cream')

  // --- the cloth on its pole
  rect(119, 129, 144, 133, 'out'); rect(119, 130, 143, 132, 'woodL'); rect(119, 130, 143, 130, 'woodHi'); rect(119, 132, 143, 132, 'woodD'); for (const x of [125, 138]) { rect(x - 1, 133, x + 1, 137, 'out'); rect(x, 133, x, 136, 'metL') }
  pennant(g, 122, 137, 141, 172, 8, ['sign', 'signD'], ['redHi', 'red', 'redD'], 'redL')
  for (const [x, y, a, b] of [[126.5, 157.5, 2.7, 3.2], [136.5, 157.5, 2.7, 3.2], [131.5, 162, 4.2, 5]]) { g.ellipse(x, y, a + 1.1, b + 1.1, 'signD'); g.ellipse(x, y, a, b, 'skinD'); g.ellipse(x - 0.5, y - 0.5, a - 0.4, b - 0.4, 'skin') }
  g.art(127, 151, ['ll...ll.', '.hl.lh..', '..lll...', '...l....'], { l: 'leafL', h: 'leafHi' }); rect(129, 159, 129, 161, 'cream')

  // --- fruit in the crates, the front row overlapping the ones behind
  for (const [x, y] of [[31, 194], [36, 191], [42, 194], [29, 199], [36.5, 197], [44, 199], [32, 202], [40, 202]]) fruit(g, x, y, 3.2, APPLE)
  for (const [x, y] of [[55, 194], [60, 191], [64, 194], [54, 198], [59.5, 197], [65, 198], [56, 202], [62, 202]]) fruit(g, x, y, 3.2, GRAPE)
  for (const [a, b] of [[25, 47], [50, 68]]) { rect(a, 205, b, 205, 'woodHi'); rect(a, 206, b, 208, 'woodL') }

  // --- green things: a creeper over the roof's corner, one on the post, the little tree
  creeper(g, [[13, 50, 26], [19, 48, 16], [26, 50, 12], [31, 48, 34], [37, 48, 14], [43, 48, 8], [48, 46, 22], [53, 44, 6]], 4); shrub(g, 31, 42, 17, 9, 6); shrub(g, 19, 48, 9, 6, 4)
  creeper(g, [[119, 92, 12], [125, 93, 28], [121, 108, 10]], 8)
  rect(13, 186, 17, 204, 'out'); rect(14, 186, 16, 204, 'wood'); rect(14, 186, 14, 204, 'woodL'); rect(16, 186, 16, 204, 'woodD'); shrub(g, 10, 203, 2, 3, 11); shrub(g, 15, 179, 8, 12, 12)
  return g
}
