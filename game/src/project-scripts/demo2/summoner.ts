// A summoning circle (Script Lab 2, scenes at runtime): `summon` puts a copy of a scene (prop `scene`, default the villager) on a
// free tile around the circle, up to `max` at a time; `dismiss` takes them all away again.
import { defineScript, prop, type NodeRef } from 'elementals'

const AROUND = [
  [-2, 1],
  [2, 1],
  [0, 2],
  [-2, -1],
  [2, -1],
] as const

export default defineScript({
  props: {
    scene: prop.text('demo/villager', { info: 'The scene a summon puts on the map.' }),
    max: prop.number(3, { info: 'How many may be out at a time.', min: 1, max: 5, step: 1 }),
  },
  state: () => ({ out: [] as NodeRef[] }),

  methods: {
    /** Summons one more copy; false when there are `max` already or none could be made. */
    async summon(): Promise<boolean> {
      const out = this.state.out.filter((n) => n.alive)
      this.state.out = out
      if (out.length >= this.props.max) {
        this.game.ui.toast(`The circle holds ${out.length} already.`)
        return false
      }
      const [dc, dr] = AROUND[out.length % AROUND.length]
      const spawned = await this.game.spawn(this.props.scene, { col: this.node.tile.col + dc, row: this.node.tile.row + dr })
      if (!spawned) return false
      this.state.out.push(spawned)
      this.game.ui.toast(`${spawned.name} appears (${this.state.out.length} of ${this.props.max}).`)
      return true
    },
    /** Takes every summoned copy away. Gives how many went. */
    dismiss(): number {
      const out = this.state.out.filter((n) => n.alive)
      for (const n of out) n.destroy()
      this.state.out = []
      this.game.ui.toast(out.length > 0 ? `${out.length} went back.` : 'Nobody to send back.')
      return out.length
    },
    /** How many are out now. */
    count(): number {
      return this.state.out.filter((n) => n.alive).length
    },
  },
})
