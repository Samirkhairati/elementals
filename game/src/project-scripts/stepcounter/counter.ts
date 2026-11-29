// The Step counter pack's autoload ("steps"): counts the tiles the player walks onto and turns the pack's switch on at its
// goal. Graphs ask it with Call Script (autoload "steps", method count); saved games keep the count.
import { defineScript } from 'elementals'
import type StepCounter from './pack.ts'

export default defineScript({
  persist: true,
  state: () => ({ steps: 0, col: null as number | null, row: null as number | null, reached: false }),

  process() {
    const tile = this.game.player?.tile
    if (!tile) return
    if (this.state.col !== null && (tile.col !== this.state.col || tile.row !== this.state.row)) this.step()
    this.state.col = tile.col
    this.state.row = tile.row
  },

  methods: {
    /** The steps walked so far. */
    count(): number {
      return this.state.steps
    },
    /** How many steps are left to the goal (0 once it is reached). */
    left(): number {
      const goal = this.game.pack<typeof StepCounter>('stepcounter')?.settings.goal ?? 0
      return Math.max(0, goal - this.state.steps)
    },
    /** Starts counting again (the switch stays as it is). */
    reset(): void {
      this.state.steps = 0
      this.state.reached = false
    },
    step(): void {
      this.state.steps++
      const pack = this.game.pack<typeof StepCounter>('stepcounter')
      if (!pack || this.state.reached || this.state.steps < pack.settings.goal) return
      this.state.reached = true
      this.game.vars[pack.settings.switchId] = true
      this.game.log(`goal of ${pack.settings.goal} steps reached`)
    },
  },
})
