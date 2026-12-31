// A note of the walk-on piano (Sound Garden): plays a sound higher or lower. `semitones` counts from the sound as it was recorded:
// 12 is an octave up, -12 one down.
import { defineScript, prop } from 'elementals'

export default defineScript({
  props: {
    sound: prop.text('world/bell', { info: 'The sound it plays (its name in Database › Audio).' }),
    semitones: prop.number(0, { info: 'How much higher it plays: 12 is an octave.', min: -24, max: 24, step: 1 }),
  },

  methods: {
    /** Plays the note from where this node stands; the pitch it was played at. */
    play(): number {
      const pitch = 2 ** (this.props.semitones / 12)
      this.game.audio.play(this.props.sound, { pitch, volume: 0.6, from: this.node })
      return pitch
    },
  },
})
