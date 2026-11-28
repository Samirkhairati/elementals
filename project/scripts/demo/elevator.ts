// An elevator: a Platform node (Movement: platform, "Walks its path by itself" off) that this script moves between floors.
// Call goTo(floor) from a floor button (Call Script) or from another script; it emits `arrived` when it got there.
import { defineScript, prop } from 'elementals'

export default defineScript({
  props: {
    floors: prop.number(3, { info: 'How many floors the elevator serves (0 is where it stands now).', min: 1, step: 1 }),
    floorHeight: prop.number(3, { info: 'Tiles between two floors.', min: 1, step: 1 }),
  },
  signals: ['arrived'],
  state: () => ({ floor: 0, baseRow: 0, busy: false }),

  ready() {
    this.state.baseRow = this.node.tile.row
  },

  methods: {
    /** Moves to a floor and sends `arrived`. false when it did not go (busy, already there, blocked). */
    async goTo(floor: number): Promise<boolean> {
      const target = Math.max(0, Math.min(this.props.floors - 1, Math.round(Number(floor))))
      if (this.state.busy || !Number.isFinite(target) || target === this.state.floor) return false
      this.state.busy = true
      try {
        const outcome = await this.node.moveTo({ col: this.node.tile.col, row: this.state.baseRow - target * this.props.floorHeight })
        if (!outcome.completed) return false
        this.state.floor = target
        this.node.emit('arrived')
        this.game.refreshStates() // states that use the condition "Elevator is at floor" are picked again
        return true
      } finally {
        this.state.busy = false
      }
    },
    /** The floor it stands at. */
    currentFloor(): number {
      return this.state.floor
    },
  },

  commands: {
    goToFloor: {
      label: 'Elevator: go to floor',
      description: "Sends this node's elevator to a floor and waits until it got there.",
      params: [{ key: 'floor', label: 'Floor', kind: 'number', min: 0, step: 1 }],
      async run(params) {
        await this.goTo(Number(params.floor))
      },
    },
  },

  conditions: {
    atFloor: {
      label: 'Elevator is at floor',
      description: 'The elevator on this node stands at the floor.',
      params: [{ key: 'floor', label: 'Floor', kind: 'number', min: 0, step: 1 }],
      test(params) {
        return this.state.floor === Number(params.floor)
      },
    },
  },
})
