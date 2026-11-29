// The Step counter pack (`npm run scripts:test`): its autoload counts the player's steps and turns the switch on at the goal.
import { describe, expect, it, scriptTest } from 'elementals/testing'

describe('stepcounter', () => {
  it('runs as an autoload of the enabled pack and counts the tiles walked', async () => {
    const world = await scriptTest({ player: { col: 0, row: 0 }, packs: { stepcounter: { settings: { goal: 3 } } } })
    expect(world.game.pack('stepcounter')).toMatchObject({ name: 'Step counter', enabled: true, settings: { goal: 3, switchId: 'steps_goal' } })
    await world.hold('right', 30)
    const walked = (await world.call({ autoload: 'steps' }, 'count')) as number
    expect(walked).toBeGreaterThanOrEqual(3)
    expect(await world.call({ autoload: 'steps' }, 'left')).toBe(0)
    expect(world.game.vars.steps_goal).toBe(true)
    expect(world.logs).toContain('stepcounter/counter (steps): goal of 3 steps reached')
  })

  it('a pack that is off runs no autoload', async () => {
    const world = await scriptTest({ packs: { stepcounter: { enabled: false } } })
    expect(world.game.pack('stepcounter')?.enabled).toBe(false)
    await expect(world.call({ autoload: 'steps' }, 'count')).rejects.toThrow('autoload')
  })
})
