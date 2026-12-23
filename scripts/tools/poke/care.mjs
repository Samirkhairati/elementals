// The care house, in the coordinates of the older `care.png`: its doorway (objects/care-door, 32 x 36) is x 79..110, y 164..199.
import { hash } from '../pixelPicture.mjs'
import {
  CHARS, PLUMS, SANDS, STONES, WOODS, bend, board, castOnDeck, chip, collar, crack, deckRoof, doors, flake, fray, glazing, lawn, leanTo, leaves, mast,
  moss, paw, pennant, picture, planks, post, railing, roofing, rust, shadow, shrub, slab, stain, steps, tube, upright, wear,
} from './kit.mjs'

/**
 * A roof with one slope, falling to the left. Seen from the front its near and its far edge run down in parallel, `depth` apart;
 * lines going away from us are upright, those down the slope follow the edges.
 */
function slopedRoof(g, { x0, x1, left, right, depth, lip }) {
  const { rect, px } = g, at = (x) => Math.round(left + ((right - left) * (x - x0)) / (x1 - x0))
  for (let x = x0 - 1; x <= x1 + 1; x++) { const y = at(Math.max(x0, Math.min(x1, x))); rect(x, y - depth - 1, x, y + lip + 1, 'out') }
  const joints = [x0]; for (let k = 0; joints.at(-1) < x1 - 6; k++) joints.push(joints.at(-1) + 7 + Math.floor(hash(k, 3, 21) * 4))
  joints[joints.length - 1] = x1 + 1
  for (let k = 0; k + 1 < joints.length; k++) {
    const breaks = [0.2, 0.55, 0.86].map((t) => Math.round(depth * (t + (hash(k, Math.round(t * 10), 24) - 0.5) * 0.22)))
    for (let x = joints[k]; x < joints[k + 1]; x++) {
      const y = at(x), seam = x === joints[k] && k
      for (let d = 0; d <= depth; d++) { // d = distance from the near edge
        const piece = breaks.filter((b) => b < d).length, worn = hash(k, piece, 25)
        px(x, y - d, seam ? 'plumD' : breaks.includes(d) ? 'plumD' : breaks.includes(d + 1) ? 'plumL' : worn > 0.88 ? 'plumL' : 'plum')
        if (seam && hash(k, d >> 1, 26) > 0.85) px(x, y - d, 'plum'); if (x === joints[k] + 1 && !breaks.includes(d) && hash(k, d >> 2, 27) > 0.6) px(x, y - d, 'plumL')
      }
      px(x, y - depth, 'plumL'); px(x, y, 'plumHi'); px(x, y - 1, 'plumL')
      for (let i = 1; i <= lip; i++) px(x, y + i, i === 1 ? 'plumD' : seam ? 'plumX' : i === lip ? 'charX' : 'plumX')
    }
  }
  for (let d = 0; d <= depth; d++) { px(x0, left - d, 'plumHi'); px(x1, right - d, 'plumD') }
  return at
}

export function care() {
  const g = picture(192, 256, 1, 31)
  const { rect, px } = g
  // --- pipes behind the building
  bend(g, [[46, 44], [36, 44], [32, 43], [32, 36]], 2.6); bend(g, [[32, 42], [32, 35], [35, 32], [46, 32]], 2.6)
  bend(g, [[46, 47], [22, 47], [19, 49], [19, 58]], 3.2); upright(g, 16, 56, 160); collar(g, 15, 78, 22); collar(g, 15, 92, 22)
  bend(g, [[46, 56], [16, 56], [13, 57], [13, 64]], 2.6); upright(g, 10, 63, 160, 5); collar(g, 9, 72, 15); collar(g, 9, 88, 15)
  slab(g, 128, 28, 147, 31, 39, SANDS); slab(g, 149, 26, 155, 32, 72, SANDS)

  // --- the upper house
  rect(47, 40, 128, 112, 'out'); planks(g, 48, 42, 86, 111, WOODS, 7, 4)
  rect(128, 50, 150, 112, 'out'); planks(g, 129, 51, 138, 111, WOODS, 5, 9); shadow(g, 129, 138, 51, 6, 2); post(g, 140, 44, 148, 111)
  // the bay with the window: a stone block with a flat roof of its own
  const deck = deckRoof(g, { x0: 93, x1: 127, y0: 7, y1: 44, wall: 7, side: 4, front: 5, back: 3, ramp: SANDS, joint: 40 })
  rect(86, 44, 128, 68, 'out'); rect(87, 45, 127, 67, 'sand'); rect(87, 45, 127, 45, 'sandD'); rect(127, 45, 127, 67, 'sandD'); rect(87, 45, 87, 67, 'sandL'); rect(87, 62, 127, 63, 'sandL'); rect(87, 62, 127, 62, 'sandHi'); rect(87, 66, 127, 67, 'sandD')
  rect(87, 69, 127, 111, 'stoneDD'); rect(87, 69, 88, 111, 'stoneD'); rect(126, 69, 127, 111, 'stoneX'); rect(87, 69, 127, 71, 'stoneX'); fray(g, 87, 127, 72, 'stoneX')
  const bars = glazing(g, 95, 71, 119, 90, { posts: [100, 110], bars: [79], shine: [[107, 81, 6]], tones: ['glassL', 'goods', 'char', 'charD'] }); rect(95, 82, 119, 88, 'goods'); rect(96, 84, 99, 88, 'glowL'); rect(104, 83, 107, 88, 'creamD'); rect(114, 85, 117, 88, 'glowL'); rect(95, 78, 119, 78, 'glowL')
  bars(); rect(92, 92, 122, 94, 'stoneL'); rect(92, 92, 122, 92, 'stoneHi'); rect(92, 95, 122, 95, 'out')
  // the sloping roof lies on the wood wall and, at its high end, on the bay
  castOnDeck(g, deck.l, 14, 110, 38)
  const at = slopedRoof(g, { x0: 42, x1: 104, left: 61, right: 38, depth: 36, lip: 4 })
  for (let x = 48; x <= 112; x++) { const y = at(Math.min(x, 104)) + 5; for (let k = x < 87 ? 0 : Math.max(0, 45 - y); k < 9 + (hash(x >> 1, 2, 8) > 0.5 ? 1 : 0); k++) { const c = g.at(x, y + k); if (x > 104 && k > 112 - x) break; if (c?.startsWith('wood')) px(x, y + k, k < 3 ? 'woodX' : 'woodD'); else if (c?.startsWith('sand')) px(x, y + k, 'sandD') } }
  mast(g, 117, -15, 33, { arm: -5, tip: 'lamp' })

  // --- the terrace on the left: a low wall round a small flat roof, in front of the wood wall
  deckRoof(g, { x0: 25, x1: 62, y0: 67, y1: 84, wall: 4, side: 4, front: 4, back: 2, ramp: SANDS, joint: 24, salt: 7 })
  rect(24, 84, 63, 93, 'out'); rect(25, 84, 62, 92, 'sand'); rect(25, 84, 62, 84, 'sandD'); rect(25, 85, 62, 85, 'sandHi'); rect(25, 85, 25, 92, 'sandL'); rect(62, 86, 62, 92, 'sandD'); rect(25, 91, 62, 92, 'sandD')
  rect(24, 93, 63, 200, 'out'); planks(g, 25, 94, 62, 200, CHARS, 6, 6); shadow(g, 25, 62, 94, 4, 2); shadow(g, 25, 62, 98, 2); shadow(g, 64, 69, 85, 20)
  slab(g, 26, 95, 30, 97, 180, WOODS)

  // --- skirt roof
  rect(31, 107, 152, 114, 'out'); rect(32, 108, 151, 112, 'stoneD'); rect(32, 108, 151, 109, 'stoneL'); for (const x of [48, 134]) rect(x, 108, x, 112, 'stoneX')
  // trough with a shrub on the ledge
  slab(g, 125, 100, 150, 102, 108, STONES); rect(126, 101, 149, 102, 'woodX')

  // --- ground floor
  rect(31, 128, 153, 205, 'out')
  for (const [a, b, wa, wb] of [[34, 64, 45, 57], [122, 149, 129, 141]]) {
    rect(a, 130, b, 203, 'sand'); rect(a, 130, a + 1, 203, 'sandL'); rect(a, 130, a, 203, 'sandHi'); rect(b, 130, b, 203, 'sandD'); rect(a, 196, b, 203, 'sandD'); rect(a, 196, b, 196, 'sandL')
    rect(wa - 4, 140, wb + 4, 176, 'out'); rect(wa - 3, 141, wb + 3, 148, 'brownX'); rect(wa - 3, 149, wb + 3, 175, 'charX'); rect(wa - 3, 149, wa - 3, 175, 'charD'); rect(wa - 3, 149, wb + 3, 149, 'charD')
    const inside = glazing(g, wa, 152, wb, 172, { bars: [161], posts: [Math.round((wa + wb) / 2) - 1], tones: ['glassL', 'goods', 'char', 'charD'] }); rect(wa, 163, wb, 170, 'goods'); rect(wa + 1, 163, wb - 1, 163, 'glowL'); inside()
    slab(g, wa - 4, 176, wb + 4, 177, 179, SANDS)
  }
  shadow(g, 34, 149, 139, 3, 2); shadow(g, 34, 149, 142, 3)
  // porch: piers, a stone canopy, a lit strip, the doors
  rect(65, 130, 121, 205, 'out')
  for (const [a, b] of [[66, 73], [115, 121]]) { rect(a, 130, b, 203, 'sand'); rect(a, 130, a, 203, 'sandHi'); rect(b, 130, b, 203, 'sandD'); rect(a, 193, b, 193, 'sandHi'); rect(a, 194, b, 194, 'sandD'); shadow(g, a, b, 139, 5, 2); shadow(g, a, b, 144, 12) }
  rect(75, 155, 114, 200, 'charX'); rect(76, 162, 77, 200, 'brownD'); rect(112, 162, 113, 200, 'brownD'); rect(76, 162, 76, 200, 'brown')
  doors(g, 79, 164, 110, 199, ['char', 'charD', 'charX'], 13)
  slab(g, 71, 139, 118, 146, 154, SANDS); shadow(g, 71, 118, 139, 2); shadow(g, 75, 114, 156, 4); tube(g, 82, 158, 107, 159)
  leanTo(g, { x0: 31, x1: 152, y0: 114, y1: 134, lip: 4, ends: [6, 6], drop: 9, board: 10, salt: 6, tones: roofing(PLUMS) })
  shadow(g, 38, 145, 115, 2)

  // --- right side: the drainpipe
  bend(g, [[146, 72], [153, 72], [156, 74], [156, 82]], 3.2); upright(g, 153, 80, 204); for (const y of [97, 122, 134, 176]) collar(g, 152, y, 159)

  // --- the sign: a chamfered board standing on the skirt roof
  shadow(g, 121, 125, 104, 26); shadow(g, 67, 124, 130, 4)
  board(g, 65, 94, 119, 128, 7, SANDS, ['violet', 'violetD']); for (const x of [84, 104]) rect(x, 95, x, 96, 'sandD')
  // the cloth
  rect(24, 101, 31, 105, 'out'); rect(24, 102, 30, 104, 'woodL'); rect(24, 102, 30, 102, 'woodHi')
  pennant(g, 5, 101, 25, 141, 8, ['violet', 'violetD'], ['plumHi', 'plumL', 'plumD'], 'plumL')

  // --- steps and the garden
  lawn(g, 6, 192, 30, 203, 8); lawn(g, 153, 196, 163, 203, 9); lawn(g, 6, 203, 77, 219, 3); lawn(g, 112, 203, 163, 219, 5); shadow(g, 25, 72, 201, 3)
  steps(g, 77, 112, [201, 209, 216], 222, 1)
  // wear
  wear(g, -1, -31, 190, 224)
  for (const [x, y, w] of [[100, 40, 2], [118, 45, 2], [38, 80, 2], [54, 85, 2], [88, 147, 2], [108, 139, 3], [84, 201, 2], [101, 209, 3], [75, 128, 2], [131, 31, 2]]) chip(g, x, y, w, y > 199 ? STONES : SANDS)
  for (const [x, y, w, n] of [[116, 46, 5, 13], [89, 58, 3, 6], [30, 86, 4, 6], [50, 86, 4, 6], [35, 150, 3, 20], [59, 178, 4, 16], [143, 178, 4, 16], [67, 150, 3, 26], [117, 158, 3, 24], [130, 60, 4, 22], [66, 72, 4, 14], [78, 74, 4, 16], [140, 52, 4, 18], [150, 34, 3, 18], [78, 148, 3, 6], [106, 148, 4, 6]]) stain(g, x, y, w, n)
  for (const [x, y, n] of [[11, 76, 8], [18, 96, 7], [155, 101, 10], [154, 140, 9], [157, 180, 8], [116, 12, 7], [33, 30, 5], [60, 30, 5], [146, 118, 6]]) rust(g, x, y, n)
  crack(g, [[122, 49], [120, 53], [122, 57]]); crack(g, [[37, 182], [39, 186], [37, 190]]); crack(g, [[145, 184], [143, 188], [145, 192]]); crack(g, [[90, 205], [92, 209]])
  flake(g, 60, 183, ['.dd', 'dDd', 'dDD', '.dd']); flake(g, 122, 180, ['dd.', 'DDd', 'Dd.', 'd..'])
  moss(g, 32, 106, ['.m..', 'mlm.', 'lhll']); moss(g, 122, 38, ['.m', 'ml', 'll']); moss(g, 30, 76, ['.m..', 'mlmm', 'lhll']); moss(g, 148, 200, ['..m.', '.mlm', 'mlhl'])
  for (const [y, a, b] of [[143, 45, 57], [143, 129, 141]]) tube(g, a, y, b, y + 1, 'cherry', 'cherryHi')
  paw(g, 93, 112, 1, 'skin', 'violetD'); paw(g, 15, 121, 0.54, 'skin', 'violetD')

  // --- green things and the fence, from the back to the front
  shrub(g, 138, 97, 14, 8, 3); shrub(g, 162, 154, 4, 7, 6)
  shrub(g, 20, 163, 13, 9, 7); shrub(g, 20, 182, 13, 11, 9)
  post(g, 4, 167, 10, 200); post(g, 159, 165, 165, 200)
  shrub(g, 50, 186, 14, 10, 12); shrub(g, 140, 193, 12, 7, 14); shrub(g, 119, 200, 6, 10, 16)
  shrub(g, 20, 200, 9, 5, 18)
  for (const [a, b] of [[10, 32], [37, 60], [131, 160]]) { shadow(g, a, b, 212, 2); railing(g, a, b, 194); railing(g, a, b, 206) }
  post(g, 3, 185, 10, 220); post(g, 31, 190, 37, 220); post(g, 59, 188, 66, 220); post(g, 125, 185, 132, 220); post(g, 159, 184, 166, 220)
  wear(g, 0, 165, 72, 221, 'wood'); wear(g, 116, 165, 168, 221, 'wood')
  leaves(g, [[16, 218, 2], [25, 217, 2], [43, 218, 2], [52, 217, 2], [70, 218, 2], [139, 217, 2], [150, 218, 2], [119, 218, 2]], 22)
  return g
}
