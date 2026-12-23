// A clock autoload (list it in project/autoloads.json as "clock"): counts in-game minutes while the game runs (not during
// cutscenes) and moves the sun, so shadows follow the time. Other scripts ask `this.game.autoload('clock').time()`, graphs use Call Script with the autoload "clock".
import { defineScript, prop } from 'elementals'

export default defineScript({
  props: {
    msPerMinute: prop.number(1000, { info: 'Real milliseconds that make one in-game minute.', min: 1 }),
    startHour: prop.number(8, { info: 'The hour the game starts at.', min: 0, max: 23, step: 1 }),
  },
  state: () => ({ minutes: 0, carry: 0, started: false }),

  enterTree() {
    if (!this.state.started) {
      this.state.started = true
      this.state.minutes = this.props.startHour * 60
    }
    this.moveSun()
  },

  process(dt) {
    this.state.carry += dt
    const whole = Math.floor(this.state.carry / this.props.msPerMinute)
    if (whole > 0) {
      this.state.carry -= whole * this.props.msPerMinute
      this.state.minutes += whole
    }
    this.moveSun()
  },

  methods: {
    /** The sun stands where the clock says (between two minutes too, so shadows glide). */
    moveSun(): void {
      this.game.sun.hour = (this.state.minutes + this.state.carry / this.props.msPerMinute) / 60
    },
    /** The time of day as HH:MM. */
    time(): string {
      const day = ((this.state.minutes % 1440) + 1440) % 1440
      return `${String(Math.floor(day / 60)).padStart(2, '0')}:${String(day % 60).padStart(2, '0')}`
    },
    /** In-game minutes since the first midnight. */
    minutes(): number {
      return this.state.minutes
    },
    /** Sets the time of day. */
    set(hour: number, minute = 0): void {
      this.state.minutes = Math.floor(this.state.minutes / 1440) * 1440 + Math.max(0, Math.min(23, hour)) * 60 + Math.max(0, Math.min(59, minute))
      this.moveSun()
    },
  },
})
