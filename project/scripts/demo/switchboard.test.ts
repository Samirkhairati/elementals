// The switchboard is solved when a boulder stands on every switch (`npm run scripts:test`).
import { describe, expect, it, scriptTest } from 'elementals/testing'

const board = {
  id: 'board',
  col: 0,
  row: 0,
  script: { script: 'demo/switchboard', props: { boulders: 'boulders', switches: 'switches' } },
}

describe('demo/switchboard', () => {
  it('is solved once every switch is covered, and says so', async () => {
    const world = await scriptTest({
      player: false,
      nodes: [
        board,
        { id: 'sw1', col: 4, row: 4, groups: ['switches'] },
        { id: 'sw2', col: 6, row: 4, groups: ['switches'] },
        { id: 'b1', col: 4, row: 4, groups: ['boulders'] },
        { id: 'b2', col: 6, row: 6, groups: ['boulders'] },
      ],
    })
    await world.frames(2)
    expect(await world.call('board', 'isSolved')).toBe(false)

    const solved = world.node('board').signal('solved')
    world.node('b2').teleport({ col: 6, row: 4 })
    world.node('b2').emit('moved')
    await world.frames(2)
    await solved
    expect(world.stateOf('board')).toMatchObject({ solved: true })
  })

  it('a board without switches is never solved', async () => {
    const world = await scriptTest({ player: false, nodes: [board, { id: 'b1', col: 1, row: 1, groups: ['boulders'] }] })
    await world.frames(2)
    expect(await world.call('board', 'isSolved')).toBe(false)
    expect(world.errors).toEqual([])
  })
})
