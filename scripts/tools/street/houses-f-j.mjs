// Street houses f to j, each in the coordinates of its older picture (new-buildings/other/<name>.png), so that its door sprite
// (objects/building-<name>-door) fits the doorway named above it.
import { castOnDeck, crate, deckRoof, fray, leanTo, level, mast, picture, planks, RAMPS, RED, SANDS, shadow, slab, steps, STONES, upright, vent, WOODS, METALS, bend, collar } from '../poke/kit.mjs'
import { age, aerials, balustrade, box, brow, bush, cabinet, casement, curtain, diamond, fanUnit, IRON, paperLantern, pillar, potted, rag, riser, shutter, vines, wall, waterTank, woodDoors } from './parts.mjs'

const GLYPHS = {
  B: ['#######..', '########.', '###..###.', '###..###.', '#######..', '########.', '###..####', '###...###', '###..####', '########.', '#######..'],
  A: ['..#####..', '.#######.', '####.####', '###...###', '###...###', '###...###', '#########', '#########', '###...###', '###...###', '###...###'],
  N: ['###...###', '####..###', '####..###', '#####.###', '#####.###', '#########', '###.#####', '###.#####', '###..####', '###..####', '###...###'],
}
/** The garage. Doorway (a roller shutter) 58 x 58 at (55, 183). */
export function f() {
  const g = picture(160, 256, 14, 13), { rect, art } = g
  upright(g, 12, 166, 241, 5); collar(g, 9, 178, 16); riser(g, 22, 9, 188, 206, 2.4)
  riser(g, 118, 126, 108, 142); upright(g, 122, 140, 241, 5)
  deckRoof(g, { x0: 11, x1: 123, y0: 12, y1: 72, wall: 10, side: 6, front: 6, ramp: SANDS, joint: 32 })
  castOnDeck(g, 42, 58, 66, 64); castOnDeck(g, 72, 55, 104, 61); level(g, 81, 107, 14, 4); mast(g, 81, 4, 40)
  slab(g, 37, 38, 60, 47, 63, WOODS); for (const x of [44, 52]) rect(x, 38, x, 63, 'woodD'); aerials(g, 49, -4, 44)
  fanUnit(g, 67, 29, 97, 58, { top: 9, foot: 2, ramp: METALS }); mast(g, 107, -4, 53, { lamp: -1 })
  brow(g, 11, 74, 123, 83)
  wall(g, 14, 85, 120, 172); rect(41, 85, 41, 172, 'out'); rect(42, 85, 120, 172, 'stoneD'); rect(83, 85, 120, 172, 'sand'); rect(82, 85, 82, 122, 'out'); shadow(g, 14, 120, 85, 4, 2)
  casement(g, 46, 92, 78, 107, { posts: [61] }); slab(g, 42, 111, 82, 113, 115, SANDS)
  casement(g, 94, 92, 104, 102, { ramp: IRON, w: 1 }); fanUnit(g, 88, 100, 111, 119, { top: 3, foot: 1 })
  // the balcony: a door and a small window behind it, a canopy above, planters in front
  slab(g, 60, 122, 123, 127, 132, SANDS); shadow(g, 62, 120, 133, 5)
  casement(g, 70, 137, 106, 160, { posts: [85] }); casement(g, 48, 138, 55, 149, { ramp: SANDS, w: 1 })
  slab(g, 15, 170, 123, 174, 180, SANDS)
  for (const [x0, x1] of [[43, 66], [69, 93], [96, 119]]) { slab(g, x0, 153, x1, 157, 171, WOODS); rect(x0 + 2, 154, x1 - 2, 156, 'woodX'); planks(g, x0 + 3, 160, x1 - 3, 170, WOODS, 6, x0) }
  // ground floor
  wall(g, 21, 182, 120, 241); shadow(g, 21, 120, 182, 4, 2); casement(g, 28, 194, 36, 203, { ramp: SANDS, w: 1 }); slab(g, 24, 207, 39, 208, 210, STONES)
  slab(g, 22, 232, 40, 233, 241, STONES); rect(41, 182, 47, 241, 'out'); upright(g, 44, 182, 241, 4); pillar(g, 48, 182, 53, 241); pillar(g, 115, 182, 120, 241); for (const x of [48, 115]) { rect(x, 231, x + 5, 231, 'sandDD'); rect(x, 232, x + 5, 232, 'sandHi') }
  shutter(g, 55, 182, 112, 240)
  // the sign, held off the wall by two brackets
  for (const y of [100, 156]) { rect(21, y - 3, 31, y + 3, 'out'); rect(21, y - 1, 28, y + 1, 'met'); rect(21, y - 1, 28, y - 1, 'metHi'); rect(27, y - 6, 31, y + 6, 'out'); rect(28, y - 5, 30, y + 5, 'metD'); rect(28, y - 5, 28, y + 5, 'met') }
  slab(g, 2, 83, 21, 88, 166, RAMPS.red.slice(1)); rect(5, 92, 18, 163, 'signD'); rect(6, 93, 18, 163, 'sign'); shadow(g, 23, 25, 88, 80)
  age(g, 61, { green: [24, 52, 117], ground: 241 })
  for (const [k, ch] of ['B', 'A', 'N', 'B'].entries()) { art(9, 97 + k * 17, GLYPHS[ch], { '#': 'redX' }); art(8, 96 + k * 17, GLYPHS[ch], { '#': 'cream' }) }
  bush(g, 54, 150, 11, 5, 3); bush(g, 81, 152, 12, 4, 5); bush(g, 107, 151, 12, 4, 8); vines(g, [[46, 156, 12], [58, 155, 7], [77, 156, 9], [90, 155, 13], [101, 155, 7], [114, 155, 14]], 4)
  potted(g, 14, 228, 241, 7, 8, 9, WOODS, 5)
  return g
}

const MOUNTAIN = ['.........###.........', '........#####........', '.......#######.......', '.....##########......', '....#############....', '..#################..', '#####.#######.#######', '.....................', '.....................', '......#########......', '....#############....', '......#######........']

/** The mountain inn: a railed terrace over a deep wooden eave, a long window, blue cloths. Doorway 26 x 50 at (25, 183); its sprite shows the crates in front of it. */
export function g() {
  const g = picture(160, 256, 6, 18), { rect, px, art } = g
  riser(g, 18, 6, 97, 142); upright(g, 12, 140, 236, 5); riser(g, 18, 9, 162, 180, 2.4)
  riser(g, 134, 141, 106, 158); upright(g, 138, 156, 236, 5); collar(g, 135, 182, 142)
  deckRoof(g, { x0: 9, x1: 139, y0: 0, y1: 64, wall: 10, side: 6, front: 5, ramp: SANDS, joint: 34 })
  castOnDeck(g, 78, 37, 102, 42); castOnDeck(g, 106, 38, 130, 43)
  vent(g, 74, 96, -4, 7, 34, 39, true); cabinet(g, 101, -13, 124, -2, 35, METALS)
  balustrade(g, 17, 131, 41, 58, 9)
  // the eave: a boarded skirt with a beam along its foot
  slab(g, 9, 61, 139, 65, 72, WOODS); for (const x of [40, 74, 108]) rect(x, 61, x, 72, 'woodD'); rect(9, 73, 139, 80, 'woodX'); planks(g, 9, 74, 139, 79, ['wood', 'woodD', 'woodD', 'woodX', 'out'], 11, 5); slab(g, 7, 79, 141, 83, 90, WOODS); for (const x of [28, 62, 96, 122]) rect(x, 79, x, 90, 'woodD')
  wall(g, 17, 92, 133, 149, WOODS, 0); planks(g, 18, 92, 132, 148, WOODS, 8, 4); shadow(g, 17, 133, 92, 4, 2)
  casement(g, 30, 99, 120, 121, { posts: [54, 76, 98] })
  slab(g, 23, 120, 127, 125, 148, WOODS); rect(25, 121, 125, 124, 'woodD'); planks(g, 26, 129, 124, 147, WOODS, 7, 9); for (const x of [23, 74, 124]) { rect(x - 1, 126, x + 4, 148, 'out'); rect(x, 126, x + 3, 148, 'woodL'); rect(x, 126, x, 148, 'woodHi') } rect(23, 126, 127, 127, 'woodHi'); rect(23, 128, 127, 128, 'woodD')
  slab(g, 14, 147, 137, 151, 158, STONES)
  // ground floor
  wall(g, 17, 160, 133, 236, WOODS, 0); planks(g, 18, 160, 132, 235, WOODS, 8, 7); shadow(g, 17, 133, 160, 5, 2)
  rect(24, 176, 51, 236, 'out'); woodDoors(g, 25, 183, 50, 232, 204, 1, ['wood', 'woodD', 'woodX', 'woodX'])
  rect(58, 190, 108, 236, 'out'); casement(g, 63, 198, 104, 206, { posts: [81], shine: false }); slab(g, 59, 208, 107, 209, 211, WOODS)
  for (const [p, q] of [[61, 81], [86, 105]]) { rect(p, 213, q, 230, 'redM'); rect(p, 213, p, 230, 'redL'); for (let x = p + 5; x < q; x += 5) { rect(x, 213, x, 230, 'redD'); rect(x + 1, 213, x + 1, 230, 'red') } rect(p, 213, q, 214, 'redD') } pillar(g, 82, 212, 84, 231, WOODS)
  rect(109, 184, 126, 236, 'out'); rect(110, 185, 125, 207, 'sand'); rect(110, 185, 110, 207, 'sandHi'); shadow(g, 110, 125, 185, 3); rect(116, 190, 120, 201, 'out'); rect(117, 191, 119, 200, 'glassD'); rect(117, 191, 117, 200, 'glass'); rect(117, 188, 119, 190, 'woodD'); slab(g, 109, 207, 126, 209, 211, WOODS); planks(g, 110, 213, 125, 235, ['wood', 'woodD', 'woodD', 'woodX', 'out'], 5, 3)
  steps(g, 58, 126, [231], 236, 0); steps(g, 26, 49, [233], 236, 0); for (const x of [50, 127]) { pillar(g, x, 176, x + 6, 236, WOODS); slab(g, x, 227, x + 6, 229, 236, STONES) }
  curtain(g, 21, 163, 131, 182, [40, 58, 107], RAMPS.indigo); rect(57, 163, 107, 197, 'out'); rect(58, 163, 106, 196, 'indigo'); rect(58, 163, 106, 164, 'indigoD'); fray(g, 58, 106, 165, 'indigoD'); rect(58, 163, 58, 196, 'indigoHi'); rect(106, 163, 106, 196, 'indigoD'); rect(58, 196, 106, 196, 'indigoD'); for (const x of [60, 80, 102]) rect(x, 160, x + 1, 163, 'indigo')
  shadow(g, 25, 50, 184, 3); shadow(g, 60, 105, 198, 2)
  age(g, 71, { green: [55, 112], ground: 236 })
  // the emblem on the big cloth
  for (let y = -13; y <= 13; y++) for (let x = -13; x <= 13; x++) { const d = Math.hypot(x, y); if (d <= 13.2 && d > 11.4) px(82 + x, 179 + y, 'cream') }
  art(72, 173, MOUNTAIN, { '#': 'cream' }); for (const [x, y] of [[29, 172], [48, 172], [119, 172]]) { rect(x - 1, y, x + 1, y, 'cream'); rect(x, y - 1, x, y + 1, 'cream') }
  vines(g, [[86, 66, 20], [95, 68, 21], [106, 68, 35], [117, 68, 39], [126, 68, 28], [134, 66, 14]], 7); bush(g, 105, 61, 31, 9, 6); bush(g, 28, 62, 9, 3, 2); bush(g, 47, 63, 6, 2, 4)
  bush(g, 37, 128, 8, 6, 5); vines(g, [[27, 132, 20], [34, 130, 12], [40, 132, 25], [45, 130, 14]], 9)
  // the fence and the crates by the door
  slab(g, 4, 204, 26, 206, 208, WOODS); for (const x of [4, 13, 22]) { rect(x - 1, 209, x + 5, 236, 'out'); planks(g, x, 209, x + 4, 235, WOODS, 5, x) } slab(g, 4, 221, 24, 222, 224, WOODS)
  bush(g, 36, 211, 9, 5, 8); box(g, 25, 216, 45, 235, 3)
  return g
}

/** Yellow and black bands across a bar, leaning right, or left with `way` -1. */
const bands = (g, x0, y0, x1, y1, way = 1) => { g.rect(x0 - 1, y0 - 1, x1 + 1, y1 + 1, 'out'); for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const on = (((x * way + y) % 14) + 14) % 14 < 7; g.px(x, y, on ? (y === y1 || x === x1 ? 'hazardD' : 'hazard') : y === y0 || x === x0 ? 'metD' : 'metX') } }

/** The workshop: a tin shed built against the block behind it, its one roof falling from the right down to the left. Doorway (a roller shutter) 64 x 51 at (42, 183). */
export function h() {
  const g = picture(160, 256, 7, 18), { rect, px } = g
  riser(g, 14, 6, 90, 104, 2.4); riser(g, 14, 5, 116, 172); riser(g, 126, 135, 102, 124, 2.6); riser(g, 126, 137, 152, 176, 2.6); upright(g, 131, 122, 236, 5)
  deckRoof(g, { x0: 7, x1: 129, y0: -4, y1: 62, wall: 11, side: 6, front: 6, ramp: SANDS, joint: 32 })
  castOnDeck(g, 36, 46, 74, 53); castOnDeck(g, 88, 47, 114, 53)
  bend(g, [[32, 33], [25, 33], [22, 36], [22, 51]], 2.6); bend(g, [[86, 20], [77, 20], [74, 23], [74, 46]], 2.6); bend(g, [[104, 26], [114, 26], [117, 29], [117, 50]], 2.8); for (const [x, y] of [[22, 51], [74, 46], [117, 50]]) { rect(x - 5, y - 2, x + 5, y + 3, 'out'); rect(x - 4, y - 1, x + 4, y + 2, 'metD'); rect(x - 4, y - 1, x + 4, y - 1, 'metL') }
  fanUnit(g, 30, 17, 67, 49, { top: 10, foot: 3, ramp: METALS }); vent(g, 82, 109, 16, 26, 47, 51, false); slab(g, 84, -9, 106, 3, 21, SANDS); for (const y of [8, 12, 16]) { rect(88, y, 102, y + 1, 'sandX'); rect(88, y + 2, 102, y + 2, 'sandL') }
  brow(g, 7, 64, 129, 73, ['blueL', 'blue', 'blueD', 'blueX', 'out2'])
  // the block behind, slate blue, with a fan over the low end of the shed
  wall(g, 10, 75, 128, 236, ['blueL', 'blue', 'blueD', 'blueX', 'out2']); shadow(g, 10, 128, 75, 4, 2); fanUnit(g, 14, 75, 37, 92, { top: 4 })
  // the shed stands in front of the block. Its roof falls one row every three columns; we see `deep` rows of it from above, then
  // the board along its front edge, then the tin wall cut off along the same slant.
  const far = (x) => 104 - Math.floor((x - 8) / 3), deep = 10, board = 7
  for (let x = 10; x <= 119; x++) rect(x, far(x) + deep, x, 236, 'out')
  for (let x = 11; x <= 118; x++) {
    const k = (x - 11) % 8, y = far(x) + deep + board + 1
    rect(x, y, x, 236, x === 118 || k === 0 ? 'mauveX' : k === 1 ? 'mauveHi' : k === 2 ? 'mauveL' : k === 7 ? 'mauveD' : 'mauve')
    shadow(g, x, x, y, 5); if ((x >> 1) % 2) shadow(g, x, x, y + 5, 2)
  }
  for (let x = 7; x <= 123; x++) rect(x, far(Math.max(8, Math.min(122, x))) - 1, x, far(Math.max(8, Math.min(122, x))) + deep + board + 1, 'out')
  for (let x = 8; x <= 122; x++) {
    const y = far(x)
    rect(x, y, x, y + 1, 'metD'); rect(x, y + 2, x, y + deep - 3, 'met'); px(x, y + 5, 'metD'); px(x, y + 6, 'metL'); px(x, y + deep - 2, 'metL')
    px(x, y + deep - 1, 'metHi'); rect(x, y + deep, x, y + deep + board - 1, 'mauve'); px(x, y + deep, 'mauveHi'); px(x, y + deep + 1, 'mauveL'); rect(x, y + deep + board - 2, x, y + deep + board - 1, 'mauveD')
  }
  rect(8, far(8), 8, far(8) + deep - 1, 'metHi'); rect(122, far(122), 122, far(122) + deep - 1, 'metD'); rect(122, far(122) + deep, 122, far(122) + deep + board - 1, 'mauveD')
  // a barred window, a lintel, the gate with its painted posts
  casement(g, 63, 108, 74, 120, { w: 1, shine: false }); for (const y of [110, 114, 118]) { rect(63, y, 74, y, 'metL'); rect(63, y + 1, 74, y + 1, 'metX') }
  rect(34, 152, 114, 236, 'out'); rect(35, 153, 113, 236, 'mauveD'); for (const x of [36, 106]) { rect(x, 153, x + 7, 168, 'redD'); rect(x, 153, x, 168, 'redM') }
  slab(g, 29, 140, 120, 144, 151, ['metHi', 'metL', 'blueD', 'blueX', 'out2']); shutter(g, 42, 153, 105, 167, IRON, 5); shutter(g, 42, 178, 105, 233, IRON, 5); shadow(g, 42, 105, 153, 5)
  steps(g, 42, 105, [234], 236, 0); bands(g, 35, 182, 41, 235); bands(g, 106, 182, 113, 235, -1); bands(g, 35, 169, 113, 177)
  rect(22, 155, 26, 184, 'out'); rect(20, 159, 28, 174, 'out'); rect(21, 158, 27, 178, 'out'); rect(23, 156, 25, 158, 'metL'); rect(22, 159, 26, 160, 'metD'); rect(22, 159, 26, 159, 'metL')
  rect(21, 162, 27, 172, 'tileL'); rect(22, 161, 26, 173, 'tileL'); rect(21, 162, 22, 172, 'tileHi'); rect(23, 164, 24, 169, 'domeHi'); rect(27, 162, 27, 172, 'tileD'); rect(22, 175, 26, 177, 'metD'); rect(22, 175, 26, 175, 'metL'); rect(23, 179, 25, 183, 'tileD'); rect(23, 179, 23, 183, 'tileL') // the lamp
  age(g, 81, { green: [31, 116], ground: 236 })
  for (const [x, y, n] of [[92, 130, 5], [24, 128, 7], [103, 124, 3], [80, 121, 3]]) { rect(x, y, x + 1, y + n, 'mauveHi'); px(x + 1, y + n + 1, 'mauveHi') }
  box(g, 3, 208, 29, 236)
  // the barrel
  rect(3, 191, 27, 208, 'out'); g.ellipse(15, 208, 12.4, 3.6, 'out'); g.ellipse(15, 191, 12.4, 4.4, 'out'); for (let x = 4; x <= 26; x++) { const u = (x - 15) / 11, low = Math.round(2.6 * Math.sqrt(1 - u * u)), c = u < -0.7 ? 'aqua' : u < -0.3 ? 'aquaHi' : u < 0.45 ? 'aqua' : 'aquaD'; rect(x, 191, x, 207 + low, c); px(x, 197 + low, 'out'); px(x, 198 + low, u < 0.3 ? 'aquaHi' : 'aqua') } g.ellipse(15, 191, 11, 3.2, 'aquaHi'); g.ellipse(15.5, 191.4, 9, 2.2, 'aqua'); rect(13, 190, 17, 191, 'hazard'); rect(11, 203, 18, 204, 'hazard')
  box(g, 121, 209, 142, 236); box(g, 122, 191, 141, 208, 3); slab(g, 132, 178, 140, 181, 190, WOODS)
  return g
}

/** The garden house: trees on the roof, a balcony, a slate lean-to over the door. Doorway 27 x 45 at (32, 187). */
export function i() {
  const g = picture(160, 256, 14, 15), { rect, px, ellipse } = g
  upright(g, 13, 160, 239, 5); riser(g, 18, 6, 188, 216, 2.8); collar(g, 10, 180, 16); slab(g, 3, 217, 14, 220, 239, STONES); riser(g, 118, 126, 170, 186, 2.6); upright(g, 121, 90, 239, 5)
  // the roof is one storey with two levels of wall in front: the left part stands back
  deckRoof(g, { x0: 3, x1: 123, y0: 8, y1: 80, wall: 9, side: 6, front: 6, ramp: SANDS, joint: 34 })
  // the garden bed: earth in a stone rim, trees at the back of it
  castOnDeck(g, 20, 66, 80, 71); slab(g, 14, 48, 76, 55, 66, SANDS); rect(17, 49, 73, 54, 'woodX'); for (let x = 18; x < 73; x += 5) px(x, 51 + (x % 3), 'woodD')
  for (const [x, w] of [[36, 2], [65, 2]]) { rect(x - w - 1, 30, x + w + 1, 53, 'out'); rect(x - w, 30, x + w, 53, 'brownD'); rect(x - w, 30, x - w + 1, 53, 'brown'); rect(x + w, 30, x + w, 53, 'brownX'); for (const s of [-1, 1]) { g.line(x, 42, x + s * 9, 32, 'out', 4); g.line(x, 42, x + s * 9, 32, 'brown', 2) } }
  bush(g, 36, 18, 21, 18, 4); bush(g, 66, 19, 21, 17, 9)
  bush(g, 24, 52, 6, 3, 3); bush(g, 52, 52, 8, 3, 5); bush(g, 72, 52, 4, 3, 7)
  aerials(g, 108, -8, 46); castOnDeck(g, 88, 53, 113, 59); fanUnit(g, 81, 31, 106, 55, { top: 7, foot: 2 })
  balustrade(g, 10, 116, 59, 74, 9)
  brow(g, 3, 82, 123, 91)
  // upper floor
  wall(g, 5, 93, 121, 163); rect(42, 93, 42, 163, 'out'); rect(43, 93, 43, 163, 'sandL')
  casement(g, 18, 98, 30, 122, { bars: [107], ramp: IRON, w: 2 }); slab(g, 13, 126, 34, 128, 130, SANDS)
  casement(g, 48, 98, 108, 135, { posts: [62, 76, 90], bars: [106], ramp: IRON, w: 2 }); shadow(g, 44, 121, 93, 2)
  slab(g, 42, 144, 128, 148, 162, SANDS); for (const [x, n] of [[50, 3], [66, 4], [82, 3]]) crate(g, x, 135, x + 10, 146, n, 5); bush(g, 56, 133, 7, 4, 3); bush(g, 74, 133, 8, 4, 6); bush(g, 90, 133, 7, 4, 8); balustrade(g, 45, 125, 129, 147, 9)
  // ground floor
  wall(g, 17, 164, 121, 239); rect(4, 164, 17, 165, 'out'); fanUnit(g, 14, 143, 34, 162, { top: 4, foot: 1 })
  rect(27, 184, 64, 239, 'out'); pillar(g, 19, 180, 26, 239); pillar(g, 64, 180, 72, 239); rect(28, 184, 31, 232, 'woodD'); rect(28, 184, 28, 232, 'wood'); rect(59, 184, 62, 232, 'woodD'); rect(59, 184, 59, 232, 'wood'); for (const [x, w] of [[19, 7], [64, 8]]) { rect(x, 229, x + w, 229, 'sandDD'); rect(x, 230, x + w, 230, 'sandHi') }
  woodDoors(g, 32, 187, 58, 231, 206, 1); rect(35, 203, 38, 211, 'out'); rect(36, 204, 37, 210, 'glowL'); steps(g, 29, 61, [233], 239, 0)
  slab(g, 78, 174, 110, 177, 181, SANDS); casement(g, 80, 187, 104, 200, { posts: [90], ramp: IRON, w: 1 }); slab(g, 75, 204, 109, 205, 207, SANDS)
  leanTo(g, { x0: 9, x1: 76, y0: 164, y1: 178, lip: 6, ends: [5, 5], drop: 6, board: 11, salt: 5, tones: ['blueHi', 'blueL', 'blue', 'blueD', 'blueD', 'blueX', 'out2'] }); shadow(g, 20, 72, 187, 3, 2)
  age(g, 91, { green: [16, 74], ground: 239 })
  bush(g, 112, 125, 15, 7, 6); vines(g, [[100, 130, 20], [107, 130, 14], [113, 130, 33], [121, 128, 18]], 5); vines(g, [[52, 146, 7], [57, 146, 11], [90, 146, 7]], 3)
  bush(g, 90, 212, 9, 7, 4); box(g, 77, 220, 99, 239, 3); bush(g, 112, 209, 14, 10, 7); box(g, 102, 221, 122, 239, 3)
  return g
}

/** The tea house: a water tank, a red lean-to over the door, a long red cloth. Doorway 45 x 49 at (26, 185). */
export function j() {
  const g = picture(160, 256, 12, 13), { rect, px } = g
  riser(g, 116, 127, 186, 204, 2.8); upright(g, 124, 202, 240, 6); upright(g, 112, 160, 240, 5); upright(g, 121, 90, 190, 5)
  deckRoof(g, { x0: 7, x1: 124, y0: 16, y1: 80, wall: 10, side: 6, front: 6, ramp: SANDS, joint: 32 })
  castOnDeck(g, 31, 62, 56, 68); vent(g, 25, 49, 38, 48, 62, 66, false); bend(g, [[111, 34], [111, 66]], 4); collar(g, 106, 52, 116); rect(105, 68, 117, 73, 'out'); rect(106, 69, 116, 72, 'metD'); rect(106, 69, 116, 69, 'metL')
  waterTank(g, 77, 16, 13, 37, 69)
  brow(g, 7, 82, 124, 92)
  wall(g, 10, 94, 121, 157); rect(103, 94, 103, 157, 'out'); rect(104, 94, 121, 157, 'sandD'); shadow(g, 10, 121, 94, 4, 2)
  casement(g, 25, 101, 88, 132, { posts: [41, 71], bars: [110], w: 3 }); slab(g, 20, 134, 93, 136, 140, WOODS)
  slab(g, 7, 149, 103, 153, 158, SANDS)
  // ground floor
  wall(g, 10, 160, 104, 241); wall(g, 105, 160, 118, 241, STONES); shadow(g, 10, 118, 160, 5, 2)
  slab(g, 84, 163, 95, 164, 177, SANDS); rect(86, 166, 93, 175, 'out'); rect(87, 167, 92, 174, 'sandD'); rect(89, 169, 91, 172, 'sandX')
  casement(g, 86, 185, 95, 203, { w: 1 }); slab(g, 82, 207, 99, 208, 210, SANDS)
  rect(21, 183, 73, 241, 'out'); rect(22, 184, 25, 234, 'woodD'); rect(22, 184, 22, 234, 'wood'); rect(71, 184, 72, 234, 'woodD'); woodDoors(g, 26, 185, 70, 233, 207); steps(g, 24, 71, [235], 241, 0); pillar(g, 73, 182, 80, 241); rect(73, 231, 80, 231, 'sandDD'); rect(73, 232, 80, 232, 'sandHi')
  slab(g, 107, 183, 118, 186, 199, METALS); rect(110, 190, 115, 195, 'metX'); rect(110, 192, 115, 192, 'metL')
  leanTo(g, { x0: 3, x1: 78, y0: 158, y1: 174, lip: 6, ends: [5, 5], drop: 7, board: 12, salt: 6, tones: RED }); shadow(g, 22, 72, 185, 3, 2)
  rag(g, 105, 102, 128, 169, ['redL', 'sign', 'signD'])
  age(g, 101, { green: [77, 102, 122], ground: 241 })
  diamond(g, 116, 136, 9, 12, 'cream', 'signD'); paperLantern(g, 6, 193, 5, 7)
  potted(g, 18, 227, 241, 8, 14, 11, SANDS, 5); bush(g, 100, 214, 10, 6, 3); bush(g, 113, 214, 7, 5, 8); box(g, 94, 220, 119, 241, 3); potted(g, 87, 233, 241, 4, 5, 5, STONES, 4)
  return g
}
