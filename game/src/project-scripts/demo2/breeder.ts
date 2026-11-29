// A breeder (Script Lab 2, plugin hooks): it answers two hooks of the Creatures plugin while it is on the map. `creatures.giveLevel`
// decides the level of a creature given here (`bonus` levels more), `creatures.creatureGiven` hears every creature given and says so.
// `gift` gives one with a command run from the script, and reads the party through `game.plugin('creatures')`.
import { defineScript, prop } from 'elementals'

export default defineScript({
  props: {
    species: prop.text('sproutle', { info: 'The species it gives (a record of Creatures › Species).' }),
    bonus: prop.number(10, { info: 'Levels it adds to every creature given while it is on the map.', min: 0, max: 50, step: 1 }),
  },
  state: () => ({ heard: 0 }),

  hooks: {
    'creatures.giveLevel'(input): number {
      return input.level + this.props.bonus
    },
    'creatures.creatureGiven'({ creature, to }): void {
      this.state.heard++
      this.game.ui.toast(`${creature.nickname || creature.species} (level ${creature.level}) went to the ${to}.`)
    },
  },

  methods: {
    /** Gives a creature at level 5 (the hook adds the bonus) and tells how big the party is now. */
    async gift(): Promise<number> {
      const creatures = this.game.plugin('creatures')
      if (!creatures) {
        await this.game.run('showText', { speaker: 'Breeder', text: 'The Creatures plugin is off: switch it on on the Plugins page.' })
        return 0
      }
      const given = await this.game.run('creatures.giveCreature', { species: this.props.species, level: 5, nickname: '' })
      const party = creatures.party()
      await this.game.run('showText', {
        speaker: 'Breeder',
        text: given ? `Take good care of it! Your party has ${party.length} now.` : `I have no "${this.props.species}" to give (Database › Creatures › Species).`,
      })
      return party.length
    },
  },
})
