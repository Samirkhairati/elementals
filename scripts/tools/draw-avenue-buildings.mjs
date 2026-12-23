// Draws the two avenue buildings (the fan house and the shutter shop) as transparent pictures.
// node scripts/tools/draw-avenue-buildings.mjs [--out <dir>]   (default project/graphics/images/city-exports/buildings/left)
// Both share one coordinate system (the street they stand in), so their parts line up when placed side by side.
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { fileURLToPath } from 'node:url'
import { encodePng } from '../../shared/pngEncode.ts'

const C = {
  ink: '#443a5d', deep: '#332f49', night: '#2b2c40', plum: '#5a4a70',
  dkgreen: '#49544f', pine: '#434d4b', moss: '#83835a', mossDk: '#66704f', leaf: '#5a7a4a',
  red: '#bb5554', redDk: '#93494f', maroon: '#7b454f', rust: '#885f46', rustDk: '#6a4a42', brown: '#583f3b', orange: '#e2983c', yellow: '#c2a046',
  teal: '#38a19a', tealDk: '#2d7c72', tealDeep: '#35676e', blue: '#4b8396', blueHi: '#6aa5b0', blueDk: '#3b6076', cyan: '#4692a2',
  slate: '#5c6c78', slateDk: '#4c5a6a', slateHi: '#7c8a90', steel: '#575f78',
  cream: '#cbc996', hi: '#eef4a6', beige: '#b2b286', tan: '#a59f7a', stone: '#8b8870', stoneDk: '#6e7261',
  lav: '#8585a9', lavDk: '#66669a', royal: '#465a99', royalDk: '#3c4680', sky: '#86a0bf',
  olive: '#94854c', oliveDk: '#7b6e44', must: '#b4964a', mint: '#849d68', mintDk: '#6c8a5c', sign: '#3f8a60',
}
const rgb = Object.fromEntries(Object.entries(C).map(([k, v]) => [k, [1, 3, 5].map((i) => parseInt(v.slice(i, i + 2), 16))]))

function hash(x, y, salt = 0) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(salt, 1442695041)) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

/** A picture whose drawing calls take street coordinates; (ox, oy) is where the street's (0, 0) falls in it. */
function picture(width, height, ox, oy) {
  const data = new Uint8Array(width * height * 4)
  let clip = null
  const px = (x, y, c) => {
    x = Math.round(x); y = Math.round(y)
    const X = x + ox, Y = y + oy
    if (X < 0 || Y < 0 || X >= width || Y >= height || (clip && !clip(x, y))) return
    data.set([...rgb[c], 255], (Y * width + X) * 4)
  }
  const rect = (x0, y0, x1, y1, c) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) px(x, y, c) }
  const dither = (x0, y0, x1, y1, c) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if ((x + y) % 2 === 0) px(x, y, c) }
  const frame = (x0, y0, x1, y1, c) => { rect(x0, y0, x1, y0, c); rect(x0, y1, x1, y1, c); rect(x0, y0, x0, y1, c); rect(x1, y0, x1, y1, c) }
  const ellipse = (cx, cy, rx, ry, c) => {
    for (let y = Math.floor(cy - ry); y <= cy + ry; y++) for (let x = Math.floor(cx - rx); x <= cx + rx; x++) if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1) px(x, y, c)
  }
  const poly = (pts, c) => {
    const ys = pts.map((p) => p[1]), xs = pts.map((p) => p[0])
    for (let y = Math.min(...ys); y <= Math.max(...ys); y++) for (let x = Math.min(...xs); x <= Math.max(...xs); x++) {
      let inside = false
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const [xi, yi] = pts[i], [xj, yj] = pts[j]
        if (yi > y + 0.5 !== yj > y + 0.5 && x + 0.5 < ((xj - xi) * (y + 0.5 - yi)) / (yj - yi) + xi) inside = !inside
      }
      if (inside) px(x, y, c)
    }
  }
  const line = (x0, y0, x1, y1, c, w = 1) => {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) || 1
    for (let i = 0; i <= n; i++) for (let k = 0; k < w; k++) px(x0 + ((x1 - x0) * i) / n + k, y0 + ((y1 - y0) * i) / n, c)
  }
  const strokes = (pts, c, w = 1) => { for (let i = 1; i < pts.length; i++) line(...pts[i - 1], ...pts[i], c, w) }
  const art = (x, y, rows, legend) => rows.forEach((row, j) => [...row].forEach((ch, i) => legend[ch] && px(x + i, y + j, legend[ch])))
  const clipped = (test, draw) => { clip = test; draw(); clip = null }
  return { width, height, data, px, rect, dither, frame, ellipse, poly, line, strokes, art, clipped }
}

/** A curved pipe through `pts`: outline, body, a lit side (up-left) and a shaded one. */
function pipe(g, pts, { r = 2.6, body = 'blue', lit = 'blueHi', dark = 'blueDk', out = 'ink' } = {}) {
  const walk = []
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i - 1], q = pts[i], a = pts[i - 2] ?? p, b = pts[i + 1] ?? q
    for (let t = 0; t < 1; t += 0.04) {
      const s = (k) => 0.5 * (2 * p[k] + (q[k] - a[k]) * t + (2 * a[k] - 5 * p[k] + 4 * q[k] - b[k]) * t * t + (3 * p[k] - a[k] - 3 * q[k] + b[k]) * t ** 3)
      walk.push([s(0), s(1)])
    }
  }
  walk.push(pts.at(-1))
  for (const [x, y] of walk) g.ellipse(x, y, r + 1.2, r + 1.2, out)
  for (const [x, y] of walk) g.ellipse(x, y, r, r, dark)
  for (const [x, y] of walk) g.ellipse(x - 0.6, y - 0.6, r - 0.7, r - 0.7, body)
  for (const [x, y] of walk) g.px(x - r * 0.55, y - r * 0.55, lit)
}
const bolt = (g, x, y) => { g.rect(x - 1, y, x + 2, y + 1, 'orange'); g.rect(x, y - 1, x + 1, y + 2, 'orange'); g.rect(x, y, x + 1, y + 1, 'hi') }

/** A loudspeaker box, 10 x 20: a lit lid, a round speaker and a teal foot. */
function speaker(g, x, y, foot = true) {
  const h = foot ? 19 : 16
  g.rect(x - 1, y - 1, x + 10, y + h + 1, 'ink')
  g.rect(x, y, x + 9, y + 2, 'beige'); g.rect(x, y + 3, x + 9, y + 5, 'hi')
  g.rect(x + 5, y, x + 9, y + 2, 'cream'); g.rect(x + 2, y + 2, x + 3, y + 2, 'slateHi')
  if (foot) g.rect(x, y + 7, x + 9, y + 8, 'slate')
  const t = foot ? y + 9 : y + 6
  g.rect(x, t, x + 9, t + 9, 'red')
  if (!foot) g.rect(x, t, x + 9, t, 'rust')
  g.ellipse(x + 4.5, t + 4, 4.3, 4.3, 'ink'); g.ellipse(x + 4.5, t + 4, 2.1, 2.1, 'slate'); g.px(x + 4, t + 3, 'slateHi')
  if (foot) {
    g.rect(x, y + 16, x + 9, y + 19, 'teal'); g.rect(x + 3, y + 16, x + 6, y + 16, 'ink')
    g.rect(x + 1, y + 17, x + 2, y + 18, 'slate'); g.rect(x + 7, y + 17, x + 8, y + 18, 'slate')
  }
}

/** A bracket: a worn steel strip with a screw at each end and one lit joint. */
function bracket(g, x, y) {
  g.rect(x - 1, y - 1, x + 4, y + 18, 'ink')
  g.rect(x, y, x + 3, y + 17, 'stone'); g.rect(x, y, x + 1, y + 17, 'tan')
  g.rect(x - 1, y + 10, x + 2, y + 12, 'cream'); g.rect(x, y + 10, x + 2, y + 10, 'hi'); g.rect(x - 1, y + 13, x - 1, y + 17, 'tan')
  g.rect(x + 1, y + 1, x + 2, y + 2, 'pine'); g.rect(x + 1, y + 15, x + 2, y + 16, 'pine')
}

/** Flat tarred roof: broken seams and clumps of moss. */
function roof(g, x0, y0, x1, y1, clumps, salt) {
  g.rect(x0, y0, x1, y1, 'dkgreen')
  for (let y = y0 + 5; y < y1 - 2; y += 8) for (let x = x0; x <= x1; x++) if (hash(x >> 3, y, salt) > 0.55 && hash(x, y, salt) > 0.2) g.px(x, y, 'ink')
  g.clipped((x, y) => x >= x0 && x <= x1 && y >= y0 && y <= y1, () => {
    for (const [cx, cy, rx, ry] of clumps) for (let y = cy - ry; y <= cy + ry; y++) for (let x = cx - rx; x <= cx + rx; x++) {
      const d = Math.hypot((x - cx) / rx, (y - cy) / ry)
      if (d + (hash(x >> 1, y, salt + 3) - 0.5) * 0.9 < 0.72) g.px(x, y, 'moss')
      else if (d < 1.1 && hash(x >> 1, y, salt + 4) > 0.86) g.px(x, y, 'mossDk')
    }
  })
}

const EYE = [
  '...####.....######....', '..#######.##.....##...', '################..#...', '..####.......###..##..', '...##...####...##.####',
  '...#...#....#...#..##.', '....#..#.##.#...#...#.', '....##.#.##.#..##...#.', '.....##.####..#######.', '......###....###...#..', '........######.....#..',
]
const SWIRL = [
  '...######...', '.####.#####.', '.##......##.', '##..###...##', '##..#.##..##', '##.....#..##', '###...##..##', '.#######..##',
  '..####...##.', '.....#####..', '....####....', '....##......', '....#.......',
]
const KANJI = [
  ['.....##..', '.....##..', '#########', '....###..', '...####..', '..##.##..', '.##..##..', '##...##..', '....###..'],
  ['....#....', '....####.', '....#....', '.#######.', '.#.....#.', '.#######.', '.#.....#.', '.#######.', '..##.##..', '##.....##'],
  ['...#.##..', '..##..##.', '.##....##', '##..#...#', '...##....', '...#..#..', '..#...##.', '.#######.', '.......##'],
  ['#########', '........#', '.######.#', '........#', '.#####..#', '.#...#..#', '.#...#..#', '.#####..#', '......###'],
]

function fanHouse() {
  const g = picture(128, 288, -53, 49)
  const { rect, dither, frame, ellipse, poly, line, art, px } = g

  // --- roof and cornice (above the reference's edge)
  rect(80, -46, 152, -21, 'ink'); roof(g, 83, -43, 149, -22, [[128, -33, 15, 6], [95, -26, 9, 4]], 7)
  rect(82, -45, 150, -44, 'steel'); rect(82, -45, 82, -22, 'steel'); rect(150, -45, 150, -22, 'steel')
  rect(72, -22, 159, -7, 'ink')
  rect(73, -21, 158, -20, 'cream'); rect(90, -21, 128, -20, 'hi'); dither(86, -21, 89, -20, 'hi'); dither(129, -21, 133, -20, 'hi'); rect(140, -20, 149, -20, 'must')
  rect(73, -18, 158, -17, 'mintDk'); rect(98, -18, 121, -17, 'rust'); dither(94, -18, 97, -17, 'rust'); dither(122, -18, 126, -17, 'rust')
  rect(73, -15, 158, -13, 'tealDeep'); rect(73, -13, 158, -13, 'blueDk'); rect(104, -15, 112, -14, 'moss')
  for (let x = 76; x < 158; x += 12) { rect(x, -16, x + 1, -11, 'moss'); px(x + 1, -11, 'oliveDk') }
  rect(74, -11, 157, -10, 'steel'); for (let x = 76; x < 158; x += 12) rect(x, -11, x + 1, -10, 'moss')
  rect(81, -8, 151, 13, 'ink')
  rect(83, -7, 149, -1, 'beige'); rect(83, -3, 149, 3, 'cream'); rect(83, 1, 149, 4, 'hi'); dither(96, 0, 112, 0, 'hi'); rect(113, 0, 137, 0, 'hi')
  rect(83, -7, 149, -7, 'stone'); dither(88, -3, 97, -2, 'beige'); dither(126, -4, 141, -3, 'cream'); rect(108, -5, 118, -5, 'tan'); rect(110, -4, 121, -4, 'tan')
  // the birds' ledge: a bracket and hanging clips under the cream board
  rect(83, 6, 149, 10, 'deep'); for (const x of [87, 106, 138, 146]) rect(x, 6, x + 1, 10, 'rust')
  rect(83, 11, 149, 11, 'red'); rect(83, 12, 149, 12, 'slate')
  for (const x of [94, 126]) { rect(x, 5, x + 6, 13, 'ink'); rect(x + 1, 5, x + 5, 11, 'red'); rect(x + 2, 7, x + 2, 8, 'rust'); rect(x + 4, 7, x + 4, 8, 'rust'); rect(x, 12, x + 6, 13, 'ink') }

  // --- pipes behind the billboard: short lengths joined by collars
  const collar = (x, y, w, h, c = 'slateHi') => { rect(x - 1, y - 1, x + w, y + h, 'ink'); rect(x, y, x + w - 1, y + h - 1, 'slate'); rect(x, y, w > h ? x + w - 1 : x, w > h ? y : y + h - 1, c); px(x, y, 'cream') }
  const lavender = { body: 'lavDk', lit: 'lav', dark: 'royalDk' }
  rect(73, -5, 82, 64, 'ink'); rect(150, 5, 163, 40, 'ink'); rect(70, 36, 74, 58, 'ink')
  for (const [a, b] of [[17, 24], [29, 34]]) { rect(79, a, 80, b, 'stone'); rect(79, a, 79, b, 'tan') }
  rect(71, 46, 74, 54, 'pine')
  pipe(g, [[79, -3], [73, 0], [71, 7], [75, 12], [80, 13]], { r: 2.8 })
  pipe(g, [[72, 16], [71, 21], [71, 27]], { r: 2.6 }); pipe(g, [[78, 20], [77, 27], [79, 34]], { r: 1.6, body: 'slate', lit: 'blueHi', dark: 'slateDk' })
  pipe(g, [[72, 31], [73, 37], [79, 43]], { r: 3 }); pipe(g, [[80, 43], [77, 46], [76, 48]], { r: 2.2, ...lavender }); pipe(g, [[76, 48], [76, 53], [80, 57]], { r: 2.2 })
  pipe(g, [[70, 38], [67, 44], [67, 52], [70, 59], [74, 62]], { r: 2.4 })
  collar(68, 28, 8, 3); collar(68, 14, 8, 2); collar(75, 45, 5, 2, 'lav')
  bolt(g, 70, 8); bolt(g, 73, 37); bolt(g, 66, 50)
  art(66, 40, ['..ll.', '.lll.', 'llll.', 'lmll.', '.lml.', '.ll..'], { l: 'leaf', m: 'moss' }); art(70, 60, ['..lll..l.', '.llmlll.l', 'l.lllml..', '..l.ll.l.'], { l: 'leaf', m: 'moss' })
  pipe(g, [[152, 0], [159, 0], [165, 4], [164, 10], [157, 13], [152, 13]], { r: 2.8 })
  collar(158, 17, 7, 2); rect(153, 19, 156, 20, 'lavDk')
  pipe(g, [[162, 21], [162, 27], [161, 34]], { r: 2.4 }); pipe(g, [[153, 18], [155, 26], [154, 35]], { r: 1.6, body: 'slate', lit: 'blueHi', dark: 'slateDk' })
  rect(157, 22, 157, 28, 'rust'); bolt(g, 163, 9); bolt(g, 161, 30)
  rect(164, 21, 172, 37, 'ink'); rect(166, 22, 171, 36, 'red'); for (const y of [25, 29]) { rect(166, y, 167, y + 1, 'hi'); px(167, y, 'cream') } rect(166, 34, 169, 36, 'cream')

  // --- the billboard: worn paint, the eyes, the big fan
  rect(81, 13, 151, 81, 'ink'); rect(83, 13, 150, 80, 'red')
  poly([[83, 13], [94, 13], [97, 15], [96, 25], [93, 29], [92, 35], [87, 37], [85, 42], [83, 42]], 'orange')
  dither(84, 18, 86, 31, 'stone'); dither(84, 41, 88, 45, 'rust'); rect(84, 45, 86, 48, 'rust')
  poly([[136, 30], [140, 27], [144, 29], [147, 31], [146, 37], [140, 38], [139, 36]], 'orange'); dither(141, 33, 143, 38, 'rust')
  poly([[101, 13], [105, 13], [104, 16], [99, 17]], 'rust')
  // rust ring round the fan
  poly([[92, 36], [96, 31], [104, 26], [130, 26], [136, 32], [141, 38], [147, 42], [147, 52], [143, 58], [139, 70], [138, 78], [98, 77], [92, 60], [88, 57], [88, 45]], 'rust')
  poly([[104, 24], [131, 24], [136, 30], [128, 30], [116, 27], [106, 29]], 'red'); poly([[142, 47], [146, 47], [145, 51], [142, 51]], 'red')
  poly([[88, 57], [94, 57], [98, 70], [98, 73], [87, 73]], 'red'); poly([[143, 57], [149, 53], [149, 66], [141, 73], [137, 73]], 'red')
  poly([[141, 66], [145, 65], [147, 68], [149, 64], [151, 64], [151, 74], [145, 73], [143, 76], [139, 74]], 'orange')
  dither(93, 38, 97, 44, 'redDk'); dither(141, 43, 146, 46, 'redDk'); poly([[96, 27], [103, 25], [101, 30], [95, 33]], 'red'); poly([[139, 54], [143, 51], [143, 60], [140, 66]], 'rustDk')
  // teal skirting with a ragged top
  poly([[83, 72], [96, 71], [100, 74], [97, 77], [94, 81], [83, 81]], 'teal'); poly([[102, 74], [107, 77], [128, 78], [136, 77], [139, 72], [143, 75], [151, 72], [151, 81], [102, 81]], 'teal')
  dither(97, 73, 101, 77, 'teal'); dither(104, 76, 108, 78, 'rust'); dither(118, 78, 127, 80, 'rust'); rect(138, 80, 140, 80, 'rust'); dither(88, 70, 90, 72, 'teal')
  for (const [x, y] of [[84, 74], [146, 74], [143, 14]]) { rect(x, y, x + 3, y + 3, 'ink'); rect(x + 1, y + 1, x + 2, y + 2, y < 20 ? 'red' : x < 100 ? 'rust' : 'teal') }

  const eyeAt = (x, y, rows) => { art(x + 1, y + 1, rows, { '#': 'redDk' }); art(x, y, rows, { '#': 'hi' }) }
  const mirrored = EYE.map((r) => [...r].reverse().join(''))
  eyeAt(88, 16, EYE); eyeAt(125, 16, mirrored); eyeAt(111, 14, SWIRL)
  for (const [x, y] of [[90, 18], [91, 18], [143, 18], [144, 18]]) px(x, y, 'cream')

  const cx = 116.5, cy = 52.5
  ellipse(cx, cy, 24, 25, 'ink')
  g.clipped((x, y) => ((x - cx) / 21.5) ** 2 + ((y - cy) / 22.5) ** 2 <= 1, () => {
    for (let y = 28; y <= 77; y++) for (let x = 92; x <= 141; x++) {
      const turn = (Math.atan2(y - cy, x - cx) / (Math.PI / 3) + 6.5) % 1
      if (Math.abs(turn - 0.5) < 0.31) px(x, y, 'dkgreen')
      if (Math.abs(turn - 0.5) < 0.31 && turn > 0.72) px(x, y, 'pine')
    }
    rect(92, 50, 141, 54, 'dkgreen')
  })
  const half = (y) => Math.floor(24 * Math.sqrt(Math.max(0, 1 - ((y - cy) / 25) ** 2)))
  for (const [y, h, up] of [[35, 1, 0], [41, 1, 2], [47, 2, 2], [55, 1, 2], [61, 1, 2], [67, 1, 2]]) {
    const w = half(y) - 2, l = 117 - w, r = 116 + w
    rect(l + 1, y + h, r - 1, y + h, 'ink'); if (h > 1) rect(l + 1, y + h + 1, r - 1, y + h + 1, 'ink')
    rect(l, y, r, y + h - 1, 'tealDk'); rect(l, y, r, y, 'teal')
    if (up) { rect(l, y - up, l + 1, y - 1, 'teal'); rect(r - 1, y - up, r, y - 1, 'teal'); px(l, y - up - 1, 'rust'); px(r, y - up - 1, 'rust') }
  }
  rect(103, 35, 112, 35, 'deep'); rect(103, 36, 116, 36, 'tealDk')
  for (const [a, b, y] of [[109, 115, 41], [121, 124, 41], [113, 119, 61], [114, 118, 67]]) { rect(a, y, b, y, 'tan'); px(a - 2, y, 'tan'); px(b + 2, y, 'tan') }
  ellipse(116.5, 52, 5.2, 5.4, 'ink'); ellipse(116.5, 51.5, 4.8, 4.8, 'teal'); rect(113, 54, 120, 55, 'slate'); rect(114, 56, 119, 56, 'slate')
  poly([[114, 47], [119, 47], [121, 49], [120, 52], [117, 52], [114, 51], [113, 49]], 'cream'); rect(117, 48, 119, 49, 'hi'); rect(116, 52, 117, 54, 'teal'); rect(116, 53, 117, 53, 'pine')

  bracket(g, 148, 24); bracket(g, 83, 52)
  // cable and drain on the far right
  rect(163, 58, 171, 86, 'ink'); rect(167, 64, 170, 86, 'stoneDk'); rect(167, 64, 168, 86, 'mintDk'); rect(164, 60, 165, 85, 'pine')
  for (let y = 63; y < 86; y += 5) { rect(164, y, 165, y + 1, 'stone'); px(166, y + 1, 'stone') }
  pipe(g, [[163, 63], [168, 63], [169, 58]], { r: 1.6, body: 'tan', lit: 'hi', dark: 'stoneDk' })
  speaker(g, 161, 37); speaker(g, 150, 40); speaker(g, 152, 64); speaker(g, 72, 67, false)

  // --- upper floor
  rect(74, 84, 158, 160, 'ink')
  rect(83, 82, 151, 83, 'pine'); for (const [a, b] of [[86, 90], [97, 100], [128, 134], [141, 144]]) rect(a, 82, b, 82, 'slateHi')
  rect(82, 84, 152, 84, 'deep'); rect(94, 87, 108, 89, 'dkgreen'); rect(83, 89, 131, 94, 'rust'); rect(83, 89, 90, 92, 'ink'); rect(112, 89, 131, 89, 'ink')
  rect(83, 94, 131, 94, 'rustDk'); dither(124, 90, 130, 92, 'rustDk')
  for (const x of [111, 119]) { rect(x, 81, x + 7, 89, 'ink'); frame(x + 1, 82, x + 6, 88, 'maroon'); rect(x + 2, 82, x + 5, 86, 'ink'); px(x + 1, 88, 'red'); px(x + 6, 88, 'red') }
  // the awning's shadow and its two hooks
  poly([[131, 84], [159, 84], [157, 91], [134, 91]], 'deep')
  pipe(g, [[131, 87], [133, 91], [138, 92]], { r: 1.3, body: 'stone', lit: 'beige', dark: 'stoneDk' }); pipe(g, [[159, 86], [156, 91], [150, 92]], { r: 1.3, body: 'stone', lit: 'beige', dark: 'stoneDk' })
  rect(83, 95, 156, 100, 'cream'); rect(82, 99, 90, 100, 'cream'); rect(147, 95, 156, 101, 'cream'); rect(103, 95, 137, 95, 'tan'); rect(151, 95, 156, 134, 'cream'); rect(156, 95, 156, 134, 'beige'); rect(151, 134, 156, 134, 'stoneDk')
  rect(152, 111, 153, 114, 'rust'); dither(152, 107, 153, 110, 'rust'); dither(152, 115, 153, 119, 'rust')
  // number plates
  rect(82, 88, 91, 98, 'ink'); rect(83, 89, 90, 96, 'royal'); art(84, 90, ['.####.', '##..#.', '..##..', '.##...', '####..', '..###.'], { '#': 'cream' })
  rect(92, 91, 101, 99, 'ink'); rect(92, 93, 96, 98, 'sign'); rect(96, 92, 100, 97, 'sign'); art(93, 94, ['####', '#..#', '#..#', '####'], { '#': 'cream' }); art(97, 93, ['###', '..#', '##.', '###'], { '#': 'cream' })
  rect(137, 90, 147, 99, 'ink'); rect(139, 91, 146, 98, 'royal'); art(141, 92, ['.##.', '###.', '.##.', '.##.', '.##.', '####'], { '#': 'cream' })
  // awning in two lengths
  rect(81, 100, 151, 108, 'ink'); rect(82, 100, 115, 100, 'stoneDk'); rect(116, 101, 150, 101, 'stoneDk')
  rect(82, 101, 115, 103, 'hi'); rect(116, 102, 150, 104, 'hi'); rect(108, 101, 115, 103, 'cream'); rect(116, 102, 123, 104, 'cream'); dither(104, 101, 107, 103, 'cream'); dither(124, 102, 127, 104, 'cream')
  rect(82, 104, 115, 106, 'maroon'); rect(116, 105, 150, 107, 'maroon'); rect(84, 104, 88, 104, 'pine'); rect(143, 105, 147, 105, 'pine')
  // four dark panes
  rect(82, 108, 150, 135, 'ink')
  for (const x of [82, 99, 116, 133, 150]) { rect(x, 109, x, 134, 'rust'); rect(x, 109, x, 113, 'rustDk'); dither(x, 126, x, 134, 'rustDk') }
  for (const [a, b] of [[84, 97], [101, 114], [118, 131], [135, 148]]) { rect(a, 109, a, 132, 'pine'); rect(b, 109, b, 132, 'pine'); rect(a + 2, 131, b - 2, 131, 'plum'); px(a + 1, 132, 'pine'); px(b - 1, 132, 'pine'); rect(a + 1, 133, b - 1, 133, 'pine') }
  // air conditioners
  rect(81, 128, 109, 149, 'ink'); rect(82, 129, 108, 131, 'rust'); rect(82, 132, 108, 132, 'beige'); rect(82, 133, 108, 134, 'hi')
  for (const x of [82, 96]) {
    rect(x, 136, x + 12, 146, 'tan'); rect(x, 144, x + 12, 146, 'stoneDk'); rect(x, 136, x + 12, 136, 'beige'); rect(x, 147, x + 12, 147, 'rustDk')
    art(x + 2, 136, ['..iiiii..', '.irrriii.', 'irrriiiii', 'iriipiiii', 'biiiigiib', 'gbiipiibg', '.gbiiibg.', '..gbbbg..', '...ggg...'], { i: 'ink', r: 'rustDk', p: 'stone', g: 'stoneDk', b: 'beige' })
  }
  pipe(g, [[110, 132], [113, 133], [113, 137]], { r: 1.2, body: 'royal', lit: 'lav', dark: 'royalDk' }); rect(111, 137, 113, 138, 'tan'); px(111, 137, 'hi')
  rect(110, 140, 114, 149, 'maroon'); rect(150, 135, 157, 149, 'maroon'); rect(149, 135, 149, 149, 'ink'); rect(150, 135, 157, 135, 'ink')
  // the arrow sign
  rect(115, 135, 149, 150, 'ink'); rect(116, 136, 148, 149, 'royal')
  rect(119, 137, 145, 137, 'cream'); rect(119, 148, 145, 148, 'cream'); rect(117, 140, 117, 145, 'cream'); rect(147, 140, 147, 145, 'cream')
  for (const [x, y] of [[118, 138], [118, 139], [118, 146], [118, 147], [119, 138], [119, 147], [146, 138], [146, 139], [146, 146], [146, 147], [145, 138], [145, 147]]) px(x, y, 'cream')
  poly([[120, 143], [125, 139], [126, 139], [126, 141], [144, 141], [144, 145], [126, 145], [126, 147], [125, 147]], 'cream'); rect(126, 144, 143, 144, 'tan'); dither(136, 141, 138, 143, 'tan'); rect(129, 141, 131, 141, 'tan')
  // the ledge over the shop
  rect(75, 149, 158, 159, 'ink'); rect(76, 150, 157, 152, 'hi'); rect(97, 153, 134, 153, 'hi'); rect(76, 153, 96, 153, 'stoneDk'); rect(135, 153, 157, 153, 'stoneDk'); rect(97, 154, 134, 154, 'stoneDk')
  rect(108, 150, 119, 153, 'cream'); dither(104, 150, 107, 153, 'cream'); rect(88, 149, 94, 149, 'cream'); rect(142, 150, 144, 150, 'beige')
  rect(76, 154, 157, 157, 'maroon'); rect(97, 154, 134, 154, 'stoneDk'); rect(97, 158, 134, 158, 'maroon'); rect(108, 155, 120, 158, 'pine'); dither(105, 155, 107, 158, 'pine'); dither(121, 155, 123, 158, 'pine'); rect(77, 156, 81, 156, 'pine'); rect(150, 156, 155, 156, 'pine')

  // --- drain pipes on the corner
  rect(73, 84, 81, 150, 'ink')
  for (const x of [75, 79]) { rect(x, 85, x + 1, 95, 'pine'); dither(x, 85, x + 1, 91, 'rust') }
  art(74, 93, ['...i.ss', '...iss.', '.ssss..', '.sddd..', '.sd.ss.', '.sd.sb.'], { s: 'stone', d: 'stoneDk', b: 'tan', i: 'pine' })
  for (const [a, b] of [[99, 105], [110, 130]]) { rect(75, a, 75, b, 'stone'); rect(77, a, 77, b, 'stoneDk'); rect(79, a, 80, b, 'tan'); rect(79, a, 79, b, 'cream') }
  for (const y of [106, 133]) { rect(74, y, 81, y + 3, 'ink'); rect(75, y, 80, y + 1, 'slateHi'); rect(76, y, 78, y, 'cream'); rect(75, y + 2, 79, y + 2, 'stoneDk') }
  art(75, 137, ['.s....', '.sd...', '.bsd..', '.bss..', '..bsss', '..bbsd', '.bbsd.', '.bbs..', '.bbs..', '.bbs..', '.bbs..', '.bbs..'], { s: 'stone', d: 'stoneDk', b: 'beige' })

  // --- the hanging sign
  rect(157, 86, 173, 144, 'ink'); rect(160, 86, 170, 88, 'cream'); rect(166, 86, 170, 88, 'hi'); rect(159, 89, 171, 90, 'ink')
  rect(158, 91, 172, 143, 'cream'); rect(159, 91, 171, 142, 'ink'); rect(160, 91, 170, 141, 'red'); rect(159, 93, 159, 141, 'red'); rect(171, 93, 171, 141, 'redDk')
  rect(160, 91, 170, 93, 'rust'); for (const [x, y] of [[158, 143], [172, 143]]) px(x, y, 'ink')
  poly([[166, 101], [171, 98], [171, 118], [168, 114], [162, 117], [160, 121], [160, 115], [165, 111]], 'rust'); dither(161, 126, 169, 128, 'redDk')
  KANJI.forEach((k, i) => { const y = [94, 105, 117, 129][i]; art(162, y + 1, k, { '#': 'redDk' }); art(161, y, k, { '#': 'cream' }) })

  // --- ground floor
  rect(75, 159, 158, 231, 'ink')
  rect(94, 161, 153, 163, 'slate'); rect(108, 161, 126, 163, 'pine'); dither(105, 161, 107, 163, 'pine'); dither(127, 161, 129, 163, 'pine'); rect(145, 161, 150, 163, 'pine'); rect(142, 159, 144, 164, 'slate'); rect(142, 159, 142, 164, 'slateHi')
  rect(154, 161, 155, 162, 'cream'); rect(156, 162, 156, 167, 'pine'); rect(94, 165, 153, 166, 'pine'); rect(135, 165, 141, 166, 'rust'); dither(132, 165, 145, 166, 'rust')
  rect(78, 169, 154, 230, 'slate'); rect(95, 169, 148, 169, 'pine')
  rect(85, 170, 100, 225, 'lav'); rect(85, 170, 87, 225, 'lavDk'); rect(133, 175, 149, 218, 'lav'); rect(95, 170, 100, 181, 'slate'); dither(95, 179, 98, 187, 'slate'); dither(136, 216, 139, 218, 'slate'); dither(144, 216, 147, 218, 'slate'); rect(133, 219, 149, 219, 'slate'); dither(88, 205, 90, 222, 'lavDk')
  rect(78, 169, 78, 230, 'ink')
  const bricks = (list, right) => list.forEach(([y0, y1, w, tone]) => {
    const x0 = right ? 155 - w : 79, x1 = x0 + w - 1
    rect(x0 - 1, y0 - 1, x1 + 1, y1 + 1, 'slateDk'); rect(x0, y0, x1, y1, tone); rect(x0, y1, x1, y1, tone === 'cream' ? 'beige' : tone === 'brown' ? 'rustDk' : 'stoneDk')
    if (tone !== 'brown') rect(right ? x0 : x1, y0, right ? x0 : x1, y1, tone === 'cream' ? 'beige' : 'stoneDk')
    if (hash(y0, w, 5) > 0.45) px(right ? x0 - 1 : x1 + 1, y1, 'rust')
  })
  bricks([[170, 175, 6, 'stone'], [177, 180, 4, 'stoneDk'], [182, 187, 6, 'brown'], [189, 194, 6, 'stone'], [196, 199, 4, 'stoneDk'], [201, 206, 6, 'stone'], [208, 211, 5, 'stoneDk'], [213, 218, 6, 'tan'], [220, 223, 4, 'tan'], [225, 230, 6, 'stone']], false)
  bricks([[170, 175, 6, 'cream'], [177, 180, 4, 'beige'], [182, 187, 6, 'cream'], [189, 194, 7, 'beige'], [196, 199, 5, 'cream'], [201, 206, 6, 'cream'], [208, 211, 4, 'beige'], [213, 218, 6, 'cream'], [220, 223, 4, 'cream'], [225, 230, 6, 'beige']], true)
  rect(75, 168, 77, 230, 'ink'); rect(76, 168, 77, 228, 'stone'); rect(77, 168, 77, 228, 'stoneDk'); rect(155, 168, 158, 231, 'ink'); rect(156, 168, 157, 230, 'cream'); rect(157, 168, 157, 230, 'beige')
  dither(156, 184, 157, 189, 'rust'); dither(156, 201, 157, 205, 'stone'); dither(76, 180, 77, 186, 'pine')

  // door
  rect(100, 173, 132, 223, 'ink'); rect(101, 174, 131, 175, 'hi'); rect(104, 174, 110, 175, 'must'); rect(103, 175, 106, 176, 'rust'); dither(106, 174, 111, 175, 'hi'); rect(122, 174, 124, 175, 'beige')
  rect(101, 177, 131, 178, 'slate'); rect(123, 177, 125, 178, 'rust')
  rect(102, 182, 130, 215, 'dkgreen'); rect(104, 182, 104, 215, 'ink'); rect(128, 182, 128, 215, 'ink')
  for (const x of [102, 130]) { rect(x, 182, x, 215, 'leaf'); rect(x, x < 110 ? 184 : 188, x, x < 110 ? 192 : 198, 'red'); dither(x, 193, x, 201, 'rust') }
  rect(102, 182, 130, 182, 'pine'); dither(106, 183, 112, 184, 'pine')
  rect(113, 180, 119, 215, 'ink'); for (const [x, a, b] of [[114, 182, 188], [117, 0, 0]]) { rect(x, 180, x + 1, 215, 'leaf'); if (b) rect(x, a, x + 1, b, 'rust') }
  dither(114, 187, 118, 192, 'rust'); dither(114, 207, 115, 210, 'rust'); rect(114, 211, 115, 215, 'rust')
  art(110, 191, [
    '...iiiiiiii...', '..iillilliii..', '..iyllilliyi..', '.iiyllilllyii.', '.iiyllilliyii.', '.iiiyyyylyyii.', '.iiiiiyyyyiii.', '.iiiiiiiiiiii.',
    '.iyillliiilyi.', '.iyyilllliyyi.', '.iiyyiliiyyii.', '..iiyyyyyyii..', '...iiiiiiii...',
  ], { i: 'ink', l: 'leaf', y: 'tan' })
  rect(100, 216, 132, 223, 'ink'); rect(101, 217, 131, 218, 'hi'); rect(101, 219, 131, 219, 'beige'); rect(108, 217, 111, 218, 'beige'); rect(124, 218, 125, 218, 'rust'); rect(101, 220, 131, 221, 'slate')
  // round plate with a cross vent
  ellipse(139.5, 200, 5.3, 5.2, 'pine'); rect(138, 197, 139, 203, 'lav'); rect(136, 199, 142, 200, 'lav'); rect(136, 197, 136, 198, 'lavDk'); rect(141, 201, 142, 201, 'ink'); rect(136, 202, 137, 203, 'ink'); rect(135, 196, 137, 196, 'mossDk')
  // pipe down the wall
  rect(76, 160, 93, 167, 'deep'); rect(76, 161, 92, 162, 'royal'); rect(78, 161, 86, 161, 'lavDk'); rect(76, 163, 91, 163, 'royalDk'); rect(76, 165, 88, 166, 'night')
  rect(89, 163, 94, 215, 'ink'); rect(90, 162, 92, 175, 'rust'); dither(90, 163, 92, 169, 'royal'); rect(90, 161, 92, 162, 'cream'); px(92, 161, 'hi')
  rect(88, 176, 94, 180, 'ink'); rect(89, 177, 93, 179, 'red'); px(89, 177, 'orange')
  rect(90, 181, 92, 196, 'red'); rect(88, 195, 92, 208, 'ink'); rect(89, 195, 91, 206, 'red'); rect(90, 206, 92, 217, 'red'); rect(92, 181, 92, 194, 'redDk'); rect(91, 195, 91, 206, 'redDk')
  poly([[89, 212], [95, 213], [100, 216], [100, 221], [94, 220], [89, 219]], 'ink'); poly([[90, 212], [93, 214], [99, 215], [99, 220], [94, 219], [90, 217]], 'red')
  rect(95, 216, 98, 218, 'must'); rect(96, 216, 97, 217, 'hi'); rect(93, 220, 100, 224, 'ink'); rect(94, 221, 99, 223, 'red'); rect(95, 221, 98, 221, 'ink')
  // buckets
  for (const x of [86, 97]) {
    rect(x, 223, x + 10, 233, 'ink'); rect(x + 1, 224, x + 9, 224, 'rust'); rect(x, 226, x, 229, 'ink')
    rect(x + 1, 225, x + 9, 231, 'teal'); rect(x + 2, 225, x + 8, 229, 'ink'); rect(x + 2, 226, x + 8, 229, 'moss'); rect(x + 5, 227, x + 6, 228, 'mossDk'); rect(x + 1, 224, x + 9, 224, 'rust'); px(x + 1, 224, 'ink'); px(x + 9, 224, 'ink'); px(x + 1, 231, 'ink'); px(x + 9, 231, 'ink')
    rect(x + 1, 232, x + 9, 237, 'ink'); rect(x + 2, 232, x + 8, 233, 'rust'); rect(x + 2, 234, x + 8, 236, 'cyan'); rect(x + 3, 237, x + 7, 237, 'cyan'); rect(x + 3, 234, x + 4, 235, 'blueHi'); rect(x + 3, 238, x + 7, 238, 'ink')
  }
  // weeds and a crumpled paper at the foot of the wall
  art(118, 232, ['.mmm.mm..mmmmmmmmmm..m...mm..mmmmmmm', '..m..m...mmmmmmmm.m.........mmmmmm..', '..........mmmmmmm.....m.......mmm...', '..........m.mmmm....................', '.............mm.....................'], { m: 'mossDk' })
  art(110, 229, ['...iiii...', '..ibbmi...', '.ibbchhii.', 'iibhrhhhhi', '.iihhhhii.', '..iiiiii..'], { i: 'ink', b: 'beige', m: 'moss', c: 'cream', h: 'hi', r: 'rust' })
  // the outer lamp on the wall
  art(159, 195, ['nnnn..', 'nddnn.', 'nnnnnn', 'nttttn', 'ntTttn', 'nttttn', 'nssssn', 'nsSssn', 'nnssnn', '.nnnn.'], { n: 'night', d: 'slateDk', t: 'tealDk', T: 'teal', s: 'stoneDk', S: 'stone' })
  art(159, 149, ['nn..nnn.', 'nnnnnrnn', 'nbbnrRrn', 'nbbnrrrn', 'nnnnnrnn', 'nn..nnn.'], { n: 'night', b: 'blueDk', r: 'rustDk', R: 'rust' })
  return g
}

function shutterShop() {
  const g = picture(96, 256, 13, 31)
  const { rect, dither, frame, line, strokes, art, px } = g
  const L = -5, R = 75

  // --- flat roof
  rect(L, -29, R, 63, 'ink'); rect(L + 1, -28, R - 1, -27, 'steel'); rect(L + 1, -28, L + 2, 60, 'steel'); rect(R - 2, -28, R - 1, 60, 'steel'); rect(L + 3, -26, R - 3, -23, 'deep')
  for (let x = 4; x < 72; x += 14) rect(x, -26, x, -23, 'steel')
  roof(g, L + 4, -22, R - 4, 60, [[54, 54, 19, 9], [25, 33, 10, 5], [9, 0, 11, 5], [47, -7, 9, 4], [60, 22, 7, 3], [6, 45, 5, 3], [35, 13, 6, 3]], 3)
  rect(L + 4, -22, R - 4, -21, 'pine'); rect(R - 5, -22, R - 4, 60, 'pine')
  // gutter with its brackets
  rect(L - 1, 60, R + 1, 85, 'ink')
  for (let x = L; x <= R; x++) { const up = x >= 27 && x <= 45 ? 1 : 0; const c = (x > 30 && x < 43) || (x > 59 && x < 66) ? 'must' : 'cream'; px(x, 62 - up, c); px(x, 63 - up, c === 'must' ? 'olive' : 'beige'); px(x, 64 - up, 'stoneDk') }
  for (const x of [1, 17, 52]) { rect(x - 1, 58, x + 4, 63, 'ink'); rect(x, 59, x + 3, 62, 'cream'); rect(x, 59, x + 3, 59, 'hi'); rect(x + 1, 61, x + 2, 61, 'stoneDk') }
  rect(L, 65, R, 65, 'steel')
  for (let x = -7; x < R; x += 12) { rect(Math.max(L, x + 4), 67, Math.min(R, x + 9), 70, 'pine'); rect(Math.max(L, x + 5), 67, Math.min(R, x + 8), 67, 'ink') }
  rect(L, 71, R, 72, 'steel')
  for (let x = -7; x < R; x += 12) if (x >= L) { rect(x - 1, 66, x + 2, 72, 'ink'); rect(x, 67, x + 1, 71, 'moss'); px(x, 67, 'beige') }
  rect(L, 73, R, 73, 'moss'); rect(L, 74, R, 75, 'tealDeep'); for (const [a, b] of [[28, 29], [41, 44], [5, 9], [52, 53]]) rect(a, 73, b, b - a > 2 ? 75 : 74, 'moss')
  // beam
  rect(L, 77, R, 80, 'sky'); rect(24, 77, 47, 80, 'olive'); dither(20, 77, 23, 80, 'olive'); dither(48, 77, 51, 80, 'olive'); rect(L, 77, 2, 80, 'olive'); dither(3, 77, 5, 80, 'olive')
  rect(58, 77, 60, 78, 'olive'); rect(55, 79, 63, 79, 'olive'); rect(57, 79, 60, 79, 'rust'); rect(L, 77, R, 77, 'steel'); rect(38, 77, 38, 82, 'beige')
  rect(L, 81, R, 83, 'rust'); rect(25, 81, 47, 83, 'pine'); dither(21, 81, 24, 83, 'pine'); dither(48, 81, 50, 83, 'pine'); rect(60, 81, 68, 81, 'pine'); rect(L, 81, 1, 83, 'pine')

  // --- the three red shutters
  rect(L, 84, R, 129, 'ink')
  rect(70, 86, 73, 89, 'pine'); rect(70, 90, 72, 123, 'cream'); rect(72, 90, 72, 123, 'beige'); rect(-3, 86, 0, 89, 'pine'); rect(-3, 90, -1, 123, 'beige'); rect(-3, 90, -3, 123, 'stone')
  dither(70, 93, 71, 96, 'beige'); dither(70, 103, 71, 109, 'beige'); dither(-2, 98, -1, 104, 'stone')
  const shutters = [
    { x: 3, cross: [[8, 107], [14, 110]], worn: [[6, 90, 4], [14, 117, 5], [10, 91, 2]] },
    { x: 26, cross: [[5, 109], [11, 111]], worn: [[10, 91, 5], [16, 91, 1], [4, 117, 2], [9, 117, 4]] },
    { x: 49, cross: [[5, 107], [11, 107], [8, 112]], worn: [[3, 91, 3], [10, 89, 4], [5, 117, 7]] },
  ]
  shutters.forEach(({ x, cross, worn }, n) => {
    rect(x, 86, x + 19, 87, 'pine'); rect(x + 1, 88, x + 18, 88, 'rust')
    rect(x, 89, x + 19, 91, 'red'); rect(x + 3, 90, x + 6, 90, 'rust'); rect(x + 13, 90, x + 15, 90, 'rust')
    // frame with its lattice: slanting slats over upright bars
    rect(x + 1, 93, x + 18, 115, 'red'); rect(x + 1, 93, x + 18, 93, 'rust'); rect(x + 1, 94, x + 1, 99, 'rust'); rect(x + 18, 94, x + 18, 97, 'rust'); rect(x + 1, 108, x + 1, 112, 'rust'); rect(x + 18, 105, x + 18, 107, 'rust')
    rect(x + 2, 95, x + 17, 102, 'ink'); rect(x + 2, 104, x + 17, 115, 'pine'); rect(x + 2, 94, x + 17, 94, 'rust')
    g.clipped((a, b) => a >= x + 2 && a <= x + 17 && b >= 94 && b <= 102, () => {
      for (let k = -9; k < 18; k += 5) { line(x + k, 94, x + k + 8, 102, 'red', 2); px(x + k + 5, 96, 'pine'); px(x + k + 9, 100, 'pine') }
      const at = [[6, 98], [9, 100], [10, 96]][n]; line(x + at[0], at[1], x + at[0] + 2, at[1] + 2, 'yellow', 2)
    })
    rect(x + 1, 103, x + 18, 103, 'red'); rect(x + 2, 104, x + 3, 106, 'ink'); rect(x + 16, 104, x + 17, 106, 'ink'); rect(x + 2, 107, x + 2, 115, 'ink'); rect(x + 17, 107, x + 17, 115, 'ink')
    for (const k of [5, 8, 11, 14]) { rect(x + k, 104, x + k, 115, 'red'); rect(x + k + 1, 104, x + k + 1, 115, 'ink') }
    for (const [k, y] of cross) rect(x + k, y, x + k + 3, y, 'red')
    rect(x, 116, x + 19, 116, 'ink'); rect(x, 117, x + 19, 118, 'red'); rect(x, 118, x + 19, 118, 'redDk'); rect(x, 117, x + 19, 117, 'red')
    for (const [k, y, w] of worn) { rect(x + k, y, x + k + w - 1, y, 'yellow'); if (w > 3) rect(x + k + 1, y + (y === 91 ? -1 : 1), x + k + w - 2, y + (y === 91 ? -1 : 1), 'yellow') }
    rect(x + 2, 120, x + 17, 121, 'pine'); rect(x, 122, x + 19, 122, 'red'); rect(x, 120, x, 122, 'red'); rect(x + 19, 120, x + 19, 122, 'red'); px(x, 120, 'rust'); px(x + 19, 120, 'rust')
  })

  // --- the painted plank sign
  rect(L - 1, 125, R, 153, 'ink'); rect(L, 126, R - 1, 127, 'must'); rect(28, 126, 40, 127, 'rust'); dither(24, 126, 27, 127, 'rust'); dither(41, 126, 44, 127, 'rust'); rect(L, 127, 23, 127, 'olive')
  rect(L, 129, R - 1, 129, 'royal'); rect(L, 130, R - 1, 152, 'olive')
  const planks = [[-4, 3, 'rust', 130, 134], [2, 5, 'must', 130, 141], [11, 3, 'rust', 130, 132], [16, 3, 'must', 144, 152], [24, 6, 'must', 130, 137], [24, 5, 'must', 145, 152], [35, 3, 'rust', 130, 133], [38, 4, 'must', 130, 152], [43, 5, 'rust', 130, 133], [43, 4, 'must', 142, 152], [51, 4, 'rust', 130, 135], [54, 5, 'rust', 148, 151], [62, 4, 'must', 130, 136], [66, 5, 'rust', 130, 132], [71, 3, 'must', 139, 152]]
  for (const [x, w, c, a, b] of planks) { rect(x, a, x + w - 1, b, c); rect(x - 1, a, x - 1, b, c === 'rust' ? 'oliveDk' : 'rust'); if (b < 145) dither(x, b, x + w - 1, b + 2, c); if (a > 135) dither(x, a - 2, x + w - 1, a - 1, c) }
  for (const x of [9, 21, 33, 49, 59, 68]) for (let y = 131; y < 152; y++) if (hash(x, y >> 2, 9) > 0.35) px(x, y, 'oliveDk')
  for (const [x, y] of [[14, 149], [20, 147], [33, 147], [31, 150], [57, 143], [60, 150], [7, 146]]) { px(x, y, 'rust'); px(x + 1, y, 'rust') }
  for (const x of [10, 23, 26, 57, 60, 0]) px(x, 130, 'royal')
  for (let x = L; x < R; x++) if (hash(x >> 2, 1, 6) > 0.6) px(x, 152, 'ink')
  // brush writing, a pixel of shade under it
  const writing = [
    [[-1, 135], [2, 133], [4, 135], [3, 138], [0, 139]], [[3, 138], [5, 141], [2, 144], [-1, 143]],
    [[10, 134], [10, 143], [13, 145], [16, 142], [16, 134]], [[13, 138], [13, 140]], [[16, 142], [30, 142], [31, 140], [29, 137], [29, 135], [32, 134]],
    [[37, 136], [40, 137], [42, 140], [40, 142], [36, 142], [35, 140]], [[45, 137], [54, 137], [49, 141]], [[45, 137], [47, 140], [47, 148]], [[50, 143], [54, 141], [56, 144], [59, 142], [61, 140], [64, 140]],
    [[61, 143], [66, 144], [69, 140], [67, 137], [65, 136]],
  ]
  for (const s of writing) strokes(s.map(([x, y]) => [x, y + 1]), 'oliveDk', 2)
  for (const s of writing) strokes(s, 'cream', 2)
  rect(64, 139, 65, 140, 'cream')

  // --- shop front
  rect(L, 153, R, 223, 'ink'); rect(L + 1, 154, 73, 154, 'royal'); rect(-3, 155, 73, 158, 'tan'); rect(-3, 157, 73, 222, 'cream')
  for (const [a, b, y] of [[-3, 6, 157], [13, 17, 158], [23, 40, 157], [45, 55, 157], [58, 66, 158]]) rect(a, y, b, y, 'tan')
  dither(24, 156, 32, 160, 'tan'); rect(73, 155, 73, 222, 'beige'); rect(-3, 157, -3, 222, 'beige')
  for (const [y0, y1] of [[164, 169], [180, 186], [196, 201]]) { dither(31, y0, 33, y1, 'beige'); dither(71, y0 + 4, 73, y1 + 4, 'tan') }
  // tiled skirting
  const tiles = (a, b) => {
    rect(a, 213, b, 213, 'rust'); rect(a, 214, b, 222, 'mint')
    for (let x = a; x <= b; x++) if ((x - 31) % 4 === 3) rect(x, 214, x, 222, 'olive')
    rect(a, 218, b, 218, 'olive')
  }
  tiles(31, 73); tiles(-3, 0)
  for (const [x, y, c] of [[35, 219, 'leaf'], [47, 219, 'rust'], [67, 214, 'leaf'], [59, 219, 'mintDk'], [43, 214, 'mintDk']]) rect(x, y, x + 2, y + 3, c)
  rect(L, 223, R, 223, 'ink'); rect(L + 1, 224, R - 1, 224, 'stoneDk')

  // door: glazed top, planks below
  rect(1, 162, 30, 223, 'ink'); rect(4, 164, 28, 169, 'pine'); rect(6, 165, 26, 168, 'ink'); dither(14, 165, 26, 167, 'pine'); rect(12, 167, 22, 167, 'pine')
  rect(3, 170, 28, 171, 'rust'); dither(18, 169, 24, 170, 'rust'); rect(3, 170, 4, 221, 'rust'); rect(27, 172, 28, 221, 'rust'); rect(28, 172, 28, 221, 'rustDk')
  rect(27, 203, 28, 218, 'red'); dither(27, 199, 28, 202, 'red'); rect(3, 176, 4, 188, 'red'); dither(3, 189, 4, 193, 'red'); dither(27, 175, 28, 179, 'pine')
  rect(5, 172, 26, 193, 'ink'); frame(6, 173, 25, 192, 'steel'); rect(6, 173, 25, 173, 'lavDk'); rect(25, 173, 25, 192, 'lavDk'); rect(7, 174, 24, 191, 'pine'); frame(7, 174, 24, 191, 'dkgreen')
  rect(8, 175, 9, 176, 'steel'); rect(23, 175, 24, 176, 'steel'); rect(22, 191, 24, 191, 'steel')
  rect(9, 179, 22, 186, 'ink'); rect(10, 180, 15, 185, 'cream'); rect(17, 180, 22, 185, 'cream'); rect(11, 181, 14, 184, 'rust'); rect(12, 182, 13, 183, 'cream'); art(18, 181, ['####', '#..#', '####', '#..#'], { '#': 'rust' })
  rect(5, 194, 26, 196, 'red'); rect(8, 194, 12, 194, 'yellow'); rect(20, 194, 25, 194, 'yellow'); rect(21, 195, 24, 195, 'yellow'); rect(14, 196, 19, 196, 'yellow'); rect(5, 196, 13, 196, 'redDk')
  g.clipped((x, y) => x >= 5 && x <= 26 && y >= 198 && y <= 220, () => {
    for (let k = 0; k < 8; k++) { const y = 199 + k * 6; const c = ['rust', 'red', 'rust', 'red'][k % 4]; line(5, y + 11, 26, y - 10, c, 4); line(5, y + 11, 26, y - 10, 'ink', 1) }
    line(14, 206, 20, 200, 'yellow', 2); line(7, 206, 10, 203, 'pine', 2)
    for (let i = 0; i < 26; i++) { rect(3 + i, 198 + i - 2, 3 + i, 198 + i + 5, 'ink'); rect(3 + i, 198 + i - 1, 3 + i, 198 + i + 3, 'red'); px(3 + i, 198 + i + 4, 'redDk') }
    line(20, 217, 24, 221, 'yellow', 2); line(9, 205, 11, 207, 'rust', 2)
  })
  rect(24, 206, 25, 208, 'must'); px(24, 206, 'hi'); rect(3, 221, 28, 222, 'rust')

  // display window
  rect(34, 162, 70, 212, 'ink'); rect(35, 163, 69, 165, 'pine'); rect(35, 166, 36, 172, 'rust'); rect(68, 166, 69, 172, 'rust'); dither(35, 163, 36, 169, 'pine'); dither(68, 163, 69, 169, 'pine'); rect(37, 166, 67, 172, 'ink')
  for (const [cx, a, b, c, d] of [[42, 'rust', 'rust', 'rust', 'mossDk'], [52, 'mossDk', 'rust', 'mossDk', 'mossDk'], [62, 'mossDk', 'rust', 'rust', 'rust']]) { line(cx, 165, cx + 4, 169, a); line(cx + 4, 169, cx, 172, b); line(cx, 172, cx - 4, 169, c); line(cx - 4, 169, cx, 165, d); rect(cx, 169, cx, 169, 'plum') }
  rect(35, 173, 69, 174, 'red'); rect(43, 173, 62, 173, 'yellow'); dither(35, 173, 42, 173, 'rust'); dither(63, 173, 69, 173, 'rust'); rect(43, 174, 60, 174, 'red')
  rect(35, 176, 69, 210, 'red'); rect(44, 176, 60, 177, 'rust'); dither(40, 176, 43, 178, 'rust'); dither(61, 176, 64, 178, 'rust'); rect(35, 184, 36, 196, 'rust'); dither(35, 180, 36, 199, 'rust'); rect(68, 186, 69, 194, 'rust'); dither(68, 182, 69, 198, 'rust')
  rect(37, 178, 67, 207, 'ink'); rect(39, 179, 66, 204, 'dkgreen'); rect(39, 179, 66, 179, 'pine'); line(41, 199, 45, 195, 'steel'); line(60, 183, 64, 179, 'steel'); line(61, 184, 65, 180, 'steel')
  rect(38, 207, 66, 207, 'rust'); rect(42, 208, 62, 209, 'yellow'); dither(38, 208, 41, 208, 'yellow'); dither(63, 208, 66, 208, 'yellow'); rect(35, 210, 69, 210, 'redDk'); px(36, 207, 'ink'); px(68, 207, 'ink')
  // notices behind the glass
  rect(43, 183, 53, 193, 'pine'); rect(43, 183, 52, 192, 'orange'); rect(50, 183, 52, 185, 'olive'); rect(49, 191, 50, 192, 'pine')
  art(44, 184, ['.#####..', '##..##..', '....##..', '..###..#', '.##...##', '.##.....', '.######.'], { '#': 'slate' }); rect(51, 186, 51, 191, 'must')
  rect(54, 188, 61, 195, 'tan'); rect(54, 188, 61, 188, 'cream'); rect(55, 189, 60, 189, 'must'); rect(55, 191, 60, 191, 'must'); rect(55, 193, 57, 194, 'slateHi'); rect(59, 193, 60, 194, 'slateHi')
  rect(45, 195, 51, 202, 'tan'); rect(45, 195, 51, 195, 'cream'); rect(46, 196, 50, 196, 'rust'); rect(46, 198, 50, 198, 'rust'); rect(46, 200, 48, 201, 'rust')
  return g
}

const at = process.argv.indexOf('--out')
const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const out = at > 0 ? path.resolve(process.argv[at + 1]) : path.join(repo, 'project/graphics/images/city-exports/buildings/left')
fs.mkdirSync(out, { recursive: true })
for (const [name, g] of [['fan-house', fanHouse()], ['shutter-shop', shutterShop()]]) {
  fs.writeFileSync(path.join(out, `${name}.png`), Buffer.from(encodePng(g.width, g.height, g.data, (d) => zlib.deflateSync(d, { level: 9 }))))
  console.log(`${name}.png ${g.width} x ${g.height}`)
}
