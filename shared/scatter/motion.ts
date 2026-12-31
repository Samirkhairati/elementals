// How plants move (docs/vegetation.md "Wind", "Walking through"): the swing of the wind and the push of whoever walks by. The numbers
// here say when and how hard, once per frame; the shader (shaders.ts) does the same for every plant. `windShift` is that part of
// the shader in TypeScript: the tests hold it to what the styles promise. Pure.

import type { ScatterWind } from './recipe.ts'

const TILE = 32

/** The wind as the shader takes it. */
export interface WindUniforms {
  /** Where the swing is now, 0..1. */
  cycle: number
  /** How far the top goes, as a part of the plant's height. */
  strength: number
  /** Swings later per pixel to the right and down. */
  delayX: number
  delayY: number
  /** How much of a swing a plant's own number (`phase`) makes it later. */
  own: number
}

/**
 * The wind at a time (seconds). `origin`: where the plants' map begins, so a wave rolls on from one connected map into the next.
 */
export function windAt(wind: ScatterWind, seconds: number, origin = { x: 0, y: 0 }): WindUniforms {
  // A wave rolls to the right and a little down, so its fronts do not stand along the grid.
  const delayX = wind.style === 'wave' ? wind.delay / TILE : 0
  const delayY = wind.style === 'rows' ? wind.delay / TILE : wind.style === 'wave' ? (wind.delay * 0.4) / TILE : 0
  const swings = seconds * wind.speed - origin.x * delayX - origin.y * delayY
  return {
    cycle: swings - Math.floor(swings),
    strength: wind.style === 'none' ? 0 : wind.strength,
    delayX,
    delayY,
    own: wind.style === 'random' ? 1 : 0,
  }
}

/** Whether anything of it moves by itself: what does not needs no new picture. */
export const blows = (wind: ScatterWind): boolean => wind.style !== 'none' && wind.strength > 0 && wind.speed > 0

/** How far the top of a plant is to the side, as a part of its height (the shader's `swing`). */
export function windShift(w: WindUniforms, plant: { x: number; y: number; phase: number }): number {
  return w.strength * Math.sin(2 * Math.PI * (w.cycle - plant.x * w.delayX - plant.y * w.delayY - plant.phase * w.own))
}

// ── walking through ─────────────────────────────────────────────────────────────────────────────

/** Where plants are pushed aside: a foot, and how hard (1 = as far as they go; below 0 they swing back past upright). */
export interface Push {
  x: number
  y: number
  amount: number
}

/** The most pushes the shader takes, and how many of them are walkers (the others are where they just were). */
export const PUSHES_MAX = 24
export const WALKERS_MAX = 8
/** A walker leaves a mark after this many pixels, and plants there swing out for this long (seconds). */
const MARK_EVERY = 10
const SWING_OUT = 1.1

/** What is left of a push `age` seconds after the foot went on: back past upright, and to rest. */
export function swingBack(age: number): number {
  if (age >= SWING_OUT) return 0
  return Math.exp(-4 * age) * Math.cos(9 * age) * (1 - age / SWING_OUT)
}

interface Mark {
  x: number
  y: number
  age: number
}

/** The walkers and the marks they leave. One per map; `update` every frame. */
export class Footprints {
  private readonly last = new Map<string | number, { x: number; y: number }>()
  private marks: Mark[] = []
  /** Where somebody stepped in the last update. */
  readonly steps: { x: number; y: number }[] = []

  /** Something still swings or is held down. */
  get active(): boolean {
    return this.marks.length > 0 || this.last.size > 0
  }

  /** The map now begins somewhere else: (dx, dy) of the old one is (0, 0) of the new one. */
  shift(dx: number, dy: number): void {
    for (const p of [...this.last.values(), ...this.marks]) {
      p.x -= dx
      p.y -= dy
    }
  }

  clear(): void {
    this.last.clear()
    this.marks = []
  }

  /** `middle`: where the view is; with too many walkers the nearest ones count. */
  update(walkers: readonly { id: string | number; x: number; y: number }[], middle: { x: number; y: number }, seconds: number): Push[] {
    this.steps.length = 0
    for (const m of this.marks) m.age += seconds
    this.marks = this.marks.filter((m) => m.age < SWING_OUT)
    const far = (p: { x: number; y: number }) => (p.x - middle.x) ** 2 + (p.y - middle.y) ** 2
    const near = walkers.length > WALKERS_MAX ? [...walkers].sort((a, b) => far(a) - far(b)).slice(0, WALKERS_MAX) : walkers
    const here = new Set<string | number>()
    for (const w of near) {
      here.add(w.id)
      const at = this.last.get(w.id)
      if (!at) this.last.set(w.id, { x: w.x, y: w.y })
      else {
        const way = Math.hypot(w.x - at.x, w.y - at.y)
        if (way < MARK_EVERY) continue
        // (a jump, a warp: nobody walked there)
        if (way < MARK_EVERY * 8) {
          this.marks.push({ x: at.x, y: at.y, age: 0 })
          this.steps.push({ x: w.x, y: w.y })
        }
        at.x = w.x
        at.y = w.y
      }
    }
    for (const [id, at] of this.last) {
      if (here.has(id)) continue
      this.marks.push({ x: at.x, y: at.y, age: 0 })
      this.last.delete(id)
    }
    const room = PUSHES_MAX - near.length
    if (this.marks.length > room) this.marks = this.marks.slice(this.marks.length - room)
    return [...near.map((w) => ({ x: w.x, y: w.y, amount: 1 })), ...this.marks.map((m) => ({ x: m.x, y: m.y, amount: swingBack(m.age) }))]
  }
}
