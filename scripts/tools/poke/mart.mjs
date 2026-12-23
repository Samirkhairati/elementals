// The mart, in the coordinates of the older `mart.png`: its doorway (objects/mart-door, 31 x 38) is x 68..98, y 191..228.
import {
  BROWNS, METALS, RAMPS, SANDS, STONES, STONE_MID, TILES, WOODS, bend, block, castOnDeck, chip, clothAwning, collar, crack, crate, deckRoof, doors,
  duct, flake, fray, glazing, goods, leanTo, letters, level, mast, moss, picture, planks, roofing, rust, shadow, shrub, slab, stain, steps, tube,
  upright, vent, wear,
} from './kit.mjs'

const MA = ['###############', '###############', '............###', '...........###.', '..##......###..', '..###....###...', '....###.###....', '.....#####.....', '.......###.....', '........###....', '........###....']
const TO = ['###......', '###......', '###......', '###......', '#####....', '#######..', '###.#####', '###...###', '###......', '###......', '###......', '###......', '###......']
const CART = [
  '###..............', '..##...........##', '...##############', '...#..#..#..#..#.', '...#..#..#..#..#.', '...##############', '....#..#..#..#...', '....#..#..#..#...', '....###########..', '.....#...........', '.....#########...', '................', '....###....###...', '....###....###...',
]
const FOOD = [['red', 'redHi'], ['glowD', 'glowL'], ['goods', 'glowL'], ['cherry', 'cherryHi'], ['woodL', 'woodHi'], ['creamD', 'cream']]

function roof(g) {
  const { rect } = g
  const deck = deckRoof(g, { x0: 23, x1: 137, y0: 10, y1: 66, ramp: BROWNS, joint: 27 })
  rect(22, 66, 138, 78, 'out'); rect(23, 66, 137, 77, 'brown'); rect(23, 66, 137, 66, 'brownD'); rect(23, 67, 137, 67, 'brownHi'); rect(23, 68, 137, 68, 'brownL'); rect(23, 76, 137, 77, 'brownD') // the beam: the front of the roof wall
  for (const x of [48, 74, 101, 124]) rect(x, 68, x, 77, 'brownD')
  castOnDeck(g, 54, 33, 101, 40); castOnDeck(g, 100, 34, 131, 43)
  // pipe from the air unit over the wall
  bend(g, [[118, 17], [138, 17], [143, 18], [143.5, 24], [143.5, 48]], 2.6); collar(g, 129, 15, 133, 5)
  duct(g, 53, 95, 5, 13, 31, 35, TILES, [65, 84])
  vent(g, 98, 124, 23, 25, 39, 39, false); vent(g, 97, 125, -5, 2, 23)
  mast(g, 36, -9, 48, { arm: 1, lamp: -6 })
  // a row of sun panels leaning on their frames
  castOnDeck(g, 38, 57, 131, 60)
  leanTo(g, { x0: 40, x1: 130, y0: 43, y1: 54, lip: 3, board: 13, salt: 12, tones: roofing(TILES) })
  rect(40, 42, 130, 42, 'tileHi'); for (let x = 46; x < 128; x += 13) for (let i = 0; i < 4; i++) g.px(x + 3 - i, 46 + i, 'tileHi')
}

function upperFloor(g) {
  const { rect } = g
  rect(22, 78, 138, 106, 'out'); rect(23, 78, 25, 105, 'charD'); rect(135, 78, 137, 105, 'charD'); rect(23, 78, 23, 105, 'char')
  planks(g, 26, 78, 46, 104, WOODS, 5, 2); planks(g, 105, 78, 133, 104, WOODS, 5, 5)
  rect(30, 80, 42, 105, 'out'); rect(31, 82, 41, 104, 'charD'); for (const x of [34, 38]) rect(x, 82, x, 104, 'out'); for (const y of [88, 94, 100]) { rect(31, y, 41, y, 'out'); rect(31, y + 1, 41, y + 1, 'char') } // the shuttered hatch
  const bars = glazing(g, 49, 79, 102, 101, { posts: [66, 88], shine: [[62, 84, 9], [84, 84, 10]], tones: ['glass', 'glassD', 'glassX', 'glassX'] })
  rect(55, 85, 63, 94, 'goods'); rect(55, 85, 63, 85, 'glowL'); rect(52, 92, 53, 100, 'tealL'); rect(56, 95, 57, 100, 'tealL'); rect(71, 93, 98, 94, 'glowL'); rect(71, 95, 98, 95, 'goods'); rect(74, 96, 78, 97, 'goods'); rect(82, 88, 85, 92, 'cherry'); rect(94, 87, 97, 92, 'sage')
  bars(); rect(49, 102, 103, 103, 'stoneL'); rect(49, 102, 103, 102, 'stoneHi')
  shadow(g, 23, 137, 78, 3, 2); shadow(g, 23, 137, 81, 2)
  tube(g, 31, 79, 41, 79, 'cherry', 'cherryHi')
}

function sign(g) {
  const { rect, px } = g
  slab(g, 23, 103, 137, 105, 156, SANDS)
  rect(26, 108, 134, 153, 'out'); rect(27, 109, 133, 152, 'teal'); rect(27, 109, 133, 110, 'tealX'); rect(27, 111, 28, 152, 'tealD'); rect(132, 111, 133, 152, 'tealD'); fray(g, 29, 131, 111, 'tealD')
  rect(27, 153, 134, 153, 'sandHi'); for (const x of [60, 101]) { rect(x, 103, x, 107, 'sandD'); rect(x + 6, 154, x + 6, 156, 'sandDD') }
  for (const [x, y] of [[25, 107], [135, 107], [25, 154], [135, 154]]) px(x, y, 'sandX')
}
function signFace(g) {
  const { rect, ellipse, px, poly } = g
  for (const [cx, dy] of [[42, 0], [67, 0]]) { ellipse(cx + 0.5, 126, 3.6, 3.8, 'skinD'); ellipse(cx, 125.5, 3.2, 3.6, 'skin') }
  ellipse(55, 125.5, 11.4, 12.4, 'tealD'); ellipse(54.5, 125, 11, 12, 'skin'); for (let y = 118; y < 137; y++) for (let x = 58; x < 67; x++) if (((x - 52.5) / 11) ** 2 + ((y - 123.5) / 12) ** 2 > 1 && g.at(x, y) === 'skin') px(x, y, 'skinD')
  rect(51, 112, 58, 114, 'tealL'); rect(53, 111, 57, 111, 'tealL'); rect(49, 123, 50, 125, 'tealX'); rect(59, 123, 60, 125, 'tealX'); px(49, 123, 'cream'); px(59, 123, 'cream'); rect(54, 127, 55, 127, 'skinD'); rect(52, 129, 57, 129, 'tealD'); px(51, 128, 'tealD'); px(58, 128, 'tealD'); rect(47, 127, 48, 128, 'redL'); rect(61, 127, 62, 128, 'redL')
  for (const x of [31, 45, 59]) poly([[x + 8, 138], [x + 17, 138], [x + 9, 149], [x, 149]], 'clothL')
  for (const x of [31, 45, 59]) g.line(x + 8, 138, x + 16, 138, 'cream')
  rect(72, 144, 129, 147, 'tealHi'); rect(72, 147, 129, 147, 'tealL'); rect(70, 146, 71, 147, 'tealHi')
  letters(g, 80, 121, MA, 'cream', 'tealX'); rect(98, 127, 110, 129, 'tealX'); rect(97, 126, 109, 128, 'cream'); letters(g, 114, 120, TO, 'cream', 'tealX')
  for (const [x, y] of [[32, 115], [32, 139], [127, 114]]) { px(x, y, 'cream'); px(x + 1, y, 'cream'); px(x, y + 1, 'cream') }
}

function groundFloor(g) {
  const { rect, px } = g
  rect(22, 157, 138, 237, 'out'); planks(g, 23, 158, 137, 235, RAMPS.char, 6, 3)
  for (const [a, b] of [[26, 31], [133, 137]]) { rect(a - 1, 186, b + 1, 236, 'out'); planks(g, a, 186, b, 235, WOODS, 6, a) }
  // shop windows: two shelves of food
  for (const [a, b, salt] of [[35, 62, 3], [104, 130, 8]]) {
    const bars = glazing(g, a, 189, b, 214, { posts: [Math.round((a + b) / 2) - 1] })
    for (const [y, h, k] of [[200, 9, 0], [212, 8, 5]]) { goods(g, a + 2, b - 2, y, h - 1, FOOD, salt + k); rect(a, y + 1, b, y + 1, 'glassL'); rect(a, y + 2, b, y + 2, 'glassX') }
    bars(); rect(a - 1, 215, b + 1, 216, 'stoneL'); rect(a - 1, 217, b + 1, 217, 'out')
  }
  for (const [x, y, n] of [[60, 192, 8], [128, 192, 8]]) for (let i = 0; i < n; i++) if (g.at(x - i, y + i) !== 'out') px(x - i, y + i, 'glassHi')
  // door frame
  rect(64, 184, 102, 230, 'out'); rect(65, 185, 66, 229, 'wood'); rect(100, 185, 101, 229, 'wood'); rect(65, 185, 65, 229, 'woodL'); rect(68, 186, 98, 189, 'glassD'); rect(72, 187, 94, 188, 'glassL'); rect(76, 187, 90, 187, 'glassHi')
  doors(g, 68, 191, 98, 228)
  steps(g, 66, 100, [230], 236, 2)
  // crates
  crate(g, 28, 215, 45, 237, 5, 6); crate(g, 48, 215, 63, 237, 5, 6)
  slab(g, 104, 219, 122, 221, 236, WOODS); rect(104, 228, 122, 228, 'woodD'); rect(113, 222, 113, 236, 'woodD')
  slab(g, 125, 216, 139, 219, 237, WOODS); rect(127, 222, 137, 235, 'woodD'); rect(128, 223, 136, 234, 'wood'); g.line(128, 223, 136, 234, 'woodD', 2); g.line(129, 223, 137, 234, 'woodHi')
}
function vegetables(g) {
  const { rect, px, ellipse } = g
  for (const [x, y, c, d, h] of [[32, 215, 'leafL', 'leafD', 'leafHi'], [38, 214, 'sageL', 'sageD', 'sageHi'], [43, 215, 'leafL', 'leafD', 'leafHi'], [31, 218, 'grape', 'grapeD', 'grapeHi'], [36, 219, 'grape', 'grapeD', 'grapeHi'], [41, 218, 'grape', 'grapeD', 'grapeHi'], [51, 215, 'glowD', 'woodD', 'glowL'], [57, 215, 'cherry', 'cherryD', 'cherryHi'], [52, 218, 'grape', 'grapeD', 'grapeHi'], [59, 218, 'grape', 'grapeD', 'grapeHi'], [55, 219, 'glowD', 'woodD', 'glowL']]) { ellipse(x + 0.5, y, 3.4, 3.1, 'out'); ellipse(x + 0.5, y, 2.5, 2.2, d); ellipse(x, y - 0.4, 2, 1.7, c); px(x - 1, y - 1, h) }
  for (const [a, b] of [[28, 45], [48, 63]]) { rect(a, 220, b, 220, 'woodHi'); rect(a, 221, b, 222, 'woodL') }
}

function sides(g) {
  const { rect } = g
  // left: two pipes, a jog, a box
  upright(g, 17, 60, 146, 5); collar(g, 16, 78, 22); collar(g, 16, 112, 22)
  bend(g, [[24, 74], [16, 74], [12, 76], [12, 84]], 3.2); upright(g, 9, 82, 118); collar(g, 8, 82, 15); collar(g, 8, 100, 15); bend(g, [[12, 114], [12, 120], [16, 122], [18, 126], [18, 144]], 2.8)
  upright(g, 10, 146, 178); level(g, 14, 25, 164, 5); slab(g, 8, 143, 17, 148, 168, SANDS)
  // right: pipe from the roof, junction box, tubes, plinths
  upright(g, 139, 40, 128, 4); upright(g, 145, 74, 120, 5); slab(g, 141, 46, 149, 52, 74, STONES)
  slab(g, 151, 98, 157, 102, 114, STONES); upright(g, 142, 160, 220, 5); upright(g, 151, 160, 212); collar(g, 150, 188, 157, 4)
  slab(g, 154, 206, 160, 211, 236, STONES); slab(g, 147, 212, 154, 217, 236, STONES); block(g, 141, 218, 146, 236, STONE_MID)
}
function vending(g) {
  const { rect, px } = g
  rect(7, 186, 22, 213, 'out'); rect(8, 187, 21, 212, 'glassL')
  for (const [y, c, d] of [[189, 'cream', 'tealL'], [198, 'creamD', 'cherryHi'], [207, 'redHi', 'cherry']]) { rect(8, y + 6, 21, y + 6, 'tealHi'); rect(8, y + 7, 21, y + 7, 'tealX'); for (const x of [9, 13, 17]) { rect(x, y, x + 2, y + 5, c); rect(x, y + 2, x + 2, y + 3, d); px(x, y, 'cream'); px(x + 2, y + 5, 'metD') } }
  rect(9, 219, 21, 228, 'out'); rect(10, 220, 20, 227, 'metX'); rect(12, 224, 18, 226, 'metD'); rect(12, 226, 18, 226, 'met'); rect(22, 216, 23, 218, 'metX'); px(22, 216, 'glowL'); rect(5, 230, 23, 230, 'metD')
  for (let i = 0; i < 6; i++) px(20 - i, 188 + i, 'cream')
}
function cartSign(g) {
  const { rect } = g
  for (const y of [120, 156]) { rect(136, y - 1, 141, y + 3, 'out'); rect(137, y, 141, y + 2, 'met'); rect(137, y, 141, y, 'metHi') } rect(141, 114, 163, 165, 'out')
  rect(142, 115, 162, 164, 'teal'); rect(142, 115, 162, 118, 'tealL'); rect(142, 115, 162, 116, 'tealHi'); rect(142, 118, 162, 118, 'tealD'); rect(142, 119, 162, 120, 'tealX'); rect(142, 120, 142, 160, 'tealL'); rect(161, 120, 162, 160, 'tealD'); rect(142, 161, 162, 162, 'tealHi'); rect(142, 163, 162, 164, 'tealD')
}

export function mart() {
  const g = picture(192, 256, 12, 16)
  sides(g); roof(g); upperFloor(g); groundFloor(g)
  clothAwning(g, { x0: 25, x1: 139, y0: 160, y1: 176, val: 9, ends: 6, drop: 8, stripe: 10 })
  shadow(g, 24, 138, 186, 3, 2); shadow(g, 24, 138, 189, 2)
  slab(g, 4, 177, 25, 182, 236, METALS)
  sign(g); shadow(g, 28, 136, 158, 3); cartSign(g)
  tube(g, 147, 83, 148, 96)
  // wear
  wear(g, -12, -16, 179, 239)
  for (const [x, y, w] of [[33, 67, 2], [88, 67, 3], [116, 62, 2], [44, 106, 2], [120, 106, 3], [70, 230, 2], [92, 230, 2]]) chip(g, x, y, w, y > 200 ? STONES : y > 100 ? SANDS : BROWNS)
  for (const [x, y, w, n] of [[30, 68, 4, 8], [82, 68, 6, 7], [126, 68, 4, 9], [27, 156, 3, 6], [126, 84, 3, 10], [142, 53, 3, 14], [155, 218, 3, 15], [5, 184, 3, 24], [22, 184, 2, 30], [10, 150, 4, 14], [70, 154, 6, 3], [132, 190, 5, 22], [28, 190, 3, 20], [105, 222, 4, 12]]) stain(g, x, y, w, n)
  for (const [x, y, n] of [[57, 16, 9], [58, 16, 5], [90, 20, 7], [122, 6, 10], [100, 27, 6], [11, 88, 8], [141, 56, 5], [13, 104, 6], [6, 220, 9], [153, 192, 8], [147, 78, 5]]) rust(g, x, y, n)
  crack(g, [[147, 57], [145, 61], [146, 64]]); crack(g, [[153, 219], [151, 223], [152, 226]]); flake(g, 155, 214, ['.dd', 'dDd', 'dd.'])
  moss(g, 29, 57, ['.m...', 'mlm..', 'llmm.', 'lhllm']); moss(g, 120, 57, ['..m..', '.mlm.', 'mllhl']); moss(g, 22, 233, ['..m..', '.mlm.', 'mllhl']); moss(g, 64, 234, ['.m..', 'mlmm', 'lhll']); moss(g, 100, 233, ['..m.', 'mllm', 'lhll']); moss(g, 0, 233, ['.m..', 'mlm.', 'lhll']); moss(g, 144, 234, ['.m...m.', 'mlmmmlm', 'lhlllhl'])
  // what stays crisp
  signFace(g); letters(g, 144, 132, CART, 'cream', null); vending(g); vegetables(g)
  shrub(g, 16, 60, 5, 11, 5); shrub(g, 19, 48, 7, 8, 6); shrub(g, 27, 34, 12, 13, 4)
  return g
}
