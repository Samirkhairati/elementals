// Street houses a to e, each in the coordinates of its older picture (new-buildings/other/<name>.png), so that its door sprite
// (objects/building-<name>-door) fits the doorway named above it.
import { castOnDeck, clothAwning, collar, crate, deckRoof, fray, glazing, goods, leanTo, level, mast, picture, planks, RAMPS, RED, SANDS, shadow, slab, steps, STONES, upright, vent, WOODS, METALS, bend, board } from '../poke/kit.mjs'
import { age, aerials, balustrade, box, brow, bush, cabinet, casement, curtain, diamond, fanUnit, flight, IRON, landing, paperLantern, pillar, potted, rag, riser, wall, vines, waterTank, woodDoors } from './parts.mjs'

const WHITE = RAMPS.sand, PLASTER = RAMPS.sand

/** The inn: boards over plaster, a flower box, linen over the door. Doorway 41 x 42 at (56, 190). */
export function a() {
  const g = picture(160, 256, 14, 17), { rect } = g
  riser(g, 20, 10, 84, 132); upright(g, 13, 132, 236, 5); riser(g, 20, 9, 162, 181, 2.6); collar(g, 12, 190, 18)
  riser(g, 114, 121, 109, 158); upright(g, 118, 156, 236, 5); riser(g, 114, 126, 160, 180, 2.6)
  deckRoof(g, { x0: 15, x1: 119, y0: 10, y1: 70, wall: 9, side: 6, front: 6, ramp: SANDS, joint: 30 })
  level(g, 58, 88, 28, 5); level(g, 72, 100, 14, 3); castOnDeck(g, 37, 53, 64, 59)
  mast(g, 74, 5, 31); mast(g, 90, 9, 42); mast(g, 102, -8, 54, { arm: 1, lamp: -5 }); fanUnit(g, 33, 24, 58, 54, { top: 9, foot: 2, ramp: METALS })
  brow(g, 15, 72, 119, 80, STONES)
  // upper floor
  wall(g, 18, 82, 116, 156, WOODS, 0); planks(g, 19, 82, 115, 155, WOODS, 7, 3); shadow(g, 18, 116, 82, 4, 2); shadow(g, 18, 116, 86, 2)
  casement(g, 40, 114, 97, 133, { posts: [53, 67, 81] }); shadow(g, 40, 97, 114, 5)
  fanUnit(g, 88, 85, 111, 102, { top: 3 }); slab(g, 31, 103, 108, 107, 112, WOODS); shadow(g, 33, 110, 114, 3)
  slab(g, 28, 133, 107, 139, 153, WOODS); rect(30, 134, 105, 138, 'woodX'); planks(g, 31, 142, 104, 152, WOODS, 9, 6); for (const x of [28, 66, 104]) { rect(x - 1, 139, x + 4, 153, 'out'); rect(x, 139, x + 3, 153, 'woodL'); rect(x, 139, x, 153, 'woodHi') } rect(28, 139, 107, 140, 'woodHi'); rect(28, 141, 107, 141, 'woodD')
  slab(g, 15, 155, 119, 158, 164, WOODS)
  // ground floor: plaster on the left, boards on the right
  wall(g, 18, 166, 116, 237, WOODS, 0); planks(g, 19, 166, 115, 236, WOODS, 7, 8); wall(g, 25, 166, 50, 237, PLASTER, 0); shadow(g, 18, 116, 166, 4, 2); shadow(g, 18, 116, 170, 2)
  casement(g, 31, 183, 38, 194, { ramp: WHITE, w: 1 }); slab(g, 27, 199, 42, 200, 202, WHITE)
  rect(52, 180, 98, 238, 'out'); rect(53, 190, 55, 236, 'wood'); rect(53, 190, 53, 236, 'woodL'); rect(97, 190, 98, 236, 'woodD'); woodDoors(g, 56, 190, 96, 231, 209)
  slab(g, 99, 226, 117, 228, 237, STONES); steps(g, 53, 96, [233], 237, 0)
  curtain(g, 51, 168, 111, 189, [69, 94], RAMPS.linen); shadow(g, 52, 97, 191, 3)
  crate(g, 119, 209, 127, 236, 3, 7)
  age(g, 11, { green: [47, 112, 27], ground: 237, cracks: [[30, 216]] })
  diamond(g, 80, 178, 9, 9, 'cherryD')
  bush(g, 48, 129, 16, 6, 3); bush(g, 87, 131, 16, 4, 4); vines(g, [[40, 134, 8], [53, 134, 13], [62, 134, 8]], 5)
  potted(g, 38, 226, 237, 6, 7, 8, WOODS, 7); potted(g, 15, 223, 237, 7, 12, 13, SANDS, 6)
  return g
}

/** The corner shop: a water tank, a balcony full of creepers, a red awning. Doorway 25 x 39 at (58, 198). */
export function b() {
  const g = picture(160, 256, 12, 12), { rect } = g
  riser(g, 18, 6, 87, 140); upright(g, 5, 140, 216); collar(g, 4, 160, 11); collar(g, 4, 184, 11); slab(g, 3, 214, 12, 218, 242, STONES)
  riser(g, 118, 130, 172, 194, 2.6); upright(g, 124, 190, 240, 5)
  deckRoof(g, { x0: 8, x1: 125, y0: 14, y1: 78, wall: 10, side: 6, front: 6, ramp: SANDS, joint: 34 })
  waterTank(g, 87, 17, 13, 38, 68)
  aerials(g, 36, -3, 40); vent(g, 44, 65, 32, 41, 64, 69, false); castOnDeck(g, 26, 70, 46, 71); fanUnit(g, 22, 44, 42, 69, { top: 8, foot: 1 })
  brow(g, 8, 80, 125, 89)
  wall(g, 14, 91, 123, 152); rect(60, 91, 60, 152, 'sandD'); rect(61, 91, 61, 152, 'sandL')
  casement(g, 27, 104, 49, 125, { posts: [37] }); slab(g, 23, 95, 52, 97, 101, WOODS); slab(g, 23, 129, 52, 131, 134, SANDS)
  casement(g, 71, 102, 108, 144, { posts: [88] }); slab(g, 67, 94, 112, 95, 98, WOODS); shadow(g, 24, 53, 103, 2); shadow(g, 68, 113, 100, 2)
  slab(g, 29, 141, 34, 143, 147, STONES)
  // the balcony: a slab standing out over the ledge, its railing on the front edge
  slab(g, 10, 151, 130, 154, 163, SANDS); slab(g, 58, 143, 130, 148, 152, SANDS); shadow(g, 60, 130, 143, 1); balustrade(g, 60, 128, 127, 147, 8)
  wall(g, 14, 165, 123, 242); rect(50, 165, 50, 242, 'out')
  casement(g, 27, 174, 38, 189); slab(g, 23, 194, 42, 195, 197, SANDS)
  slab(g, 25, 233, 41, 235, 241, RAMPS.blue); fanUnit(g, 25, 199, 42, 213, { top: 2 }); fanUnit(g, 25, 217, 42, 231, { top: 2 })
  // the shop front
  rect(51, 180, 114, 242, 'out'); pillar(g, 52, 198, 56, 234, WOODS); slab(g, 51, 233, 57, 235, 242, STONES)
  woodDoors(g, 58, 198, 82, 236, 216, 1); rect(84, 198, 95, 236, 'tealD'); rect(84, 198, 84, 236, 'teal'); rect(84, 227, 95, 236, 'wood'); rect(84, 227, 95, 227, 'woodL')
  casement(g, 100, 201, 110, 233, { ramp: RAMPS.metal, w: 1, bars: [216] }); pillar(g, 115, 196, 122, 242); steps(g, 59, 113, [238], 242, 0)
  leanTo(g, { x0: 49, x1: 127, y0: 174, y1: 190, lip: 6, ends: [4, 4], drop: 6, board: 13, salt: 4, tones: RED }); shadow(g, 52, 122, 199, 3, 2)
  age(g, 21, { green: [44, 119, 13], ground: 242, cracks: [[19, 206]] })
  vines(g, [[65, 134, 9], [70, 136, 20], [77, 138, 10], [84, 134, 36], [92, 136, 16], [99, 134, 30], [105, 134, 14], [109, 136, 36], [118, 134, 26], [125, 134, 12]], 7); bush(g, 68, 125, 7, 4, 4); bush(g, 112, 128, 17, 9, 5); bush(g, 91, 134, 10, 5, 9)
  return g
}

const ZERO = ['.############.', '##############', '##############', ...Array(14).fill('###........###'), '##############', '##############', '.############.']
const THREE = ['.############.', '##############', '##############', '###........###', '...........###', '...........###', '...........###', '...........###', '....#########.', '....########..', '....#########.', '...........###', '...........###', '...........###', '...........###', '...........###', '###........###', '##############', '##############', '.############.']

/** The block with the outside stairs. Doorway 23 x 38 at (27, 191). */
export function c() {
  const g = picture(160, 256, 14, 18), { rect, px, art } = g
  riser(g, 18, 7, 68, 116); upright(g, 7, 114, 190); collar(g, 6, 140, 13); riser(g, 18, 4, 190, 207, 2.4); slab(g, 2, 210, 13, 214, 235, STONES)
  riser(g, 114, 125, 164, 182, 2.6); upright(g, 121, 180, 235); collar(g, 120, 200, 127)
  deckRoof(g, { x0: 11, x1: 121, y0: -10, y1: 48, wall: 9, side: 6, front: 6, ramp: SANDS, joint: 32 })
  castOnDeck(g, 38, 31, 66, 37); castOnDeck(g, 74, 31, 100, 36); level(g, 20, 32, 14, 4); vent(g, 33, 59, -14, -5, 26, 33, false); fanUnit(g, 67, -12, 93, 31, { top: 10, foot: 2, ramp: RAMPS.blue.slice(0, 5) })
  brow(g, 10, 50, 122, 59)
  wall(g, 14, 61, 121, 236)
  // the number and its stripes, painted on the wall
  rect(76, 94, 121, 96, 'redM'); rect(76, 100, 121, 103, 'redM'); for (const [x, y] of [[88, 94], [104, 96], [112, 100], [97, 103], [80, 102]]) rect(x, y, x + 3, y, 'sand'); rect(94, 109, 121, 109, 'sandL')
  // upper door
  casement(g, 29, 69, 47, 103, { shine: false }); rect(29, 69, 47, 103, 'tileD'); rect(29, 69, 47, 71, 'tileX'); rect(32, 73, 37, 80, 'glassX'); rect(39, 73, 44, 80, 'glassX'); rect(29, 72, 29, 103, 'tile'); rect(30, 85, 31, 88, 'glowL')
  // the shade under the landing and the flights
  shadow(g, 14, 64, 117, 9); for (let i = 0; i < 40; i++) shadow(g, 62 + i, 62 + i, 118 + i, 11); for (let i = 0; i < 34; i++) shadow(g, 68 + i, 68 + i, 186 - i, 10); shadow(g, 100, 121, 152, 10)
  // ground floor: porch and door
  slab(g, 13, 164, 62, 169, 177, SANDS); rect(14, 179, 62, 236, 'sand'); rect(14, 179, 14, 236, 'sandHi'); shadow(g, 14, 62, 179, 4, 2); rect(62, 179, 62, 236, 'out'); rect(63, 179, 121, 236, 'sand'); for (let i = 0; i < 40; i++) shadow(g, 66 + i, 66 + i, 186 + i, 12)
  pillar(g, 16, 179, 23, 236); pillar(g, 53, 179, 60, 236); shadow(g, 16, 60, 179, 4)
  rect(25, 183, 51, 236, 'out'); rect(26, 184, 50, 190, 'woodD'); rect(26, 184, 50, 184, 'wood'); rect(26, 189, 50, 190, 'woodX'); rect(26, 190, 26, 229, 'woodD'); rect(50, 190, 50, 229, 'woodD')
  rect(27, 191, 49, 228, 'out'); rect(29, 192, 47, 227, 'blueD'); rect(29, 192, 47, 193, 'blueX'); rect(29, 192, 29, 227, 'blue'); rect(33, 194, 43, 201, 'out'); rect(34, 195, 42, 200, 'glassX'); px(41, 196, 'glassL'); px(40, 197, 'glassL'); rect(33, 202, 43, 202, 'blueL'); rect(31, 206, 45, 224, 'blueX'); rect(32, 207, 45, 224, 'blueD'); rect(30, 205, 31, 211, 'glowL'); rect(30, 210, 31, 211, 'glowD'); rect(45, 206, 46, 209, 'metHi')
  steps(g, 27, 50, [230], 236, 1)
  fanUnit(g, 23, 141, 49, 163, { top: 4, foot: 2 }); slab(g, 27, 137, 38, 138, 140, SANDS)
  // the stairs, the lowest flight first
  // it turns back on itself: the first and the last flight run along the wall, the middle one comes down in front of them
  flight(g, 74, 181, 109, 214); flight(g, 62, 109, 100, 143); landing(g, 64, 76, 181, 9)
  landing(g, 98, 127, 146, 9); balustrade(g, 102, 126, 125, 145, 8); flight(g, 100, 146, 65, 181); landing(g, 12, 63, 109); balustrade(g, 13, 62, 87, 108, 8)
  for (const x of [22, 52]) { rect(x - 1, 118, x + 2, 124, 'out'); rect(x, 118, x + 1, 123, 'metD') }
  box(g, 100, 192, 118, 214); box(g, 66, 212, 91, 236); box(g, 94, 213, 118, 236)
  age(g, 31, { green: [56, 118], ground: 236, cracks: [[110, 168]] })
  art(79, 67, ZERO, { '#': 'sandHi' }); art(98, 67, THREE, { '#': 'sandHi' })
  return g
}

const BOWL = ['################################', '################################', '..############################..', '..............................', '..############################..', '..############################..', '...##########################...', '....########################....', '.....######################.....', '......####################......', '.......##################.......', '........################........', '..........############..........']
const STEAM = ['...##', '..##.', '.##..', '.##..', '..##.', '...##', '...##', '..##.', '.##..', '##...']

/** The noodle bar. Doorway 21 x 38 at (77, 197); its sprite shows the edge of the lantern beside it. */
export function d() {
  const g = picture(160, 256, 8, 16), { rect, px, art } = g
  riser(g, 14, 6, 118, 154); upright(g, 7, 152, 238, 5); riser(g, 14, 4, 158, 182, 2.6); slab(g, 3, 192, 8, 195, 210, RAMPS.red.slice(1))
  riser(g, 128, 137, 108, 154); upright(g, 131, 152, 238, 5); riser(g, 128, 138, 174, 200, 2.6)
  deckRoof(g, { x0: 9, x1: 134, y0: 12, y1: 72, wall: 9, side: 6, front: 6, ramp: SANDS, joint: 34 })
  // the front of the roof wall is painted: red over the kitchen, blue over the rest
  rect(9, 67, 94, 72, 'redL'); rect(16, 67, 94, 67, 'redHi'); rect(95, 67, 134, 72, 'tealL'); rect(95, 67, 127, 67, 'tealHi'); rect(9, 71, 94, 72, 'red'); rect(95, 71, 134, 72, 'teal'); rect(9, 54, 13, 72, 'redL'); rect(9, 54, 9, 72, 'redHi'); rect(130, 54, 134, 72, 'tealL'); rect(134, 54, 134, 72, 'teal')
  castOnDeck(g, 30, 56, 52, 62); castOnDeck(g, 56, 53, 82, 59); castOnDeck(g, 96, 56, 121, 62)
  slab(g, 24, 38, 46, 47, 61, WOODS); for (const x of [31, 39]) rect(x, 38, x, 61, 'woodD'); aerials(g, 34, -7, 44)
  vent(g, 53, 75, 20, 31, 51, 56, false); bend(g, [[92, 42], [85, 42], [83, 45], [83, 56]], 2.2); rect(80, 53, 86, 59, 'out'); rect(81, 54, 85, 58, 'redM'); cabinet(g, 92, 22, 115, 34, 58, RAMPS.tile)
  brow(g, 9, 74, 94, 83, RAMPS.red.slice(1)); brow(g, 95, 74, 134, 83, RAMPS.teal); rect(94, 74, 95, 83, 'redD')
  wall(g, 12, 85, 131, 174, ['tealL', 'teal', 'teal', 'tealD', 'tealX']); rect(121, 85, 121, 174, 'tealX'); rect(122, 85, 122, 174, 'tealL'); rect(20, 85, 20, 174, 'tealD')
  // the little window behind the sign, a fan, a beam
  casement(g, 47, 117, 108, 134, { posts: [58, 70, 82, 95] }); slab(g, 48, 106, 108, 109, 114, WOODS); shadow(g, 50, 110, 116, 4)
  fanUnit(g, 23, 91, 53, 115, { top: 4, foot: 2 })
  slab(g, 12, 134, 34, 137, 148, RAMPS.red.slice(1)); rect(18, 139, 25, 146, 'out'); rect(19, 140, 24, 145, 'hazardD'); rect(20, 141, 22, 143, 'hazard'); fanUnit(g, 12, 150, 34, 166, { top: 3 }); slab(g, 10, 167, 35, 169, 173, STONES)
  slab(g, 124, 152, 131, 155, 166, RAMPS.red.slice(1)); slab(g, 122, 167, 133, 169, 173, STONES)
  // the bar: a dark room behind a counter
  rect(11, 175, 133, 239, 'out'); rect(14, 190, 130, 214, 'tealX'); for (const [p, q] of [[26, 70], [78, 120]]) { rect(p, 208, q, 209, 'glassX'); goods(g, p + 2, q - 2, 207, 7, [['glassX', 'glassD'], ['woodD', 'wood'], ['glassD', 'glass']], p) }
  planks(g, 24, 214, 122, 236, ['wood', 'woodD', 'woodD', 'woodX', 'out'], 9, 4); slab(g, 23, 213, 73, 216, 219, WOODS); slab(g, 100, 213, 122, 216, 219, WOODS); rect(24, 235, 122, 239, 'wood'); rect(24, 235, 122, 235, 'woodL'); rect(24, 239, 122, 239, 'woodD')
  // its door
  rect(74, 194, 100, 238, 'out'); pillar(g, 73, 196, 75, 236, WOODS); rect(77, 197, 97, 234, 'out'); rect(79, 198, 95, 233, 'woodD'); rect(80, 199, 94, 213, 'out'); rect(81, 200, 93, 212, 'glassX'); rect(79, 215, 95, 216, 'woodL'); rect(79, 215, 95, 215, 'woodHi'); for (const x of [84, 89]) rect(x, 219, x, 231, 'woodX'); rect(78, 215, 80, 219, 'glowL'); rect(76, 235, 98, 238, 'stoneD'); rect(76, 235, 98, 235, 'stoneL'); pillar(g, 98, 214, 101, 236, WOODS)
  for (const x of [14, 122]) { pillar(g, x, 190, x + 7, 238, WOODS); slab(g, x, 230, x + 7, 232, 238, STONES) }
  clothAwning(g, { x0: 9, x1: 134, y0: 174, y1: 188, val: 8, ends: 5, drop: 6, stripe: 10, a: RAMPS.red }); shadow(g, 12, 131, 197, 3, 2)
  // the sign
  slab(g, 36, 129, 120, 131, 171, WOODS); rect(38, 132, 118, 169, 'out'); rect(39, 133, 117, 168, 'sign'); rect(39, 133, 117, 134, 'redX'); fray(g, 39, 117, 135, 'signD'); rect(116, 135, 117, 168, 'signD')
  for (const x of [35, 59]) { for (const [p, q] of [[x - 4, x - 6], [x + 2, x + 4]]) { g.line(p, 226, q, 237, 'out', 4); g.line(p + 1, 226, q + 1, 236, 'metD', 2) } rect(x - 6, 222, x + 6, 229, 'out'); rect(x - 5, 223, x + 5, 225, 'redL'); rect(x - 5, 223, x + 5, 223, 'redHi'); rect(x - 5, 226, x + 5, 228, 'redD') } // stools
  age(g, 41, { green: [8, 124, 44], ground: 238 })
  for (const [x, y] of [[42, 136], [114, 136], [42, 165], [114, 165]]) { rect(x, y, x + 1, y + 1, 'glowL'); px(x + 1, y + 1, 'glowD') }
  art(63, 153, BOWL, { '#': 'redX' }); art(62, 152, BOWL, { '#': 'cream' }); rect(64, 155, 91, 155, 'glowD'); for (const x of [67, 75, 83]) { art(x + 1, 142, STEAM, { '#': 'signD' }); art(x, 141, STEAM, { '#': 'cream' }) }
  for (const x of [22, 46, 60, 99, 124]) paperLantern(g, x, 206, 5, 7)
  return g
}

/** The studio: a terrace on the roof, a wall of windows, a long green cloth. Doorway 41 x 49 at (46, 181). */
export function e() {
  const g = picture(160, 256, 12, 18), { rect } = g
  riser(g, 14, 6, 84, 100, 2.6); riser(g, 14, 5, 106, 162); upright(g, 6, 160, 190, 5); riser(g, 14, 5, 172, 188, 2.4)
  riser(g, 120, 130, 102, 156); upright(g, 124, 154, 235, 5); collar(g, 123, 176, 129)
  deckRoof(g, { x0: 7, x1: 126, y0: 2, y1: 68, wall: 10, side: 6, front: 6, ramp: SANDS, joint: 32 })
  aerials(g, 24, -10, 44); castOnDeck(g, 90, 56, 118, 62)
  for (const x of [91, 102]) crate(g, x, 46, x + 9, 60, 3, 6)
  bush(g, 97, 26, 21, 17, 4); balustrade(g, 14, 119, 42, 62, 11)
  brow(g, 7, 70, 126, 79)
  wall(g, 10, 81, 123, 153, STONES); casement(g, 24, 85, 113, 121, { posts: [44, 67, 90], bars: [94], ramp: IRON, w: 2 }); shadow(g, 20, 117, 82, 2)
  // the balcony with its plants and a fan
  planks(g, 11, 127, 90, 152, RAMPS.char, 8, 2); rect(10, 126, 90, 126, 'out')
  slab(g, 8, 148, 92, 153, 162, SANDS); bush(g, 30, 141, 13, 9, 6); bush(g, 51, 145, 8, 6, 8); balustrade(g, 10, 60, 129, 151, 9); fanUnit(g, 61, 131, 89, 151, { top: 4, foot: 1 })
  wall(g, 10, 164, 123, 236)
  for (const [x0, x1] of [[22, 32], [101, 113]]) { casement(g, x0, 180, x1, 199, { ramp: IRON, w: 1 }); slab(g, x0 - 4, 203, x1 + 4, 204, 206, SANDS) }
  pillar(g, 34, 164, 40, 236); pillar(g, 92, 164, 98, 236); for (const x of [34, 92]) { rect(x, 226, x + 6, 226, 'sandDD'); rect(x, 227, x + 6, 227, 'sandHi') } shadow(g, 10, 123, 164, 6)
  // glass doors in wooden frames
  rect(41, 170, 91, 236, 'out'); rect(43, 180, 45, 230, 'woodD'); rect(87, 180, 89, 230, 'woodD'); rect(43, 180, 43, 230, 'wood'); rect(46, 181, 86, 229, 'out')
  for (const [p, q] of [[47, 65], [67, 85]]) { rect(p, 182, q, 228, 'wood'); rect(p, 182, p, 228, 'woodL'); glazing(g, p + 3, 185, q - 3, 222, { tones: ['paneHi', 'pane', 'paneD', 'paneX'] }); for (let i = 0; i < 9; i++) for (const k of [0, 1, 2, 5]) if (q - 5 - i + k < q - 3 && q - 5 - i + k > p + 3) g.px(q - 5 - i + k, 190 + i, 'paneHi'); rect(p, 225, q, 225, 'woodHi') }
  for (const x of [61, 70]) { rect(x - 1, 200, x + 2, 209, 'out'); rect(x, 201, x + 1, 208, 'glowL'); rect(x, 207, x + 1, 208, 'glowD') }
  slab(g, 42, 171, 90, 173, 177, WOODS); shadow(g, 46, 86, 182, 3); steps(g, 45, 87, [231], 236, 0)
  rag(g, 92, 123, 121, 183, RAMPS.aqua); shadow(g, 93, 123, 184, 5)
  age(g, 51, { green: [41, 87, 120], ground: 236 })
  diamond(g, 106, 153, 10, 12, 'cream', 'aquaD')
  for (const [x, s] of [[18, 3], [110, 9]]) { box(g, x - 9, 219, x + 9, 236, 3); bush(g, x, 208, 13, 9, s) }
  return g
}
