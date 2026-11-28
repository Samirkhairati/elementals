// A puzzle board: watches the boulders (a group) standing on the switches (another group); when every switch is covered it
// sends `solved` (and `unsolved` when one is uncovered again). Boulders send `moved`; that is when it looks.
import { defineScript, prop } from 'elementals'

export default defineScript({
  props: {
    boulders: prop.group('boulders', { info: 'The group of the boulders.' }),
    switches: prop.group('switches', { info: 'The group of the nodes that must each be covered by a boulder.' }),
  },
  signals: ['solved', 'unsolved'],
  state: () => ({ solved: false }),

  ready() {
    // Any boulder of the map (from: null) that moved.
    this.node.connect('moved', null, () => this.check())
    this.check()
  },

  methods: {
    isSolved(): boolean {
      return this.state.solved
    },
    /** Looks at the board again. */
    check(): void {
      const switches = this.game.group(this.props.switches)
      const boulders = this.game.group(this.props.boulders)
      const covered = switches.length > 0 && switches.every((s) => boulders.some((b) => b.tile.col === s.tile.col && b.tile.row === s.tile.row))
      if (covered === this.state.solved) return
      this.state.solved = covered
      this.node.emit(covered ? 'solved' : 'unsolved')
      this.game.refreshStates()
    },
  },

  conditions: {
    solved: {
      label: 'Puzzle is solved',
      description: 'Every switch of the board on this node is covered.',
      test() {
        return this.state.solved
      },
    },
  },
})
