// A pedometer (Script Lab 2, script packs): it reads the Step counter pack (project/scripts/stepcounter): its settings
// (`game.pack`) and its autoload `steps`, typed by its script.
import { defineScript } from 'elementals'
import type StepCounter from '../stepcounter/pack.ts'
import type Counter from '../stepcounter/counter.ts'

export default defineScript({
  methods: {
    /** What the pedometer shows, said with Show Text. */
    async read(): Promise<string> {
      const pack = this.game.pack<typeof StepCounter>('stepcounter')
      const steps = this.game.autoload<typeof Counter>('steps')
      const text =
        !pack || !pack.enabled || !steps
          ? 'The Step counter pack is off: switch it on on the Scripts page.'
          : `You walked ${steps.count()} steps. ${steps.left() > 0 ? `${steps.left()} more to reach the goal of ${pack.settings.goal}.` : 'Goal reached!'}`
      await this.game.run('showText', { speaker: 'Pedometer', text })
      return text
    },
  },
})
