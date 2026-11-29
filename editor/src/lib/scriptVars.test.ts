import { describe, expect, it } from 'vitest'
import { nodeVarsWithScripts, scriptVarsOf } from './scriptVars'

const info = {
  'demo/door': { meta: { vars: [{ name: 'visits', type: 'number' as const, initial: 2 }, { name: 'open', type: 'bool' as const, initial: false }] } },
  'demo/plain': { meta: {} },
  'demo/broken': { meta: null },
}

describe('nodeVarsWithScripts', () => {
  it("adds a script's vars under the names the node does not declare itself", () => {
    const own = { door: [{ name: 'visits', type: 'number' as const, initial: 40 }] }
    const entities = [
      { id: 'door', components: { Script: { script: 'demo/door' } } },
      { id: 'other', components: { Script: { script: 'demo/door' } } },
      { id: 'plain', components: { Script: { script: 'demo/plain' } } },
      { id: 'none', components: {} },
    ]
    expect(nodeVarsWithScripts(own, entities, info)).toEqual({
      door: [{ name: 'visits', type: 'number', initial: 40 }, { name: 'open', type: 'bool', initial: false }],
      other: [{ name: 'visits', type: 'number', initial: 2 }, { name: 'open', type: 'bool', initial: false }],
    })
    // the input is left alone
    expect(own.door).toHaveLength(1)
  })

  it('a script that is unknown, broken or not read yet adds nothing', () => {
    expect(scriptVarsOf({ id: 'x', components: { Script: { script: 'demo/broken' } } }, info)).toEqual([])
    expect(scriptVarsOf({ id: 'x', components: { Script: { script: 'nope' } } }, info)).toEqual([])
  })
})
