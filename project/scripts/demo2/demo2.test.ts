// The Script Lab scripts (`npm run scripts:test`): signals with data, typed methods, spawning, the camera, plugin hooks, packs.
import { describe, expect, it, scriptTest } from 'elementals/testing'

describe('demo2/bell', () => {
  it('each ring sends rang with the count, who rang and a message', async () => {
    const world = await scriptTest({ nodes: [{ id: 'bell', col: 2, row: 2, script: 'demo2/bell' }] })
    const heard = world.node('bell').signal('rang')
    expect(await world.call('bell', 'ring')).toBe(1)
    const { data } = await heard
    expect(data).toEqual({ count: 1, who: 'Bell', message: 'The bell has rung 1 time.' })
    expect(await world.call('bell', 'ring')).toBe(2)
    expect(world.stateOf('bell')).toMatchObject({ count: 2 })
  })
})

describe('demo2/abacus', () => {
  it('add takes its values by name; tell says the sum through Show Text', async () => {
    const world = await scriptTest({ nodes: [{ id: 'abacus', col: 2, row: 2, script: 'demo2/abacus' }] })
    expect(await world.call('abacus', 'add', { a: 2, b: 40 })).toBe(42)
    await world.call('abacus', 'tell', { sum: 42 })
    expect(world.texts).toEqual(['Abacus: Click, clack... the beads say 42.'])
    expect(world.errors).toEqual([])
  })
})

describe('demo2/summoner', () => {
  it('summons up to max copies of its scene around it and dismisses them', async () => {
    const world = await scriptTest({ nodes: [{ id: 'circle', col: 6, row: 6, script: { script: 'demo2/summoner', props: { scene: 'demo/villager', max: 2 } } }] })
    expect(await world.call('circle', 'summon')).toBe(true)
    expect(await world.call('circle', 'summon')).toBe(true)
    expect(await world.call('circle', 'summon')).toBe(false)
    expect(await world.call('circle', 'count')).toBe(2)
    expect(await world.call('circle', 'dismiss')).toBe(2)
    expect(await world.call('circle', 'count')).toBe(0)
  })

  it('a scene the game does not have summons nothing', async () => {
    const world = await scriptTest({ nodes: [{ id: 'circle', col: 6, row: 6, script: { script: 'demo2/summoner', props: { scene: 'nowhere' } } }] })
    expect(await world.call('circle', 'summon')).toBe(false)
  })
})

describe('demo2/telescope', () => {
  it('looks at its target and comes back; a target the map lacks is logged', async () => {
    const world = await scriptTest({
      nodes: [
        { id: 'scope', col: 1, row: 1, script: 'demo2/telescope' },
        { id: 'statue', name: 'Statue', col: 12, row: 3 },
      ],
    })
    expect(await world.call('scope', 'look')).toBe(true)
    expect(world.game.camera.zoom).toBe(1)
    const lost = await scriptTest({ nodes: [{ id: 'scope', col: 1, row: 1, script: { script: 'demo2/telescope', props: { target: 'Nobody' } } }] })
    expect(await lost.call('scope', 'look')).toBe(false)
    expect(lost.logs.join('\n')).toContain('no node "Nobody"')
  })
})

describe('demo2/pedometer', () => {
  it('reads the Step counter pack, or says it is off', async () => {
    const on = await scriptTest({ nodes: [{ id: 'meter', col: 1, row: 1, script: 'demo2/pedometer' }], packs: { stepcounter: { enabled: true, settings: { goal: 10 } } } })
    await on.hold('right', 40)
    const text = String(await on.call('meter', 'read'))
    expect(text).toMatch(/^You walked \d+ steps\./)
    const off = await scriptTest({ nodes: [{ id: 'meter', col: 1, row: 1, script: 'demo2/pedometer' }], packs: { stepcounter: { enabled: false } } })
    expect(await off.call('meter', 'read')).toBe('The Step counter pack is off: switch it on on the Scripts page.')
  })
})

describe('demo2/breeder', () => {
  it('without the Creatures plugin it says so and gives nothing', async () => {
    const world = await scriptTest({ nodes: [{ id: 'breeder', col: 1, row: 1, script: 'demo2/breeder' }] })
    if (world.game.plugin('creatures')) return // a test world with the plugin: the game checks the rest
    expect(await world.call('breeder', 'gift')).toBe(0)
    expect(world.texts).toEqual(['Breeder: The Creatures plugin is off: switch it on on the Plugins page.'])
  })
})

describe('demo2/quickmenu', () => {
  it('the hotbar opens and goes away again', async () => {
    const world = await scriptTest({ nodes: [{ id: 'juke', col: 2, row: 2, script: 'demo2/quickmenu' }] })
    await world.call('juke', 'hotbar')
    expect(world.stateOf('juke')).not.toMatchObject({ bar: null })
    await world.call('juke', 'hotbar')
    expect(world.stateOf('juke')).toMatchObject({ bar: null })
    expect(world.errors).toEqual([])
  })
})
