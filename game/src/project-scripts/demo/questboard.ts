// A quest board: reads the records of the resource table "demo.quests" (Database > Quests, declared in demo/resources.ts) with
// `this.game.resources(...)` and reads them out. The graph node "Quest board: read the quests" shows one line per quest.
import { defineScript, prop } from 'elementals'

export default defineScript({
  props: {
    table: prop.text('demo.quests', { info: 'The resource table to read.' }),
  },

  methods: {
    /** One line per quest: its name, what to do and the reward. */
    lines(): string[] {
      return this.game.resources(this.props.table).map((q) => `${q.name}: ${String(q.description ?? '')} Reward: ${Number(q.reward ?? 0)} coins${q.repeatable ? ' (can be done again)' : ''}.`)
    },
  },

  commands: {
    readQuests: {
      label: 'Quest board: read the quests',
      description: 'Says every quest of the table, one box each.',
      async run() {
        const lines = this.lines()
        if (lines.length === 0) await this.node.say('The board is empty.')
        for (const line of lines) await this.node.say(line)
      },
    },
  },
})
