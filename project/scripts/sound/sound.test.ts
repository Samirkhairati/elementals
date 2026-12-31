// The Sound Garden's script (`npm run scripts:test`).
import { describe, expect, it, scriptTest } from 'elementals/testing'

describe('sound/note', () => {
  it('12 semitones are an octave: twice the pitch', async () => {
    const world = await scriptTest({
      nodes: [
        { id: 'low', col: 2, row: 2, script: { script: 'sound/note', props: { semitones: 0 } } },
        { id: 'high', col: 3, row: 2, script: { script: 'sound/note', props: { semitones: 12 } } },
      ],
    })
    expect(await world.call('low', 'play')).toBe(1)
    expect(await world.call('high', 'play')).toBe(2)
    expect(world.errors).toEqual([])
  })
})
