// The shared look of the city's buildings (poke/ and street/): palette, wear, and the parts they are put together from.
// One view for everything: from the front and above. A flat thing shows its top, depth goes up the picture, light comes from the
// upper left. A shape that sticks out casts its shadow down and to the right.
import { hash, painter, pipe } from '../pixelPicture.mjs'

export const C = {
  out: '#1b161b', out2: '#332c33',
  stoneHi: '#ebe0d0', stoneL: '#cbc0b3', stone: '#b3a698', stoneD: '#8f857e', stoneDD: '#6d6562', stoneX: '#4b474b',
  deck: '#8b8683', deckL: '#9c9691', deckD: '#746f6e', deckX: '#57535a',
  redHi: '#f6b98c', redL: '#ec8f70', red: '#df755d', redM: '#c95a50', redD: '#9c433d', redX: '#6c2f32',
  sign: '#c9504b', signD: '#b04145', cream: '#fdf7e6', creamD: '#e8cfb8',
  blueHi: '#b9c6d2', blueL: '#94a3b3', blue: '#7f8ea0', blueD: '#647184', blueX: '#444c5e',
  metHi: '#dcdce0', metL: '#b0afb6', met: '#8c8b94', metD: '#66656f', metX: '#43424d',
  woodHi: '#e0ab68', woodL: '#c5854b', wood: '#a66c40', woodD: '#744a30', woodX: '#4b3229',
  glassHi: '#a5d2c8', glassL: '#80b6af', glass: '#619492', glassD: '#486b70', glassX: '#2f424b', goods: '#a08d66', lintel: '#a3917d',
  leafHi: '#dcd94c', leafL: '#b3b730', leaf: '#878d2b', leafD: '#5c6428', leafX: '#363d21',
  glow: '#fff3cf', glowL: '#ffcf74', glowD: '#ee8c3c',
  sandHi: '#f3dfca', sandL: '#dcc4ae', sand: '#c7ae95', sandD: '#a08a76', sandDD: '#766558', sandX: '#4f453f',
  charHi: '#a8937e', charL: '#8a7867', char: '#6c5d51', charD: '#51453e', charX: '#362e2c',
  brownHi: '#e6b088', brownL: '#b98363', brown: '#a26d50', brownD: '#7c5140', brownX: '#55382f',
  tileHi: '#a9cad5', tileL: '#76a0b3', tile: '#5e8799', tileD: '#48697a', tileX: '#30454f',
  navyHi: '#b3c6dc', navyL: '#7a93b6', navy: '#5f7a9f', navyD: '#46537a', navyX: '#343b58',
  clothHi: '#fff0d4', clothL: '#f8e0bf', cloth: '#ebcfae', clothD: '#c6a991', clothX: '#94796b',
  tealHi: '#b3e6d6', tealL: '#7fb5b8', teal: '#537487', tealD: '#3f5a6c', tealX: '#2c3e4c',
  plumHi: '#e6cad4', plumL: '#c19cae', plum: '#ab8499', plumD: '#8a6580', plumX: '#573d54', violet: '#8a5680', violetD: '#6f4268',
  sageHi: '#cfe0c0', sageL: '#9dbb9f', sage: '#84a68a', sageD: '#5f7f69', sageX: '#3c5246',
  flameHi: '#f8cf98', flameL: '#ea8d56', flame: '#d4703f', flameD: '#b0532f', flameX: '#7a3a28',
  domeHi: '#e4ecea', domeL: '#bccccc', dome: '#9db2b5', domeD: '#778b92', domeX: '#4d5d67',
  slate: '#5a4e64', slateD: '#43384e', skin: '#fbdcb8', skinD: '#dfb08d',
  paneHi: '#5a9a9a', pane: '#3d5a62', paneD: '#304852', paneX: '#263840',
  fernHi: '#d9e04a', fernL: '#b0c432', fern: '#86a32b', fernD: '#58752a', fernX: '#344820',
  mauveHi: '#a985a1', mauveL: '#8f6886', mauve: '#7c5771', mauveD: '#62435b', mauveX: '#432e40',
  linenHi: '#fadb9f', linen: '#ecc07c', linenD: '#c8975a', indigoHi: '#7186b4', indigo: '#455a88', indigoD: '#35466c', aquaHi: '#7cc0b4', aqua: '#40908e', aquaD: '#2f7072', hazard: '#efab2e', hazardD: '#bb7d22',
  cherry: '#d8483f', cherryD: '#98302f', cherryHi: '#f59a80', grape: '#7a4f8c', grapeD: '#4f3261', grapeHi: '#b58cc4',
}
export const picture = painter(C)

/** Filled box in an outline, lit on its top and left edges. */
export function block(g, x0, y0, x1, y1, [hi, mid, lo], out = 'out') {
  if (out) g.rect(x0 - 1, y0 - 1, x1 + 1, y1 + 1, out)
  g.rect(x0, y0, x1, y1, mid); g.rect(x1, y0, x1, y1, lo); g.rect(x0, y1, x1, y1, lo); g.rect(x0, y0, x1, y0, hi); g.rect(x0, y0, x0, y1, hi); g.px(x1, y0, mid); g.px(x0, y1, mid)
}
export const STONE = ['stoneHi', 'stoneL', 'stoneD'], STONE_MID = ['stoneL', 'stone', 'stoneD'], WOOD = ['woodHi', 'woodL', 'woodD']

/** An upright round pipe between two heights. */
export function upright(g, x, y0, y1, w = 6) {
  g.rect(x - 1, y0, x + w, y1, 'out'); g.rect(x, y0, x + w - 1, y1, 'met'); g.rect(x, y0, x, y1, 'metD'); g.rect(x + 1, y0, x + 1, y1, 'metL'); if (w > 5) g.rect(x + 2, y0, x + 2, y1, 'metHi')
  g.rect(x + w - 2, y0, x + w - 1, y1, 'metD'); g.rect(x + w - 1, y0, x + w - 1, y1, 'metX')
}
/** The wider ring where two pipes meet. */
export function collar(g, x0, y, x1, h = 3) {
  g.rect(x0 - 1, y - 1, x1 + 1, y + h, 'out'); g.rect(x0, y, x1, y + h - 1, 'met'); g.rect(x0, y, x1, y, 'metL'); g.rect(x0 + 1, y, x0 + 2, y + h - 1, 'metHi'); g.rect(x1 - 1, y, x1, y + h - 1, 'metD')
}

/** A tuft of pointed leaves, 9 x 8: `h` lit, `l` light, `m` middle, `d` shade. The second and third are smaller. */
const TUFTS = [
  ['...l.l...', '.l.ll.l..', 'lhl.lhl.m', '.lhllllmm', 'llllhmmd.', '.mlmlmmmd', 'm.mdmmd..', '..d.dd...'],
  ['..l..l.', 'l.hl.l.', '.lhllm.', 'llllmmm', '.mmlmd.', 'm.dmdd.', '...d...'],
  ['.l.l.', 'lhll.', '.llmm', 'mlmd.', '..d..'],
]
const LEAF_TONES = { h: 'leafHi', l: 'leafL', m: 'leaf', d: 'leafD' }
/** Leaves: tufts from the back to the front, each on a dark bed that parts it from the ones behind. `[x, y, tuft]`, x and y its middle. */
export function leaves(g, tufts, salt = 1) {
  const cells = new Map()
  const put = (x, y, c) => cells.set(`${x},${y}`, c)
  for (const [cx, cy, kind] of tufts) {
    const rows = TUFTS[kind], w = rows[0].length, h = rows.length, x0 = cx - (w >> 1), y0 = cy - (h >> 1)
    const flip = hash(cx, cy, salt) > 0.5
    for (let y = -1; y <= h; y++) for (let x = -1; x <= w; x++) if (((x - (w - 1) / 2) / (w / 2)) ** 2 + ((y - (h - 1) / 2) / (h / 2)) ** 2 < 1.05) put(x0 + x, y0 + y, 'leafD')
    rows.forEach((row, y) => [...row].forEach((ch, x) => { if (ch !== '.') put(x0 + (flip && y < 3 ? w - 1 - x : x), y0 + y, LEAF_TONES[ch]) }))
  }
  for (const key of cells.keys()) { const [x, y] = key.split(',').map(Number); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (!cells.has(`${x + a},${y + b}`)) g.px(x + a, y + b, 'leafX') }
  for (const [key, c] of cells) g.px(...key.split(',').map(Number), c)
}
/** A shadow's or a light's lower (`dir` 1) or upper (-1) edge: uneven, in clumps of a few pixels. */
export function fray(g, x0, x1, y, c, dir = 1, deep = 2) {
  for (let x = x0; x <= x1; x++) { const d = Math.floor(hash(x >> 1, y, 13) * (deep + 1)); for (let i = 0; i < d; i++) g.px(x, y + i * dir, c) }
}

/**
 * A lean-to roof coming out of a wall towards us: boards run down from the wall (y0) to the eave (y1), then the eave's front
 * face. `ends` = how far the left and right ends slope out sideways (0 = cut straight). A sloping end is a face of its own: the
 * triangle between the ridge at the corner, the wall (which it meets `drop` lower) and the outer edge. The boards of the
 * front stay parallel and are cut by the corner ridges; those of an end run sideways and down.
 */
export function leanTo(g, { x0, x1, y0, y1, lip, ends: [el, er] = [0, 0], drop = 0, board = 8, salt = 1, tones: [hi, light, mid, dim, dark, edge] }) {
  const { px, rect } = g
  const inset = (d, y) => Math.round((d * (y1 - y)) / (y1 - y0))
  const endTop = (d, i) => y0 + Math.round(drop * (1 - i / d)) // i = distance from the outer edge
  // outline first, one pixel round everything
  for (let y = y0 - 1; y <= y1; y++) rect(x0 + (el ? inset(el, Math.max(y, y0)) : 0) - 1, y, x1 - (er ? inset(er, Math.max(y, y0)) : 0) + 1, y, 'out')
  for (let i = -1; i <= el && el; i++) rect(x0 + i, endTop(el, Math.max(i, 0)) - 1, x0 + i, y1, 'out')
  for (let i = -1; i <= er && er; i++) rect(x1 - i, endTop(er, Math.max(i, 0)) - 1, x1 - i, y1, 'out')
  // boards of uneven width
  const joints = [x0]
  while (joints.at(-1) < x1 - board * 0.7) joints.push(joints.at(-1) + board - 2 + Math.floor(hash(joints.length, salt, 21) * 5))
  if (x1 - joints.at(-1) < 4) joints.pop()
  joints.push(x1 + 1)
  for (let k = 0; k + 1 < joints.length; k++) {
    const a = joints[k], b = joints[k + 1] - 1, worn = hash(k, salt, 22), long = -(hash(k, salt, 23) > 0.6 ? 1 : 0)
    for (let x = a; x <= b; x++) {
      const glow = y1 - 3 - Math.floor(hash(x >> 1, k, salt) * 4), shade = y0 + 1 + Math.floor(hash(x >> 1, k, salt + 1) * 3)
      for (let y = y0; y <= y1; y++) {
        if (x < x0 + (el ? inset(el, y) : 0) || x > x1 - (er ? inset(er, y) : 0)) continue
        px(x, y, y <= shade ? (y === y0 ? dark : dim) : y >= glow ? light : worn > 0.72 ? dim : mid)
        if (x === a && k) px(x, y, hash(k, y >> 1, salt) > 0.12 ? dark : dim)
        if (x === a + 1 && y > shade && hash(k, y >> 2, salt + 2) > 0.3) px(x, y, light)
      }
      // the eave: a lit edge, then the boards' ends, some a little longer
      const end = y1 + lip + long
      px(x, end + 1, 'out')
      for (let y = y1 + 1; y <= end; y++) px(x, y, y === end ? dark : y === y1 + 1 ? dim : hash(x, y, salt) > 0.8 ? dark : dim)
      px(x, y1, hash(x >> 1, salt, 31) > 0.16 ? hi : light)
      if (x === a && k) { rect(x, y1 + 1, x, end, edge); px(x, y1, light) }
    }
  }
  rect(x0 - 1, y1, x0 - 1, y1 + lip + 1, 'out'); rect(x1 + 1, y1, x1 + 1, y1 + lip + 1, 'out')
  // the ends, the left one towards the light
  for (const [d, left] of [[el, true], [er, false]]) for (let i = 0; i < d; i++) for (let y = endTop(d, i); y < y1; y++) {
    if (i >= inset(d, y)) continue
    const x = left ? x0 + i : x1 - i, run = (((y + Math.round((i * drop) / d) - y1) % 5) + 5) % 5
    px(x, y, left ? (run === 0 ? mid : light) : run === 0 ? edge : dark)
    if (y === endTop(d, i)) px(x, y, left ? mid : edge)
  }
  // the corner ridges: a cap that catches the light
  if (el) for (let y = y0; y < y1; y++) { px(x0 + inset(el, y), y, hash(y >> 1, salt, 41) > 0.15 ? hi : light); px(x0 + inset(el, y) + 1, y, dark) }
  if (er) for (let y = y0; y < y1; y++) { px(x1 - inset(er, y), y, edge); px(x1 - inset(er, y) - 1, y, hash(y >> 1, salt, 42) > 0.2 ? hi : light) }
}
export const RED = ['redHi', 'redL', 'red', 'redM', 'redD', 'redX'], BLUE = ['blueHi', 'blueL', 'blue', 'blueD', 'blueX', 'blueX']


export function cross(g, cx, cy, arm, half) {
  const bar = (dx, dy, c) => { g.rect(cx - arm + dx, cy - half + dy, cx + arm - 1 + dx, cy + half - 1 + dy, c); g.rect(cx - half + dx, cy - arm + dy, cx + half - 1 + dx, cy + arm - 1 + dy, c) }
  bar(1, 1, 'signD'); bar(0, 0, 'cream')
}

/** A hanging board: a rolled rail on top, a red field, a lit trim along the bottom. */
export function banner(g, x0, y0, x1, y1) {
  g.rect(x0 - 1, y0 - 1, x1 + 1, y1 + 1, 'out'); g.rect(x0, y0 + 4, x1, y1, 'sign'); g.rect(x1 - 1, y0 + 4, x1, y1, 'signD')
  g.rect(x0, y0, x1, y0 + 3, 'red'); g.rect(x0, y0, x1, y0, 'redL'); g.rect(x0 + 1, y0 + 1, x1 - 4, y0 + 1, 'redHi'); g.rect(x0, y0 + 3, x1, y0 + 3, 'redD'); g.rect(x0, y0 + 4, x1, y0 + 5, 'signD')
  g.rect(x0, y0 + 5, x0, y1 - 2, 'redL'); g.rect(x0 + 2, y1 - 3, x1 - 2, y1 - 3, 'redHi'); g.rect(x0, y1 - 1, x1, y1, 'redD'); g.rect(x0, y1 - 1, x1 - 2, y1 - 1, 'redM')
}

export function lantern(g, x, y) { // x = its middle
  g.rect(x - 1, y - 4, x, y - 2, 'out'); g.rect(x - 3, y - 2, x + 2, y - 1, 'out'); g.rect(x - 3, y - 1, x + 2, y + 7, 'out'); g.rect(x - 2, y, x + 1, y + 5, 'glowL'); g.rect(x - 1, y + 1, x, y + 4, 'glow'); g.rect(x - 2, y + 5, x + 1, y + 5, 'glowD'); g.rect(x - 2, y, x - 2, y + 1, 'glowD'); g.rect(x - 1, y + 8, x, y + 8, 'out2')
}

// --- wear: tones only ever move along the ramp of their own material
export const RAMPS = {
  stone: ['stoneHi', 'stoneL', 'stone', 'stoneD', 'stoneDD', 'stoneX'], metal: ['metHi', 'metL', 'met', 'metD', 'metX'], wood: ['woodHi', 'woodL', 'wood', 'woodD', 'woodX'],
  red: RED, blue: BLUE.slice(0, 5), deck: ['deckL', 'deck', 'deckD', 'deckX'], sign: ['sign', 'signD'],
  sand: ['sandHi', 'sandL', 'sand', 'sandD', 'sandDD', 'sandX'], char: ['charHi', 'charL', 'char', 'charD', 'charX'], brown: ['brownHi', 'brownL', 'brown', 'brownD', 'brownX'],
  tile: ['tileHi', 'tileL', 'tile', 'tileD', 'tileX'], navy: ['navyHi', 'navyL', 'navy', 'navyD', 'navyX'], cloth: ['clothHi', 'clothL', 'cloth', 'clothD', 'clothX'],
  teal: ['tealHi', 'tealL', 'teal', 'tealD', 'tealX'], plum: ['plumHi', 'plumL', 'plum', 'plumD', 'plumX'], sage: ['sageHi', 'sageL', 'sage', 'sageD', 'sageX'],
  flame: ['flameHi', 'flameL', 'flame', 'flameD', 'flameX'], dome: ['domeHi', 'domeL', 'dome', 'domeD', 'domeX'], mauve: ['mauveHi', 'mauveL', 'mauve', 'mauveD', 'mauveX'], violet: ['violet', 'violetD'], slate: ['slate', 'slateD'],
  // these take a shadow but do not wear
  fern: ['fernHi', 'fernL', 'fern', 'fernD', 'fernX'], pane: ['paneHi', 'pane', 'paneD', 'paneX'], linen: ['linenHi', 'linen', 'linenD'], indigo: ['indigoHi', 'indigo', 'indigoD'], aqua: ['aquaHi', 'aqua', 'aquaD'], hazard: ['hazard', 'hazardD'],
  leaf: ['leafHi', 'leafL', 'leaf', 'leafD', 'leafX'], glass: ['glassHi', 'glassL', 'glass', 'glassD', 'glassX'], goods: ['glowL', 'goods', 'charD'],
}
/** How each material wears: the size of its blotches across and down, and how much of it is darker / lighter. */
export const WEAR = {
  stone: [4, 3, 0.2, 0.1], metal: [2, 7, 0.12, 0.06], wood: [1.5, 8, 0.2, 0.12], red: [2.5, 7, 0.13, 0.05], blue: [2.5, 7, 0.15, 0.08], deck: [4, 3, 0.2, 0.12], sign: [7, 9, 0.05, 0],
  sand: [4, 3, 0.1, 0.06], char: [1.5, 8, 0.2, 0.12], brown: [5, 3, 0.18, 0.08], tile: [4, 5, 0.15, 0.08], navy: [3, 6, 0.1, 0.05], cloth: [3, 6, 0.08, 0.04],
  teal: [7, 9, 0.06, 0], plum: [3, 6, 0.09, 0.03], sage: [2.5, 7, 0.08, 0.05], flame: [6, 9, 0, 0], dome: [4, 5, 0.07, 0.04], mauve: [2, 8, 0.12, 0.06], violet: [7, 9, 0.05, 0], slate: [7, 9, 0.05, 0],
}
export const TONE = new Map(Object.entries(RAMPS).flatMap(([kind, ramp]) => ramp.map((c, i) => [c, [kind, i]])))
/** Moves a pixel `by` steps darker (or lighter when negative) within its material. */
export function tone(g, x, y, by) {
  const at = TONE.get(g.at(x, y))
  if (at) { const ramp = RAMPS[at[0]]; g.px(x, y, ramp[Math.max(0, Math.min(ramp.length - 1, at[1] + by))]) }
}
/** Smooth noise, about even over 0..1. */
export function blot(x, y, w, h, salt) {
  const X = Math.floor(x / w), Y = Math.floor(y / h), e = (t) => t * t * (3 - 2 * t), fx = e(x / w - X), fy = e(y / h - Y)
  const row = (j) => hash(X, Y + j, salt) * (1 - fx) + hash(X + 1, Y + j, salt) * fx
  return Math.max(0, Math.min(1, ((row(0) * (1 - fy) + row(1) * fy) - 0.5) * 1.5 + 0.5))
}
/** Dirt washed down a wall from a ledge or a bolt: `w` columns of uneven length. */
export const stain = (g, x, y, w, length, by = 1) => { for (let i = 0; i < w; i++) for (let k = 0, n = length * (0.4 + 0.6 * hash(x + i, y, 51)); k < n; k++) tone(g, x + i, y + k, by) }
/** Rust run down metal. */
export const rust = (g, x, y, length) => { for (let k = 0; k < length; k++) if (TONE.get(g.at(x, y + k))) g.px(x, y + k, k < length / 3 ? 'woodD' : k % 3 ? 'wood' : 'woodD') }
/** A crack: a dark line with a lit lower edge. */
export function crack(g, pts) {
  const walk = []
  for (let i = 1; i < pts.length; i++) { const [a, b] = pts[i - 1], [c, d] = pts[i], n = Math.max(Math.abs(c - a), Math.abs(d - b)); for (let t = 0; t < n; t++) walk.push([Math.round(a + ((c - a) * t) / n), Math.round(b + ((d - b) * t) / n)]) }
  for (const [x, y] of walk) tone(g, x + 1, y, -1)
  for (const [x, y] of walk) if (TONE.get(g.at(x, y))) g.px(x, y, 'stoneX')
}

/** Whether a material's first tone is a highlight (the flat cloths of the signs have none). */
const ramp0 = (kind) => RAMPS[kind].length > 2
/** Blotches, broken highlights and specks over every material of a box (`only`: over one material). */
export function wear(g, x0, y0, x1, y1, only) {
  const moves = []
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const at = TONE.get(g.at(x, y))
    if (!at || !WEAR[at[0]]) continue
    if (only && at[0] !== only) continue
    const [kind, i] = at, [w, h, darker, lighter] = WEAR[kind]
    const v = 0.7 * blot(x, y, w, h, 61) + 0.3 * blot(x, y, w * 2.7, h * 2.7, 62)
    if (i === 0 && ramp0(kind)) { if (hash(x >> 1, y >> 1, 63) > 0.76) moves.push([x, y, 1]) }
    else if (v > 1 - darker) moves.push([x, y, 1])
    else if (v < lighter && i > 1) moves.push([x, y, -1])
    else if (hash(x, y, 64) > 0.994) moves.push([x, y, 2])
  }
  for (const m of moves) tone(g, ...m)
}

/** Moss in a damp corner: `m` dark, `l` middle, `h` lit. */
export const moss = (g, x, y, rows) => g.art(x, y, rows, { m: 'leafD', l: 'leaf', h: 'leafL' })
/** Plaster flaked off: `d` / `D` the darker layer under it, `l` its lit lower edge. */
export const flake = (g, x, y, rows) => g.art(x, y, rows, { d: 'stoneD', D: 'stoneDD', l: 'stoneHi' })

// --- parts. A `ramp` is a material's list in RAMPS, light to dark.
export const { stone: STONES, sand: SANDS, metal: METALS, wood: WOODS, char: CHARS, brown: BROWNS, tile: TILES, plum: PLUMS, sage: SAGES } = RAMPS
/** A ramp as the six tones of `leanTo`. */
export const roofing = (ramp) => [ramp[0], ramp[1], ramp[2], ramp[3], ramp[4], ramp[4]]
const STEEL = { body: 'metL', lit: 'metHi', dark: 'metD', out: 'out' }
/** A bent metal pipe; long straight runs get points in between, so that they stay straight. */
export function bend(g, pts, r = 3) {
  const all = [pts[0]]
  for (let i = 1; i < pts.length; i++) { const [a, b] = pts[i - 1], [c, d] = pts[i], n = Math.ceil(Math.hypot(c - a, d - b) / 14); for (let k = 1; k <= n; k++) all.push([a + ((c - a) * k) / n, b + ((d - b) * k) / n]) }
  pipe(g, all, { r, ...STEEL })
}
/** A level pipe between two columns. */
export function level(g, x0, x1, y, h = 4) {
  g.rect(x0, y - 1, x1, y + h, 'out'); g.rect(x0, y, x1, y + h - 1, 'met'); g.rect(x0, y, x1, y, 'metL'); g.rect(x0, y + (h > 3 ? 1 : 0), x1, y + (h > 3 ? 1 : 0), 'metHi'); g.rect(x0, y + h - 1, x1, y + h - 1, 'metD')
}

/** Shade falling on whatever is there: `h` rows from y, `by` steps darker, the lower edge uneven. */
export function shadow(g, x0, x1, y, h, by = 1) {
  for (let x = x0; x <= x1; x++) { const n = h + Math.floor(hash(x >> 1, y, 71) * 3) - 1; for (let k = 0; k < n; k++) tone(g, x, y + k, by) }
}
/** A flat dark shadow on a roof deck. */
export function castOnDeck(g, x0, y0, x1, y1) { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1 - (hash(y >> 1, x1, 72) > 0.5 ? 1 : 0); x++) if (['deck', 'deckL', 'deckD'].includes(g.at(x, y))) g.px(x, y, 'deckX') }

/** A box seen from the front and above: its top from y0 to yTop, then its front down to y1. */
export function slab(g, x0, y0, x1, yTop, y1, ramp) {
  g.rect(x0 - 1, y0 - 1, x1 + 1, y1 + 1, 'out')
  g.rect(x0, y0, x1, yTop, ramp[1]); g.rect(x0, y0, x0, yTop, ramp[0]); g.rect(x1, y0, x1, yTop, ramp[2])
  g.rect(x0, yTop + 1, x1, y1, ramp[2]); g.rect(x0, yTop + 1, x1, yTop + 1, ramp[0]); g.rect(x0, yTop + 2, x0, y1, ramp[1]); g.rect(x1, yTop + 2, x1, y1, ramp[3]); g.rect(x0, y1, x1, y1, ramp[3])
}

/**
 * A flat roof: a low wall round a sunken deck. (x0, y0)..(x1, y1) is its outer edge as seen from above; `wall` = how much of the far
 * wall's inner face shows, `side` / `front` = the thickness of the caps. Gives the deck's box back.
 */
export function deckRoof(g, { x0, x1, y0, y1, wall = 9, side = 5, front = 5, back = 4, ramp = STONES, inner = STONES, joint = 21, salt = 4 }) {
  const { rect, px } = g, l = x0 + side + 1, r = x1 - side - 1, t = y0 + back + 1 + wall, b = y1 - front
  rect(x0 - 1, y0 - 1, x1 + 1, y1 + 1, 'out'); rect(x0, y0, x1, y1, ramp[1])
  rect(x0, y0, x1, y0, ramp[0]); rect(l - 1, y0 + back, r + 1, y0 + back, 'out2')
  rect(l, y0 + back + 1, r, t - 1, inner[4]); rect(l, y0 + back + 1, r, y0 + back + 2, inner.at(-1)); rect(l, t - 1, r, t - 1, inner[3])
  for (let x = l + 10; x < r; x += 14) rect(x, y0 + back + 3, x, t - 2, inner.at(-1))
  rect(l, t, r, b - 1, 'deck'); rect(l, t, r, t, 'deckX')
  for (let y = t + 1; y < b; y++) for (let x = l; x <= r; x++) if (hash(x >> 1, y, salt) > 0.965) px(x, y, hash(x, y, 2) > 0.5 ? 'deckD' : 'deckL')
  for (let y = t + 8, k = 0; y < b - 2; y += 9, k++) { rect(l, y, r, y, 'deckD'); rect(l, y + 1, r, y + 1, 'deckL') }
  for (let y = t + 1, k = 0; y < b; y += k ? 9 : 7, k++) for (let x = l + 8 + (k % 2) * 9; x < r; x += 18) rect(x, y, x, Math.min(b - 1, y + (k ? 7 : 6)), 'deckD')
  rect(x0, y0, x0, y1, ramp[0]); rect(l - 2, y0 + back, l - 2, b, ramp[2]); rect(l - 1, y0 + back, l - 1, b, 'out2')
  for (let y = t; y < b; y++) rect(l, y, l + 3 + (hash(y >> 1, l, 13) > 0.5 ? 1 : 0), y, 'deckX') // the left wall's shadow
  rect(r + 2, y0 + back, r + 2, b, ramp[0]); rect(x1, y0 + 1, x1, y1, ramp[3]); rect(r + 1, y0 + back, r + 1, b, 'out2')
  rect(l - 1, b, r + 1, b, 'out2'); rect(l - 1, b + 1, r + 1, b + 1, ramp[0]); rect(x0, y1 - 1, x1, y1 - 1, ramp[2]); rect(x0, y1, x1, y1, ramp[3])
  for (let x = x0 + joint; x < x1 - 6; x += joint) { rect(x, b + 1, x, y1, ramp[3]); rect(x + 5, y0, x + 5, y0 + back - 1, ramp[3]) }
  for (let y = y0 + 16; y < y1 - 8; y += 14) { rect(x0, y, l - 2, y, ramp[3]); rect(r + 2, y, x1, y, ramp[3]) }
  return { l, r, t, b: b - 1 }
}

/** A mast on a foot plate, `foot` being where it stands on the deck; `arm` and `lamp` are heights on it. */
export function mast(g, x, top, foot, { arm, lamp, tip = 'met' } = {}) {
  const { rect, px } = g
  for (let i = 0; i < 12; i++) for (const k of [0, 1]) if (String(g.at(x + 3 + i, foot + k - Math.floor(i / 4))).startsWith('deck')) px(x + 3 + i, foot + k - Math.floor(i / 4), 'deckX')
  rect(x - 4, foot - 3, x + 4, foot + 2, 'out'); rect(x - 3, foot - 2, x + 3, foot, 'met'); rect(x - 3, foot - 2, x + 3, foot - 2, 'metL'); rect(x - 3, foot + 1, x + 3, foot + 1, 'metX')
  rect(x - 2, top, x + 2, foot - 2, 'out'); rect(x - 1, top, x + 1, foot - 2, 'met'); rect(x - 1, top, x - 1, foot - 2, 'metL'); rect(x + 1, top, x + 1, foot - 2, 'metD')
  if (tip === 'lamp') { rect(x - 2, top - 5, x + 2, top, 'out'); rect(x - 1, top - 4, x + 1, top - 1, 'cherry'); rect(x - 1, top - 4, x - 1, top - 2, 'cherryHi'); rect(x + 1, top - 3, x + 1, top - 1, 'cherryD') }
  else { g.ellipse(x - 0.5, top - 1.5, 3.4, 3.4, 'out'); g.ellipse(x - 0.5, top - 1.5, 2.4, 2.4, 'met'); rect(x - 2, top - 3, x - 1, top - 2, 'metHi'); px(x + 1, top, 'metD') }
  if (lamp !== undefined) { rect(x - 2, lamp, x + 2, lamp + 4, 'out'); rect(x - 1, lamp, x + 1, lamp + 4, 'glowD'); rect(x - 1, lamp + 1, x, lamp + 3, 'glowL'); px(x - 1, lamp + 1, 'glow') }
  if (arm !== undefined) { rect(x - 8, arm, x + 8, arm + 4, 'out'); rect(x - 7, arm + 1, x + 7, arm + 3, 'met'); rect(x - 7, arm + 1, x + 7, arm + 1, 'metHi'); rect(x - 7, arm + 3, x + 7, arm + 3, 'metD'); rect(x - 2, arm, x + 2, arm + 4, 'out'); rect(x - 1, arm, x + 1, arm + 4, 'metL') }
}

/** An air unit: a metal box with a fan on its top (y0..yTop), a grille in its front (to y1) and legs down to `foot`. */
export function vent(g, x0, x1, y0, yTop, y1, foot = y1, fan = true) {
  const { rect, px, ellipse } = g, cx = (x0 + x1) / 2
  if (foot > y1) for (const x of [x0 + 3, x1 - 6]) { rect(x - 1, y1, x + 4, foot, 'out'); rect(x, y1, x + 3, foot - 1, 'met'); rect(x, y1, x, foot - 1, 'metHi'); rect(x + 3, y1, x + 3, foot - 1, 'metD'); rect(x - 2, foot - 1, x + 5, foot + 1, 'out'); rect(x - 1, foot, x + 4, foot, 'metL') }
  slab(g, x0, y0, x1, yTop, y1, METALS)
  if (fan) { const cy = (y0 + yTop) / 2 + 0.3, ry = Math.max(1.4, (yTop - y0) / 2 - 0.8); ellipse(cx, cy, 7, ry, 'metD'); ellipse(cx, cy, 5, ry * 0.6, 'metX'); rect(Math.round(cx - 7), Math.round(cy), Math.round(cx + 7), Math.round(cy), 'met'); rect(Math.round(cx), Math.round(cy - ry + 1), Math.round(cx), Math.round(cy + ry - 1), 'met') }
  const a = x0 + 4, b = x1 - 4, c = yTop + 4, d = y1 - 3
  rect(a, c, b, d, 'out'); rect(a + 1, c + 1, b - 1, d - 1, 'metX')
  for (let y = c + 2; y < d; y += 2) { rect(a + 1, y, b - 1, y, 'metD'); rect(a + 1, y, a + 3, y, 'met') }
  const mx = Math.round(cx); rect(mx - 1, c + 1, mx - 1, d - 1, 'out'); rect(mx, c + 1, mx, d - 1, 'metL')
  if (d - c > 9) { const my = Math.round((c + d) / 2); rect(a + 1, my, b - 1, my, 'metL'); rect(a + 1, my - 1, b - 1, my - 1, 'out'); rect(mx, c + 1, mx, d - 1, 'metL') }
  rect(a, d + 1, b, d + 1, 'metL')
  for (const [x, y] of [[x0 + 2, yTop + 3], [x1 - 2, yTop + 3], [x0 + 2, y1 - 1], [x1 - 2, y1 - 1]]) px(x, y, x > cx ? 'metX' : 'metHi')
}

/** A box duct on two saddles; `joints` = the columns where its lengths meet. */
export function duct(g, x0, x1, y0, yTop, y1, foot, ramp, joints = []) {
  for (const x of [x0 + 4, x1 - 9]) { g.rect(x - 1, y1, x + 6, foot + 1, 'out'); g.rect(x, y1, x + 5, foot, 'metD'); g.rect(x, y1 + 1, x, foot, 'metL') }
  slab(g, x0, y0, x1, yTop, y1, ramp)
  for (const x of joints) { g.rect(x, y0, x, y1, ramp[4]); g.rect(x + 1, y0, x + 1, yTop, ramp[0]); g.rect(x + 1, yTop + 2, x + 1, y1 - 1, ramp[1]); g.px(x - 2, yTop + 4, ramp[0]); g.px(x - 2, y1 - 3, ramp[4]) }
}

/** A handrail: a tube on posts; `foot` = where the posts stand. */
export function rail(g, x0, x1, y, foot, posts) {
  const { rect } = g
  for (const x of posts) { rect(x - 1, y, x + 2, foot + 1, 'out'); rect(x, y, x + 1, foot, 'met'); rect(x, y, x, foot, 'metL'); rect(x - 1, foot, x + 2, foot + 1, 'metX') }
  rect(x0 - 1, y - 1, x1 + 1, y + 3, 'out'); rect(x0, y, x1, y + 2, 'met'); rect(x0, y, x1, y, 'metHi'); rect(x0, y + 2, x1, y + 2, 'metD')
}

/** Upright boards of uneven width. */
export function planks(g, x0, y0, x1, y1, ramp = WOODS, w = 5, salt = 1) {
  for (let x = x0, k = 0; x <= x1; k++) {
    const n = Math.max(3, w - 1 + Math.floor(hash(k, salt, 81) * 3)), e = Math.min(x1, x + n - 1), worn = hash(k, salt, 82)
    g.rect(x, y0, e, y1, worn > 0.75 ? ramp[2] : ramp[1]); g.rect(x, y0, x, y1, worn > 0.4 ? ramp[0] : ramp[1]); g.rect(e, y0, e, y1, ramp[3])
    if (hash(k, salt, 83) > 0.5) { const y = y0 + 4 + Math.floor(hash(k, salt, 84) * Math.max(1, y1 - y0 - 8)); g.px(x + 1, y, ramp[3]); g.px(x + 1, y + 1, ramp[4]) }
    x = e + 1
  }
}

/** Stone courses: blocks of `w` x `h` with dark joints; `at` = which tone of the ramp the blocks have. */
export function masonry(g, x0, y0, x1, y1, ramp = STONES, w = 12, h = 6, at = 3) {
  g.rect(x0, y0, x1, y1, ramp[at + 2] ?? ramp.at(-1))
  for (let y = y0, k = 0; y <= y1; y += h, k++) for (let x = x0 - (k % 2) * (w >> 1); x <= x1; x += w) {
    const a = Math.max(x0, x), b = Math.min(x1, x + w - 2), c = Math.min(y1, y + h - 2), t = at + (hash(x, y, 85) > 0.8 ? 1 : 0)
    if (b >= a) { g.rect(a, y, b, c, ramp[t]); g.rect(a, y, b, y, ramp[t - 1]) }
  }
}

/** A window: dark frame, glass in shade at the top and lit below, `posts` = columns and `bars` = rows of the frame. */
export function glazing(g, x0, y0, x1, y1, { posts = [], bars = [], shine = [], tones = ['glassL', 'glass', 'glassD', 'glassX'] } = {}) {
  const { rect, px } = g, [light, mid, dark, deep] = tones
  rect(x0 - 1, y0 - 1, x1 + 1, y1 + 1, 'out'); rect(x0, y0, x1, y1, mid); rect(x0, y0, x1, y0 + 1, deep); rect(x0, y0 + 2, x1, y0 + 3, dark); fray(g, x0, x1, y0 + 4, dark); rect(x0, y1, x1, y1, light); rect(x0, y0, x0, y1, dark)
  for (const [x, y, n] of shine) for (let i = 0; i < n; i++) for (const k of [0, 1, 4]) if (x - i + k > x0 && x - i + k < x1 && y + i < y1) px(x - i + k, y + i, light)
  return () => { for (const x of posts) { rect(x, y0, x + 2, y1, 'out'); rect(x + 1, y0, x + 1, y1, 'metX') } for (const y of bars) { rect(x0, y, x1, y + 1, 'out'); rect(x0, y, x1, y, 'metX') } }
}

/** Goods standing on a shelf at row `base`: little boxes, jars and bottles of the given colours. */
export function goods(g, x0, x1, base, h, colours, salt = 1) {
  for (let x = x0, k = 0; x <= x1 - 1; k++) {
    const w = 3 + Math.floor(hash(k, salt, 91) * 3), t = Math.max(3, Math.round(h * (0.55 + 0.45 * hash(k, salt, 92)))), [c, hi] = colours[Math.floor(hash(k, salt, 93) * colours.length)], e = Math.min(x1, x + w - 1)
    g.rect(x, base - t + 1, e, base, c); g.px(x, base - t + 1, hi); g.rect(x, base - t + 2, x, base - 1, hi)
    if (w > 2 && t > 4) g.rect(x + 1, base - 2, e, base - 2, hi)
    x = e + 1 + (hash(k, salt, 94) > 0.35 ? 1 : 0)
  }
}

/** A striped cloth awning: slope from y0 to y1, then a hanging edge with rounded ends, `val` rows. Same shape as `leanTo`. */
export function clothAwning(g, { x0, x1, y0, y1, val, ends = 6, drop = 7, stripe = 10, a = RAMPS.navy, b = RAMPS.cloth }) {
  const { rect, px } = g, inset = (y) => Math.round((ends * (y1 - y)) / (y1 - y0)), endTop = (i) => y0 + Math.round(drop * (1 - i / ends))
  const n = Math.round((x1 - x0 + 1) / stripe) | 1, w = (x1 - x0 + 1) / n, of = (x) => Math.min(n - 1, Math.floor((x - x0) / w)), ramp = (x) => (of(x) % 2 ? b : a)
  for (let y = y0 - 1; y <= y1; y++) rect(x0 + inset(Math.max(y, y0)) - 1, y, x1 - inset(Math.max(y, y0)) + 1, y, 'out')
  for (let i = -1; i <= ends; i++) { const t = endTop(Math.max(i, 0)) - 1; rect(x0 + i, t, x0 + i, y1, 'out'); rect(x1 - i, t, x1 - i, y1, 'out') }
  rect(x0 - 1, y1, x1 + 1, y1 + val - 1, 'out')
  for (let x = x0; x <= x1; x++) {
    const c = ramp(x), p = (x - x0) % w, first = x === x0 || of(x) !== of(x - 1), last = x === x1 || of(x) !== of(x + 1)
    for (let y = y0; y <= y1; y++) {
      const i = inset(y), left = x < x0 + i, right = x > x1 - i, t = (y - y0) / (y1 - y0)
      if (left ? y < endTop(x - x0) : right && y < endTop(x1 - x)) continue
      px(x, y, left ? c[0] : right ? c[3] : t < 0.16 + hash(x >> 1, 1, 7) * 0.1 ? c[3] : t > 0.7 + hash(x >> 1, 2, 7) * 0.12 ? c[1] : c[1 + (c === a ? 1 : 0)])
      if (!left && !right && (x === x0 + i || x === x1 - i)) px(x, y, x === x0 + i ? c[0] : c[2])
    }
    px(x, y1, c[0])
    const end = y1 + val - (first || last ? 2 : p < 2 || p > w - 3 ? 1 : 0)
    for (let y = y1 + 1; y <= end; y++) px(x, y, y === end ? c[4] : y === y1 + 1 ? c[2] : c[3])
    px(x, end + 1, 'out')
    if (first && x > x0) for (let y = y1 + 1; y <= end; y++) px(x, y, c[4])
  }
}

/** Steps up to a door: `treads` = the first row of each tread, from the top; `out` = how much wider each is than the one above. */
export function steps(g, x0, x1, treads, bottom, out = 2, ramp = STONES) {
  treads.forEach((y, k) => {
    const a = x0 - k * out, b = x1 + k * out, end = (treads[k + 1] ?? bottom + 1) - 1, riser = Math.max(y + 2, end - 2)
    g.rect(a - 1, y - 1, b + 1, end + 1, 'out'); g.rect(a, y, b, riser - 1, ramp[1]); g.rect(a, y, b, y, ramp[0]); g.rect(a, riser, b, end, ramp[3]); g.rect(a, end, b, end, ramp[4])
  })
}

/** A pair of doors filling a doorway, like the game's door sprites. */
export function doors(g, x0, y0, x1, y1, tones = ['glass', 'glassD', 'glassX'], handles = 13) {
  const { rect, px } = g, [light, mid, dark] = tones, m = Math.floor((x0 + x1) / 2)
  rect(x0, y0, x1, y1, 'out')
  for (const [a, b] of [[x0 + 2, m - 1], [m + 1, x1 - 2]]) {
    rect(a, y0 + 1, b, y1 - 1, mid); rect(a, y0 + 1, b, y0 + 4, dark); fray(g, a, b, y0 + 5, dark); rect(a, y0 + 1, a, y1 - 1, dark); rect(b, y0 + 1, b, y1 - 1, dark)
    for (let i = 0; i < b - a - 3; i++) { px(b - 2 - i, y0 + 9 + i, light); px(b - 1 - i, y0 + 9 + i, light); if (i < b - a - 5) px(b - 1 - i, y0 + 13 + i, light) }
    rect(a + 1, y1 - 3, b - 1, y1 - 3, light); rect(a, y1 - 1, b, y1 - 1, dark)
  }
  for (const x of [m - 5, m + 3]) { rect(x - 1, y0 + handles, x + 2, y0 + handles + 9, 'out2'); rect(x, y0 + handles + 1, x + 1, y0 + handles + 8, 'cream'); rect(x + 1, y0 + handles + 1, x + 1, y0 + handles + 8, 'creamD') }
}

/** A lit tube: `long` the colour round it. */
export function tube(g, x0, y0, x1, y1, edge = 'glowD', mid = 'glowL') {
  g.rect(x0 - 1, y0 - 1, x1 + 1, y1 + 1, edge); g.rect(x0, y0, x1, y1, 'glow'); if (x1 - x0 > y1 - y0) { g.rect(x0, y1, x0 + 1, y1, mid); g.rect(x1 - 1, y1, x1, y1, mid) } else { g.rect(x1, y0, x1, y0 + 1, mid); g.rect(x1, y1 - 1, x1, y1, mid) }
}

/** A wooden crate: the inside seen from above (`open` rows), then its slatted front. */
export function crate(g, x0, y0, x1, y1, open = 3, slat = 5, ramp = WOODS) {
  const { rect } = g, f = y0 + open
  rect(x0 - 1, y0 - 1, x1 + 1, y1 + 1, 'out'); rect(x0, y0, x1, f, open ? ramp[4] : ramp[1]); rect(x0, f, x1, y1, ramp[2]); rect(x0, f, x1, f, ramp[0])
  for (let y = f + slat; y < y1 - 1; y += slat) { rect(x0, y, x1, y, ramp[4]); rect(x0, y + 1, x1, y + 1, ramp[1]) }
  for (const x of [x0, x1 - 2]) { rect(x, y0, x + 2, y1, ramp[1]); rect(x, y0, x, y1, ramp[0]); rect(x + 2, f, x + 2, y1, ramp[3]) }
  rect(x0, y1, x1, y1, ramp[3])
}

/** Lettering with a shade under it. */
export const letters = (g, x, y, rows, colour = 'cream', shade = 'signD') => { if (shade) g.art(x + 1, y + 1, rows, { '#': shade }); g.art(x, y, rows, { '#': colour }) }
/** A chip out of a lit stone edge. */
export const chip = (g, x, y, w = 2, ramp = STONES) => { g.rect(x, y, x + w - 1, y, ramp.at(-1)); if (w > 1) g.px(x, y + 1, ramp[4]) }

/** A cloth hanging from a rail, ending in a point `tip` rows below y1. `cloth` = [mid, shade], `trim` = [lit, mid, dark], `edge` = the sewn line. */
export function pennant(g, x0, y0, x1, y1, tip, cloth, trim, edge) {
  const { rect, px } = g, m = (x0 + x1) / 2, end = (x, d = 0) => Math.round(y1 + tip * (1 - Math.abs(x - m) / ((x1 - x0) / 2 + 0.01))) - d
  for (let x = x0 - 1; x <= x1 + 1; x++) rect(x, y0, x, end(Math.max(x0, Math.min(x1, x))) + 1, 'out')
  for (let x = x0; x <= x1; x++) {
    rect(x, y0, x, end(x), x >= x1 - 1 ? cloth[1] : cloth[0]); rect(x, y0 + 4, x, y0 + 6, cloth[1])
    px(x, end(x), trim[2]); if (x > x0 + 1 && x < x1 - 1) px(x, end(x, 3), edge); if (tip > (x1 - x0) / 2 && x > x0 + 1 && x < x1 - 1) px(x, end(x, 4), edge)
  }
  rect(x0 + 2, y0 + 7, x0 + 2, end(x0 + 2, 3), edge); rect(x1 - 2, y0 + 7, x1 - 2, end(x1 - 2, 3), edge)
  rect(x0 - 2, y0 - 1, x1 + 2, y0 + 4, 'out'); rect(x0 - 1, y0, x1 + 1, y0 + 3, trim[1]); rect(x0 - 1, y0, x1 + 1, y0, trim[0]); rect(x0 - 1, y0 + 3, x1 + 1, y0 + 3, trim[2]); for (const x of [x0 + 1, x1 - 2]) rect(x, y0, x + 1, y0 + 3, trim[2])
}

/** A post seen from the front and above: its top, then its front. */
export const post = (g, x0, y0, x1, y1, ramp = WOODS) => { slab(g, x0, y0, x1, y0 + 3, y1, ramp); g.rect(x0 + 2, y0 + 8, x0 + 2, Math.min(y1 - 2, y0 + 15), ramp[3]) }
/** A fence rail between two posts: its lit top edge and its front. */
export const railing = (g, x0, x1, y, h = 5, ramp = WOODS) => { g.rect(x0, y - 1, x1, y + h, 'out'); g.rect(x0, y, x1, y + h - 1, ramp[2]); g.rect(x0, y, x1, y, ramp[0]); g.rect(x0, y + 1, x1, y + 1, ramp[1]); g.rect(x0, y + h - 1, x1, y + h - 1, ramp[3]) }
/** A patch of lawn on the ground. */
export function lawn(g, x0, y0, x1, y1, salt = 1) {
  g.rect(x0, y0, x1, y1, 'leafD')
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const v = blot(x, y, 3, 2, salt); if (v > 0.62) g.px(x, y, 'leaf'); else if (v < 0.2) g.px(x, y, 'leafX') }
  for (let k = 0; k < (x1 - x0) * (y1 - y0) / 26; k++) { const x = x0 + 1 + Math.floor(hash(k, salt, 95) * (x1 - x0 - 3)), y = y0 + 1 + Math.floor(hash(k, salt, 96) * (y1 - y0 - 2)); g.art(x, y, ['l.l', '.l.'], { l: 'leafL' }) }
}
/** A paw print, `k` = its size. */
export function paw(g, cx, cy, k, colour, shade) {
  for (const [d, c] of [[1, shade], [0, colour]]) {
    for (const side of [-1, 1]) g.ellipse(cx + side * 3.8 * k + d, cy + 6.4 * k + d, 4.6 * k, 4.2 * k, c)
    g.ellipse(cx + d, cy + 2.6 * k + d, 6 * k, 6 * k, c)
    for (const [x, y] of [[-11, -2.5], [-4.8, -9.5], [4.8, -9.5], [11, -2.5]]) g.ellipse(cx + x * k + d, cy + y * k + d, 2.9 * k, 3.7 * k, c)
  }
}

/** A round shrub: clumps of leaves in rows from the back to the front, each lit from the upper left, the whole in shade towards the lower right. */
export function shrub(g, cx, cy, rx, ry, salt = 1) {
  const cells = new Map(), clumps = []
  for (let y = cy - ry + 3, k = 0; y <= cy + ry - 2; y += 4.6, k++) {
    const half = Math.max(0, rx * Math.sqrt(Math.max(0.1, 1 - ((y - cy) / ry) ** 2)) - 3), n = Math.max(1, Math.round((half * 2) / 7.5))
    for (let i = 0; i <= n; i++) clumps.push([cx - half + (2 * half * (i + (k % 2 ? 0.5 : 0))) / n + (hash(i, k, salt) - 0.5) * 2.4, y + (hash(i, k, salt + 5) - 0.5) * 2.4, 3.9 + hash(i, k, salt + 9) * 1.5])
  }
  for (const [x0, y0, r] of clumps) {
    if (x0 > cx + rx) continue
    for (let y = Math.floor(y0 - r - 2); y <= y0 + r; y++) for (let x = Math.floor(x0 - r - 2); x <= x0 + r + 2; x++) if (cells.has(`${x},${y}`) && Math.hypot((x - x0) / (r + 1.8), (y - y0) / (r + 1.3)) < 1) cells.set(`${x},${y}`, 'leafD') // the gap behind a clump
    for (let y = Math.floor(y0 - r); y <= y0 + r; y++) for (let x = Math.floor(x0 - r - 1); x <= x0 + r + 1; x++) {
      const dx = (x - x0) / (r + 0.6), dy = (y - y0) / r, d = Math.hypot(dx, dy) + (hash(x, y, salt) - 0.5) * 0.36
      if (d > 1) continue
      const v = dy + dx * 0.5 + (hash(x, y, salt + 1) - 0.5) * 0.75 + (((y - cy) / ry) + ((x - cx) / rx) * 0.4) * 0.35
      cells.set(`${x},${y}`, v > 0.9 ? 'leafX' : v > 0.42 ? 'leafD' : v > -0.22 ? 'leaf' : v > -0.98 ? 'leafL' : 'leafHi')
    }
  }
  const each = (f) => { for (const [key, c] of cells) { const [x, y] = key.split(',').map(Number); f(x, y, c) } }
  each((x, y) => { for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (!cells.has(`${x + a},${y + b}`)) g.px(x + a, y + b, 'leafX') })
  each((x, y, c) => g.px(x, y, c))
}

/** A round fruit in its outline: [colour, shade, light]. */
export function fruit(g, x, y, r, [c, d, h], out = 'out') { g.ellipse(x, y, r + 1, r + 1, out); g.ellipse(x, y, r, r, d); g.ellipse(x - 0.5, y - 0.6, r - 0.7, r - 0.7, c); g.rect(Math.round(x - r * 0.55), Math.round(y - r * 0.6), Math.round(x - r * 0.55) + (r > 3 ? 1 : 0), Math.round(y - r * 0.6), h) }
/** A board with cut upper corners in a frame: `ramp` = the frame's material, `field` = [colour, shade]. */
export function board(g, x0, y0, x1, y1, cut, ramp, field, w = 4) {
  const shape = (d, c) => g.poly([[x0 + cut + d * 0.4, y0 + d], [x1 + 1 - cut - d * 0.4, y0 + d], [x1 + 1 - d, y0 + cut + d * 0.4], [x1 + 1 - d, y1 + 1 - d], [x0 + d, y1 + 1 - d], [x0 + d, y0 + cut + d * 0.4]].map(([x, y]) => [Math.round(x), Math.round(y)]), c)
  shape(-1, 'out'); shape(0, ramp[1]); shape(1, ramp[2]); shape(w - 1, ramp[4]); shape(w, field[0])
  g.rect(x0 + cut, y0, x1 - cut, y0, ramp[0]); g.rect(x0, y0 + cut + 1, x0, y1 - 1, ramp[0]); g.rect(x1, y0 + cut + 1, x1, y1, ramp[3]); g.rect(x0 + 1, y1, x1, y1, ramp[3]); g.rect(x0 + w, y1 - w + 1, x1 - w, y1 - w + 1, ramp[0])
  g.rect(x1 - w, y0 + cut + 3, x1 - w, y1 - w, field[1]); g.rect(x0 + cut + 1, y0 + w, x1 - cut - 1, y0 + w + 1, field[1])
}

/** A creeper: strands of leaves hanging from (x, y), each `[x, y, length]`, thinning out towards their ends. */
export function creeper(g, strands, salt = 1) {
  const tufts = []
  strands.forEach(([x, y, length], k) => { for (let d = 0, i = 0; d <= length; d += 4.5, i++) tufts.push([Math.round(x + (hash(i, k, salt) - 0.5) * 4), Math.round(y + d), d > length * 0.6 ? 2 : hash(i, k, salt + 3) > 0.7 ? 0 : 1]) })
  leaves(g, tufts.sort((a, b) => a[1] - b[1]), salt)
}
