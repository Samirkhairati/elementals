// A resource table: "Quests" appears on the Database page and its records live in project/resources/demo.quests.json.
// Scripts read them with `this.game.resources('demo.quests')`.
import { defineResource } from 'elementals'

export const quests = defineResource({
  id: 'demo.quests',
  label: 'Quests',
  singular: 'Quest',
  icon: 'Scroll',
  info: 'Quests of the demo: a name, what to do and the reward.',
  fields: [
    { key: 'description', label: 'Description', kind: 'textarea' },
    { key: 'reward', label: 'Reward (coins)', kind: 'number', min: 0, step: 1 },
    { key: 'repeatable', label: 'Can be done again', kind: 'boolean' },
  ],
  defaults: { description: '', reward: 0, repeatable: false },
})
