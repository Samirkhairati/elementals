// An abacus (Script Lab 2): a method with declared parameters (Call Script shows a field for a and b and stores what it returns in
// a variable), and a method that says something through the event commands (`game.run`).
import { defineScript } from 'elementals'

export default defineScript({
  methods: {
    add: {
      description: 'Adds two numbers and gives the sum.',
      params: [
        { key: 'a', label: 'A', kind: 'number' },
        { key: 'b', label: 'B', kind: 'number' },
      ],
      run(values): number {
        return Number(values.a ?? 0) + Number(values.b ?? 0)
      },
    },
    tell: {
      description: 'Says a sum with Show Text (run from the script).',
      params: [{ key: 'sum', label: 'Sum', kind: 'number' }],
      async run(values): Promise<void> {
        await this.game.run('emote', { target: 'self', emote: '!', text: '', ms: 600, wait: true })
        await this.game.run('showText', { speaker: 'Abacus', text: `Click, clack... the beads say ${Number(values.sum ?? 0)}.` })
      },
    },
  },
})
