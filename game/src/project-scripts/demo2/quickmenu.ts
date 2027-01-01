// Menus and effects from a script (Script Lab, the juke box): `open()` shows a menu that holds the map (`this.game.ui.menu`) whose
// rows play the screen's effects (`this.game.screen`), and one that opens a hotbar you can walk about with.
import { defineScript, type UiMenu } from 'elementals'

const COVERS = ['circle', 'bars', 'blinds', 'tiles'] as const

export default defineScript({
  state: () => ({ bar: null as UiMenu | null }),

  methods: {
    /** The juke box's menu; resolves when it is left. */
    async open(): Promise<void> {
      const { ui, screen } = this.game
      const rows = ['Close and open', 'Sparks', 'Shake', this.state.bar ? 'Put the hotbar away' : 'Hotbar']
      const picked = await ui.menu(rows, { title: 'Juke box' }).result
      if (picked === 0) {
        const kind = this.game.random.pick(COVERS) ?? 'circle'
        await screen.cover(kind, 500)
        await screen.uncover(kind, 500)
      } else if (picked === 1) {
        void screen.flash()
        screen.burst({ x: 0.5, y: 0.4, count: 60, gravity: 120, colors: ['#ffffff', '#ffe27a', '#ff8fb0'] })
      } else if (picked === 2) await screen.shake(5, 400)
      else if (picked === 3) this.hotbar()
    },
    /** A small bar at the bottom that leaves the keys to the player: click a slot. Opens it, or puts it away. */
    hotbar(): void {
      if (this.state.bar) {
        this.state.bar.close()
        this.state.bar = null
        return
      }
      const slots = ['Rod', 'Bike', 'Map']
      this.state.bar = this.game.ui.menu(slots, { keys: false, stay: true, columns: 3, x: 0.5, y: 1, size: 'small', onPick: (i) => this.game.ui.toast(slots[i]) })
    },
  },

  exitTree() {
    this.state.bar = null // (the game closes it)
  },
})
