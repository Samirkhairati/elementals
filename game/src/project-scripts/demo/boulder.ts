// A boulder: a solid node that slides one tile away from whoever bumps into it, when that tile is free.
// Give the node an On Bump event node leading to the command "Boulder: slide away" (the one who bumped is "Other"), or
// call slideFrom(node) yourself. It sends `moved` after each slide.
import { defineScript } from 'elementals'
import type { NodeRef } from 'elementals'

export default defineScript({
  signals: ['moved'],
  state: () => ({ moves: 0 }),

  methods: {
    /** Slides one tile away from `pusher` (default: the player) along the axis they push on. true when it moved. */
    async slideFrom(pusher?: NodeRef | null): Promise<boolean> {
      const from = pusher ?? this.game.player
      if (!from) return false
      const dc = this.node.tile.col - from.tile.col
      const dr = this.node.tile.row - from.tile.row
      if (dc === 0 && dr === 0) return false
      const direction = Math.abs(dc) >= Math.abs(dr) ? (dc > 0 ? 'right' : 'left') : dr > 0 ? 'down' : 'up'
      const outcome = await this.node.move(direction, 1)
      // A step that something blocks is skipped by the route: it did not move.
      if (!outcome.completed || outcome.blocked > 0) return false
      this.state.moves++
      this.node.emit('moved')
      return true
    },
  },

  commands: {
    slide: {
      label: 'Boulder: slide away',
      description: 'The boulder on this node slides one tile away from the one who started this event (Other), if that tile is free.',
      async run(_params, ctx) {
        await this.slideFrom(ctx.other)
      },
    },
  },
})
