// Draws the Poké Center as a transparent picture, 160 x 256 (5 x 8 tiles).
// Coordinates are those of the older `centre.png`, so its door sprite (objects/centre-door, 35 x 36) fits the doorway: x 60..94, y 191..226.
// One view for everything: from the front and above. A flat thing shows its top, depth goes up the picture, light comes from the upper left.
import { hash, pipe } from '../pixelPicture.mjs'
import { BLUE, RED, STONE, STONE_MID, banner, block, collar, crack, cross, flake, fray, lantern, leanTo, leaves, moss, picture, rust, stain, upright, wear } from './kit.mjs'



const KANA = [
  ['..##......', '..##......', '..##..####', '#########.', '#.##...##.', '..##..##..', '..##......', '..##......', '...#######'],
  ['.##.......', '..##.....#', '........##', '.......##.', '......##..', '....###...', '..###.....', '##........'],
  ['...##.....', '..#######.', '..##...##.', '.##.#..##.', '##..####..', '.....##...', '....##....', '..###.....', '.##.......'],
  ['....##....', '....##....', '....##....', '....##....', '....##....', '....##....', '....##....', '....##....'],
]

function roofDeck(g) {
  const { rect, px, ellipse, line } = g
  // the shell: a low wall round a sunken deck
  rect(23, 20, 132, 70, 'out')
  rect(24, 21, 131, 66, 'stone')
  rect(30, 25, 125, 61, 'deck')
  // far wall: its cap, then the face turned to us
  rect(24, 21, 131, 24, 'stoneL'); rect(24, 21, 131, 21, 'stoneHi'); rect(29, 25, 126, 25, 'out2'); rect(30, 26, 125, 33, 'stoneDD'); rect(30, 26, 125, 27, 'stoneX')
  for (let x = 40; x < 125; x += 14) rect(x, 28, x, 33, 'stoneX')
  rect(30, 33, 125, 33, 'stoneD'); rect(30, 34, 125, 34, 'deckX')
  // deck slabs
  for (let y = 35; y <= 61; y++) for (let x = 30; x <= 125; x++) if (hash(x >> 1, y, 4) > 0.965) px(x, y, hash(x, y, 2) > 0.5 ? 'deckD' : 'deckL')
  for (const y of [42, 51]) { rect(30, y, 125, y, 'deckD'); rect(30, y + 1, 125, y + 1, 'deckL') }
  for (const [y0, y1, off] of [[35, 41, 0], [44, 50, 9], [53, 61, 0]]) for (let x = 38 + off; x < 125; x += 18) rect(x, y0, x, y1, 'deckD')
  // near-side caps: left, right, front
  rect(24, 21, 28, 66, 'stoneL'); rect(24, 21, 24, 66, 'stoneHi'); rect(28, 25, 28, 62, 'stone'); rect(29, 25, 29, 61, 'out2')
  rect(30, 35, 33, 61, 'deckX'); for (let y = 35; y < 61; y++) if (hash(y >> 1, 34, 13) > 0.5) px(34, y, 'deckX') // its shadow on the deck
  rect(127, 21, 131, 66, 'stoneL'); rect(127, 25, 127, 62, 'stoneHi'); rect(131, 22, 131, 66, 'stoneD'); rect(126, 25, 126, 61, 'out2')
  rect(29, 61, 126, 61, 'out2'); rect(24, 62, 131, 66, 'stoneL'); rect(29, 62, 126, 62, 'stoneHi'); rect(24, 65, 131, 66, 'stone'); rect(24, 66, 131, 66, 'stoneD')
  for (const x of [44, 65, 86, 107]) { rect(x, 62, x, 66, 'stoneD'); px(x + 1, 62, 'cream') }
  for (const y of [38, 52]) { rect(24, y, 28, y, 'stoneD'); rect(127, y, 131, y, 'stoneD') }
  for (const x of [50, 92]) rect(x, 21, x, 24, 'stoneD')
  px(47, 64, 'stoneD'); px(48, 64, 'stoneD'); px(96, 63, 'stoneD'); px(26, 45, 'stoneD'); px(129, 60, 'stoneD')
  // drain in the deck
  rect(38, 57, 42, 59, 'out2'); rect(39, 58, 41, 58, 'deckX')

  // railing on the far wall
  for (const x of [71, 83, 95]) { rect(x - 1, 9, x + 2, 23, 'out'); rect(x, 9, x + 1, 22, 'met'); rect(x, 9, x, 22, 'metL'); rect(x - 1, 22, x + 2, 23, 'metX') }
  rect(69, 7, 103, 11, 'out'); rect(70, 8, 103, 10, 'met'); rect(70, 8, 103, 8, 'metHi'); rect(70, 10, 103, 10, 'metD'); rect(70, 15, 103, 17, 'out'); rect(71, 16, 103, 16, 'metL')

  // mast: a foot plate on the deck, stays, a lamp
  for (let i = 0; i < 13; i++) { px(37 + i, 53 - Math.floor(i / 4), 'deckX'); px(37 + i, 54 - Math.floor(i / 4), 'deckX') }
  rect(29 + 1, 50, 38, 55, 'out'); rect(31, 51, 37, 53, 'met'); rect(31, 51, 37, 51, 'metL'); rect(31, 54, 37, 54, 'metX')
  rect(32, -7, 36, 51, 'out'); rect(33, -6, 35, 51, 'met'); rect(33, -6, 33, 51, 'metL'); rect(35, -6, 35, 51, 'metD'); rect(33, 30, 34, 30, 'metHi'); rect(32, 44, 36, 45, 'out'); rect(33, 44, 35, 44, 'metL')
  g.ellipse(33.5, -8.5, 3.4, 3.4, 'out'); ellipse(33.5, -8.5, 2.4, 2.4, 'met'); rect(32, -10, 33, -9, 'metHi'); px(35, -7, 'metD')
  rect(32, 1, 36, 5, 'out'); rect(33, 1, 35, 5, 'glowD'); rect(33, 2, 34, 4, 'glowL'); px(33, 2, 'glow')
  rect(26, 9, 42, 13, 'out'); rect(27, 10, 41, 12, 'met'); rect(27, 10, 41, 10, 'metHi'); rect(27, 12, 41, 12, 'metD'); rect(32, 9, 32, 13, 'out'); rect(36, 9, 36, 13, 'out'); rect(33, 9, 35, 13, 'metL')

  // water tank: a cylinder on four legs, its shadow under it and to the right
  for (let y = 48; y <= 59; y++) for (let x = 44; x <= 76; x++) { const d = Math.hypot((x - 61) / 15, (y - 54) / 5); if (d < 1) px(x, y, d > 0.86 && (x + y) % 2 ? 'deck' : 'deckX') }
  for (const [x, y] of [[53, 54], [61, 54]]) { rect(x - 1, 44, x + 2, y, 'out'); rect(x, 44, x + 1, y - 1, 'metD') }
  for (const [x, y] of [[48, 57], [66, 57]]) { rect(x - 1, 42, x + 3, y, 'out'); rect(x, 42, x + 2, y - 1, 'met'); rect(x, 42, x, y - 1, 'metHi'); rect(x + 2, 42, x + 2, y - 1, 'metD'); rect(x - 2, y - 1, x + 4, y, 'out'); rect(x - 1, y - 1, x + 3, y - 1, 'metL') }
  const cx = 57.5, rx = 12, ry = 5, top = 18, foot = 44
  const bow = (x, k = 1) => ry * k * Math.sqrt(Math.max(0, 1 - ((x - cx) / rx) ** 2))
  ellipse(cx, top, rx + 1.2, ry + 1.2, 'out'); ellipse(cx, foot, rx + 1.2, ry + 1.2, 'out'); rect(45, top, 70, foot, 'out')
  for (let x = 46; x <= 69; x++) {
    const u = (x - cx) / rx, tone = u < -0.86 ? 'met' : u < -0.62 ? 'metL' : u < -0.36 ? 'metHi' : u < 0.12 ? 'metL' : u < 0.55 ? 'met' : u < 0.86 ? 'metD' : 'metX'
    const b = Math.round(bow(x))
    rect(x, top, x, foot + b, tone)
    for (const y of [22, 39]) { px(x, y + b, 'metX'); px(x, y + b + 1, u < 0.3 ? 'metHi' : 'met') } // hoops
    if (u > -0.62 && u < 0.86 && (x % 6 === 0)) px(x, 42 + b, 'metX')
  }
  ellipse(cx, top, rx, ry, 'metL'); ellipse(cx + 1, top + 0.8, rx - 2, ry - 1.4, 'met'); ellipse(cx, top - 0.2, rx - 3, ry - 2, 'metL')
  for (let x = 47; x <= 68; x++) px(x, Math.round(top + bow(x)), x < 60 ? 'metHi' : 'metL')
  ellipse(cx, top - 0.5, 3.4, 1.8, 'out2'); ellipse(cx, top - 1.2, 2.6, 1.3, 'metHi') // hatch
  rect(53, 29, 61, 37, 'out'); rect(54, 30, 60, 36, 'metX'); for (const y of [31, 33, 35]) rect(54, y, 60, y, 'metD'); rect(53, 38, 61, 38, 'metHi')
  // pipe from the tank into the shed
  rect(69, 45, 76, 49, 'out'); rect(69, 46, 76, 48, 'met'); rect(69, 46, 76, 46, 'metHi'); rect(69, 48, 76, 48, 'metD')

  // the plant room: front wall under a sloping blue roof
  rect(77, 56, 127, 59, 'deckX'); fray(g, 76, 126, 60, 'deckX', 1, 1)
  rect(75, 44, 125, 58, 'out'); rect(76, 45, 124, 57, 'stone'); rect(76, 45, 124, 48, 'stoneDD'); fray(g, 76, 124, 49, 'stoneDD'); rect(76, 56, 124, 57, 'stoneD'); rect(76, 49, 76, 55, 'stoneL')
  rect(81, 48, 90, 57, 'out'); rect(82, 49, 89, 57, 'blueD'); rect(82, 49, 89, 50, 'blueX'); rect(82, 51, 82, 57, 'blue'); rect(87, 53, 88, 54, 'metHi') // its door
  for (const x of [96, 110]) { rect(x - 1, 49, x + 10, 55, 'out'); rect(x, 50, x + 9, 54, 'metX'); for (const y of [50, 52, 54]) rect(x, y, x + 9, y, 'metD'); rect(x - 1, 56, x + 10, 56, 'stoneL') }
  leanTo(g, { x0: 74, x1: 125, y0: 16, y1: 41, lip: 3, board: 7, salt: 8, tones: BLUE })
  rect(74, 15, 125, 17, 'blueD'); rect(73, 14, 126, 14, 'out'); rect(74, 15, 125, 15, 'blueHi') // ridge flashing
  for (let k = 0; k < 7; k++) px(77 + Math.round(k * 7.4), 30, 'blueHi')
  rect(125, 18, 125, 40, 'blueD')
  line(78, 21, 78, 24, 'blueL'); line(93, 33, 93, 37, 'blueD'); px(108, 38, 'blueD')

  // the air unit: a box on legs that follow the slope
  g.clipped((x, y) => x >= 74 && x <= 125 && y >= 18 && y <= 40, () => {
    g.poly([[100, 19], [126, 19], [126, 30], [105, 30], [100, 26]], 'blueD'); g.dither(106, 30, 125, 31, 'blueD'); for (let x = 103; x < 126; x += 7) rect(x, 19, x, 29, 'blueX')
  })
  for (const x of [102, 118]) { rect(x - 1, 20, x + 4, 32, 'out'); rect(x, 20, x + 3, 31, 'met'); rect(x, 20, x, 31, 'metHi'); rect(x + 3, 20, x + 3, 31, 'metD'); rect(x - 2, 31, x + 5, 33, 'out'); rect(x - 1, 32, x + 4, 32, 'metL') }
  rect(98, -7, 126, 22, 'out'); rect(99, -6, 125, 0, 'metL'); rect(99, -6, 125, -6, 'metHi'); rect(99, -6, 99, 0, 'metHi'); rect(125, -5, 125, 0, 'met')
  g.ellipse(112, -2.6, 7, 2.2, 'metD'); g.ellipse(112, -2.8, 5, 1.3, 'metX'); rect(105, -3, 119, -3, 'met'); rect(112, -5, 112, -1, 'met') // fan on the top face
  rect(99, 1, 125, 21, 'met'); rect(99, 1, 125, 1, 'metHi'); rect(99, 1, 99, 21, 'metL'); rect(124, 2, 125, 21, 'metD'); rect(99, 20, 125, 21, 'metD')
  rect(103, 4, 121, 18, 'out'); rect(104, 5, 120, 17, 'metX')
  for (const y of [6, 8, 13, 15]) { rect(104, y, 120, y, 'metD'); rect(104, y, 106, y, 'met'); rect(113, y, 115, y, 'met') }
  rect(112, 5, 112, 17, 'metL'); rect(104, 11, 120, 11, 'metL'); rect(104, 10, 120, 10, 'out'); rect(111, 5, 111, 17, 'out'); rect(103, 18, 121, 18, 'metL')
  for (const [x, y] of [[101, 3], [123, 3], [101, 19], [123, 19]]) px(x, y, x > 110 ? 'metX' : 'metHi')
}

function weather(g) {
  const { px, rect, art } = g
  wear(g, -g.ox, -g.oy, g.width - g.ox - 1, g.height - g.oy - 1)
  // chips out of the stone edges
  for (const [x, y, w] of [[39, 21, 2], [57, 62, 2], [101, 62, 3], [24, 30, 1], [131, 47, 1], [52, 140, 3], [112, 140, 2], [31, 140, 1], [70, 228, 2], [90, 233, 3], [57, 233, 1], [61, 236, 2], [121, 80, 1], [103, 180, 2], [50, 180, 2]]) { rect(x, y, x + w - 1, y, 'stoneX'); if (w > 1) px(x, y + 1, 'stoneDD') }
  // cracks
  crack(g, [[111, 199], [109, 204], [111, 209], [110, 213]]); crack(g, [[35, 180], [33, 186], [35, 192]]); crack(g, [[124, 218], [126, 223], [125, 228]])
  crack(g, [[38, 44], [42, 47], [41, 50]]); crack(g, [[88, 140], [87, 143], [89, 145]]); crack(g, [[126, 81], [125, 84], [127, 88]])
  // plaster flaked off at the corners: the darker layer under it, with a lit lower edge
  flake(g, 52, 207, ['...dd', '.dDDd', 'dDDDd', '.ddDd', '..ldd']); flake(g, 99, 196, ['dd..', 'dDd.', 'dDDd', 'dd.l', 'dl..']); flake(g, 29, 203, ['dd.', 'dDd', 'dd.']); flake(g, 119, 205, ['dd..', 'DDd.', 'DDDd', 'dDd.', 'ld..'])
  // water stains under the ledges and the parapet, soot over the door
  for (const [x, y, w, n] of [[31, 146, 4, 9], [46, 146, 3, 7], [104, 146, 5, 10], [117, 146, 3, 8], [30, 174, 5, 20], [121, 174, 4, 24], [44, 187, 3, 14], [101, 187, 3, 12], [54, 134, 4, 4], [88, 134, 5, 4], [104, 134, 3, 4], [122, 82, 3, 7], [25, 70, 2, 26], [25, 171, 2, 16], [45, 222, 4, 11], [109, 222, 3, 11], [114, 98, 3, 22], [34, 26, 4, 7], [82, 45, 3, 9], [105, 45, 3, 8], [40, 62, 5, 4], [74, 62, 6, 4], [116, 62, 4, 4], [13, 197, 4, 14], [131, 219, 3, 16]]) stain(g, x, y, w, n)
  stain(g, 30, 98, 4, 30); stain(g, 41, 98, 5, 24); stain(g, 122, 119, 6, 14)
  // rust: tank, vent, pipes, blue roof
  for (const [x, y, n] of [[49, 24, 8], [50, 24, 4], [66, 41, 5], [123, 5, 9], [103, 24, 5], [14, 90, 7], [133, 95, 8], [134, 95, 4], [22, 172, 9], [133, 192, 10], [82, 20, 9], [83, 20, 5], [96, 28, 8]]) rust(g, x, y, n)
  // red paint worn through to the primer, a split board
  art(62, 81, ['..l.', '.ll.', 'llhl', '.l..'], { l: 'redL', h: 'redHi' }); art(44, 80, ['d.', 'd.', 'dd', '.d'], { d: 'redD' }); art(97, 79, ['.d', 'dd', 'd.'], { d: 'redD' })
  // moss in the damp corners
  moss(g, 29, 57, ['.m...', 'mlm..', 'llmm.', 'lhllm']); moss(g, 118, 58, ['...m.', '.mmlm', 'mllhl']); moss(g, 24, 63, ['.lm.', 'mllm', '.m..']); moss(g, 69, 60, ['m.mm.', '.mlm.'])
  moss(g, 29, 233, ['..m....', '.mlm.m.', 'mllhlml']); moss(g, 100, 232, ['.m...', 'mlm..', 'llhlm', 'mllll']); moss(g, 48, 231, ['...m.', '..mlm', '.mlhl', 'mllll', 'lhlll']); moss(g, 129, 233, ['m...', 'lm.m', 'lhll']); moss(g, 59, 230, ['mm.', 'lm.']); moss(g, 95, 235, ['.m', 'ml']); moss(g, 28, 144, ['.mm.', 'mlm.'])
}

export function centre() {
  const g = picture(160, 256, 2, 14)
  const { rect, px, art, poly } = g

  // --- pipes and plinths behind the building
  rect(17, 60, 21, 78, 'out'); rect(18, 60, 20, 78, 'wood'); rect(18, 60, 18, 78, 'woodL')
  pipe(g, [[25, 79], [19, 79], [15, 81], [15, 88]], { r: 3.2, body: 'metL', lit: 'metHi', dark: 'metD', out: 'out' }); upright(g, 12, 87, 102); collar(g, 11, 87, 18)
  upright(g, 131, 86, 212); pipe(g, [[126, 81], [130, 81], [133.5, 83], [133.5, 88]], { r: 3, body: 'metL', lit: 'metHi', dark: 'metD', out: 'out' }); collar(g, 130, 91, 137); collar(g, 130, 112, 137)
  block(g, 129, 212, 137, 236, STONE_MID); rect(129, 217, 137, 217, 'stoneHi'); rect(129, 218, 137, 218, 'stoneDD')
  block(g, 13, 196, 27, 236, STONE_MID); upright(g, 20, 168, 215)

  // --- the wall
  rect(23, 66, 132, 238, 'out'); rect(24, 67, 130, 236, 'stoneD')
  roofDeck(g)
  // front of the parapet and the corner pillars
  rect(24, 67, 131, 69, 'stoneDD'); rect(24, 67, 131, 67, 'stoneX')
  rect(23, 68, 28, 200, 'out'); rect(24, 68, 27, 200, 'stone'); rect(24, 68, 24, 200, 'stoneL'); rect(27, 68, 27, 200, 'stoneD'); rect(24, 68, 27, 69, 'stoneDD')
  for (const y of [84, 99, 178, 190]) { rect(24, y, 27, y, 'stoneDD'); rect(24, y + 1, 27, y + 1, 'stoneHi') }
  rect(120, 70, 120, 139, 'stoneX'); rect(121, 70, 130, 78, 'stoneD'); rect(121, 70, 130, 72, 'stoneDD'); rect(121, 72, 121, 78, 'stone'); block(g, 121, 80, 130, 89, STONE)

  // --- upper floor
  rect(28, 95, 120, 140, 'out')
  rect(29, 96, 47, 138, 'woodL'); for (let x = 29; x < 48; x += 4) { rect(x + 3, 96, x + 3, 138, 'woodD'); rect(x, 96, x, 138, 'woodHi') } rect(29, 137, 47, 138, 'wood')
  for (const [x, y] of [[33, 118], [42, 126], [38, 108], [46, 131]]) { px(x - 2, y, 'wood'); px(x - 2, y + 1, 'woodD') }
  rect(49, 96, 111, 132, 'out'); rect(51, 97, 108, 131, 'glass')
  for (let y = 97; y <= 120; y++) rect(51, y, 108, y, y % 3 === 0 ? 'glass' : y > 110 ? 'glassL' : 'glassL'); rect(51, 119, 108, 119, 'glassHi'); rect(51, 120, 108, 120, 'glassD')
  rect(51, 121, 108, 131, 'glassD'); rect(51, 130, 108, 131, 'glassX')
  art(52, 122, ['ggggggggg.', 'ggggggggg.', '....ggg...', '...ggg....', '..gg......', '.ggg..ggg.', 'gggg.gggg.', 'gggg.gggg.'], { g: 'goods' })
  rect(66, 122, 78, 124, 'goods'); rect(90, 122, 92, 123, 'goods'); art(66, 125, ['..................gg.......', '..gg..............gg.......', '.gggg...gg.......gggg..gg..', '.gggg.gggggggg.ggggggg.gggg', '.gggg.gggggggg.ggggggg.gggg'], { g: 'goods' })
  rect(97, 122, 105, 124, 'goods'); rect(100, 125, 101, 126, 'goods'); rect(98, 127, 107, 129, 'goods'); px(103, 127, 'glassD')
  for (const x of [62, 92]) { rect(x, 97, x + 2, 131, 'out'); rect(x + 1, 97, x + 1, 131, 'metX') }
  for (const [x, y] of [[58, 104], [84, 102], [104, 103]]) for (let i = 0; i < 7; i++) if (y + i < 119) { px(x - i, y + i + 4, 'glassHi'); if (i < 6) px(x - i + 3, y + i + 4, 'glassHi') }
  rect(109, 97, 110, 131, 'woodD'); rect(109, 97, 109, 131, 'wood')
  rect(49, 133, 111, 138, 'stoneD'); rect(49, 133, 111, 133, 'stoneL'); rect(49, 134, 111, 134, 'stone'); for (const x of [64, 80, 97]) rect(x, 134, x, 138, 'stoneDD'); rect(49, 138, 111, 138, 'stoneDD')
  block(g, 113, 96, 118, 138, STONE_MID); rect(113, 116, 118, 116, 'stoneDD')
  rect(121, 91, 130, 138, 'wood'); rect(121, 91, 121, 138, 'woodL'); rect(125, 91, 125, 138, 'woodD'); rect(129, 91, 130, 138, 'woodD'); rect(121, 91, 130, 93, 'woodX')
  rect(121, 101, 129, 118, 'out'); rect(122, 102, 128, 117, 'woodD'); rect(123, 103, 127, 116, 'glowL'); rect(124, 104, 126, 115, 'glow'); rect(127, 103, 127, 116, 'glowD'); rect(123, 116, 127, 116, 'glowD')
  // shadow of the big awning on what is under it
  rect(29, 96, 47, 100, 'woodD'); rect(29, 96, 47, 97, 'woodX'); fray(g, 29, 47, 101, 'woodD'); for (const [a, b] of [[51, 61], [65, 91], [95, 108]]) { rect(a, 97, b, 99, 'glassX'); rect(a, 100, b, 102, 'glassD'); fray(g, a, b, 103, 'glassD') } rect(113, 96, 118, 99, 'stoneDD'); fray(g, 113, 118, 100, 'stoneDD')
  // the wall over the awning, in the shade of the parapet, and the strip that seals the awning to it
  rect(29, 70, 120, 92, 'stone'); rect(29, 70, 120, 70, 'stoneDD'); fray(g, 29, 120, 71, 'stoneDD')
  for (const [x, y0, y1] of [[36, 72, 76], [32, 78, 82], [115, 72, 76], [119, 78, 82]]) rect(x, y0, x, y1, 'stoneDD')
  rect(29, 77, 36, 77, 'stoneDD'); rect(113, 77, 120, 77, 'stoneDD')
  g.poly([[111, 70], [121, 78], [121, 88], [114, 88]], 'stoneDD') // its shadow on the wall, away from the light
  leanTo(g, { x0: 26, x1: 123, y0: 73, y1: 91, lip: 4, ends: [12, 12], drop: 10, board: 9, salt: 3, tones: RED })
  rect(37, 70, 112, 73, 'out'); rect(38, 71, 111, 71, 'metL'); rect(38, 72, 111, 72, 'metD'); for (let x = 44; x < 111; x += 12) px(x, 71, 'metX')
  // brackets under the eave
  for (const x of [30, 116]) { rect(x - 1, 97, x + 2, 104, 'out2'); rect(x, 97, x + 1, 103, 'wood'); rect(x, 99, x, 103, 'woodL'); rect(x, 97, x + 1, 98, 'woodX') }

  // --- ledge, the wall behind the signs and the low awnings
  rect(27, 139, 124, 147, 'out'); rect(28, 140, 123, 145, 'stone'); rect(28, 140, 123, 141, 'stoneL'); rect(28, 140, 123, 140, 'stoneHi'); rect(28, 145, 123, 145, 'stoneD'); for (const x of [45, 108]) rect(x, 141, x, 145, 'stoneDD'); px(36, 143, 'stoneD'); px(37, 143, 'stoneD'); px(116, 143, 'stoneD')
  rect(28, 147, 124, 180, 'out'); rect(29, 157, 123, 172, 'stoneDD')
  const bricks = (y0, y1, off, tone, lit) => { for (let x = 28 - off; x < 124; x += 13) { const a = Math.max(29, x), b = Math.min(123, x + 11); if (b >= a) { rect(a, y0, b, y1, tone); rect(a, y0, b, y0, lit) } } }
  rect(29, 147, 123, 156, 'stoneX'); bricks(147, 149, 0, 'stoneDD', 'stoneX'); bricks(151, 156, 6, 'stoneD', 'stone')
  rect(29, 172, 123, 179, 'out2'); bricks(174, 178, 3, 'stoneDD', 'stoneX')
  leanTo(g, { x0: 28, x1: 62, y0: 158, y1: 167, lip: 3, ends: [5, 0], drop: 4, board: 8, salt: 5, tones: RED }); leanTo(g, { x0: 95, x1: 123, y0: 158, y1: 167, lip: 3, ends: [0, 5], drop: 4, board: 8, salt: 6, tones: RED })
  rect(29, 173, 123, 173, 'out2')

  // --- ground floor walls
  rect(28, 180, 130, 238, 'out')
  const pier = (x0, x1) => { rect(x0, 173, x1, 235, 'stone'); rect(x0, 173, x0 + 1, 235, 'stoneL'); rect(x0, 173, x0, 235, 'stoneHi'); rect(x1, 173, x1, 235, 'stoneD'); rect(x0, 173, x1, 175, 'stoneDD'); fray(g, x0, x1, 176, 'stoneDD'); for (const y of [194, 214]) { rect(x0, y, x1, y, 'stoneD'); rect(x0, y + 1, x1, y + 1, 'stoneL') } }
  pier(29, 37); pier(119, 130); rect(38, 173, 38, 236, 'out'); rect(118, 173, 118, 236, 'out')
  for (const [a, b, post, w0, w1] of [[39, 56, 39, 44, 56], [99, 117, 114, 99, 112]]) {
    block(g, a, 180, b, 184, STONE_MID); rect(a, 184, b, 184, 'stoneD'); rect(a, 186, b, 236, 'out')
    rect(post, 186, post + 3, 236, 'woodL'); rect(post, 186, post, 236, 'woodHi'); rect(post + 3, 186, post + 3, 236, 'woodD'); rect(post, 186, post + 3, 188, 'woodD')
    rect(w0, 186, w1, 215, 'stoneL'); rect(w0, 186, w1, 188, 'stoneD'); fray(g, w0, w1, 189, 'stoneD'); rect(w1, 189, w1, 215, 'stone')
    for (const [x, y] of [[3, 206], [8, 200], [5, 211], [10, 193]]) { px(w0 + x, y, 'stone'); px(w0 + x + 1, y, 'stone'); px(w0 + x + 1, y + 1, 'stone') }
    rect(w0, 216, w1, 219, 'stone'); rect(w0, 216, w1, 217, 'stoneHi'); rect(w0, 219, w1, 220, 'stoneDD'); rect(w0, 221, w1, 235, 'stone'); rect(w0, 221, w1, 221, 'stoneL'); rect(w0 + 5, 221, w0 + 5, 235, 'stoneD'); rect(w0, 233, w1, 235, 'stoneD')
  }
  // warm light round the lanterns
  for (const cx of [49.5, 105.5]) { for (let y = 188; y < 204; y++) for (let x = Math.round(cx) - 6; x <= cx + 6; x++) { const d = Math.hypot((x - cx) / 6, (y - 194) / 8); if (d < 0.8 || (d < 1.05 && (x + y) % 2 === 0)) px(x, y, 'creamD') } }
  lantern(g, 50, 191); lantern(g, 106, 191)

  // doorway: beam with a lit strip, posts, doors, steps
  rect(56, 178, 99, 238, 'out'); rect(57, 180, 98, 190, 'lintel'); rect(57, 180, 98, 181, 'stone'); rect(57, 189, 98, 190, 'woodD'); rect(57, 182, 57, 188, 'stoneL'); rect(98, 182, 98, 190, 'woodD')
  rect(63, 184, 92, 189, 'woodD'); rect(64, 185, 91, 188, 'glowD'); rect(65, 186, 90, 187, 'glow'); rect(65, 187, 66, 187, 'glowL'); rect(89, 187, 90, 187, 'glowL')
  for (const x of [57, 96]) { rect(x, 191, x + 2, 226, 'wood'); rect(x, 191, x, 226, 'woodL'); rect(x + 2, 191, x + 2, 226, 'woodD'); rect(x, 191, x + 2, 193, 'woodX') }
  rect(60, 191, 94, 226, 'out')
  for (const [a, b] of [[62, 76], [79, 93]]) {
    rect(a, 192, b, 225, 'glassD'); rect(a, 192, b, 195, 'glassX'); fray(g, a, b, 196, 'glassX'); rect(a, 192, a, 225, 'glassX'); rect(b, 192, b, 225, 'glassX')
    for (let i = 0; i < 11; i++) { px(b - 2 - i, 200 + i, 'glass'); px(b - 1 - i, 200 + i, 'glass'); if (i < 9) px(b - 1 - i, 204 + i, 'glass') }
    rect(a + 1, 223, b - 1, 223, 'glass'); rect(a, 225, b, 225, 'glassX')
  }
  for (const x of [73, 81]) { rect(x - 1, 204, x + 2, 213, 'out2'); rect(x, 205, x + 1, 212, 'cream'); rect(x + 1, 205, x + 1, 212, 'creamD'); px(x + 1, 212, 'woodL') }
  rect(56, 227, 99, 240, 'out')
  rect(59, 228, 96, 230, 'stoneL'); rect(59, 228, 96, 228, 'stoneHi'); rect(59, 231, 96, 232, 'stoneDD'); rect(57, 233, 98, 236, 'stoneL'); rect(57, 233, 98, 233, 'stoneHi'); rect(57, 237, 98, 239, 'stoneD'); rect(57, 239, 98, 239, 'stoneDD'); rect(58, 228, 58, 232, 'out'); rect(97, 228, 97, 232, 'out')
  for (const [x, y] of [[66, 230], [85, 229], [73, 235], [90, 235], [63, 235]]) { px(x, y, 'stone'); px(x + 1, y, 'stone') }

  // --- the big sign: a board standing off the wall, chamfered corners
  rect(57, 179, 98, 180, 'out2'); fray(g, 57, 98, 181, 'out2')
  const board = (d, c) => poly([[63 + d * 0.4, 143 + d], [93 - d * 0.4, 143 + d], [99 - d, 150 + d * 0.4], [99 - d, 178 - d], [57 + d, 178 - d], [57 + d, 150 + d * 0.4]].map(([x, y]) => [Math.round(x), Math.round(y)]), c)
  board(-1, 'out'); board(0, 'redM'); board(1, 'redL'); board(3, 'redD'); board(4, 'sign')
  rect(65, 144, 91, 144, 'redHi'); rect(58, 152, 58, 174, 'redHi'); rect(97, 152, 97, 176, 'redM'); rect(59, 175, 97, 176, 'redM'); rect(59, 175, 80, 175, 'redL'); rect(57, 177, 98, 177, 'redD'); rect(94, 154, 94, 173, 'signD'); rect(61, 173, 94, 173, 'signD')
  cross(g, 78, 161, 10, 3)

  // --- brackets and the two hanging signs
  rect(120, 122, 124, 131, 'out'); rect(121, 123, 123, 130, 'met'); rect(121, 123, 121, 130, 'metHi'); rect(124, 124, 139, 129, 'out'); rect(124, 125, 138, 128, 'met'); rect(124, 125, 138, 125, 'metHi'); rect(124, 128, 138, 128, 'metD'); rect(136, 123, 139, 130, 'out'); rect(137, 124, 138, 129, 'metL')
  rect(120, 133, 146, 137, 'out'); rect(121, 134, 145, 136, 'met'); rect(121, 134, 145, 134, 'metHi'); rect(121, 136, 145, 136, 'metD'); for (const x of [128, 142]) { rect(x - 1, 136, x + 1, 139, 'out'); px(x, 137, 'metL'); px(x, 138, 'metL') }
  banner(g, 125, 140, 145, 184); cross(g, 135, 160, 7, 2)
  rect(24, 104, 28, 107, 'out'); rect(24, 105, 27, 106, 'metL'); rect(24, 162, 28, 165, 'out'); rect(24, 163, 27, 164, 'metL')
  banner(g, 2, 101, 23, 169); cross(g, 13, 115, 6, 2)

  weather(g)
  KANA.forEach((k, i) => { const y = [124, 136, 146, 157][i]; art(9, y + 1, k, { '#': 'signD' }); art(8, y, k, { '#': 'cream' }) })
  // --- green things
  leaves(g, [[20, 34, 1], [27, 37, 1], [14, 39, 1], [22, 41, 0], [13, 46, 0], [21, 49, 1], [15, 54, 1], [20, 57, 2], [13, 60, 2], [17, 63, 2]], 3)
  const box = (x0, y0, x1, y1, slats) => { // a planter: soil seen from above, then its front
    rect(x0 - 1, y0 - 1, x1 + 1, y1 + 1, 'out'); rect(x0, y0, x1, y0 + 2, 'woodX'); rect(x0, y0 + 2, x1, y0 + 4, 'woodL'); rect(x0, y0 + 2, x1, y0 + 2, 'woodHi'); rect(x0, y0 + 5, x1, y1, 'wood'); rect(x0, y0 + 5, x1, y0 + 5, 'woodD'); rect(x0, y1, x1, y1, 'woodD'); rect(x1, y0 + 3, x1, y1, 'woodD')
    if (slats) { for (let y = y0 + 9; y < y1 - 1; y += 4) { rect(x0, y, x1, y, 'woodD'); rect(x0, y + 1, x1, y + 1, 'woodL') } for (const x of [x0, x1 - 2]) { rect(x, y0 + 3, x + 2, y1, 'woodL'); rect(x, y0 + 3, x, y1, 'woodHi'); rect(x + 2, y0 + 3, x + 2, y1, 'woodD') } }
    else for (const [x, y] of [[4, 8], [12, 7], [17, 9]]) if (x0 + x + 2 < x1) { px(x0 + x, y0 + y, 'woodD'); px(x0 + x + 1, y0 + y, 'woodD') }
  }
  box(12, 212, 22, 236, false); leaves(g, [[17, 200, 1], [24, 201, 1], [13, 205, 1], [21, 206, 0], [14, 211, 1], [24, 211, 1]], 11)
  box(21, 225, 44, 240, false); leaves(g, [[31, 210, 1], [37, 211, 1], [25, 213, 1], [42, 214, 1], [32, 215, 0], [22, 219, 1], [39, 219, 0], [28, 220, 0], [44, 222, 1], [34, 223, 0], [22, 225, 1], [40, 225, 1], [29, 226, 1]], 21)
  box(107, 220, 128, 239, true); leaves(g, [[115, 213, 1], [122, 214, 1], [110, 218, 1], [118, 218, 0], [126, 218, 1], [113, 221, 1], [122, 221, 1]], 31)
  wear(g, 12, 212, 44, 240, 'wood'); wear(g, 107, 220, 128, 239, 'wood'); stain(g, 25, 230, 5, 9); stain(g, 38, 230, 4, 7)
  // grass at the foot of the wall
  const grass = ['.l...l..', 'lLl.lLl.', 'lLlLlLll']
  for (const x of [47, 98, 130]) art(x, 235, grass, { l: 'leafD', L: 'leafL' })
  return g
}
