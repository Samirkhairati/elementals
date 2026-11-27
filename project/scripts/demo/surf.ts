// A surf-like ability, a script about the player (it uses `game.player`): facing a water tile (terrain kind "water") and
// pressing the action key asks "Surf?"; on yes the player may walk on water until they step onto land again.
// Put it on any node of the map, or list it in project/autoloads.json to have it everywhere.
import { defineScript, prop } from 'elementals'

const AHEAD = { left: { col: -1, row: 0 }, right: { col: 1, row: 0 }, up: { col: 0, row: -1 }, down: { col: 0, row: 1 } }

export default defineScript({
  props: {
    water: prop.text('water', { info: 'The terrain kind of the Terrain node that is water.' }),
    question: prop.text('The water is deep. Surf across it?'),
  },
  signals: ['surf_started', 'surf_ended'],
  state: () => ({ surfing: false, onWater: false, asking: false }),

  enterTree() {
    // An action key press at a water tile (the connection ends with the script).
    this.game.input.on('action', () => void this.offer())
  },

  process() {
    if (!this.state.surfing) return
    const player = this.game.player
    if (!player) return
    const onWater = this.game.terrainAt(player.tile.col, player.tile.row) === this.props.water
    // Surfing ends when the player stands on land again after having been on the water.
    if (onWater) this.state.onWater = true
    else if (this.state.onWater) this.stop()
  },

  exitTree() {
    if (this.state.surfing) this.game.player?.walkOn(null)
  },

  methods: {
    isSurfing(): boolean {
      return this.state.surfing
    },
    /** Asks to surf when the player faces water. */
    async offer(): Promise<void> {
      const player = this.game.player
      if (!player || this.state.surfing || this.state.asking) return
      const ahead = AHEAD[player.facing]
      if (this.game.terrainAt(player.tile.col + ahead.col, player.tile.row + ahead.row) !== this.props.water) return
      this.state.asking = true
      try {
        if ((await player.ask(this.props.question, ['Yes', 'No'])) === 0) this.start()
      } finally {
        this.state.asking = false
      }
    },
    start(): void {
      const player = this.game.player
      if (!player) return
      this.state.surfing = true
      this.state.onWater = false
      player.walkOn([this.props.water])
      player.emit('surf_started')
    },
    stop(): void {
      this.state.surfing = false
      this.state.onWater = false
      this.game.player?.walkOn(null)
      this.game.player?.emit('surf_ended')
    },
  },
})
