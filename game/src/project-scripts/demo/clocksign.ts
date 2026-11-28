// A sign that tells the time of the clock autoload (project/autoloads.json lists "clock"): the graph node "Clock sign: read the
// time" asks `this.game.autoload('clock').time()` and says it. Put it on the sign, then use the node in its On Interact.
import { defineScript, prop } from 'elementals'

export default defineScript({
  props: {
    clock: prop.text('clock', { info: 'The name of the autoload that keeps the time (see the Scripts page).' }),
  },

  methods: {
    /** The time of day as HH:MM, or '' when the autoload is not there. */
    now(): string {
      const handle = this.game.autoload(this.props.clock)
      const time = handle?.time
      return typeof time === 'function' ? String((time as () => unknown)()) : ''
    },
  },

  commands: {
    readTime: {
      label: 'Clock sign: read the time',
      description: "Says the clock autoload's time of day in the dialogue box.",
      async run() {
        const time = this.now()
        await this.node.say(time ? `The clock reads ${time}.` : 'The clock is not running: add the clock script as an autoload.')
      },
    },
  },
})
