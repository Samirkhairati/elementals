// What the street houses have in common: machines and tanks on the roofs, windows, balconies, pots, shutters, stairs.
// They stand on the shared kit (../poke/kit.mjs) and keep its one view: from the front and above, light from the upper left.
import { hash } from '../pixelPicture.mjs'
import { METALS, RAMPS, SANDS, TONE, WOODS, bend, castOnDeck, chip, collar, crack, fray, glazing, mast, moss, rust, shadow, slab, stain, tone, upright, wear } from '../poke/kit.mjs'

export const IRON = ['metL', 'met', 'metD', 'metX', 'out2']
const DARK = ['paneHi', 'pane', 'paneD', 'paneX']

/** A plain wall: its left edge lit, its right one shaded, the shade of what is above it on its top rows. */
export function wall(g, x0, y0, x1, y1, ramp = SANDS, shade = 4) {
  g.rect(x0 - 1, y0 - 1, x1 + 1, y1 + 1, 'out'); g.rect(x0, y0, x1, y1, ramp[2]); g.rect(x0, y0, x0, y1, ramp[0]); g.rect(x0 + 1, y0, x0 + 1, y1, ramp[1]); g.rect(x1, y0, x1, y1, ramp[3])
  if (shade) { shadow(g, x0, x1, y0, shade, 2); shadow(g, x0, x1, y0 + shade, 2) }
}
/** The front of a roof wall, under its cap. */
export function brow(g, x0, y0, x1, y1, ramp = SANDS) { wall(g, x0, y0, x1, y1, ramp, 0); g.rect(x0, y0, x1, y0, ramp[1]); g.rect(x0, y1 - 1, x1, y1, ramp[3]) }
/** An upright strip standing a little out of a wall. */
export const pillar = (g, x0, y0, x1, y1, ramp = SANDS) => { g.rect(x0 - 1, y0, x1 + 1, y1 + 1, 'out'); g.rect(x0, y0, x1, y1, ramp[2]); g.rect(x0, y0, x0 + 1, y1, ramp[1]); g.rect(x0, y0, x0, y1, ramp[0]); g.rect(x1, y0, x1, y1, ramp[3]) }

/** A pipe beside a house: out of the wall at y0, down at x, back into the wall (at column `wx`) at y1. */
export function riser(g, wx, x, y0, y1, r = 3) {
  const s = Math.sign(wx - x) * 3
  bend(g, [[wx, y0], [x + s, y0], [x, y0 + 3], [x, y1 - 3], [x + s, y1], [wx, y1]], r)
  if (y1 - y0 > 30) for (const y of [y0 + 11, y1 - 13]) collar(g, x - 3, y, x + 3)
}

/** An air-conditioning unit with a round fan: top y0..y0 + top, front down to y1, `foot` rows of feet under it. */
export function fanUnit(g, x0, y0, x1, y1, { top = 4, foot = 0, ramp = SANDS } = {}) {
  const { rect, px } = g
  if (foot) for (const x of [x0 + 2, x1 - 6]) { rect(x - 1, y1, x + 5, y1 + foot + 1, 'out'); rect(x, y1 + 1, x + 4, y1 + foot, 'metD'); rect(x, y1 + 1, x, y1 + foot, 'metL') }
  slab(g, x0, y0, x1, y0 + top, y1, ramp)
  const h = y1 - y0 - top - 1, r = Math.min(h / 2 - 1, (x1 - x0) * 0.3), cx = Math.round(x0 + 2.5 + r), cy = Math.round(y0 + top + 1 + h / 2)
  for (let y = Math.floor(cy - r - 1); y <= cy + r + 1; y++) for (let x = Math.floor(cx - r - 1); x <= cx + r + 1; x++) {
    const d = Math.hypot(x - cx, y - cy)
    if (d > r + 0.4) continue
    const turn = (((Math.atan2(y - cy, x - cx) + d * 0.16) / (Math.PI / 2)) % 1 + 1) % 1
    px(x, y, d > r - 0.7 ? 'out' : d < 1.2 ? 'metHi' : turn < 0.5 ? 'metD' : 'metX')
  }
  const a = cx + Math.round(r) + 3, b = x1 - 2
  if (b - a > 2) for (const [k, y] of [y0 + top + 3, cy, y1 - 3].entries()) { rect(a, y, b, y + (k === 1 && h > 13 ? 1 : 0), ramp[4]); rect(a, y + 1 + (k === 1 && h > 13 ? 1 : 0), b, y + 1 + (k === 1 && h > 13 ? 1 : 0), ramp[1]); if (b - a > 5) rect(a + Math.floor((b - a) / 2), y, a + Math.floor((b - a) / 2), y, ramp[2]) }
}
/** A metal cupboard: a slot near its top, rivets, two feet. */
export function cabinet(g, x0, y0, x1, yTop, y1, ramp = METALS, foot = 2) {
  const { rect, px } = g
  for (const x of [x0 + 2, x1 - 5]) { rect(x - 1, y1, x + 4, y1 + foot + 1, 'out'); rect(x, y1 + 1, x + 3, y1 + foot, 'metD') }
  slab(g, x0, y0, x1, yTop, y1, ramp); rect(x0 + 4, yTop + 4, x1 - 4, yTop + 5, ramp[4]); rect(x0 + 4, yTop + 6, x1 - 4, yTop + 6, ramp[1]); rect(x0 + Math.round((x1 - x0) * 0.6), yTop + 4, x0 + Math.round((x1 - x0) * 0.6) + 1, yTop + 5, ramp[2])
  for (const [x, y] of [[x0 + 2, y1 - 2], [x1 - 2, y1 - 2], [x0 + 2, y0 + 2], [x1 - 2, y0 + 2]]) px(x, y, ramp[3])
}
/** A mast with a pair of aerials on two cross arms. */
export function aerials(g, x, top, foot, spread = 7) {
  const { rect } = g
  mast(g, x, top, foot, { lamp: top + 3 })
  for (const y of [top + 11, top + 19]) { rect(x - spread, y - 1, x + spread, y + 2, 'out'); rect(x - spread, y, x + spread, y + 1, 'met'); rect(x - spread, y, x + spread, y, 'metL') }
  rect(x - 2, top + 9, x + 2, top + 22, 'out'); rect(x - 1, top + 9, x + 1, top + 22, 'met'); rect(x - 1, top + 9, x - 1, top + 22, 'metL'); rect(x + 1, top + 9, x + 1, top + 22, 'metD')
  for (const a of [x - spread, x + spread]) { rect(a - 2, top + 6, a + 2, top + 25, 'out'); rect(a - 1, top + 7, a + 1, top + 24, 'metL'); rect(a - 1, top + 7, a - 1, top + 24, 'metHi'); rect(a + 1, top + 7, a + 1, top + 24, 'metD') }
}

/** A wooden water tank on a braced stand: the barrel's rim at `top`, its foot at `base`, the stand's feet at `foot`. */
export function waterTank(g, cx, rx, top, base, foot) {
  const { rect, px, ellipse, line } = g, ry = rx * 0.38, a = cx - rx - 1, b = cx + rx + 1
  castOnDeck(g, a + 4, foot - 9, b + 8, foot + 1)
  // the back legs, the braces, the front legs
  for (const x of [a + 5, b - 7]) { rect(x - 1, base, x + 2, foot - 7, 'out'); rect(x, base, x + 1, foot - 8, 'woodX') }
  for (const [p, q] of [[a + 2, b - 2], [b - 2, a + 2]]) for (const [d, c] of [[-1, 'out'], [2, 'out'], [0, 'woodD'], [1, p < q ? 'wood' : 'woodD']]) line(p, base + 6 + d, q, foot - 4 + d, c)
  rect(a + 3, foot - 6, b - 3, foot - 3, 'out'); rect(a + 3, foot - 5, b - 3, foot - 4, 'woodD')
  for (const x of [a, b - 3]) { rect(x - 1, base, x + 4, foot + 1, 'out'); rect(x, base, x + 3, foot, 'wood'); rect(x, base, x, foot, 'woodL'); rect(x + 3, base, x + 3, foot, 'woodD') }
  // the platform, seen from above, then the barrel on it
  slab(g, a - 2, base - 4, b + 2, base + 3, base + 7, WOODS); for (let x = a + 5; x < b; x += 8) rect(x, base - 4, x, base + 3, 'woodD')
  const bow = (x, r = rx) => r * 0.38 * Math.sqrt(Math.max(0, 1 - ((x - cx) / r) ** 2))
  ellipse(cx, base - 2, rx + 1.2, ry + 1.2, 'out'); rect(cx - rx - 1, top, cx + rx + 1, base - 2, 'out'); ellipse(cx, top, rx + 1.2, ry + 1.2, 'out')
  const shade = (u) => (u < -0.88 ? 'wood' : u < -0.62 ? 'woodL' : u < -0.28 ? 'woodHi' : u < 0.2 ? 'woodL' : u < 0.6 ? 'wood' : u < 0.88 ? 'woodD' : 'woodX')
  for (let x = cx - rx; x <= cx + rx; x++) {
    const low = Math.round(bow(x)), c = shade((x - cx) / rx)
    rect(x, top, x, base - 2 + low, c)
    if ((x - cx + 60) % 6 === 0) for (let y = top; y < base - 2 + low; y++) if (hash(x, y >> 1, 3) > 0.25) tone(g, x, y, 1)
    for (const t of [0.16, 0.5, 0.86]) { const y = Math.round(top + (base - 4 - top) * t) + low; px(x, y, 'woodX'); px(x, y + 1, (x - cx) / rx < 0.2 ? 'woodHi' : 'wood') }
  }
  ellipse(cx, top, rx, ry, 'woodL'); ellipse(cx + 1, top + 0.8, rx - 2, ry - 1.5, 'wood'); ellipse(cx, top - 0.3, rx - 3, ry - 2, 'woodL'); for (let x = cx - rx + 1; x < cx + rx; x++) px(x, Math.round(top + bow(x)), x < cx + rx * 0.3 ? 'woodHi' : 'woodL')
  // its lid
  const r = Math.round(rx * 0.5); ellipse(cx, top - 1, r + 1.2, r * 0.38 + 1.2, 'out'); rect(cx - r - 1, top - 7, cx + r + 1, top - 1, 'out'); ellipse(cx, top - 7, r + 1.2, r * 0.38 + 1.2, 'out')
  for (let x = cx - r; x <= cx + r; x++) rect(x, top - 7, x, Math.round(top - 1 + bow(x, r)), shade((x - cx) / r))
  ellipse(cx, top - 7, r, r * 0.38, 'woodHi'); ellipse(cx + 1, top - 6.6, r - 1.6, r * 0.38 - 0.9, 'woodL')
}

/** A window in a frame of the material `ramp`, `w` thick; its posts and bars are of the same. */
export function casement(g, x0, y0, x1, y1, { posts = [], bars = [], ramp = WOODS, w = 2, tones = DARK, shine = true } = {}) {
  const { rect, px } = g
  rect(x0 - w - 2, y0 - w - 2, x1 + w + 2, y1 + w + 2, 'out'); rect(x0 - w - 1, y0 - w - 1, x1 + w + 1, y1 + w + 1, ramp[2]); rect(x0 - w - 1, y0 - w - 1, x1 + w + 1, y0 - w - 1, ramp[1]); rect(x0 - w - 1, y0 - w - 1, x0 - w - 1, y1 + w + 1, ramp[1]); rect(x1 + w + 1, y0 - w, x1 + w + 1, y1 + w + 1, ramp[3]); rect(x0 - w, y1 + w + 1, x1 + w + 1, y1 + w + 1, ramp[3])
  glazing(g, x0, y0, x1, y1, { tones })
  const cuts = [x0 - 3, ...posts, x1 + 1]
  if (shine) for (let k = 0; k + 1 < cuts.length; k++) { // light falling across each pane
    const a = cuts[k] + 3, b = cuts[k + 1] - 1, n = b - a + 1
    if (n < 5) continue
    for (let x = a; x <= b; x++) { const y = y0 + Math.round((y1 - y0) * (0.72 - 0.1 * (k % 2))) - (x - a), t = Math.min(5, Math.max(2, n / 4)); for (let i = 0; i < t; i++) if (y + i > y0 + 3 && y + i < y1) px(x, y + i, tones[0]); if (y + t + 2 < y1 && y + t + 2 > y0 + 4) px(x, Math.round(y + t + 2), tones[0]) }
  }
  for (const y of bars) { rect(x0, y - 1, x1, y + 2, 'out'); rect(x0, y, x1, y + 1, ramp[2]); rect(x0, y, x1, y, ramp[1]) }
  for (const x of posts) { rect(x - 1, y0, x + 3, y1, 'out'); rect(x, y0, x + 2, y1, ramp[2]); rect(x, y0, x, y1, ramp[1]); rect(x + 2, y0, x + 2, y1, ramp[3]) }
}
/** Wooden doors with glass above and boards below; `leaves` = 1 or 2, `split` = the row between glass and boards. */
export function woodDoors(g, x0, y0, x1, y1, split, leaves = 2, ramp = ['woodL', 'wood', 'woodD', 'woodX']) {
  const { rect } = g, m = Math.floor((x0 + x1) / 2)
  rect(x0, y0, x1, y1, 'out')
  for (const [a, b] of leaves === 2 ? [[x0 + 2, m - 1], [m + 1, x1 - 2]] : [[x0 + 2, x1 - 2]]) {
    rect(a, y0 + 1, b, y1 - 1, ramp[2]); rect(a, y0 + 1, a, y1 - 1, ramp[1]); rect(b, y0 + 1, b, y1 - 1, ramp[3])
    rect(a + 2, y0 + 2, b - 2, split - 2, 'out'); rect(a + 3, y0 + 3, b - 3, split - 3, 'glassX'); rect(a + 3, y0 + 3, b - 3, y0 + 5, 'tealX'); for (let i = 0; i < Math.min(b - a - 7, split - y0 - 9); i++) { g.px(b - 4 - i, y0 + 7 + i, 'glassD'); g.px(b - 5 - i, y0 + 7 + i, 'glassD') }
    rect(a, split, b, split + 1, ramp[1]); rect(a, split, b, split, ramp[0])
    rect(a + 3, split + 4, b - 3, y1 - 4, ramp[3]); rect(a + 4, split + 5, b - 3, y1 - 4, ramp[2]); for (let x = a + 7; x < b - 3; x += 4) rect(x, split + 5, x, y1 - 5, ramp[3]); rect(a + 3, y1 - 3, b - 3, y1 - 3, ramp[1])
  }
  for (const x of leaves === 2 ? [m - 4, m + 3] : [x1 - 5]) { rect(x - 1, split - 3, x + 2, split + 5, 'out'); rect(x, split - 2, x + 1, split + 4, 'glowL'); rect(x, split + 3, x + 1, split + 4, 'glowD'); g.px(x, split - 2, 'glow') }
}
/** A roller shutter. */
export function shutter(g, x0, y0, x1, y1, ramp = RAMPS.blue, slat = 5) {
  const { rect } = g
  rect(x0 - 1, y0 - 1, x1 + 1, y1 + 1, 'out'); rect(x0, y0, x1, y1, ramp[3])
  for (let y = y0; y <= y1; y += slat) { const e = Math.min(y1, y + slat - 1); rect(x0 + 2, y, x1 - 2, y, ramp[1]); rect(x0 + 2, y + 1, x1 - 2, Math.max(y, e - 2), ramp[2]); rect(x0 + 2, e, x1 - 2, e, ramp[4]); for (let x = x0 + 2; x <= x1 - 2; x++) if (hash(x >> 2, y, 7) > 0.86) g.px(x, y, ramp[2]) }
  rect(x0, y0, x0 + 1, y1, ramp[4]); rect(x1 - 1, y0, x1, y1, ramp[4]); shadow(g, x0, x1, y0, 5, 1); rect(x0 + 2, y1 - 1, x1 - 2, y1, ramp[4])
}
/** An iron railing: hand rail at y, bars down to `foot`. */
export function balustrade(g, x0, x1, y, foot, step = 8) {
  const { rect } = g
  for (let x = x0; x <= x1 - 1; x += step) { rect(x - 1, y, x + 2, foot, 'out'); rect(x, y, x + 1, foot, 'metD'); rect(x, y, x, foot, 'met') }
  rect(x1 - 2, y, x1 + 1, foot, 'out'); rect(x1 - 1, y, x1, foot, 'metD'); rect(x0 - 1, y - 1, x1 + 1, y + 3, 'out'); rect(x0, y, x1, y + 2, 'met'); rect(x0, y, x1, y, 'metHi'); rect(x0, y + 2, x1, y + 2, 'metD')
}
/** A closed crate with braces across its front. */
export function box(g, x0, y0, x1, y1, top = 4) {
  const { rect, line, clipped } = g, a = x0 + 3, b = x1 - 3, c = y0 + top + 3, d = y1 - 3
  slab(g, x0, y0, x1, y0 + top, y1, WOODS); rect(a, c, b, d, 'woodX'); rect(a + 1, c + 1, b, d, 'woodD')
  clipped((x, y) => x > a && x <= b && y > c && y <= d, () => { line(b, c, a, d, 'woodX', 4); line(a, c, b, d, 'woodX', 4); line(b, c, a, d, 'wood', 2); line(a, c, b, d, 'woodL', 2) })
  for (const [x, y] of [[x0 + 1, y0 + top + 3], [x1 - 1, y0 + top + 3], [x0 + 1, y1 - 2], [x1 - 1, y1 - 2]]) g.px(x, y, 'woodX')
}
// A leaf's pixels, by where it points; mirrored for the right. h lit, m middle, l shade.
const LEAF = { up: ['.h.', 'hm.', 'hml', '.ml'], out: ['hh..', 'hmm.', '.mmm', '..ll'], side: ['.hhh', 'hmmm', '.ll.'], down: ['hh.', 'hml', 'hml', '.m.'] }
const FERN = [['fernHi', 'fernHi', 'fernL'], ['fernHi', 'fernL', 'fern'], ['fernL', 'fernL', 'fern'], ['fernL', 'fern', 'fernD'], ['fern', 'fernD', 'fernX'], ['fernD', 'fernD', 'fernX']]
function leaf(g, x, y, kind, flip, [h, m, l]) {
  const rows = LEAF[kind], w = rows[0].length, at = { h, m, l }
  rows.forEach((row, j) => [...row].forEach((c, i) => { if (c !== '.') g.px(x + (flip ? w - 1 - i : i) - (w >> 1), y + j - 2, at[c]) }))
}
const HALO = [[-1, 0], [1, 0], [0, -1], [0, 1]]
/** A leafy bush: leaves over a dark heart, pointing up and away from its middle, the lit ones on top and to the left. */
export function bush(g, cx, cy, rx, ry, salt = 1) {
  const all = []
  for (let y = -ry; y <= ry; y += 3) for (let x = -rx + ((y + ry) % 2 ? 2 : 0); x <= rx; x += 3) {
    const p = hash(x, y, salt), jx = x + Math.floor(p * 3) - 1, jy = y + Math.floor(hash(x, y, salt + 9) * 3) - 1
    if (Math.hypot(jx / rx, jy / ry) > 0.94 + hash(x, y, salt + 5) * 0.16) continue
    const side = Math.abs(jx) / rx, kind = side < 0.3 || (p > 0.7 && jy < 0) ? (jy > ry * 0.6 ? 'down' : 'up') : jy < ry * 0.35 ? 'out' : 'side'
    all.push([cx + jx, cy + jy, kind, jx > 0 !== p > 0.86, (jy / ry) * 1.7 + (jx / rx) * 0.5 + (hash(x, y, salt + 2) - 0.5) * 1.5])
  }
  for (const [x, y, k, f] of all) for (const [i, j] of HALO) leaf(g, x + i, y + j, k, f, ['out', 'out', 'out'])
  for (let y = -ry; y <= ry; y++) for (let x = -rx; x <= rx; x++) if (Math.hypot(x / rx, y / ry) < 0.9) g.px(cx + x, cy + y, y > ry * 0.3 ? 'fernX' : 'fernD')
  for (const [x, y, k, f, l] of all) leaf(g, x, y, k, f, FERN[l < -1.5 ? 0 : l < -0.7 ? 1 : l < 0.1 ? 2 : l < 0.8 ? 3 : l < 1.5 ? 4 : 5])
}
/** Shoots hanging down from (x, y), leaves on both sides, thinner towards the tip. */
export function vines(g, shoots, salt = 1) {
  const all = []
  for (const [x, y, n] of shoots) for (let i = 0, k = 0; i <= n; i += 2 + Math.floor(hash(x, i, salt) * 2.4), k++) {
    const sway = Math.round(Math.sin(i / 6 + x) * 1.5), t = i / n, p = hash(x, i, salt + 4), s = k % 2 ? 1 : -1
    all.push([x + sway + s * (t < 0.6 ? 2 : 1), y + i, p > 0.6 || i > n - 4 ? 'down' : p > 0.3 ? 'side' : 'out', s > 0, t])
    if (t < 0.45 && p > 0.35) all.push([x + sway - s * 2, y + i + 1, p > 0.7 ? 'out' : 'down', s < 0, t])
    g.rect(x + sway, y + i, x + sway, y + i + 3, 'fernD')
  }
  for (const [x, y, k, f] of all) for (const [i, j] of HALO) leaf(g, x + i, y + j, k, f, ['fernX', 'fernX', 'fernX'])
  for (const [x, y, k, f, t] of all) leaf(g, x, y, k, f, FERN[1 + (t > 0.5 ? 1 : 0) + (hash(x, y, salt) > 0.6 ? 1 : 0)])
}
/** A plant in a pot: the pot's rim at y0, its foot at y1, `w` its half width; the plant `rx` by `ry` over it. */
export function potted(g, cx, y0, y1, w, rx, ry, ramp = WOODS, salt = 1) {
  const { rect } = g
  for (let y = y0; y <= y1 + 1; y++) { const i = Math.round(((y - y0) / (y1 - y0)) * w * 0.28); rect(cx - w + i - 1, y, cx + w - i + 1, y, 'out'); if (y > y1) break; rect(cx - w + i, y, cx + w - i, y, ramp[2]); rect(cx - w + i, y, cx - w + i + 1, y, ramp[1]); rect(cx + w - i - 1, y, cx + w - i, y, ramp[3]) }
  rect(cx - w - 1, y0 - 4, cx + w + 1, y0 + 3, 'out'); rect(cx - w, y0 - 3, cx + w, y0 - 1, 'woodX'); rect(cx - w, y0, cx + w, y0 + 2, ramp[1]); rect(cx - w, y0, cx + w, y0, ramp[0]); rect(cx - w, y0 + 2, cx + w, y0 + 2, ramp[3])
  rect(cx - 1, y0 - ry, cx + 1, y0 - 2, 'woodD'); bush(g, cx, y0 - Math.round(ry * 0.95), rx, ry, salt)
}
/** Cloths hanging side by side from a rod: `cuts` = where one ends and the next begins. `cloth` = [lit, middle, shade]. */
export function curtain(g, x0, y0, x1, y1, cuts, cloth) {
  const { rect } = g, [hi, mid, dark] = cloth
  rect(x0 - 1, y0 - 3, x1 + 1, y1 + 1, 'out'); rect(x0 - 1, y0 - 3, x1 + 1, y0 - 1, 'woodX'); rect(x0 - 1, y0 - 3, x1 + 1, y0 - 3, 'woodD')
  const at = [x0, ...cuts, x1 + 1]
  for (let k = 0; k + 1 < at.length; k++) {
    const a = at[k], b = at[k + 1] - 1 - (k + 2 < at.length ? 1 : 0)
    rect(a, y0, b, y1, mid); rect(a, y0, b, y0 + 1, dark); fray(g, a, b, y0 + 2, dark); rect(a, y0 + 2, a, y1, hi); rect(b, y0, b, y1, dark); rect(a, y1, b, y1, dark)
    for (const x of [a + 2, b - 3]) { rect(x, y0 - 3, x + 1, y0, mid) }
  }
}
/** The square sign on its corner, with a star in it. */
export function diamond(g, cx, cy, rx, ry, colour, shade) {
  for (const [d, c] of shade ? [[1, shade], [0, colour]] : [[0, colour]]) for (let y = -ry; y <= ry; y++) for (let x = -rx; x <= rx; x++) {
    const q = Math.abs(x) / rx + Math.abs(y) / ry
    if ((q <= 1.02 && q > 0.76) || (Math.abs(x) <= rx * 0.32 && Math.abs(y) <= ry * 0.12) || (Math.abs(y) <= ry * 0.32 && Math.abs(x) <= rx * 0.12) || q < 0.26) g.px(cx + x + d, cy + y + d, c)
  }
}
/** A long cloth on a wooden pole, frayed along its lower edge. */
export function rag(g, x0, y0, x1, y1, [hi, mid, dark]) {
  const { rect, px } = g
  for (let x = x0; x <= x1; x++) { const e = y1 - Math.floor(hash(x >> 1, y1, 5) * 4); rect(x - 1, y0, x + 1, e + 1, 'out') }
  for (let x = x0; x <= x1; x++) { const e = y1 - Math.floor(hash(x >> 1, y1, 5) * 4); rect(x, y0, x, e, x > x1 - 2 ? dark : mid); rect(x, y0 + 4, x, y0 + 5 + Math.floor(hash(x >> 1, 3, 5) * 3), dark); px(x, e, dark) }
  rect(x0, y0 + 6, x0, y1 - 5, hi)
  rect(x0 - 5, y0 - 1, x1 + 5, y0 + 3, 'out'); rect(x0 - 4, y0, x1 + 4, y0 + 2, 'wood'); rect(x0 - 4, y0, x1 + 4, y0, 'woodHi'); rect(x0 - 4, y0 + 2, x1 + 4, y0 + 2, 'woodD')
  for (const x of [x0 + 1, x1 - 4]) { rect(x - 1, y0 - 2, x + 4, y0 + 4, 'out'); rect(x, y0 - 1, x + 3, y0 + 5, mid); rect(x, y0 - 1, x + 3, y0 - 1, hi); rect(x + 3, y0, x + 3, y0 + 4, dark) }
}
/** A red paper lantern. */
export function paperLantern(g, cx, cy, rx = 5, ry = 7) {
  const { rect, ellipse } = g
  rect(cx - 2, cy - ry - 3, cx + 2, cy + ry + 2, 'out'); rect(cx - 1, cy - ry - 2, cx + 1, cy - ry - 1, 'woodD'); rect(cx - 1, cy + ry + 1, cx + 1, cy + ry + 1, 'woodD')
  ellipse(cx, cy, rx + 1, ry + 1, 'out'); ellipse(cx, cy, rx, ry, 'cherryD'); ellipse(cx - 0.4, cy, rx - 1, ry - 0.7, 'cherry'); ellipse(cx - 0.4, cy + 1, rx - 1.8, ry - 2.4, 'flameL'); ellipse(cx - 0.4, cy + 1.6, rx - 2.8, ry - 4, 'glowL'); rect(cx - 1, cy + 1, cx, cy + 2, 'glow')
  for (let y = cy - ry + 3; y < cy + ry - 1; y += 4) for (let x = cx - rx; x <= cx + rx; x++) if (['cherry', 'cherryD'].includes(g.at(x, y))) g.px(x, y, 'cherryD')
}
/** A flight of iron stairs running along a wall from the floor at (x0, y0) to the one at (x1, y1), with its railing. `deep` = how much of the treads we see. */
export function flight(g, x0, y0, x1, y1, { deep = 5, step = 5, high = 21 } = {}) {
  const { rect, px } = g, n = Math.round(Math.abs(x1 - x0) / step), s = Math.sign(x1 - x0), at = (i) => y0 + Math.round(((y1 - y0) * (i + 0.5)) / Math.abs(x1 - x0))
  const tread = (i) => Math.round(y0 + ((y1 - y0) * (Math.min(n - 1, Math.floor(i / step)) + (y1 > y0 ? 1 : 0))) / n)
  for (let i = -1; i <= Math.abs(x1 - x0) + 1; i++) rect(x0 + s * i, Math.min(tread(Math.max(0, i)) - deep - 1, at(i) - 4), x0 + s * i, at(i) + 9, 'out')
  for (let i = 0; i <= Math.abs(x1 - x0); i++) {
    const x = x0 + s * i, t = tread(i)
    rect(x, t - deep, x, t - 1, 'met'); px(x, t - deep, 'metX'); px(x, t - 1, 'metHi'); if (i % step === 0) rect(x, t - deep, x, t, 'metX')
    rect(x, t, x, at(i) + 8, 'metD'); px(x, Math.max(t, at(i) + 1), 'met'); px(x, at(i) + 8, 'metX')
  }
  for (let i = 3; i < Math.abs(x1 - x0) - 1; i += 7) { const x = x0 + s * i; rect(x - 1, at(i) - high, x + 2, at(i) - 1, 'out'); rect(x, at(i) - high, x + 1, at(i) - 1, 'metD'); rect(x, at(i) - high, x, at(i) - 1, 'met') }
  for (let i = -1; i <= Math.abs(x1 - x0) + 1; i++) rect(x0 + s * i, at(i) - high - 1, x0 + s * i, at(i) - high + 3, 'out')
  for (let i = 0; i <= Math.abs(x1 - x0); i++) { const x = x0 + s * i, y = at(i) - high; px(x, y, 'metHi'); px(x, y + 1, 'met'); px(x, y + 2, 'metD') }
}
/** An iron landing: its floor, then its edge. */
export const landing = (g, x0, x1, y, deep = 5, thick = 8) => { slab(g, x0, y - deep, x1, y - 1, y + thick, ['metL', 'met', 'metD', 'metX', 'out2']) }

/** The years: blotches everywhere, dirt under ledges, chips out of lit edges, rust on metal, moss at the foot (columns `green`, row `ground`). */
export function age(g, salt, { green = [], ground = 0, cracks = [] } = {}) {
  const X0 = -g.ox, Y0 = -g.oy, X1 = g.width - g.ox - 1, Y1 = g.height - g.oy - 1, of = (x, y) => TONE.get(g.at(x, y)) ?? ['', 9]
  wear(g, X0, Y0, X1, Y1)
  const masonry = (k) => k === 'stone' || k === 'sand', dirty = (k) => masonry(k) || k === 'wood' || k === 'teal'
  for (let y = Y0 + 1; y < Y1; y++) for (let x = X0; x < X1; x += 3) {
    const [k, i] = of(x, y), p = hash(x, y, salt)
    if (dirty(k) && i >= 2 && g.at(x, y - 1) === 'out' && p > 0.86) stain(g, x, y, 2 + Math.floor(p * 97) % 3, 6 + Math.floor(p * 991) % 10)
    if (masonry(k) && i === 0 && of(x + 1, y)[1] === 0 && of(x + 2, y)[1] === 0 && of(x, y + 2)[0] === k && p < 0.035) chip(g, x, y, 1 + Math.floor(p * 900) % 3, RAMPS[k])
    if (k === 'metal' && (i === 1 || i === 2) && p > 0.991) rust(g, x, y, 4 + Math.floor(p * 9999) % 6)
  }
  for (const [x, y] of cracks) crack(g, [[x, y], [x - 2, y + 4], [x, y + 8], [x - 1, y + 11]])
  for (const x of green) moss(g, x, ground - 2, hash(x, 1, salt) > 0.5 ? ['..m..', '.mlm.', 'mllhl'] : ['.m..', 'mlmm', 'lhll'])
}

