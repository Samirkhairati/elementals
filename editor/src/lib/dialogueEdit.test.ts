import { describe, expect, it } from 'vitest'
import type { Dialogue } from '../../../shared/text/dialogues'
import { insertLine, moveLine, nextSpeaker, patchLine, removeLine, withChoices } from './dialogueEdit'

const d = (...lines: [string, string][]): Dialogue => ({ version: 1, id: 'a', name: 'A', play: 'all', choices: [], lines: lines.map(([speaker, text], i) => ({ id: `l${i + 1}`, speaker, text })) })
const texts = (x: Dialogue) => x.lines.map((l) => l.text).join('')

describe('dialogueEdit', () => {
  it('a new line goes to whose turn it is', () => {
    expect(nextSpeaker(d(['oak', 'a']).lines, 0)).toBe('oak')
    expect(nextSpeaker(d(['oak', 'a'], ['may', 'b']).lines, 1)).toBe('oak')
    expect(nextSpeaker(d(['oak', 'a'], ['oak', 'b']).lines, 1)).toBe('oak')
    expect(nextSpeaker([], -1)).toBe('')
  })

  it('puts a line after another with an id of its own', () => {
    const { dialogue, id } = insertLine(d(['oak', 'a'], ['oak', 'b']), 0)
    expect(id).toBe('l3')
    expect(dialogue.lines.map((l) => l.id)).toEqual(['l1', 'l3', 'l2'])
  })

  it('moves a line before another or to the end, and leaves it where it is', () => {
    const x = d(['', 'a'], ['', 'b'], ['', 'c'])
    expect(texts(moveLine(x, 'l1', 3))).toBe('bca')
    expect(texts(moveLine(x, 'l3', 0))).toBe('cab')
    expect(texts(moveLine(x, 'l1', 2))).toBe('bac')
    expect(moveLine(x, 'l2', 1)).toBe(x)
    expect(moveLine(x, 'l2', 2)).toBe(x)
  })

  it('patches and removes by id, and drops cancel with the last choice', () => {
    const x = d(['', 'a'], ['', 'b'])
    expect(texts(patchLine(x, 'l2', { text: 'z' }))).toBe('az')
    expect(texts(removeLine(x, 'l1'))).toBe('b')
    expect(withChoices({ ...x, cancel: true }, []).cancel).toBe(false)
    expect(withChoices({ ...x, cancel: true }, [{ id: 'c1', label: 'Yes' }]).cancel).toBe(true)
  })
})
