// A bell that rings (Script Lab 2, signals with data): each ring sends `rang` with how many times it rang, who rang it and a
// message. The lamp beside it listens with an On Signal node and takes its values from the signal's data (no script of its own).
import { defineScript } from 'elementals'

export default defineScript({
  signals: { rang: { count: 'number', who: 'text', message: 'text' } },
  state: () => ({ count: 0 }),
  persist: true,

  methods: {
    /** Rings once: `rang` goes out with the count so far. Returns the count. */
    ring(): number {
      this.state.count++
      const count = this.state.count
      this.node.emit('rang', { count, who: 'Bell', message: `The bell has rung ${count} time${count === 1 ? '' : 's'}.` })
      return count
    },
  },
})
