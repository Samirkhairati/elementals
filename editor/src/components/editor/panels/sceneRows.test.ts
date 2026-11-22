import { describe, expect, it } from 'vitest'
import type { SceneNode } from '../../../../../shared/sceneTree'
import { reuseRowInfos, type RowInfo } from './sceneRows'

const node = (id: string, extra: Partial<SceneNode> = {}) => ({ id, name: id, type: 'group', children: [], ...extra }) as unknown as SceneNode
const row = (n: SceneNode, through: boolean[] = [], extra: Partial<RowInfo> = {}): RowInfo => ({ node: n, depth: 1, last: false, through, hiddenAbove: false, lockedAbove: false, ySort: false, pictureGroup: false, ...extra })

describe('reuseRowInfos', () => {
  const a = node('a')
  const b = node('b')
  const prev = [row(a, [true]), row(b, [false])]

  it('keeps the old objects of unchanged rows and replaces the changed one', () => {
    const b2 = node('b', { visible: false } as Partial<SceneNode>)
    const next = reuseRowInfos(prev, [row(a, [true]), row(b2, [false])])
    expect(next[0]).toBe(prev[0])
    expect(next[1]).not.toBe(prev[1])
    expect(next[1].node).toBe(b2)
  })

  it('returns the previous list when nothing changed', () => {
    expect(reuseRowInfos(prev, [row(a, [true]), row(b, [false])])).toBe(prev)
  })

  it('a changed connector line or inherited state is a change', () => {
    const next = reuseRowInfos(prev, [row(a, [false]), row(b, [false], { hiddenAbove: true })])
    expect(next[0]).not.toBe(prev[0])
    expect(next[1]).not.toBe(prev[1])
  })

  it('a reordered list is a new list that keeps the row objects', () => {
    const next = reuseRowInfos(prev, [row(b, [false]), row(a, [true])])
    expect(next).not.toBe(prev)
    expect(next[0]).toBe(prev[1])
    expect(next[1]).toBe(prev[0])
  })
})
