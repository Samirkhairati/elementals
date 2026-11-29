// Tests of the clock autoload: `npm run scripts:test` runs every project/scripts/**/*.test.ts (see docs/game-runtime.md
// "Testing scripts"). `scriptTest` makes a small world with the project's scripts and autoloads in it.
import { describe, expect, it, scriptTest } from 'elementals/testing'

describe('autoload/clock', () => {
  it('starts at the start hour and counts a minute per second of game time', async () => {
    const world = await scriptTest()
    expect(await world.call({ autoload: 'clock' }, 'time')).toBe('08:00')
    await world.wait(3000)
    expect(await world.call({ autoload: 'clock' }, 'time')).toBe('08:03')
  })

  it('can be set, and wraps around midnight', async () => {
    const world = await scriptTest()
    await world.call({ autoload: 'clock' }, 'set', 23, 59)
    expect(await world.call({ autoload: 'clock' }, 'time')).toBe('23:59')
    await world.wait(1000)
    expect(await world.call({ autoload: 'clock' }, 'time')).toBe('00:00')
    expect(world.errors).toEqual([])
  })
})
