// Play (lib/playGame.ts, docs/scripting-v2-plan.md S5): the game's address for a scene or a map.
import { describe, expect, it } from 'vitest'
import { gameBaseUrl, gameUrl } from './playGame'

describe('the game address', () => {
  it('the game port the dev runner gives, else the one beside the editor', () => {
    expect(gameBaseUrl('5275', '5274')).toBe('http://localhost:5275/')
    expect(gameBaseUrl(undefined, '5374')).toBe('http://localhost:5375/')
    expect(gameBaseUrl('', '')).toBe('http://localhost:5175/')
  })

  it('a scene plays on its play map, a map on itself', () => {
    const base = 'http://localhost:5175/'
    expect(gameUrl({ scene: 'demo/camp' }, base)).toBe('http://localhost:5175/?scene=demo%2Fcamp')
    expect(gameUrl({ map: 'city' }, base)).toBe('http://localhost:5175/?map=city')
  })
})
