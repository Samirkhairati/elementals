import { describe, expect, it } from 'vitest'
import { dialogueUses, speakerUses } from './textUses'

const graph = (...nodes: object[]) => ({ nodes })
const doc = { name: 'Town', scene: 'maps/town', data: { name: 'Town', nodes: [{ name: 'Old man', children: [], components: { Event: { states: [{ graph: graph({ type: 'showDialogue', params: { dialogue: 'hello' } }, { type: 'showDialogue', params: { dialogue: 'hello' } }, { type: 'showText', params: { text: 'x', speaker: 'Oak' } }) }] } } }] } }

describe('textUses', () => {
  it('finds the nodes that play a dialogue, each place once', () => {
    expect(dialogueUses([doc]).get('hello')).toEqual([{ label: 'Town › Old man', scene: 'maps/town' }])
  })

  it('finds who names a speaker, by id or by name', () => {
    const uses = speakerUses([{ id: 'oak', name: 'Oak' }], [{ version: 1, id: 'hello', name: 'Hello', folder: 'town', play: 'all', choices: [], lines: [{ id: 'l1', speaker: 'oak', text: 'Hi' }] }], [doc])
    expect(uses.get('oak')).toEqual([{ label: 'town/Hello', dialogue: 'hello' }, { label: 'Town › Old man', scene: 'maps/town' }])
  })
})
