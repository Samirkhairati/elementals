// A telescope (Script Lab 2, the camera from a script): looking through it pans the camera to a node (prop `target`, by name or
// id), zooms in, waits and comes back to the player.
import { defineScript, prop } from 'elementals'

export default defineScript({
  props: {
    target: prop.text('Statue', { info: 'The node to look at (its name or id on the map).' }),
    zoom: prop.number(2, { info: 'How far it zooms in.', min: 1, max: 4, step: 0.25 }),
  },

  methods: {
    /** Looks at the target and back; false when the map has no such node. */
    async look(): Promise<boolean> {
      const target = this.game.find(this.props.target)
      if (!target) {
        this.game.log(`no node "${this.props.target}" to look at`)
        return false
      }
      const camera = this.game.camera
      await camera.panTo(target, 900)
      await camera.zoomTo(this.props.zoom, 500)
      await this.game.wait(1200)
      await camera.reset(700)
      return true
    },
  },
})
